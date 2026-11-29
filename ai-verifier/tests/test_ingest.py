"""Test dello script di importazione del dataset (eval/ingest.py)."""

from pathlib import Path

import pytest
from PIL import ExifTags, Image

from eval.common import leggi_csv
from eval.ingest import assegna_angolazioni, importa, leggi_rotazioni, leggi_scarpe

ANGOLAZIONI = [
    "laterale_esterno",
    "tallone",
    "etichetta_seriale",
    "texture_punta",
    "cuciture_tallone",
]


def _foto(path: Path, ora: str, dimensioni=(400, 300)) -> None:
    """Crea una finta foto JPEG con la data di scatto nei metadati EXIF."""
    path.parent.mkdir(parents=True, exist_ok=True)
    exif = Image.Exif()
    exif[ExifTags.Base.DateTime] = f"2026:11:26 {ora}"
    Image.new("RGB", dimensioni, "gray").save(path, "JPEG", exif=exif)


def _foglio_scarpe(path: Path) -> None:
    """Foglio come esportato da Google Fogli, con le intestazioni originali."""
    path.write_text(
        "proprietario,scarpa (= nome cartella su Drive),modello,codice etichetta,gemella di\n"
        "Supan,AF1usate_sx,Nike Air Force 1,315122-111,AF1new_sx\n"
        "Supan,AF1new_sx,Nike Air Force 1,315122-111,AF1usate_sx\n",
        encoding="utf-8",
    )


def test_sessione_r_una_foto_per_angolazione():
    assegnate = assegna_angolazioni(5, "R", ANGOLAZIONI)

    assert assegnate == [(a, 1) for a in ANGOLAZIONI]


def test_sessione_v_due_foto_per_angolazione_in_fila():
    assegnate = assegna_angolazioni(10, "V1", ANGOLAZIONI)

    assert assegnate[:4] == [
        ("laterale_esterno", 1),
        ("laterale_esterno", 2),
        ("tallone", 1),
        ("tallone", 2),
    ]


def test_numero_di_foto_sbagliato_viene_rifiutato():
    with pytest.raises(ValueError, match="9 foto invece di 10"):
        assegna_angolazioni(9, "V2", ANGOLAZIONI)


def test_rotazione_non_valida_viene_rifiutata(tmp_path):
    csv = tmp_path / "rotazioni.csv"
    csv.write_text("file,gradi\nSupan/x/R/a.jpg,45\n", encoding="utf-8")

    with pytest.raises(ValueError, match="45"):
        leggi_rotazioni(csv)


def test_foglio_scarpe_assegna_id_e_gemelle(tmp_path):
    _foglio_scarpe(tmp_path / "scarpe.csv")

    scarpe = leggi_scarpe(tmp_path / "scarpe.csv")

    assert [s["obj_id"] for s in scarpe] == ["obj01", "obj02"]
    assert scarpe[0]["lato"] == "sx"
    assert scarpe[0]["gemella_obj_id"] == "obj02"
    assert scarpe[0]["codice_etichetta"] == "315122-111"


def test_importazione_completa(tmp_path):
    raw, out = tmp_path / "raw", tmp_path / "data"
    _foglio_scarpe(tmp_path / "scarpe.csv")

    # Sessione R corretta: i nomi dei file sono al contrario rispetto all'ora di scatto,
    # così si verifica che l'ordine venga dall'EXIF e non dal nome.
    cartella_r = raw / "SafeResale_Dataset" / "Supan" / "AF1usate_sx" / "R"
    for i, nome in enumerate(["IMG_5.jpg", "IMG_4.jpg", "IMG_3.jpg", "IMG_2.jpg", "IMG_1.jpg"]):
        _foto(cartella_r / nome, f"10:0{i}:00")
    # Cartella con una foto in meno: va saltata e segnalata
    for i in range(4):
        _foto(raw / "SafeResale_Dataset" / "Supan" / "AF1new_sx" / "R" / f"IMG_{i}.jpg", "11:00:00")
    # Scarpa che non è nel foglio
    _foto(raw / "SafeResale_Dataset" / "Supan" / "Sconosciuta_dx" / "R" / "IMG_9.jpg", "12:00:00")

    rotazioni = tmp_path / "rotazioni.csv"
    rotazioni.write_text("file,gradi\nSupan/AF1usate_sx/R/IMG_5.jpg,90\n", encoding="utf-8")

    risultato = importa(raw, out, tmp_path / "scarpe.csv", rotazioni)

    # 5 foto importate con i nomi standard, nell'ordine dell'EXIF
    foto = leggi_csv(out / "manifest_foto.csv")
    assert [f["originale"].split("/")[-1] for f in foto] == [
        "IMG_5.jpg", "IMG_4.jpg", "IMG_3.jpg", "IMG_2.jpg", "IMG_1.jpg",
    ]
    assert foto[0]["file"] == "foto/obj01/obj01_R_laterale_esterno_1.jpg"
    assert foto[4]["angolazione"] == "cuciture_tallone"

    # La foto con rotazione è stata girata (400x300 -> 300x400), l'originale no
    with Image.open(out / foto[0]["file"]) as img:
        assert img.size == (300, 400)
        assert not img.getexif()  # copia senza metadati
    with Image.open(cartella_r / "IMG_5.jpg") as originale:
        assert originale.size == (400, 300)

    # Anomalie segnalate, anteprima creata, manifest degli oggetti scritto
    assert any("4 foto invece di 5" in a for a in risultato.anomalie)
    assert any("Sconosciuta_dx" in a for a in risultato.anomalie)
    assert (out / "anteprime" / "obj01_AF1usate_sx_R.jpg").exists()
    assert len(leggi_csv(out / "manifest_oggetti.csv")) == 2
