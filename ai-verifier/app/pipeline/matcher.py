"""Confronto locale con SuperPoint + LightGlue (RS-5.5).

Stessa idea della baseline SIFT: il punteggio è il numero di inlier. Cambia chi trova
i punti chiave (la rete SuperPoint) e chi li abbina (la rete LightGlue).
"""

from dataclasses import dataclass
from functools import cache

import numpy as np
import torch
from lightglue import LightGlue, SuperPoint
from lightglue.utils import rbd

from app.pipeline.baseline_sift import inlier
from app.pipeline.quality import riduci

MAX_PUNTI = 2048  # punti chiave per foto: limite per i tempi su CPU

torch.set_grad_enabled(False)  # niente addestramento: risparmia memoria e tempo


@dataclass
class Punti:
    """Punti chiave di una foto: posizioni (x, y) e dati per LightGlue."""

    posizioni: np.ndarray
    dati: dict


@cache
def modelli() -> tuple[SuperPoint, LightGlue]:
    """Carica le due reti una volta sola (al primo uso scarica i pesi)."""
    return SuperPoint(max_num_keypoints=MAX_PUNTI).eval(), LightGlue(features="superpoint").eval()


def dentro(posizioni: np.ndarray, area: np.ndarray) -> np.ndarray:
    """Per ogni punto (x, y) dice se cade dentro la maschera."""
    x = np.clip(posizioni[:, 0].astype(int), 0, area.shape[1] - 1)
    y = np.clip(posizioni[:, 1].astype(int), 0, area.shape[0] - 1)
    return area[y, x]


def estrai(grigio: np.ndarray, area: np.ndarray | None = None) -> Punti:
    """Trova i punti chiave SuperPoint sulla foto ridotta a 1024 px (solo dentro `area`, se c'è)."""
    immagine = torch.from_numpy(riduci(grigio)).float()[None] / 255
    dati = modelli()[0].extract(immagine, resize=None)
    if area is not None:  # scarta i punti sullo sfondo
        tieni = torch.from_numpy(dentro(dati["keypoints"][0].numpy(), area))
        for chiave in ("keypoints", "keypoint_scores", "descriptors"):
            dati[chiave] = dati[chiave][:, tieni]
    return Punti(dati["keypoints"][0].numpy(), dati)


def corrispondenze(a: Punti, b: Punti) -> list[tuple[int, int]]:
    """Coppie di punti abbinati da LightGlue (indice in a, indice in b)."""
    if len(a.posizioni) == 0 or len(b.posizioni) == 0:
        return []
    risultato = rbd(modelli()[1]({"image0": a.dati, "image1": b.dati}))
    return [(i, j) for i, j in risultato["matches"].tolist()]


def punteggio(a: Punti, b: Punti) -> int:
    """Punteggio di somiglianza tra due foto: numero di inlier (stesso MAGSAC di SIFT)."""
    return inlier(a, b, corrispondenze(a, b))
