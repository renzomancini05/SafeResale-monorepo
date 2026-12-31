"""Grafici dei punteggi: ROC e istogrammi per angolazione, SIFT contro SuperPoint (ACR-04).

Legge i CSV di eval/score_pairs.py e confronta le coppie "stessa scarpa" con le coppie
"gemella", il caso più difficile.

Uso (da ai-verifier/):
    python -m eval.plot_scores eval/out/punteggi_sift_coppie_roc.csv \
        eval/out/punteggi_superpoint_coppie_roc.csv
"""

import argparse
import sys
from collections import defaultdict
from pathlib import Path

import numpy as np
from matplotlib.figure import Figure  # disegna direttamente su file, senza aprire finestre

from eval.common import leggi_csv, scrivi_csv

COLORI = {"stessa": "#2A6FDB", "gemella": "#D1457A", "altro_modello": "#9AA1AC"}


def carica(path: Path) -> dict[str, dict[str, np.ndarray]]:
    """Punteggi raggruppati per angolazione e tipo di coppia."""
    gruppi = defaultdict(lambda: defaultdict(list))
    for r in leggi_csv(path):
        gruppi[r["angolazione"]][r["tipo"]].append(int(r["punteggio"]))
    return {a: {t: np.array(v) for t, v in tipi.items()} for a, tipi in gruppi.items()}


def nome_metodo(path: Path) -> str:
    """Il metodo dal nome del file, ad esempio punteggi_sift_coppie_roc.csv -> sift."""
    return path.stem.removeprefix("punteggi_").split("_coppie")[0]


def auc(stesse: np.ndarray, gemelle: np.ndarray) -> float:
    """Probabilità che una coppia "stessa" prenda più punti di una "gemella" (pari = metà)."""
    maggiori = (stesse[:, None] > gemelle[None, :]).mean()
    pari = (stesse[:, None] == gemelle[None, :]).mean()
    return float(maggiori + pari / 2)


def curva_roc(stesse: np.ndarray, gemelle: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Per ogni soglia possibile: gemelle accettate per errore e stesse accettate."""
    soglie = np.unique(np.concatenate([stesse, gemelle]))[::-1]
    falsi = [0.0] + [(gemelle >= s).mean() for s in soglie]
    veri = [0.0] + [(stesse >= s).mean() for s in soglie]
    return np.array(falsi), np.array(veri)


def tabella_auc(metodi: dict[str, dict]) -> list[dict]:
    """Una riga per angolazione con l'AUC di ogni metodo."""
    righe = []
    for angolazione in sorted(next(iter(metodi.values()))):
        riga = {"angolazione": angolazione}
        for metodo, gruppi in metodi.items():
            tipi = gruppi[angolazione]
            riga[metodo] = round(auc(tipi["stessa"], tipi["gemella"]), 3)
        righe.append(riga)
    return righe


def disegna_roc(metodi: dict[str, dict], out: Path) -> None:
    """Una curva ROC per angolazione, con tutti i metodi sullo stesso grafico."""
    angolazioni = sorted(next(iter(metodi.values())))
    fig = Figure(figsize=(4 * len(angolazioni), 4.2), layout="tight")
    assi = fig.subplots(1, len(angolazioni))
    for asse, angolazione in zip(np.atleast_1d(assi), angolazioni, strict=True):
        for metodo, gruppi in metodi.items():
            stesse, gemelle = gruppi[angolazione]["stessa"], gruppi[angolazione]["gemella"]
            falsi, veri = curva_roc(stesse, gemelle)
            asse.plot(falsi, veri, label=f"{metodo} (AUC {auc(stesse, gemelle):.2f})")
        asse.plot([0, 1], [0, 1], ":", color="grey")  # caso: tirare a indovinare
        asse.set(title=angolazione, xlabel="gemelle accettate", ylabel="stessa scarpa accettata")
        asse.legend(loc="lower right")
    fig.savefig(out, dpi=120)


def disegna_istogrammi(metodo: str, gruppi: dict, out: Path) -> None:
    """Distribuzione degli inlier per tipo di coppia, un riquadro per angolazione."""
    angolazioni = sorted(gruppi)
    fig = Figure(figsize=(4 * len(angolazioni), 3.6), layout="tight")
    assi = fig.subplots(1, len(angolazioni))
    for asse, angolazione in zip(np.atleast_1d(assi), angolazioni, strict=True):
        massimo = max(v.max() for v in gruppi[angolazione].values())
        classi = np.geomspace(1, massimo + 2, 30) - 1  # scala logaritmica: da 0 a centinaia
        for tipo, valori in sorted(gruppi[angolazione].items()):
            asse.hist(valori, bins=classi, alpha=0.6, label=tipo, color=COLORI.get(tipo))
        asse.set(title=f"{metodo} · {angolazione}", xlabel="inlier", xscale="symlog")
        asse.legend()
    fig.savefig(out, dpi=120)


def main() -> None:
    """Disegna ROC e istogrammi e salva le AUC."""
    sys.stdout.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser(description="ROC e istogrammi dei punteggi")
    parser.add_argument("punteggi", type=Path, nargs="+", help="CSV di score_pairs")
    parser.add_argument("--out", type=Path, default=Path("eval/out"))
    args = parser.parse_args()

    metodi = {nome_metodo(p): carica(p) for p in args.punteggi}
    args.out.mkdir(parents=True, exist_ok=True)
    disegna_roc(metodi, args.out / "roc_per_angolazione.png")
    for metodo, gruppi in metodi.items():
        disegna_istogrammi(metodo, gruppi, args.out / f"istogrammi_{metodo}.png")

    righe = tabella_auc(metodi)
    scrivi_csv(args.out / "auc_per_angolazione.csv", righe, ["angolazione", *metodi])
    print("AUC stessa scarpa contro gemella")
    for r in righe:
        print(f"{r['angolazione']:>18}" + "".join(f"   {m} {r[m]:.3f}" for m in metodi))
    print(f"\nGrafici salvati in {args.out}")


if __name__ == "__main__":
    main()
