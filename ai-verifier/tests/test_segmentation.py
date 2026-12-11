"""Test della rimozione dello sfondo (app/pipeline/segmentation.py)."""

import cv2
import numpy as np
import pytest

from app.pipeline.segmentation import leggi_colore, maschera


def test_maschera_della_foto_ridotta():
    foto = np.full((1500, 2000, 3), 90, np.uint8)
    cv2.ellipse(foto, (1000, 750), (600, 250), 0, 0, 360, (235, 235, 235), -1)  # una "scarpa"

    area = maschera(foto)

    assert area.shape == (768, 1024)  # stessa misura della foto ridotta
    assert area.dtype == bool


def test_file_non_leggibile():
    with pytest.raises(ValueError):
        leggi_colore(b"non sono una foto")
