"""Test della taratura del controllo di qualità (eval/eval_quality.py)."""

from pathlib import Path

import cv2
import numpy as np

from eval.eval_quality import riassunto, valuta_cartella


def _salva(path: Path, grigio: np.ndarray) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(cv2.imencode(".jpg", grigio)[1].tobytes())


def test_taratura_su_cartella_finta(tmp_path):
    nitida = np.random.default_rng(0).integers(20, 230, (600, 800), dtype=np.uint8)
    _salva(tmp_path / "buona" / "a.jpg", nitida)
    _salva(tmp_path / "mossa" / "b.jpg", cv2.GaussianBlur(nitida, (0, 0), 8))
    _salva(tmp_path / "scura" / "c.jpg", np.zeros((600, 800), np.uint8))
    _salva(tmp_path / "bruciata" / "d.jpg", np.full((600, 800), 255, np.uint8))
    (tmp_path / "buona" / "note.txt").write_text("non è una foto", encoding="utf-8")

    righe = valuta_cartella(tmp_path)

    assert len(righe) == 4
    assert all(r["prevista"] == r["vera"] for r in righe)
    assert riassunto(righe)["cattive_motivo_giusto"] == 100
    assert riassunto(righe)["buone_accettate"] == 100
