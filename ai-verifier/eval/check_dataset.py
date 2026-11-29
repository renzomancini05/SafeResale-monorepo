"""Controlla che il dataset importato da ingest.py sia completo e utilizzabile.

Controlli:
- foglio scarpe: gemelle esistenti, reciproche e dello stesso lato; codice etichetta presente;
- completezza: ogni scarpa ha tutte le angolazioni in ogni sessione già scattata;
- risoluzione: lato lungo di ogni foto >= 2000 px;
- orientamento: la stessa angolazione di una scarpa non deve essere orizzontale in una
  sessione e verticale in un'altra (il confronto tra foto tollera poco le rotazioni);
- GPS: avvisa se gli originali su Drive contengono la posizione (le copie ne sono prive).

Gli ERRORI vanno corretti prima della valutazione; gli AVVISI indicano cose da fare
(per esempio sessioni non ancora scattate). Esce con codice 1 se ci sono errori.

Uso (da ai-verifier/):
    python -m eval.check_dataset --data data --raw data/raw
"""

import argparse
import sys
from collections import defaultdict
from dataclasses import dataclass, field
from pathlib import Path

from PIL import ExifTags, Image

from app.angles import angle_ids
from eval.common import SESSIONI, leggi_csv, scatti_per_angolazione
from eval.ingest import radice_dataset

MIN_LATO = 2000


@dataclass
class Report:
    """Esito dei controlli."""

    errori: list[str] = field(default_factory=list)
    avvisi: list[str] = field(default_factory=list)
    # obj_id -> sessione -> "ok" | "manca" | "incompleta"
    stato: dict[str, dict[str, str]] = field(default_factory=dict)


def controlla_foglio(oggetti: list[dict[str, str]], report: Report) -> None:
    """Controlla gemelle e codici etichetta del foglio delle scarpe."""
    per_nome = {o["scarpa"]: o for o in oggetti}
    for o in oggetti:
        nome = f"{o['obj_id']} {o['scarpa']}"
        if not o["codice_etichetta"]:
            report.avvisi.append(f"{nome}: codice etichetta mancante (serve per misurare l'OCR)")
        gemella = o["gemella_di"]
        if not gemella:
            continue
        if gemella not in per_nome:
            report.errori.append(f"{nome}: la gemella '{gemella}' non è nel foglio")
            continue
        if per_nome[gemella]["gemella_di"] != o["scarpa"]:
            report.avvisi.append(f"{nome}: '{gemella}' non indica questa scarpa come gemella")
        if o["lato"] and per_nome[gemella]["lato"] and o["lato"] != per_nome[gemella]["lato"]:
            report.errori.append(f"{nome}: gemella '{gemella}' di lato diverso (sx con dx)")


def controlla_completezza(
    oggetti: list[dict[str, str]],
    foto: list[dict[str, str]],
    angolazioni: list[str],
    report: Report,
) -> None:
    """Per ogni scarpa e sessione: completa, mancante (da scattare) o incompleta (errore)."""
    presenti: dict[tuple[str, str], set[tuple[str, int]]] = defaultdict(set)
    for f in foto:
        presenti[(f["obj_id"], f["sessione"])].add((f["angolazione"], int(f["scatto"])))

    for o in oggetti:
        report.stato[o["obj_id"]] = {}
        for sessione in SESSIONI:
            attese = {
                (a, s) for a in angolazioni for s in range(1, scatti_per_angolazione(sessione) + 1)
            }
            trovate = presenti.get((o["obj_id"], sessione), set())
            if not trovate:
                report.stato[o["obj_id"]][sessione] = "manca"
            elif trovate == attese:
                report.stato[o["obj_id"]][sessione] = "ok"
            else:
                report.stato[o["obj_id"]][sessione] = "incompleta"
                mancanti = sorted(f"{a}#{s}" for a, s in attese - trovate)
                report.errori.append(
                    f"{o['obj_id']} {o['scarpa']} {sessione}: mancano {', '.join(mancanti)}"
                )


