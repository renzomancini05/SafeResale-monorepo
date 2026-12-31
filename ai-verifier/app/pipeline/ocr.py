"""Lettura del codice sull'etichetta con RapidOCR (modelli di PaddleOCR su onnxruntime).

Il codice stampato sull'etichetta (es. CW2288-111) è diverso tra due gemelle: leggerlo
risolve il caso in cui il confronto delle immagini non basta.
"""

import logging
import re
from functools import cache

import numpy as np
from rapidocr import RapidOCR

from app.pipeline.quality import riduci


@cache
def lettore() -> RapidOCR:
    """Carica i modelli una volta sola (al primo uso scarica i pesi)."""
    motore = RapidOCR()
    logging.getLogger("RapidOCR").setLevel(logging.WARNING)  # niente messaggi a ogni foto
    return motore


def normalizza(testo: str) -> str:
    """Solo lettere maiuscole e cifre; O e I diventano 0 e 1, che l'OCR confonde spesso."""
    testo = testo.upper().replace("O", "0").replace("I", "1")
    return re.sub(r"[^A-Z0-9]", "", testo)


def leggi(colore: np.ndarray) -> list[str]:
    """Le righe di testo trovate sulla foto ridotta a 1024 px."""
    risultato = lettore()(riduci(colore))
    return list(risultato.txts or [])


def contiene_codice(righe: list[str], codice: str) -> bool:
    """True se il codice atteso compare nel testo letto (spazi e trattini non contano)."""
    return normalizza(codice) in normalizza(" ".join(righe))


def codice_letto(righe: list[str], atteso: str) -> str | None:
    """Il codice trovato sull'etichetta: quello atteso, uno diverso, oppure None se non si legge.

    Un codice è "diverso" solo se ha la stessa forma di quello atteso (es. 6 caratteri, trattino,
    3 cifre) e almeno 2 caratteri cambiati: un errore di lettura non deve accusare nessuno.
    """
    if contiene_codice(righe, atteso):
        return atteso
    gruppi = re.findall(r"[A-Z0-9]+", atteso.upper())
    if len(gruppi) < 2:  # senza separatori la forma non basta a riconoscere un codice
        return None
    corpo = r"[\s\-./]+".join(f"([A-Z0-9]{{{len(g)}}})" for g in gruppi)
    forma = re.compile(rf"(?<![A-Z0-9]){corpo}(?![A-Z0-9])")
    for riga in righe:
        for trovato in forma.finditer(riga.upper()):
            parti = zip(gruppi, trovato.groups(), strict=True)
            if any(g.isdigit() and not re.search(r"\d", p) for g, p in parti):
                continue  # sono parole, non un codice
            coppie = zip(normalizza(trovato[0]), normalizza(atteso), strict=True)
            if sum(x != y for x, y in coppie) >= 2:
                return trovato[0]
    return None
