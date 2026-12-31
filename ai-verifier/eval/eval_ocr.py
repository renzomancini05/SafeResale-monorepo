"""Misura quante volte l'OCR legge il codice giusto sull'etichetta (ACR-03).

Per ogni foto dell'angolazione etichetta_seriale confronta il testo letto con il
codice_etichetta del manifest. Una verifica riesce se almeno uno dei suoi scatti è letto.

Uso (da ai-verifier/):
    python -m eval.eval_ocr --data data
"""

import argparse
import sys
from collections import defaultdict
from pathlib import Path

from app.pipeline.ocr import contiene_codice, leggi
from app.pipeline.segmentation import leggi_colore
from eval.common import leggi_csv, scrivi_csv

COLONNE = ["file", "obj_id", "sessione", "codice", "letto", "testo"]


def valuta(data: Path) -> list[dict]:
    """Legge ogni foto dell'etichetta e annota se il codice atteso è stato trovato."""
    codici = {r["obj_id"]: r["codice_etichetta"] for r in leggi_csv(data / "manifest_oggetti.csv")}
    righe = []
    for foto in leggi_csv(data / "manifest_foto.csv"):
        if foto["angolazione"] != "etichetta_seriale":
            continue
        testo = leggi(leggi_colore((data / foto["file"]).read_bytes()))
        codice = codici[foto["obj_id"]]
        righe.append(
            {
                "file": foto["file"],
                "obj_id": foto["obj_id"],
                "sessione": foto["sessione"],
                "codice": codice,
                "letto": contiene_codice(testo, codice),
                "testo": " | ".join(testo),
            }
        )
    return righe


def riassunto(righe: list[dict]) -> dict:
    """Percentuale di foto lette e di sessioni con almeno uno scatto letto."""
    sessioni = defaultdict(bool)
    for r in righe:
        sessioni[r["obj_id"], r["sessione"]] |= r["letto"]
    return {
        "foto_lette": round(100 * sum(r["letto"] for r in righe) / len(righe), 1),
        "sessioni_lette": round(100 * sum(sessioni.values()) / len(sessioni), 1),
    }


def main() -> None:
    """Misura quante volte si legge il codice dell'etichetta."""
    sys.stdout.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser(description="Accuratezza dell'OCR sul codice dell'etichetta")
    parser.add_argument("--data", type=Path, default=Path("data"), help="cartella del dataset")
    parser.add_argument("--out", type=Path, default=Path("eval/out"))
    args = parser.parse_args()

    righe = valuta(args.data)
    scrivi_csv(args.out / "ocr_letture.csv", righe, COLONNE)
    numeri = riassunto(righe)
    print(f"Foto con il codice letto: {numeri['foto_lette']}% di {len(righe)}")
    print(f"Sessioni con almeno uno scatto letto: {numeri['sessioni_lette']}%")
    for r in righe:
        if not r["letto"]:
            print(f"  non letto: {r['file']} -> {r['testo'][:80]}")


if __name__ == "__main__":
    main()
