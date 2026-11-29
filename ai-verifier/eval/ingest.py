"""Importa nel dataset le foto scaricate da Google Drive.

Cosa fa, per ogni cartella  <proprietario>/<scarpa>/<sessione>/  del Drive scaricato:
1. ordina le foto per ora di scatto (metadati EXIF);
2. assegna a ciascuna l'angolazione, seguendo l'ordine di app/angles.yaml;
3. raddrizza la foto (orientamento EXIF + rotazioni scritte a mano in eval/rotazioni.csv);
4. salva una COPIA con il nome standard  obj01_R_tallone_1.jpg  senza metadati (niente GPS);
5. crea un'anteprima della cartella con le foto intere e il nome dell'angolazione assegnata.

Gli originali non vengono mai modificati. Una cartella con un numero di foto diverso
da quello atteso viene saltata e segnalata: lo script non prova a indovinare.

Uso (da ai-verifier/):
    python -m eval.ingest --raw data/raw --scarpe data/raw/SafeResale_scarpe.csv
"""

import argparse
import shutil
import sys
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path

from PIL import ExifTags, Image, ImageDraw, ImageFont, ImageOps

from app.angles import angle_ids
from eval.common import (
    COLONNE_SCARPE,
    SESSIONI,
    lato_da_nome,
    leggi_csv,
    nome_file,
    normalizza_intestazione,
    scatti_per_angolazione,
    scrivi_csv,
)

ESTENSIONI = {".jpg", ".jpeg", ".png"}
ROTAZIONI_VALIDE = {0, 90, 180, 270}
COLONNE_FOTO = [
    "file",
    "obj_id",
    "scarpa",
    "proprietario",
    "sessione",
    "angolazione",
    "scatto",
    "data_scatto",
    "originale",
    "rotazione",
]
COLONNE_OGGETTI = [
    "obj_id",
    "proprietario",
    "scarpa",
    "lato",
    "modello",
    "codice_etichetta",
    "gemella_di",
    "gemella_obj_id",
]


@dataclass
class Risultato:
    """Cosa è stato importato e cosa è andato storto."""

    foto: list[dict[str, str]] = field(default_factory=list)
    oggetti: list[dict[str, str]] = field(default_factory=list)
    anomalie: list[str] = field(default_factory=list)


def leggi_scarpe(path: Path) -> list[dict[str, str]]:
    """Legge il foglio delle scarpe esportato in CSV e assegna gli id obj01, obj02, …

    L'id segue l'ordine delle righe del foglio, quindi non va cambiato una volta iniziato.
    """
    righe = []
    for riga in leggi_csv(path):
        pulita = {normalizza_intestazione(k): (v or "").strip() for k, v in riga.items() if k}
        if pulita.get("scarpa"):
            righe.append({c: pulita.get(c, "") for c in COLONNE_SCARPE})

    id_per_scarpa = {r["scarpa"]: f"obj{i:02d}" for i, r in enumerate(righe, start=1)}
    for riga in righe:
        riga["obj_id"] = id_per_scarpa[riga["scarpa"]]
        riga["lato"] = lato_da_nome(riga["scarpa"])
        riga["gemella_obj_id"] = id_per_scarpa.get(riga["gemella_di"], "")
    return righe


def leggi_rotazioni(path: Path | None) -> dict[str, int]:
    """Legge eval/rotazioni.csv (colonne: file,gradi). I gradi sono in senso orario.

    Il file è il percorso relativo alla cartella raw, es. Supan/AF1usate_sx/R/IMG_6845.JPG.
    """
    if path is None or not path.exists():
        return {}
    rotazioni = {}
    for riga in leggi_csv(path):
        gradi = int(riga["gradi"])
        if gradi not in ROTAZIONI_VALIDE:
            raise ValueError(f"Rotazione {gradi} non valida per {riga['file']}: usa 0/90/180/270")
        rotazioni[_chiave(riga["file"])] = gradi
    return rotazioni


def _chiave(percorso: str) -> str:
    """Percorso confrontabile: barre in avanti e minuscole (Windows ignora le maiuscole)."""
    return percorso.replace("\\", "/").strip().lower()


def data_scatto(path: Path) -> datetime | None:
    """Ora di scatto letta dai metadati EXIF, oppure None se manca."""
    with Image.open(path) as img:
        exif = img.getexif()
        valore = exif.get_ifd(ExifTags.IFD.Exif).get(ExifTags.Base.DateTimeOriginal)
        valore = valore or exif.get(ExifTags.Base.DateTime)
    if not valore:
        return None
    try:
        return datetime.strptime(str(valore).strip(), "%Y:%m:%d %H:%M:%S")
    except ValueError:
        return None


