"""Test dell'endpoint POST /quality."""

import cv2
import numpy as np
from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)
NERA = np.zeros((600, 800), np.uint8)


def _jpeg(grigio: np.ndarray) -> bytes:
    return cv2.imencode(".jpg", grigio)[1].tobytes()


def _invia(dati: bytes, category="sneaker", angle="tallone"):
    return client.post(
        "/quality",
        files={"image": ("foto.jpg", dati, "image/jpeg")},
        data={"category": category, "angle": angle},
    )


def test_foto_buona():
    nitida = np.random.default_rng(0).integers(20, 230, (600, 800), dtype=np.uint8)

    risposta = _invia(_jpeg(nitida))

    assert risposta.status_code == 200
    assert risposta.json() == {"ok": True, "reason": None, "action": None}


def test_foto_scura_con_motivo_e_azione():
    risposta = _invia(_jpeg(NERA))

    assert risposta.status_code == 200
    assert risposta.json()["ok"] is False
    assert risposta.json()["reason"] == "Foto troppo scura"
    assert risposta.json()["action"]


def test_categoria_sconosciuta():
    assert _invia(_jpeg(NERA), category="borsa").status_code == 404


def test_angolazione_sconosciuta():
    assert _invia(_jpeg(NERA), angle="suola").status_code == 422


def test_file_che_non_e_una_foto():
    assert _invia(b"ciao").status_code == 422
