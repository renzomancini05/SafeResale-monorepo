"""Allineamento e mappa delle differenze (stadio 6 della pipeline, motivazione RS-5.9).

La foto da verificare viene sovrapposta a quella di riferimento con l'omografia stimata dai
punti abbinati; poi le due foto si confrontano zona per zona con DINOv2 (il contenuto) e
SSIM (la trama). Il risultato è una heatmap: spiega dove le foto differiscono, non decide
il verdetto.
"""

import cv2
import numpy as np
import torch
from skimage.metrics import structural_similarity

from app.pipeline.baseline_sift import MIN_CORRISPONDENZE, SOGLIA_PX
from app.pipeline.global_check import DEVIAZIONE, LATO, MEDIA, rete
from app.pipeline.quality import riduci


def omografia(a, b, coppie: list[tuple[int, int]]) -> np.ndarray | None:
    """La trasformazione che porta la foto a sopra la foto b (None se i punti sono troppo pochi)."""
    if len(coppie) < MIN_CORRISPONDENZE:
        return None
    origine = a.posizioni[[i for i, _ in coppie]]
    destinazione = b.posizioni[[j for _, j in coppie]]
    matrice, _ = cv2.findHomography(origine, destinazione, cv2.USAC_MAGSAC, SOGLIA_PX)
    return matrice


def allinea(colore: np.ndarray, matrice: np.ndarray, forma: tuple[int, ...]) -> np.ndarray:
    """La foto ridotta a 1024 px e deformata per sovrapporsi al riferimento (alto x largo)."""
    return cv2.warpPerspective(riduci(colore), matrice, (forma[1], forma[0]))


def _zone_dinov2(rgb: np.ndarray) -> np.ndarray:
    """Le 37 x 37 zone della foto viste da DINOv2: un vettore di lunghezza 1 per zona."""
    immagine = cv2.resize(rgb, (LATO, LATO), interpolation=cv2.INTER_AREA) / 255
    immagine = (immagine - MEDIA) / DEVIAZIONE
    ingresso = torch.from_numpy(immagine.transpose(2, 0, 1)).float()[None]
    with torch.inference_mode():
        zone = rete().forward_features(ingresso)[0, rete().num_prefix_tokens :].numpy()
    lato = int(len(zone) ** 0.5)
    zone = zone / np.linalg.norm(zone, axis=1, keepdims=True)
    return zone.reshape(lato, lato, -1)


def differenze(riferimento: np.ndarray, allineata: np.ndarray) -> np.ndarray:
    """Quanto differisce ogni pixel, da 0 (uguale) a 1: media di DINOv2 e SSIM."""
    alto, largo = riferimento.shape[:2]
    rgb_a, rgb_b = (cv2.cvtColor(f, cv2.COLOR_BGR2RGB) for f in (riferimento, allineata))
    contenuto = 1 - (_zone_dinov2(rgb_a) * _zone_dinov2(rgb_b)).sum(axis=2)
    contenuto = cv2.resize(np.clip(contenuto, 0, 1), (largo, alto), interpolation=cv2.INTER_CUBIC)
    grigi = (cv2.cvtColor(f, cv2.COLOR_BGR2GRAY) for f in (riferimento, allineata))
    _, somiglianza = structural_similarity(*grigi, data_range=255, gaussian_weights=True, full=True)
    trama = cv2.GaussianBlur(np.clip(1 - somiglianza, 0, 1), (0, 0), 8)  # toglie il rumore
    return np.clip((contenuto + trama) / 2, 0, 1)


def mappa_differenze(
    colore: np.ndarray, riferimento: np.ndarray, matrice: np.ndarray, area: np.ndarray | None = None
) -> tuple[np.ndarray, np.ndarray]:
    """Differenze tra la foto allineata e il riferimento, e la zona dove hanno senso.

    La zona valida è la parte coperta da tutte e due le foto e, se c'è la maschera, dalla scarpa.
    """
    rif = riduci(riferimento)
    allineata = allinea(colore, matrice, rif.shape)
    coperta = allinea(np.full(colore.shape[:2], 255, np.uint8), matrice, rif.shape) > 0
    valida = coperta if area is None else coperta & area
    return np.where(valida, differenze(rif, allineata), 0), valida


def riporta(
    mappa: np.ndarray, valida: np.ndarray, matrice: np.ndarray, area: np.ndarray
) -> tuple[np.ndarray, np.ndarray]:
    """Sposta la mappa dal riferimento alla foto nuova; `area` è la maschera della foto nuova."""
    misura = (area.shape[1], area.shape[0])
    inversa = cv2.WARP_INVERSE_MAP  # la matrice porta la foto nuova sul riferimento
    mappa = cv2.warpPerspective(mappa, matrice, misura, flags=cv2.INTER_LINEAR | inversa)
    zona = cv2.warpPerspective(
        valida.astype(np.uint8), matrice, misura, flags=cv2.INTER_NEAREST | inversa
    )
    return mappa, (zona > 0) & area


def media(mappa: np.ndarray, valida: np.ndarray) -> float:
    """Differenza media sulla zona valida: un numero solo per riassumere la mappa."""
    return float(mappa[valida].mean()) if valida.any() else 0.0


def disegna(colore: np.ndarray, mappa: np.ndarray, valida: np.ndarray) -> np.ndarray:
    """La heatmap sopra la foto: blu = uguale, rosso = diverso; fuori zona è scurita."""
    foto = riduci(colore)
    colori = cv2.applyColorMap((mappa * 255).astype(np.uint8), cv2.COLORMAP_TURBO)
    risultato = (foto * 0.35).astype(np.uint8)
    risultato[valida] = (foto[valida] * 0.45 + colori[valida] * 0.55).astype(np.uint8)
    return risultato