def controlla_immagini(
    data: Path, foto: list[dict[str, str]], report: Report, min_lato: int = MIN_LATO
) -> None:
    """Controlla esistenza, risoluzione e orientamento coerente delle copie importate."""
    orientamenti: dict[tuple[str, str], set[str]] = defaultdict(set)
    for f in foto:
        path = data / f["file"]
        if not path.exists():
            report.errori.append(f"{f['file']}: file mancante (rilancia ingest.py)")
            continue
        with Image.open(path) as img:
            larghezza, altezza = img.size
        if max(larghezza, altezza) < min_lato:
            report.errori.append(
                f"{f['file']}: risoluzione {larghezza}x{altezza}, serve almeno {min_lato} px"
            )
        if larghezza != altezza:
            verso = "orizzontale" if larghezza > altezza else "verticale"
            orientamenti[(f["obj_id"], f["angolazione"])].add(verso)

    for (obj_id, angolazione), versi in sorted(orientamenti.items()):
        if len(versi) > 1:
            report.avvisi.append(
                f"{obj_id} {angolazione}: foto sia orizzontali sia verticali tra le sessioni "
                f"(aggiungi la rotazione in eval/rotazioni.csv)"
            )


def controlla_gps(raw: Path, foto: list[dict[str, str]], report: Report) -> None:
    """Avvisa se gli originali contengono coordinate GPS (le copie in data/ non le hanno)."""
    radice = radice_dataset(raw)
    con_gps = []
    for f in foto:
        originale = radice / f["originale"]
        if not originale.exists():
            continue
        with Image.open(originale) as img:
            if img.getexif().get_ifd(ExifTags.IFD.GPSInfo):
                con_gps.append(f["originale"])
    if con_gps:
        report.avvisi.append(
            f"{len(con_gps)} originali con posizione GPS (es. {con_gps[0]}): "
            "disattivate la localizzazione della fotocamera"
        )


def controlla(
    data: Path, raw: Path | None = None, categoria: str = "sneaker", min_lato: int = MIN_LATO
) -> Report:
    """Esegue tutti i controlli sul dataset in `data` (prodotto da ingest.py)."""
    report = Report()
    manifest_oggetti, manifest_foto = data / "manifest_oggetti.csv", data / "manifest_foto.csv"
    if not manifest_oggetti.exists() or not manifest_foto.exists():
        report.errori.append(f"Manifest non trovati in {data}: lancia prima eval.ingest")
        return report

    oggetti, foto = leggi_csv(manifest_oggetti), leggi_csv(manifest_foto)
    controlla_foglio(oggetti, report)
    controlla_completezza(oggetti, foto, angle_ids(categoria), report)
    controlla_immagini(data, foto, report, min_lato)
    if raw is not None and raw.exists():
        controlla_gps(raw, foto, report)

    for obj_id, sessioni in report.stato.items():
        mancanti = [s for s, stato in sessioni.items() if stato == "manca"]
        if mancanti:
            report.avvisi.append(f"{obj_id}: sessioni da scattare {', '.join(mancanti)}")
    return report


def stampa(report: Report, oggetti: dict[str, str]) -> None:
    """Stampa una tabella di avanzamento, gli errori e gli avvisi."""
    simboli = {"ok": "OK", "manca": "--", "incompleta": "!!"}
    print(f"{'oggetto':<28}" + "".join(f"{s:>5}" for s in SESSIONI))
    for obj_id, sessioni in report.stato.items():
        nome = f"{obj_id} {oggetti.get(obj_id, '')}"
        print(f"{nome:<28}" + "".join(f"{simboli[sessioni[s]]:>5}" for s in SESSIONI))
    print("\nOK = completa   -- = da scattare   !! = incompleta")

    print(f"\nERRORI ({len(report.errori)})")
    for errore in report.errori:
        print(f"  - {errore}")
    print(f"\nAVVISI ({len(report.avvisi)})")
    for avviso in report.avvisi:
        print(f"  - {avviso}")


def main() -> None:
    """Punto di ingresso da riga di comando."""
    parser = argparse.ArgumentParser(description="Controlla il dataset importato.")
    parser.add_argument("--data", type=Path, default=Path("data"), help="cartella del dataset")
    parser.add_argument("--raw", type=Path, default=Path("data/raw"), help="Drive scaricato")
    parser.add_argument("--categoria", default="sneaker")
    parser.add_argument("--min-lato", type=int, default=MIN_LATO)
    args = parser.parse_args()
    sys.stdout.reconfigure(encoding="utf-8")  # accenti corretti anche nella console di Windows

    report = controlla(args.data, args.raw, args.categoria, args.min_lato)
    nomi = {}
    if (args.data / "manifest_oggetti.csv").exists():
        nomi = {o["obj_id"]: o["scarpa"] for o in leggi_csv(args.data / "manifest_oggetti.csv")}
    stampa(report, nomi)
    sys.exit(1 if report.errori else 0)


if __name__ == "__main__":
    main()
