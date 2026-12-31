"""Test del confronto SuperPoint + LightGlue (app/pipeline/matcher.py)."""

import cv2
import numpy as np
import pytest

from app.pipeline.matcher import corrispondenze, estrai, punteggio


def _texture(seme: int) -> np.ndarray:
    """Una "superficie" finta: macchie casuali sfumate, piena di dettagli come una cucitura."""
    rumore = np.random.default_rng(seme).integers(0, 256, (600, 800), dtype=np.uint8)
    return cv2.GaussianBlur(rumore, (0, 0), 2)


@pytest.fixture
def foto() -> np.ndarray:
    return _texture(0)


def test_stessa_foto_spostata_ha_molti_inlier(foto):
    # La stessa superficie fotografata di nuovo, ruotata di 10 gradi e un po' più vicina
    rotazione = cv2.getRotationMatrix2D((400, 300), 10, 1.1)
    rifatta = cv2.warpAffine(foto, rotazione, (800, 600))

    assert punteggio(estrai(foto), estrai(rifatta)) > 100


def test_superfici_diverse_hanno_pochi_inlier(foto):
    assert punteggio(estrai(foto), estrai(_texture(1))) < 15


def test_foto_senza_dettagli_non_da_errori(foto):
    liscia = np.full((600, 800), 128, np.uint8)

    assert corrispondenze(estrai(liscia), estrai(foto)) == []
    assert punteggio(estrai(liscia), estrai(foto)) == 0


def test_punti_solo_dentro_la_maschera(foto):
    area = np.zeros((600, 800), bool)
    area[:, :400] = True  # tengo solo la metà sinistra

    punti = estrai(foto, area)

    assert len(punti.posizioni) > 0
    assert (punti.posizioni[:, 0] < 400).all()
    assert len(punti.dati["descriptors"][0]) == len(punti.posizioni)
