"""Test della valutazione finale (eval/evaluate.py)."""

import cv2
import numpy as np
import pytest

from app.pipeline.verdict import Soglie
from app.schemas import Verdetto
from eval.calibrate import Verifica, conta
from eval.common import scrivi_csv
from eval.evaluate import (
    auc_per_angolazione,
    disegna,
    errori,
    foto_da_rifare,
    frazione,
    intervallo,
    senza_modello,
)

CODICE = "CW2288-111"
SOGLIE = Soglie(80, 45, 0.74, 0.67)


def _verifica(tipo, tallone, modello=0.9, nome="v"):
    punteggi = {"tallone": tallone, "punta": 200}
    return Verifica(tipo, "obj01", "obj01", punteggi, [modello], [CODICE], CODICE, nome)


@pytest.mark.parametrize(
    ("successi", "prove", "atteso"),
    [(0, 32, (0, 0.109)), (32, 32, (0.891, 1)), (5, 10, (0.187, 0.813))],  # valori noti
)
def test_intervallo_di_clopper_pearson(successi, prove, atteso):
    assert intervallo(successi, prove) == pytest.approx(atteso, abs=0.001)


def test_zero_errori_non_vuol_dire_errore_zero():
    assert frazione(0, 32) == "0/32 = 0% (0-11%)"


def test_errori_dice_quale_e_perche():
    prove = [
        _verifica("stessa", 300, nome="giusta"),
        _verifica("stessa", 20, nome="bocciata"),
        _verifica("gemella", 20, nome="scoperta"),
        _verifica("gemella", 90, nome="passata"),
        _verifica("altro_modello", 0, 0.5, nome="altra"),
    ]

    righe = errori(prove, SOGLIE)

    assert [r.split(":")[0] for r in righe] == ["bocciata", "passata"]
    assert "NON_CONFORME" in righe[0] and "tallone (20)" in righe[0]


def test_errori_segnala_il_codice_non_letto():
    prova = _verifica("stessa", 300)
    prova.righe_ocr = ["US 7"]

    [riga] = errori([prova], SOGLIE)

    assert "INCERTO" in riga and riga.endswith("codice non letto")


def test_senza_modello_ignora_solo_dinov2():
    prova = _verifica("stessa", 300, modello=0.1)

    assert conta([prova], SOGLIE)["stessa"][Verdetto.NON_CONFORME] == 1
    assert conta([prova], senza_modello(SOGLIE))["stessa"][Verdetto.CONFORME] == 1


def test_auc_per_ogni_angolazione():
    prove = [_verifica("stessa", 300), _verifica("gemella", 20)]

    assert auc_per_angolazione(prove) == {"tallone": 1.0, "punta": 0.5}


def test_foto_da_rifare(tmp_path):
    nitida = np.random.default_rng(0).integers(20, 230, (600, 800), dtype=np.uint8)
    for nome, foto in {"a": nitida, "b": np.zeros((600, 800), np.uint8)}.items():
        (tmp_path / f"{nome}.jpg").write_bytes(cv2.imencode(".jpg", foto)[1].tobytes())
    righe = [{"foto_query": f"{n}.jpg"} for n in "aab"]  # la stessa foto si conta una volta
    scrivi_csv(tmp_path / "coppie.csv", righe, ["foto_query"])

    assert foto_da_rifare(tmp_path / "coppie.csv", tmp_path) == (1, 2)


def test_grafico_salvato(tmp_path):
    conteggi = conta([_verifica(t, 100) for t in ("stessa", "gemella", "altro_modello")], SOGLIE)

    disegna(conteggi, tmp_path / "grafico.png")

    assert (tmp_path / "grafico.png").stat().st_size > 0
