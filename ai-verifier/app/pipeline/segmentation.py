"""Rimozione dello sfondo con rembg (stadio 2 della pipeline).

La maschera dice quali pixel sono scarpa. I punti chiave che cadono sullo sfondo vengono
scartati prima del confronto, così l'ambiente (per esempio un centrino) non conta nel punteggio.
"""

from functools import cache

import cv2
import numpy as np
from rembg import new_session, remove

from app.pipeline.quality import riduci

MODELLO = "u2net"  # più preciso di u2netp, circa 0,7 s a foto su CPU


@cache
def sessione():
    """Carica il modello una volta sola (al primo uso scarica i pesi)."""
    return new_session(MODELLO)


def leggi_colore(dati: bytes) -> np.ndarray:
    """Decodifica una foto a colori: rembg ha bisogno dei colori per trovare la scarpa."""
    colore = cv2.imdecode(np.frombuffer(dati, np.uint8), cv2.IMREAD_COLOR)
    if colore is None:
        raise ValueError("il file non è un'immagine leggibile")
    return colore


def maschera(colore: np.ndarray) -> np.ndarray:
    """Maschera della scarpa sulla foto ridotta a 1024 px: True dove c'è la scarpa."""
    rgb = cv2.cvtColor(riduci(colore), cv2.COLOR_BGR2RGB)
    alfa = np.asarray(remove(rgb, session=sessione(), only_mask=True))
    return alfa > 127
