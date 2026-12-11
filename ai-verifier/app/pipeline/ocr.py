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
