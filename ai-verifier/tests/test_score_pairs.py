"""Test del calcolo dei punteggi delle coppie (eval/score_pairs.py)."""

import cv2
import numpy as np
import pytest

from eval.score_pairs import calcola, foto_della_coppia


def _salva(path, seme):
    path.parent.mkdir(parents=True, exist_ok=True)
    rumore = np.random.default_rng(seme).integers(0, 256, (600, 800), dtype=np.uint8)
    path.write_bytes(cv2.imencode(".jpg", cv2.GaussianBlur(rumore, (0, 0), 2))[1].tobytes())


def test_foto_della_coppia_per_roc_e_verifiche():
    assert foto_della_coppia({"foto_a": "a.jpg", "foto_b": "b.jpg"}) == ("a.jpg", "b.jpg")
    assert foto_della_coppia({"foto_query": "q.jpg", "foto_rif": "r.jpg"}) == ("q.jpg", "r.jpg")


def _coppia(tipo, foto_b):
    return {"angolazione": "tallone", "tipo": tipo, "foto_a": "foto/a.jpg", "foto_b": foto_b}


@pytest.mark.parametrize("metodo", ["sift", "superpoint"])
def test_punteggi_aggiunti_a_ogni_coppia(tmp_path, metodo):
    _salva(tmp_path / "foto" / "a.jpg", 0)
    _salva(tmp_path / "foto" / "b.jpg", 1)
    righe = [_coppia("stessa", "foto/a.jpg"), _coppia("gemella", "foto/b.jpg")]

    stessa, diversa = calcola(righe, tmp_path, metodo)

    assert stessa["tipo"] == "stessa"
    assert stessa["punteggio"] > diversa["punteggio"]
    assert diversa["corrispondenze"] >= diversa["punteggio"]
