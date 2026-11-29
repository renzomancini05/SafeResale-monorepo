"""Test del controllo del dataset (eval/check_dataset.py)."""

from pathlib import Path

from PIL import Image

from eval.check_dataset import controlla
from eval.common import scrivi_csv
from eval.ingest import COLONNE_FOTO, COLONNE_OGGETTI

ANGOLAZIONI = [
    "laterale_esterno",
    "tallone",
    "etichetta_seriale",
    "texture_punta",
    "cuciture_tallone",
]


def _oggetto(obj_id, scarpa, lato, gemella="", gemella_id="", codice="315122-111"):
    return {
        "obj_id": obj_id,
        "proprietario": "Supan",
        "scarpa": scarpa,
        "lato": lato,
        "modello": "Nike Air Force 1",
        "codice_etichetta": codice,
        "gemella_di": gemella,
        "gemella_obj_id": gemella_id,
    }


def _dataset(data: Path, sessioni: dict[str, list[tuple[str, int]]], dimensioni=None):
    """Crea un dataset finto di una scarpa (obj01) con le foto indicate per sessione.

    `dimensioni` è un dizionario sessione -> (larghezza, altezza); di default 2400x1800.
    """
    dimensioni = dimensioni or {}
    righe = []
    for sessione, foto in sessioni.items():
        for angolazione, scatto in foto:
            nome = f"foto/obj01/obj01_{sessione}_{angolazione}_{scatto}.jpg"
            (data / nome).parent.mkdir(parents=True, exist_ok=True)
            Image.new("RGB", dimensioni.get(sessione, (2400, 1800))).save(data / nome, "JPEG")
            righe.append(
                {
                    "file": nome,
                    "obj_id": "obj01",
                    "scarpa": "AF1usate_sx",
                    "proprietario": "Supan",
                    "sessione": sessione,
                    "angolazione": angolazione,
                    "scatto": str(scatto),
                    "data_scatto": "",
                    "originale": f"Supan/AF1usate_sx/{sessione}/x.jpg",
                    "rotazione": "0",
                }
            )
    scrivi_csv(data / "manifest_foto.csv", righe, COLONNE_FOTO)
    scrivi_csv(
        data / "manifest_oggetti.csv", [_oggetto("obj01", "AF1usate_sx", "sx")], COLONNE_OGGETTI
    )


R_COMPLETA = [(a, 1) for a in ANGOLAZIONI]
V_COMPLETA = [(a, s) for a in ANGOLAZIONI for s in (1, 2)]


def test_dataset_parziale_ma_corretto_non_ha_errori(tmp_path):
    _dataset(tmp_path, {"R": R_COMPLETA, "V1": V_COMPLETA})

    report = controlla(tmp_path)

    assert report.errori == []
    assert report.stato["obj01"] == {
        "R": "ok", "V1": "ok", "V2": "manca", "V3": "manca", "V4": "manca",
    }
    assert any("sessioni da scattare V2, V3, V4" in a for a in report.avvisi)


def test_sessione_incompleta_e_un_errore(tmp_path):
    _dataset(tmp_path, {"V1": V_COMPLETA[:-1]})

    report = controlla(tmp_path)

    assert report.stato["obj01"]["V1"] == "incompleta"
    assert any("cuciture_tallone#2" in e for e in report.errori)


def test_risoluzione_bassa_e_un_errore(tmp_path):
    _dataset(tmp_path, {"R": R_COMPLETA}, dimensioni={"R": (800, 600)})

    report = controlla(tmp_path)

    assert any("serve almeno 2000 px" in e for e in report.errori)


def test_orientamento_diverso_tra_sessioni_viene_segnalato(tmp_path):
    _dataset(
        tmp_path,
        {"R": R_COMPLETA, "V1": V_COMPLETA},
        dimensioni={"R": (2400, 1800), "V1": (1800, 2400)},
    )

    report = controlla(tmp_path)

    assert any("orizzontali sia verticali" in a for a in report.avvisi)


def test_gemella_inesistente_o_di_lato_diverso(tmp_path):
    _dataset(tmp_path, {"R": R_COMPLETA})
    oggetti = [
        _oggetto("obj01", "AF1usate_sx", "sx", gemella="AF1new_dx", gemella_id="obj02"),
        _oggetto("obj02", "AF1new_dx", "dx", gemella="AF1usate_sx", gemella_id="obj01"),
        _oggetto("obj03", "TimbA_sx", "sx", gemella="TimbZ_sx", codice=""),
    ]
    scrivi_csv(tmp_path / "manifest_oggetti.csv", oggetti, COLONNE_OGGETTI)

    report = controlla(tmp_path)

    assert any("lato diverso" in e for e in report.errori)
    assert any("'TimbZ_sx' non è nel foglio" in e for e in report.errori)
    assert any("obj03 TimbA_sx: codice etichetta mancante" in a for a in report.avvisi)


def test_senza_manifest_suggerisce_di_lanciare_ingest(tmp_path):
    report = controlla(tmp_path)

    assert "lancia prima eval.ingest" in report.errori[0]
