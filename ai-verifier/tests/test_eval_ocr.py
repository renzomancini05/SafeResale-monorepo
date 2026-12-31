"""Test della misura dell'OCR (eval/eval_ocr.py)."""

import cv2
import numpy as np

from eval import eval_ocr
from eval.common import scrivi_csv


def test_valuta_e_riassunto(tmp_path, monkeypatch):
    foto = cv2.imencode(".jpg", np.zeros((60, 80, 3), np.uint8))[1].tobytes()
    righe = []
    viste = [("a1.jpg", "etichetta_seriale"), ("a2.jpg", "etichetta_seriale"), ("b.jpg", "tallone")]
    for nome, vista in viste:
        (tmp_path / nome).write_bytes(foto)
        righe.append({"file": nome, "obj_id": "obj01", "sessione": "V1", "angolazione": vista})
    scrivi_csv(tmp_path / "manifest_foto.csv", righe, ["file", "obj_id", "sessione", "angolazione"])
    scrivi_csv(
        tmp_path / "manifest_oggetti.csv",
        [{"obj_id": "obj01", "codice_etichetta": "CW2288-111"}],
        ["obj_id", "codice_etichetta"],
    )
    letture = iter([["CW2288-111"], ["illeggibile"]])  # primo scatto letto, secondo no
    monkeypatch.setattr(eval_ocr, "leggi", lambda colore: next(letture))

    risultato = eval_ocr.valuta(tmp_path)

    assert [r["letto"] for r in risultato] == [True, False]  # il tallone è ignorato
    assert eval_ocr.riassunto(risultato) == {"foto_lette": 50.0, "sessioni_lette": 100.0}
