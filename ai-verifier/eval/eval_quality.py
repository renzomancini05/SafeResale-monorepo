"""Taratura del controllo di qualità sulle foto di prova (RS-5.3).

Misura le foto di qualita/{buona,mossa,scura,bruciata}/ e confronta il difetto trovato
con la cartella in cui stanno. Le soglie si leggono dal file .env.

Uso (da ai-verifier/):
    python -m eval.eval_quality --cartella data/raw/SafeResale_Dataset/Supan/qualita
"""

import argparse
import statistics
import sys
from collections import Counter
from pathlib import Path

from app.pipeline.quality import leggi_grigio, misura, problema, soglie_configurate
from eval.common import scrivi_csv

CATEGORIE = ["buona", "mossa", "scura", "bruciata"]
MISURE = ["nitidezza", "luminosita", "bruciati", "neri"]
COLONNE = ["file", "vera", "prevista", *MISURE]
ESTENSIONI = {".jpg", ".jpeg", ".png"}


def valuta_cartella(cartella: Path) -> list[dict]:
    """Misura ogni foto e annota la categoria vera (la cartella) e quella prevista."""
    soglie = soglie_configurate()
    righe = []
    for vera in CATEGORIE:
        for foto in sorted((cartella / vera).glob("*")):
            if foto.suffix.lower() not in ESTENSIONI:
                continue
            misure = misura(leggi_grigio(foto.read_bytes()))
            righe.append(
                {
                    "file": f"{vera}/{foto.name}",
                    "vera": vera,
                    "prevista": problema(misure, soglie) or "buona",
                    "nitidezza": round(misure.nitidezza, 1),
                    "luminosita": round(misure.luminosita, 1),
                    "bruciati": round(misure.bruciati, 3),
                    "neri": round(misure.neri, 3),
                }
            )
    return righe


def _percentuale(esiti: list[bool]) -> float:
    return 100 * sum(esiti) / len(esiti) if esiti else 0.0


def riassunto(righe: list[dict]) -> dict[str, float]:
    """Le percentuali che dicono se le soglie funzionano."""
    cattive = [r for r in righe if r["vera"] != "buona"]
    buone = [r for r in righe if r["vera"] == "buona"]
    return {
        "cattive_motivo_giusto": _percentuale([r["prevista"] == r["vera"] for r in cattive]),
        "cattive_rifiutate": _percentuale([r["prevista"] != "buona" for r in cattive]),
        "buone_accettate": _percentuale([r["prevista"] == "buona" for r in buone]),
    }


def stampa(righe: list[dict]) -> None:
    """Stampa la matrice di confusione, le misure per cartella e le percentuali."""
    conteggi = Counter((r["vera"], r["prevista"]) for r in righe)
    print("Matrice di confusione (righe = cartella, colonne = difetto trovato)")
    print(" " * 10 + "".join(f"{c:>10}" for c in CATEGORIE))
    for vera in CATEGORIE:
        print(f"{vera:>10}" + "".join(f"{conteggi[vera, p]:>10}" for p in CATEGORIE))

    print("\nMisure per cartella: mediana (minimo-massimo)")
    for vera in CATEGORIE:
        gruppo = [r for r in righe if r["vera"] == vera]
        if not gruppo:
            continue
        parti = []
        for nome in MISURE:
            valori = [r[nome] for r in gruppo]
            parti.append(f"{nome} {statistics.median(valori):g} ({min(valori):g}-{max(valori):g})")
        print(f"{vera:>10}: " + ", ".join(parti))

    esito = riassunto(righe)
    print(f"\nCattive rifiutate con il motivo giusto: {esito['cattive_motivo_giusto']:.0f}%")
    print(f"Cattive rifiutate per qualsiasi motivo: {esito['cattive_rifiutate']:.0f}%")
    print(f"Buone accettate:                        {esito['buone_accettate']:.0f}%")
    print("Obiettivo: almeno il 90% di cattive rifiutate con il motivo giusto")


def main() -> None:
    """Misura il controllo di qualità sulle foto buone e su quelle sbagliate apposta."""
    sys.stdout.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser(description="Taratura del controllo di qualità")
    parser.add_argument(
        "--cartella", type=Path, default=Path("data/raw/SafeResale_Dataset/Supan/qualita")
    )
    parser.add_argument("--out", type=Path, default=Path("eval/out/qualita_misure.csv"))
    args = parser.parse_args()

    righe = valuta_cartella(args.cartella)
    if not righe:
        sys.exit(f"Nessuna foto trovata nelle sottocartelle di {args.cartella}")
    scrivi_csv(args.out, righe, COLONNE)
    stampa(righe)
    print(f"\nMisure di ogni foto salvate in {args.out}")


if __name__ == "__main__":
    main()
