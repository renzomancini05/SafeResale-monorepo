"""Genera le coppie di foto da confrontare per la valutazione (SRS §3.7.1).

- coppie_roc.csv: tutte le coppie di scatti della stessa angolazione, per le curve ROC
- coppie_taratura.csv: verifiche simulate con le foto di V1-V2 contro la R
- coppie_test.csv: verifiche simulate con le foto di V3-V4 contro la R

Uso (da ai-verifier/):
    python -m eval.build_pairs --data data
"""

import argparse
import sys
from collections import Counter
from itertools import combinations
from pathlib import Path

from eval.common import leggi_csv, scrivi_csv

TARATURA = ["V1", "V2"]
TEST = ["V3", "V4"]
COLONNE_ROC = ["angolazione", "tipo", "foto_a", "foto_b", "scarpa_a", "scarpa_b"]
COLONNE_VERIFICA = [
    "verifica",
    "tipo",
    "angolazione",
    "foto_query",
    "foto_rif",
    "scarpa_query",
    "scarpa_rif",
]


def tipo_coppia(a: dict, b: dict) -> str | None:
    """Che confronto è: stessa scarpa, gemella, altro modello, oppure None (da saltare)."""
    if a["obj_id"] == b["obj_id"]:
        return "stessa"
    if a["lato"] != b["lato"]:
        return None  # una sinistra e una destra non si confrontano
    if b["obj_id"] == a["gemella_obj_id"]:
        return "gemella"
    if a["modello"] != b["modello"]:
        return "altro_modello"
    return None


def coppie_roc(foto: list[dict], oggetti: dict[str, dict]) -> list[dict]:
    """Tutte le coppie di scatti della stessa angolazione, senza coppie della stessa sessione."""
    righe = []
    for a, b in combinations(foto, 2):
        if a["angolazione"] != b["angolazione"]:
            continue
        if a["obj_id"] == b["obj_id"] and a["sessione"] == b["sessione"]:
            continue  # due scatti consecutivi sono quasi identici: troppo facili
        tipo = tipo_coppia(oggetti[a["obj_id"]], oggetti[b["obj_id"]])
        if tipo:
            righe.append(
                {
                    "angolazione": a["angolazione"],
                    "tipo": tipo,
                    "foto_a": a["file"],
                    "foto_b": b["file"],
                    "scarpa_a": a["scarpa"],
                    "scarpa_b": b["scarpa"],
                }
            )
    return righe


def coppie_verifica(foto: list[dict], oggetti: dict[str, dict], sessioni: list[str]) -> list[dict]:
    """Verifiche simulate: gli scatti di una sessione V contro la R di ogni scarpa confrontabile.

    Una verifica = una scarpa fotografata (query), una sessione, uno scatto e la scarpa
    del certificato (rif). Ha una riga per ogni angolazione.
    """
    riferimento = {(f["obj_id"], f["angolazione"]): f for f in foto if f["sessione"] == "R"}
    righe = []
    for q in foto:
        if q["sessione"] not in sessioni:
            continue
        for obj_rif in oggetti:
            tipo = tipo_coppia(oggetti[q["obj_id"]], oggetti[obj_rif])
            rif = riferimento.get((obj_rif, q["angolazione"]))
            if tipo is None or rif is None:
                continue
            righe.append(
                {
                    "verifica": f"{q['obj_id']}_{q['sessione']}_{q['scatto']}_vs_{obj_rif}",
                    "tipo": tipo,
                    "angolazione": q["angolazione"],
                    "foto_query": q["file"],
                    "foto_rif": rif["file"],
                    "scarpa_query": q["scarpa"],
                    "scarpa_rif": rif["scarpa"],
                }
            )
    return sorted(righe, key=lambda r: (r["verifica"], r["angolazione"]))


def stampa_conteggi(nome: str, righe: list[dict]) -> None:
    """Quante coppie ci sono per ogni tipo."""
    conteggi = Counter(r["tipo"] for r in righe)
    dettaglio = ", ".join(f"{tipo} {n}" for tipo, n in sorted(conteggi.items()))
    print(f"{nome}: {len(righe)} coppie ({dettaglio})")


def main() -> None:
    """Genera i tre CSV delle coppie: ROC, taratura e test."""
    sys.stdout.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser(description="Genera le coppie di valutazione")
    parser.add_argument("--data", type=Path, default=Path("data"), help="cartella del dataset")
    args = parser.parse_args()

    foto = leggi_csv(args.data / "manifest_foto.csv")
    oggetti = {o["obj_id"]: o for o in leggi_csv(args.data / "manifest_oggetti.csv")}

    roc = coppie_roc(foto, oggetti)
    taratura = coppie_verifica(foto, oggetti, TARATURA)
    test = coppie_verifica(foto, oggetti, TEST)

    scrivi_csv(args.data / "coppie" / "coppie_roc.csv", roc, COLONNE_ROC)
    scrivi_csv(args.data / "coppie" / "coppie_taratura.csv", taratura, COLONNE_VERIFICA)
    scrivi_csv(args.data / "coppie" / "coppie_test.csv", test, COLONNE_VERIFICA)

    stampa_conteggi("ROC", roc)
    stampa_conteggi("Taratura (V1-V2)", taratura)
    stampa_conteggi("Test (V3-V4)", test)
    print(f"File salvati in {args.data / 'coppie'}")


if __name__ == "__main__":
    main()
