"""Test del controllo globale con DINOv2 (app/pipeline/global_check.py)."""

import cv2
import numpy as np
import pytest

from app.pipeline.global_check import impronta, somiglianza


def _forma(seme: int) -> np.ndarray:
    """Una foto finta: rettangoli colorati su fondo chiaro."""
    rng = np.random.default_rng(seme)
    foto = np.full((600, 800, 3), 230, np.uint8)
    for _ in range(8):
        x, y = rng.integers(0, 700), rng.integers(0, 500)
        colore = tuple(int(c) for c in rng.integers(0, 255, 3))
        cv2.rectangle(foto, (x, y), (x + 120, y + 90), colore, -1)
    return foto


@pytest.fixture(scope="module")
def foto() -> np.ndarray:
    return _forma(0)


def test_impronta_di_lunghezza_uno(foto):
    vettore = impronta(foto)

    assert vettore.shape == (384,)
    assert np.linalg.norm(vettore) == pytest.approx(1, abs=1e-5)


def test_stessa_foto_piu_simile_di_una_diversa(foto):
    spostata = np.roll(foto, 20, axis=1)  # la stessa scena, inquadrata un po' di lato

    simile = somiglianza(impronta(foto), impronta(spostata))
    diversa = somiglianza(impronta(foto), impronta(_forma(1)))

    assert simile > diversa


def test_maschera_piena_non_cambia_niente(foto):
    tutta = np.ones((600, 800), bool)  # tutto è "scarpa"

    assert np.allclose(impronta(foto), impronta(foto, tutta), atol=1e-5)
