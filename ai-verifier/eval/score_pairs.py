"""Calcola il punteggio di ogni coppia di foto (SIFT o SuperPoint) e lo salva in CSV.

Legge un file di coppie creato da eval/build_pairs.py e aggiunge le colonne
`corrispondenze` e `punteggio` (numero di inlier).

Uso (da ai-verifier/):
    python -m eval.score_pairs --coppie data/coppie/coppie_taratura.csv --metodo superpoint
    python -m eval.score_pairs --coppie data/coppie/coppie_roc.csv --senza-sfondo
"""

import argparse
import importlib
import statistics
import sys
import time
from collections import defaultdict
from pathlib import Path

from app.angles import get_category
from app.pipeline.baseline_sift import inlier
from app.pipeline.quality import leggi_grigio
from app.pipeline.segmentation import leggi_colore, maschera
from eval.common import leggi_csv, scrivi_csv

# il modulo si importa solo se serve: SuperPoint carica PyTorch, che è lento
METODI = {"sift": "app.pipeline.baseline_sift", "superpoint": "app.pipeline.matcher"}


def foto_della_coppia(riga: dict) -> tuple[str, str]:
    """Le due foto di una riga, sia per le coppie ROC sia per le verifiche."""
    if "foto_a" in riga:
        return riga["foto_a"], riga["foto_b"]
    return riga["foto_query"], riga["foto_rif"]


def calcola(
    righe: list[dict], data: Path, metodo: str = "sift", senza_sfondo: bool = False
) -> list[dict]:
    """Aggiunge a ogni coppia il numero di corrispondenze e di inlier."""
    modulo = importlib.import_module(METODI[metodo])
    ruoli = {a.id: a.ruolo for a in get_category("sneaker").angolazioni}
    punti = {}  # ogni foto si analizza una volta sola

    def punti_di(file: str, angolazione: str):
        if file not in punti:
            foto = (data / file).read_bytes()
            # l'etichetta non si ritaglia: nei primi piani rembg tiene il dito, non l'etichetta
            ritaglia = senza_sfondo and ruoli[angolazione] != "seriale"
            area = maschera(leggi_colore(foto)) if ritaglia else None
            punti[file] = modulo.estrai(leggi_grigio(foto), area)
        return punti[file]

    risultato = []
    for n, riga in enumerate(righe, start=1):
        a, b = (punti_di(f, riga["angolazione"]) for f in foto_della_coppia(riga))
        coppie = modulo.corrispondenze(a, b)
        risultato.append({**riga, "corrispondenze": len(coppie), "punteggio": inlier(a, b, coppie)})
        if n % 500 == 0:
            print(f"  {n}/{len(righe)} coppie")
    return risultato


def stampa_mediane(righe: list[dict]) -> None:
    """Mediana del punteggio per angolazione e tipo di coppia."""
    gruppi = defaultdict(list)
    for r in righe:
        gruppi[r["angolazione"], r["tipo"]].append(r["punteggio"])
    tipi = sorted({tipo for _, tipo in gruppi})
    print(f"\nMediana degli inlier\n{'':>18}" + "".join(f"{t:>15}" for t in tipi))
    for angolazione in sorted({a for a, _ in gruppi}):
        valori = [statistics.median(gruppi.get((angolazione, t), [0])) for t in tipi]
        print(f"{angolazione:>18}" + "".join(f"{v:>15g}" for v in valori))


def main() -> None:
    """Calcola e salva il punteggio di ogni coppia di foto."""
    sys.stdout.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser(description="Punteggi delle coppie di foto")
    parser.add_argument("--coppie", type=Path, required=True, help="CSV di build_pairs")
    parser.add_argument("--metodo", choices=METODI, default="sift")
    parser.add_argument("--senza-sfondo", action="store_true", help="toglie lo sfondo con rembg")
    parser.add_argument("--data", type=Path, default=Path("data"), help="cartella del dataset")
    parser.add_argument("--out", type=Path, default=Path("eval/out"))
    args = parser.parse_args()

    righe = leggi_csv(args.coppie)
    inizio = time.perf_counter()
    risultato = calcola(righe, args.data, args.metodo, args.senza_sfondo)
    secondi = time.perf_counter() - inizio

    nome = args.metodo + ("_senza_sfondo" if args.senza_sfondo else "")
    out = args.out / f"punteggi_{nome}_{args.coppie.stem}.csv"
    scrivi_csv(out, risultato, [*righe[0].keys(), "corrispondenze", "punteggio"])
    stampa_mediane(risultato)
    print(f"\n{len(righe)} coppie in {secondi:.0f} s ({secondi / len(righe):.2f} s a coppia)")
    print(f"Punteggi salvati in {out}")


if __name__ == "__main__":
    main()
