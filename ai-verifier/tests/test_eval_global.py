"""Test della valutazione del controllo globale (eval/eval_global.py)."""

import cv2
import numpy as np

from eval import eval_global

# impronte finte: due scarpe dello stesso modello simili tra loro, un altro modello lontano
IMPRONTE = {0: np.array([1.0, 0.0]), 1: np.array([0.8, 0.6]), 2: np.array([0.0, 1.0])}


def _impronta_finta(colore, area):
    return IMPRONTE[int(colore[0, 0, 0])]  # il colore della foto dice quale impronta usare


def test_somiglianze_e_auc(tmp_path, monkeypatch):
    for n in IMPRONTE:
        foto = np.full((8, 8, 3), n, np.uint8)
        (tmp_path / f"{n}.jpg").write_bytes(cv2.imencode(".png", foto)[1].tobytes())
    monkeypatch.setattr(eval_global, "maschera", lambda colore: None)
    monkeypatch.setattr(eval_global, "impronta", _impronta_finta)
    righe = [
        {"angolazione": "tallone", "tipo": "stessa", "foto_a": "0.jpg", "foto_b": "0.jpg"},
        {"angolazione": "tallone", "tipo": "gemella", "foto_a": "0.jpg", "foto_b": "1.jpg"},
        {"angolazione": "tallone", "tipo": "altro_modello", "foto_a": "0.jpg", "foto_b": "2.jpg"},
    ]

    risultato = eval_global.calcola(righe, tmp_path)

    assert [r["somiglianza"] for r in risultato] == [1.0, 0.8, 0.0]
    tabella = eval_global.tabella_auc(risultato)
    assert tabella == [{"angolazione": "tallone", "auc_modello": 1.0, "auc_gemella": 1.0}]
