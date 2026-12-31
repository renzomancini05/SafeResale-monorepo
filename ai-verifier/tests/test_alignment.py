"""Test dell'allineamento e della mappa delle differenze (app/pipeline/alignment.py)."""

import cv2
import numpy as np
import pytest

from app.pipeline import baseline_sift, verify
from app.pipeline.alignment import disegna, mappa_differenze, media, omografia, riporta

IDENTITA = np.eye(3)


@pytest.fixture(scope="module")
def foto() -> np.ndarray:
    """Una superficie finta piena di dettagli (la stessa dei test di SIFT), a colori."""
    rumore = np.random.default_rng(0).integers(0, 256, (600, 800), dtype=np.uint8)
    return cv2.cvtColor(cv2.GaussianBlur(rumore, (0, 0), 2), cv2.COLOR_GRAY2BGR)


def test_omografia_ritrova_lo_spostamento(foto):
    spostamento = np.array([[1, 0, 30], [0, 1, 20], [0, 0, 1]], float)
    spostata = cv2.warpPerspective(foto, spostamento, (800, 600))
    a, b = (baseline_sift.estrai(cv2.cvtColor(f, cv2.COLOR_BGR2GRAY)) for f in (foto, spostata))

    matrice = omografia(a, b, baseline_sift.corrispondenze(a, b))

    punto = cv2.perspectiveTransform(np.float32([[[400, 300]]]), matrice)[0, 0]
    assert punto == pytest.approx([430, 320], abs=2)


def test_omografia_senza_punti(foto):
    a = baseline_sift.estrai(cv2.cvtColor(foto, cv2.COLOR_BGR2GRAY))

    assert omografia(a, a, []) is None


def test_la_zona_cambiata_risulta_piu_diversa(foto):
    cambiata = foto.copy()
    cv2.rectangle(cambiata, (100, 100), (300, 300), (20, 20, 20), -1)  # un "graffio" scuro

    mappa, valida = mappa_differenze(cambiata, foto, IDENTITA)

    assert valida.all()
    assert mappa[150:250, 150:250].mean() > 2 * mappa[400:550, 500:750].mean()


def test_stessa_foto_quasi_nessuna_differenza(foto):
    mappa, valida = mappa_differenze(foto, foto, IDENTITA)

    assert media(mappa, valida) < 0.05


def test_maschera_e_disegno(foto):
    area = np.zeros((600, 800), bool)
    area[:, :400] = True  # solo la metà sinistra è "scarpa"

    mappa, valida = mappa_differenze(foto, foto, IDENTITA, area)
    figura = disegna(foto, mappa, valida)

    assert not valida[:, 400:].any() and (mappa[:, 400:] == 0).all()
    assert figura.shape == foto.shape and figura.dtype == np.uint8
    assert figura[:, 400:].mean() < foto[:, 400:].mean()  # fuori zona la foto è scurita


def test_riporta_la_mappa_sulla_foto_nuova():
    spostamento = np.array([[1, 0, 30], [0, 1, 20], [0, 0, 1]], float)  # dalla nuova al riferimento
    mappa = np.zeros((600, 800))
    mappa[220:260, 330:370] = 1
    area = np.ones((500, 700), bool)

    spostata, valida = riporta(mappa, mappa > 0, spostamento, area)

    assert spostata.shape == area.shape
    assert spostata[205:235, 305:335].min() == 1 and spostata.sum() == mappa.sum()
    assert (valida == (spostata > 0)).all()


def test_la_heatmap_non_mostra_la_foto_di_riferimento(foto):
    nuova = np.full_like(foto, 120)  # tinta unita: ogni dettaglio verrebbe dal riferimento
    area = np.zeros((600, 800), bool)
    area[:, :400] = True

    dati = verify._heatmap(nuova, foto, IDENTITA, [area, area])

    figura = cv2.imdecode(np.frombuffer(dati, np.uint8), cv2.IMREAD_COLOR)
    assert figura[:, 420:].std() < 2


@pytest.mark.parametrize(("inlier", "attesa"), [(11, None), (12, b"mappa")])
def test_niente_heatmap_se_le_foto_non_si_allineano(monkeypatch, foto, inlier, attesa):
    monkeypatch.setattr(verify, "maschera", lambda colore: np.ones(foto.shape[:2], bool))
    monkeypatch.setattr(verify, "impronta", lambda colore, area: np.ones(1))
    monkeypatch.setattr(verify, "omografia", lambda *_: IDENTITA)
    monkeypatch.setattr(
        verify, "_heatmap", lambda n, r, matrice, a: None if matrice is None else b"mappa"
    )
    monkeypatch.setattr(verify.matcher, "estrai", lambda *_: None)
    monkeypatch.setattr(verify.matcher, "corrispondenze", lambda *_: [])
    monkeypatch.setattr(verify.matcher, "inlier", lambda *_: inlier)
    jpeg = cv2.imencode(".jpg", foto)[1].tobytes()

    assert verify.confronta("tallone", jpeg, jpeg).heatmap == attesa