def ordina_scatti(files: list[Path]) -> tuple[list[tuple[Path, datetime | None]], bool]:
    """Ordina le foto per ora di scatto.

    Returns:
        La lista (foto, data) ordinata e True se tutte avevano la data EXIF.
        Se anche una sola non ce l'ha, ordina per nome del file (IMG_6845 < IMG_6846).
    """
    con_data = [(f, data_scatto(f)) for f in files]
    tutte_datate = all(d is not None for _, d in con_data)
    if tutte_datate:
        con_data.sort(key=lambda x: (x[1], x[0].name))
    else:
        con_data.sort(key=lambda x: x[0].name)
    return con_data, tutte_datate


def assegna_angolazioni(
    n_foto: int, sessione: str, angolazioni: list[str]
) -> list[tuple[str, int]]:
    """Dice quale angolazione e quale scatto è ogni foto, nell'ordine di scatto.

    Esempio in V1 (2 scatti): tallone_1, tallone_2, etichetta_1, …

    Raises:
        ValueError: se il numero di foto non è quello atteso per la sessione.
    """
    per_angolazione = scatti_per_angolazione(sessione)
    attese = len(angolazioni) * per_angolazione
    if n_foto != attese:
        raise ValueError(f"{n_foto} foto invece di {attese}")
    return [(a, s) for a in angolazioni for s in range(1, per_angolazione + 1)]


def prepara_immagine(path: Path, gradi: int) -> Image.Image:
    """Apre la foto, applica l'orientamento EXIF e poi la rotazione manuale (senso orario)."""
    with Image.open(path) as img:
        dritta = ImageOps.exif_transpose(img).convert("RGB")
    if gradi:
        dritta = dritta.rotate(-gradi, expand=True)
    return dritta


