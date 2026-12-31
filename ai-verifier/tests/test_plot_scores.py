"""Test dei grafici dei punteggi (eval/plot_scores.py)."""

from pathlib import Path

import numpy as np

from eval.common import scrivi_csv
from eval.plot_scores import (
    auc,
    carica,
    curva_roc,
    disegna_istogrammi,
    disegna_roc,
    nome_metodo,
    tabella_auc,
)


def test_auc_separazione_perfetta_invertita_e_casuale():
    alti, bassi = np.array([50, 60, 70]), np.array([5, 6, 7])

    assert auc(alti, bassi) == 1.0
    assert auc(bassi, alti) == 0.0
    assert auc(np.array([9, 9]), np.array([9, 9])) == 0.5


def test_curva_roc_va_da_0_a_1():
    falsi, veri = curva_roc(np.array([40, 30, 8]), np.array([10, 5, 2]))

    assert (falsi[0], veri[0]) == (0, 0)
    assert (falsi[-1], veri[-1]) == (1, 1)
    assert np.all(np.diff(falsi) >= 0) and np.all(np.diff(veri) >= 0)


def test_nome_metodo_dal_file():
    assert nome_metodo(Path("eval/out/punteggi_superpoint_coppie_roc.csv")) == "superpoint"
    assert nome_metodo(Path("punteggi_sift_senza_sfondo_coppie_roc.csv")) == "sift_senza_sfondo"


def test_grafici_salvati(tmp_path):
    righe = [
        {"angolazione": a, "tipo": t, "punteggio": p}
        for a in ["tallone", "punta"]
        for t, p in [("stessa", 80), ("stessa", 60), ("gemella", 7), ("altro_modello", 0)]
    ]
    file = tmp_path / "punteggi_sift_coppie_roc.csv"
    scrivi_csv(file, righe, ["angolazione", "tipo", "punteggio"])
    gruppi = carica(file)

    disegna_roc({"sift": gruppi}, tmp_path / "roc.png")
    disegna_istogrammi("sift", gruppi, tmp_path / "istogrammi.png")

    assert gruppi["tallone"]["stessa"].tolist() == [80, 60]
    assert tabella_auc({"sift": gruppi}) == [
        {"angolazione": "punta", "sift": 1.0},
        {"angolazione": "tallone", "sift": 1.0},
    ]
    assert (tmp_path / "roc.png").stat().st_size > 0
    assert (tmp_path / "istogrammi.png").stat().st_size > 0
