"""Confronto locale di base: SIFT + MAGSAC (RS-5.5).

Il punteggio di una coppia di foto è il numero di corrispondenze geometricamente coerenti
(inlier). Serve da termine di paragone per SuperPoint + LightGlue.
"""

from dataclasses import dataclass

import cv2
import numpy as np

from app.pipeline.quality import riduci

MAX_PUNTI = 4000  # punti chiave per foto: limite per i tempi su CPU
RAPPORTO_LOWE = 0.75  # una corrispondenza vale se è nettamente migliore della seconda
SOGLIA_PX = 4.0  # distanza massima (px) dal modello geometrico per contare come inlier
MIN_CORRISPONDENZE = 8

_sift = cv2.SIFT_create(nfeatures=MAX_PUNTI)
_matcher = cv2.BFMatcher(cv2.NORM_L2)


@dataclass
class Punti:
    """Punti chiave di una foto: posizioni (x, y) e descrittori."""

    posizioni: np.ndarray
    descrittori: np.ndarray | None


def estrai(grigio: np.ndarray, area: np.ndarray | None = None) -> Punti:
    """Trova i punti chiave SIFT sulla foto ridotta a 1024 px (solo dentro `area`, se c'è)."""
    filtro = None if area is None else area.astype(np.uint8)
    punti, descrittori = _sift.detectAndCompute(riduci(grigio), filtro)
    return Punti(np.float32([p.pt for p in punti]), descrittori)


def corrispondenze(a: Punti, b: Punti) -> list[tuple[int, int]]:
    """Coppie di punti simili (indice in a, indice in b), filtrate con il test di Lowe."""
    if a.descrittori is None or b.descrittori is None or len(b.descrittori) < 2:
        return []
    coppie = []
    for migliore, seconda in _matcher.knnMatch(a.descrittori, b.descrittori, k=2):
        if migliore.distance < RAPPORTO_LOWE * seconda.distance:
            coppie.append((migliore.queryIdx, migliore.trainIdx))
    return coppie


def inlier(a: Punti, b: Punti, coppie: list[tuple[int, int]]) -> int:
    """Quante corrispondenze sono coerenti con un'unica omografia (stimata con MAGSAC)."""
    if len(coppie) < MIN_CORRISPONDENZE:
        return 0
    origine = a.posizioni[[i for i, _ in coppie]]
    destinazione = b.posizioni[[j for _, j in coppie]]
    _, maschera = cv2.findHomography(origine, destinazione, cv2.USAC_MAGSAC, SOGLIA_PX)
    return 0 if maschera is None else int(maschera.sum())


def punteggio(a: Punti, b: Punti) -> int:
    """Punteggio di somiglianza tra due foto: numero di inlier."""
    return inlier(a, b, corrispondenze(a, b))