def crea_anteprima(voci: list[tuple[Path, str]], titolo: str, dest: Path) -> None:
    """Crea un'immagine con le miniature INTERE (non ritagliate) e un'etichetta sotto ciascuna."""
    lato, margine, colonne = 360, 50, 5
    righe = (len(voci) + colonne - 1) // colonne
    foglio = Image.new("RGB", (colonne * lato, righe * (lato + margine) + margine), "white")
    disegno = ImageDraw.Draw(foglio)
    font = _font(24)
    disegno.text((10, 10), titolo, fill="black", font=font)

    for i, (path, etichetta) in enumerate(voci):
        x, y = (i % colonne) * lato, margine + (i // colonne) * (lato + margine)
        with Image.open(path) as img:
            miniatura = ImageOps.contain(img, (lato - 10, lato - 10))
        foglio.paste(miniatura, (x + (lato - miniatura.width) // 2, y))
        disegno.text((x + 8, y + miniatura.height + 6), etichetta, fill="black", font=_font(18))

    dest.parent.mkdir(parents=True, exist_ok=True)
    foglio.save(dest, "JPEG", quality=85)


def _font(dimensione: int) -> ImageFont.ImageFont | ImageFont.FreeTypeFont:
    """Font di default di Pillow alla dimensione voluta (quello piccolo se non disponibile)."""
    try:
        return ImageFont.load_default(size=dimensione)
    except TypeError:
        return ImageFont.load_default()


def radice_dataset(raw: Path) -> Path:
    """Gestisce lo zip di Drive, che può contenere la cartella "SafeResale_Dataset" in più."""
    sottocartelle = [p for p in raw.iterdir() if p.is_dir()]
    if len(sottocartelle) == 1 and sottocartelle[0].name.lower().startswith("saferesale"):
        return sottocartelle[0]
    return raw


def importa(
    raw: Path,
    out: Path,
    scarpe_csv: Path,
    rotazioni_csv: Path | None = None,
    categoria: str = "sneaker",
) -> Risultato:
    """Importa tutto il Drive scaricato in `raw` e scrive il dataset in `out`.

    Le cartelle `out/foto` e `out/anteprime` vengono ricreate da zero a ogni esecuzione,
    perché sono derivate dagli originali. `raw` non viene mai modificata.
    """
    risultato = Risultato()
    scarpe = leggi_scarpe(scarpe_csv)
    per_nome = {s["scarpa"]: s for s in scarpe}
    rotazioni = leggi_rotazioni(rotazioni_csv)
    angolazioni = angle_ids(categoria)
    radice = radice_dataset(raw)

    for cartella in ("foto", "anteprime"):
        shutil.rmtree(out / cartella, ignore_errors=True)

    for dir_sessione in sorted(p for p in radice.glob("*/*/*") if p.is_dir()):
        proprietario, scarpa, sessione = dir_sessione.relative_to(radice).parts
        dove = f"{proprietario}/{scarpa}/{sessione}"

        if sessione not in SESSIONI:
            risultato.anomalie.append(f"{dove}: sessione '{sessione}' sconosciuta, saltata")
            continue
        if scarpa not in per_nome:
            risultato.anomalie.append(f"{dove}: scarpa '{scarpa}' assente dal foglio, saltata")
            continue
        info = per_nome[scarpa]
        if info["proprietario"] and info["proprietario"] != proprietario:
            risultato.anomalie.append(
                f"{dove}: nel foglio il proprietario è '{info['proprietario']}' (importo comunque)"
            )

        tutti = sorted(p for p in dir_sessione.iterdir() if p.is_file())
        heic = [p.name for p in tutti if p.suffix.lower() == ".heic"]
        if heic:
            risultato.anomalie.append(f"{dove}: foto HEIC non supportate ({', '.join(heic)})")
        foto = [p for p in tutti if p.suffix.lower() in ESTENSIONI]
        if not foto:
            continue

        try:
            assegnazioni = assegna_angolazioni(len(foto), sessione, angolazioni)
        except ValueError as errore:
            risultato.anomalie.append(f"{dove}: {errore}, cartella saltata (controllala a mano)")
            continue

        ordinate, tutte_datate = ordina_scatti(foto)
        if not tutte_datate:
            risultato.anomalie.append(f"{dove}: manca la data EXIF, ordinate per nome del file")

        voci_anteprima = []
        for (path, quando), (angolazione, scatto) in zip(ordinate, assegnazioni, strict=True):
            originale = path.relative_to(radice).as_posix()
            gradi = rotazioni.get(_chiave(originale), 0)
            nome = nome_file(info["obj_id"], sessione, angolazione, scatto)
            dest = out / "foto" / info["obj_id"] / nome
            dest.parent.mkdir(parents=True, exist_ok=True)
            # Salvata senza EXIF: niente GPS né altri metadati personali nella copia
            prepara_immagine(path, gradi).save(dest, "JPEG", quality=95)

            risultato.foto.append(
                {
                    "file": f"foto/{info['obj_id']}/{nome}",
                    "obj_id": info["obj_id"],
                    "scarpa": scarpa,
                    "proprietario": proprietario,
                    "sessione": sessione,
                    "angolazione": angolazione,
                    "scatto": str(scatto),
                    "data_scatto": quando.isoformat() if quando else "",
                    "originale": originale,
                    "rotazione": str(gradi),
                }
            )
            voci_anteprima.append((dest, f"{angolazione} #{scatto}  ({path.name})"))

        crea_anteprima(
            voci_anteprima,
            f"{scarpa} ({info['obj_id']}) - sessione {sessione}",
            out / "anteprime" / f"{info['obj_id']}_{scarpa}_{sessione}.jpg",
        )

    risultato.oggetti = [{c: s[c] for c in COLONNE_OGGETTI} for s in scarpe]
    scrivi_csv(out / "manifest_oggetti.csv", risultato.oggetti, COLONNE_OGGETTI)
    scrivi_csv(out / "manifest_foto.csv", risultato.foto, COLONNE_FOTO)
    return risultato


def main() -> None:
    """Punto di ingresso da riga di comando."""
    parser = argparse.ArgumentParser(description="Importa le foto del dataset da Drive.")
    parser.add_argument("--raw", type=Path, default=Path("data/raw"), help="Drive scaricato")
    parser.add_argument("--out", type=Path, default=Path("data"), help="cartella del dataset")
    parser.add_argument("--scarpe", type=Path, required=True, help="foglio scarpe in CSV")
    parser.add_argument("--rotazioni", type=Path, default=Path("eval/rotazioni.csv"))
    parser.add_argument("--categoria", default="sneaker")
    args = parser.parse_args()
    sys.stdout.reconfigure(encoding="utf-8")  # accenti corretti anche nella console di Windows

    risultato = importa(args.raw, args.out, args.scarpe, args.rotazioni, args.categoria)
    cartelle = {(f["obj_id"], f["sessione"]) for f in risultato.foto}
    print(f"Importate {len(risultato.foto)} foto da {len(cartelle)} cartelle.")
    print(f"Anteprime in {args.out / 'anteprime'}: controllale a occhio.")
    if risultato.anomalie:
        print(f"\n{len(risultato.anomalie)} anomalie:")
        for anomalia in risultato.anomalie:
            print(f"  - {anomalia}")


if __name__ == "__main__":
    main()
