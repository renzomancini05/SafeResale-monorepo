"""Prova la mappa delle differenze su un campione di coppie (stessa scarpa e gemella).

Per ogni angolazione prende alcune coppie a caso (sempre le stesse, seme fisso), allinea le
foto con SuperPoint + LightGlue e misura la differenza media; salva le heatmap di esempio.
La heatmap spiega il verdetto, non lo decide: l'AUC qui serve solo a vedere se è sensata.

Uso (da ai-verifier/):
    python -m eval.eval_heatmap --coppie data/coppie/coppie_roc.csv --per-tipo 10
"""

import argparse
import random
import statistics
import sys
from collections import defaultdict
from pathlib import Path

import cv2
import numpy as np

from app.angles import get_category
from app.pipeline import matcher
from app.pipeline.alignment import allinea, disegna, mappa_differenze, media, omografia
from app.pipeline.quality import leggi_grigio, riduci
from app.pipeline.segmentation import leggi_colore, maschera
from eval.common import leggi_csv, scrivi_csv
from eval.plot_scores import auc

TIPI = ("stessa", "gemella")


def campione(righe: list[dict], per_tipo: int, seme: int = 0) -> list[dict]:
    """Le prime `per_tipo` coppie di ogni angolazione e tipo, mescolate con un seme fisso."""
    righe = [r for r in righe if r["tipo"] in TIPI]
    random.Random(seme).shuffle(righe)
    contati = defaultdict(int)
    scelte = []
    for r in righe:
        if contati[r["angolazione"], r["tipo"]] < per_tipo:
            contati[r["angolazione"], r["tipo"]] += 1
            scelte.append(r)
    return scelte


def calcola(righe: list[dict], data: Path, esempi: Path | None = None) -> list[dict]:
    """Aggiunge a ogni coppia la differenza media; salva una heatmap per angolazione e tipo."""
    ruoli = {a.id: a.ruolo for a in get_category("sneaker").angolazioni}
    foto = {}  # ogni foto si analizza una volta sola: colore, maschera, punti chiave

    def analizza(file: str, angolazione: str):
        if file not in foto:
            dati = (data / file).read_bytes()
            colore = leggi_colore(dati)
            area = None if ruoli[angolazione] == "seriale" else maschera(colore)
            foto[file] = colore, area, matcher.estrai(leggi_grigio(dati), area)
        return foto[file]

    salvate = set()
    risultato = []
    for riga in righe:
        colore_a, _, punti_a = analizza(riga["foto_a"], riga["angolazione"])
        colore_b, area_b, punti_b = analizza(riga["foto_b"], riga["angolazione"])
        matrice = omografia(punti_a, punti_b, matcher.corrispondenze(punti_a, punti_b))
        if matrice is None:  # troppo pochi punti per allineare
            continue
        mappa, valida = mappa_differenze(colore_a, colore_b, matrice, area_b)
        risultato.append({**riga, "differenza": round(media(mappa, valida), 4)})
        chiave = riga["angolazione"], riga["tipo"]
        if esempi and chiave not in salvate:  # riferimento | foto allineata | heatmap
            salvate.add(chiave)
            rif = riduci(colore_b)
            allineata = allinea(colore_a, matrice, rif.shape)
            striscia = np.hstack([rif, allineata, disegna(colore_b, mappa, valida)])
            esempi.mkdir(parents=True, exist_ok=True)
            cv2.imwrite(str(esempi / f"{chiave[0]}_{chiave[1]}.jpg"), striscia)
    return risultato


def main() -> None:
    """Confronta la mappa delle differenze tra stessa scarpa e gemella."""
    sys.stdout.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser(description="Prova della mappa delle differenze")
    parser.add_argument("--coppie", type=Path, required=True, help="CSV di build_pairs")
    parser.add_argument("--per-tipo", type=int, default=10, help="coppie per angolazione e tipo")
    parser.add_argument("--data", type=Path, default=Path("data"), help="cartella del dataset")
    parser.add_argument("--out", type=Path, default=Path("eval/out"))
    args = parser.parse_args()

    righe = campione(leggi_csv(args.coppie), args.per_tipo)
    risultato = calcola(righe, args.data, args.out / "heatmap")
    scrivi_csv(args.out / "differenze_heatmap.csv", risultato, [*righe[0].keys(), "differenza"])

    gruppi = defaultdict(list)
    for r in risultato:
        gruppi[r["angolazione"], r["tipo"]].append(r["differenza"])
    print(f"\n{'':>18}  mediana stessa  mediana gemella   AUC")
    for angolazione in sorted({a for a, _ in gruppi}):
        stesse, gemelle = gruppi[angolazione, "stessa"], gruppi[angolazione, "gemella"]
        valore = auc(np.array(gemelle), np.array(stesse))  # la gemella deve differire di più
        print(
            f"{angolazione:>18}  {statistics.median(stesse):>14.3f}"
            f"  {statistics.median(gemelle):>15.3f}  {valore:>5.2f}"
        )
    print(f"\nHeatmap di esempio in {args.out / 'heatmap'}")


if __name__ == "__main__":
    main()
