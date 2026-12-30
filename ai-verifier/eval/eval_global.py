"""Valuta il controllo globale con DINOv2 sulle coppie di foto.

Per ogni coppia calcola la somiglianza tra le impronte DINOv2 (sfondo tolto con rembg,
tranne sull'etichetta). Misura per angolazione due AUC:
- stesso modello (stessa scarpa o gemella) contro modello diverso: lo scopo di DINOv2;
- stessa scarpa contro gemella: solo per confronto, non è il suo compito.

Uso (da ai-verifier/):
    python -m eval.eval_global --coppie data/coppie/coppie_roc.csv
"""

import argparse
import sys
from collections import defaultdict
from pathlib import Path

import numpy as np

from app.angles import get_category
from app.pipeline.global_check import impronta, somiglianza
from app.pipeline.segmentation import leggi_colore, maschera
from eval.common import leggi_csv, scrivi_csv
from eval.plot_scores import auc
from eval.score_pairs import foto_della_coppia


def calcola(righe: list[dict], data: Path) -> list[dict]:
    """Aggiunge a ogni coppia la somiglianza tra le impronte delle due foto."""
    ruoli = {a.id: a.ruolo for a in get_category("sneaker").angolazioni}
    impronte = {}  # ogni foto si analizza una volta sola

    def impronta_di(file: str, angolazione: str) -> np.ndarray:
        if file not in impronte:
            colore = leggi_colore((data / file).read_bytes())
            area = None if ruoli[angolazione] == "seriale" else maschera(colore)
            impronte[file] = impronta(colore, area)
        return impronte[file]

    risultato = []
    for n, riga in enumerate(righe, start=1):
        a, b = (impronta_di(f, riga["angolazione"]) for f in foto_della_coppia(riga))
        risultato.append({**riga, "somiglianza": round(somiglianza(a, b), 4)})
        if n % 500 == 0:
            print(f"  {n}/{len(righe)} coppie")
    return risultato


def tabella_auc(righe: list[dict]) -> list[dict]:
    """Per ogni angolazione: AUC stesso modello contro modello diverso e stessa contro gemella."""
    gruppi = defaultdict(lambda: defaultdict(list))
    for r in righe:
        gruppi[r["angolazione"]][r["tipo"]].append(float(r["somiglianza"]))
    tabella = []
    for angolazione, tipi in sorted(gruppi.items()):
        stesse, gemelle, altri = (np.array(tipi[t]) for t in ("stessa", "gemella", "altro_modello"))
        tabella.append(
            {
                "angolazione": angolazione,
                "auc_modello": round(auc(np.concatenate([stesse, gemelle]), altri), 3),
                "auc_gemella": round(auc(stesse, gemelle), 3),
            }
        )
    return tabella


def main() -> None:
    """Calcola le somiglianze di DINOv2 e le AUC per angolazione."""
    sys.stdout.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser(description="Controllo globale con DINOv2 sulle coppie")
    parser.add_argument("--coppie", type=Path, required=True, help="CSV di build_pairs")
    parser.add_argument("--data", type=Path, default=Path("data"), help="cartella del dataset")
    parser.add_argument("--out", type=Path, default=Path("eval/out"))
    args = parser.parse_args()

    righe = leggi_csv(args.coppie)
    risultato = calcola(righe, args.data)
    scrivi_csv(
        args.out / f"somiglianze_dinov2_{args.coppie.stem}.csv",
        risultato,
        [*righe[0].keys(), "somiglianza"],
    )
    tabella = tabella_auc(risultato)
    scrivi_csv(args.out / "auc_dinov2.csv", tabella, ["angolazione", "auc_modello", "auc_gemella"])
    print(f"\n{'':>18}  stesso modello vs altro   stessa vs gemella")
    for r in tabella:
        print(f"{r['angolazione']:>18}  {r['auc_modello']:>22.3f}   {r['auc_gemella']:>17.3f}")


if __name__ == "__main__":
    main()
