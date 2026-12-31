"""Controllo globale del modello con DINOv2 (stadio 3 della pipeline).

DINOv2 riassume ogni foto in un'impronta di 384 numeri. Due foto dello stesso modello di
scarpa hanno impronte simili: serve a bloccare gli scambi grossolani (un altro modello),
non a distinguere le gemelle, che restano compito di SuperPoint e dell'OCR.
"""

from functools import cache

import cv2
import numpy as np
import timm
import torch

from app.pipeline.quality import riduci

MODELLO = "vit_small_patch14_dinov2.lvd142m"  # DINOv2 ViT-S/14, pesi ufficiali
LATO = 518  # dimensione d'ingresso della rete
MEDIA = np.array([0.485, 0.456, 0.406])  # normalizzazione con cui è stata addestrata
DEVIAZIONE = np.array([0.229, 0.224, 0.225])
FONDO = 128  # grigio al posto dello sfondo tolto


@cache
def rete() -> torch.nn.Module:
    """Carica DINOv2 una volta sola (al primo uso scarica i pesi)."""
    return timm.create_model(MODELLO, pretrained=True, num_classes=0).eval()


def prepara(colore: np.ndarray, area: np.ndarray | None = None) -> torch.Tensor:
    """Ritaglia la scarpa (se c'è la maschera), la mette su un quadrato grigio e la normalizza."""
    rgb = cv2.cvtColor(riduci(colore), cv2.COLOR_BGR2RGB)
    if area is not None and area.any():
        rgb[~area] = FONDO
        righe, colonne = np.nonzero(area)
        rgb = rgb[righe.min() : righe.max() + 1, colonne.min() : colonne.max() + 1]
    alto, largo = rgb.shape[:2]
    lato = max(alto, largo)
    quadrato = np.full((lato, lato, 3), FONDO, np.uint8)  # così la scarpa non si deforma
    y, x = (lato - alto) // 2, (lato - largo) // 2
    quadrato[y : y + alto, x : x + largo] = rgb
    immagine = cv2.resize(quadrato, (LATO, LATO), interpolation=cv2.INTER_AREA) / 255
    immagine = (immagine - MEDIA) / DEVIAZIONE
    return torch.from_numpy(immagine.transpose(2, 0, 1)).float()[None]


def impronta(colore: np.ndarray, area: np.ndarray | None = None) -> np.ndarray:
    """L'impronta DINOv2 della foto: 384 numeri, con lunghezza 1."""
    with torch.inference_mode():
        vettore = rete()(prepara(colore, area))[0].numpy()
    return vettore / np.linalg.norm(vettore)


def somiglianza(a: np.ndarray, b: np.ndarray) -> float:
    """Somiglianza del coseno tra due impronte: 1 = identiche, valori bassi = diverse."""
    return float(a @ b)
