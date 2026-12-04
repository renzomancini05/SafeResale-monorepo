"""Test del controllo di qualità"""

import cv2
import numpy as np
import pytest

from app.config import get_settings
from app.pipeline.quality import controlla, misura, problema, riduci


def _jpeg(grigio: np.ndarray) -> bytes:
    """Comprime un'immagine in JPEG, come farebbe il telefono."""
    ok, dati = cv2.imencode(".jpg", grigio)
    assert ok
    return dati.tobytes()


@pytest.fixture
def nitida() -> np.ndarray:
    """Rumore casuale con grigi medi: pieno di dettagli e ben esposto."""
    return np.random.default_rng(0).integers(20, 230, (1500, 2000), dtype=np.uint8)


def test_foto_nitida_e_ben_esposta_va_bene(nitida):
    risposta = controlla(_jpeg(nitida))

    assert risposta.ok
    assert risposta.reason is None


def test_foto_mossa(nitida):
    mossa = cv2.GaussianBlur(nitida, (0, 0), 8)

    assert problema(misura(mossa)) == "mossa"


def test_foto_in_penombra_e_scura_non_mossa(nitida):
    penombra = (cv2.GaussianBlur(nitida, (0, 0), 8) * 0.4).astype(np.uint8)

    assert problema(misura(penombra)) == "scura"


def test_basta_un_riquadro_nitido():
    # Sfondo liscio e un piccolo dettaglio a fuoco: sull'intera foto la varianza
    # sarebbe ~37 (sotto soglia), nel riquadro più nitido è ~590
    foto = np.full((1500, 2000), 128, np.uint8)
    foto[:300, :400] = np.random.default_rng(0).integers(100, 160, (300, 400), dtype=np.uint8)

    assert problema(misura(foto)) is None


def test_foto_nera_e_scura():
    nera = np.zeros((1500, 2000), np.uint8)

    assert problema(misura(nera)) == "scura"


def test_foto_bianca_e_bruciata_non_mossa():
    bianca = np.full((1500, 2000), 255, np.uint8)

    assert problema(misura(bianca)) == "bruciata"


def test_risposta_con_motivo_e_azione():
    risposta = controlla(_jpeg(np.zeros((600, 800), np.uint8)))

    assert not risposta.ok
    assert risposta.reason == "Foto troppo scura"
    assert risposta.action


def test_soglie_lette_dal_env(nitida, monkeypatch):
    monkeypatch.setenv("QUALITA_NITIDEZZA_MIN", "1e9")
    get_settings.cache_clear()
    try:
        assert problema(misura(nitida)) == "mossa"
    finally:
        get_settings.cache_clear()


def test_riduzione_al_lato_di_analisi():
    grande = np.zeros((3024, 4032), np.uint8)
    piccola = np.zeros((300, 400), np.uint8)

    assert max(riduci(grande).shape) == 1024
    assert riduci(piccola).shape == (300, 400)


@pytest.mark.parametrize("dati", [b"", b"non sono una foto"])
def test_file_non_valido(dati):
    with pytest.raises(ValueError):
        controlla(dati)
