"""Test del calcolo dei punteggi delle coppie (eval/score_pairs.py)."""

import cv2
import numpy as np
import pytest

from eval import score_pairs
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


def test_senza_sfondo_usa_la_maschera(tmp_path, monkeypatch):
    _salva(tmp_path / "foto" / "a.jpg", 0)
    usate = []

    def maschera_finta(colore):
        usate.append(colore.shape)
        return np.ones((600, 800), bool)  # tutta "scarpa": il punteggio non cambia

    monkeypatch.setattr(score_pairs, "maschera", maschera_finta)
    righe = [_coppia("stessa", "foto/a.jpg")]

    [con] = calcola(righe, tmp_path)
    [senza] = calcola(righe, tmp_path, senza_sfondo=True)

    assert usate == [(600, 800, 3)]  # una foto, letta a colori
    assert con["punteggio"] == senza["punteggio"]


def test_etichetta_senza_ritaglio(tmp_path, monkeypatch):
    _salva(tmp_path / "foto" / "a.jpg", 0)
    monkeypatch.setattr(score_pairs, "maschera", lambda colore: pytest.fail("non va ritagliata"))
    riga = {**_coppia("stessa", "foto/a.jpg"), "angolazione": "etichetta_seriale"}

    [risultato] = calcola([riga], tmp_path, senza_sfondo=True)

    assert risultato["punteggio"] > 100
