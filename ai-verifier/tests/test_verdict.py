"""Test del verdetto a tre valori (app/pipeline/verdict.py)."""

import pytest

from app.pipeline.verdict import Soglie, decidi
from app.schemas import Verdetto

SOGLIE = Soglie(locale_acc=80, locale_rif=50, globale_acc=0.75, globale_rif=0.65)
BUONI = {"laterale_esterno": 270, "tallone": 220, "texture_punta": 200, "cuciture_tallone": 330}


def _decidi(codice="CW2288-111", uguale=True, somiglianza=0.9, **punteggi):
    return decidi(codice, uguale, somiglianza, BUONI | punteggi, SOGLIE)


def test_tutto_corrisponde():
    esito = _decidi()

    assert esito.verdetto == Verdetto.CONFORME
    assert esito.angolazioni == list(BUONI)


def test_una_sola_angolazione_diversa_basta_per_non_conforme():
    esito = _decidi(texture_punta=34)

    assert esito.verdetto == Verdetto.NON_CONFORME
    assert esito.angolazioni == ["texture_punta"]


def test_codice_diverso():
    esito = _decidi(codice="315122-111", uguale=False)

    assert esito.verdetto == Verdetto.NON_CONFORME
    assert "315122-111" in esito.motivo


def test_altro_modello():
    assert _decidi(somiglianza=0.6).verdetto == Verdetto.NON_CONFORME


@pytest.mark.parametrize(
    "caso", [{"codice": None, "uguale": False}, {"somiglianza": 0.7}, {"tallone": 60}]
)
def test_nel_dubbio_incerto(caso):
    assert _decidi(**caso).verdetto == Verdetto.INCERTO


def test_il_dubbio_non_nasconde_una_differenza_netta():
    esito = _decidi(codice=None, uguale=False, tallone=20)

    assert esito.verdetto == Verdetto.NON_CONFORME


@pytest.mark.parametrize(
    ("punteggio", "verdetto"),
    [(80, "CONFORME"), (79.9, "INCERTO"), (50, "INCERTO"), (49.9, "NON_CONFORME")],
)
def test_valori_sul_confine(punteggio, verdetto):
    assert _decidi(tallone=punteggio).verdetto == verdetto


def test_senza_punteggi_non_si_decide():
    with pytest.raises(ValueError):
        decidi("CW2288-111", True, 0.9, {}, SOGLIE)
