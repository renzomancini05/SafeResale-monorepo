"""Test della taratura delle soglie del verdetto (eval/calibrate.py)."""

import pytest

from app.config import Settings
from app.schemas import Verdetto
from eval import calibrate
from eval.calibrate import Verifica, carica, conta, convalida, disegna, tara
from eval.common import scrivi_csv

CODICE = "CW2288-111"


def _verifica(tipo, peggiore, modello, scarpa="obj01", certificato="obj01", righe=(CODICE,)):
    return Verifica(
        tipo, scarpa, certificato, {"tallone": peggiore, "punta": 300}, [modello], [*righe], CODICE
    )


@pytest.fixture
def verifiche():
    altro = ("315122-111",)
    return [
        _verifica("stessa", 200, 0.90),
        _verifica("stessa", 60, 0.84, "obj02", "obj02"),
        _verifica("gemella", 30, 0.80, "obj01", "obj02", altro),
        _verifica("gemella", 70, 0.70, "obj02", "obj01", altro),
        _verifica("altro_modello", 0, 0.60, "obj01", "obj05", altro),
        _verifica("altro_modello", 5, 0.50, "obj02", "obj05", altro),
    ]


def test_soglie_con_il_margine(verifiche):
    soglie = tara(verifiche)

    assert soglie.locale_acc == 80  # 70 + 10% = 77, arrotondato in su
    assert soglie.locale_rif == 50  # 60 - 10% = 54, arrotondato in giù
    assert soglie.globale_acc == pytest.approx(0.72)  # a metà tra 0,60 e 0,84
    assert soglie.globale_rif == pytest.approx(0.65)  # a metà tra 0,60 e 0,70


def test_nessuna_gemella_conforme_e_nessuna_vera_bocciata(verifiche):
    conteggi = conta(verifiche, tara(verifiche))

    assert conteggi["gemella"][Verdetto.CONFORME] == 0
    assert conteggi["gemella, codice clonato"][Verdetto.CONFORME] == 0
    assert conteggi["stessa"][Verdetto.NON_CONFORME] == 0


def test_convalida_non_usa_la_scarpa_provata(verifiche, monkeypatch):
    usate = []
    monkeypatch.setattr(calibrate, "tara", lambda altre: usate.append(altre) or tara(verifiche))

    totale = convalida(verifiche)

    assert all("obj01" not in (v.scarpa, v.certificato) for v in usate[0])
    assert sum(totale["stessa"].values()) == 2  # ogni verifica si prova una volta sola


def test_carica_mette_insieme_i_risultati(tmp_path):
    a, b = "foto/obj01/obj01_V1_{}_1.jpg", "foto/obj03/obj03_R_{}_1.jpg"
    viste = ["tallone", "etichetta_seriale"]
    coppie = [
        {"verifica": "v", "tipo": "gemella", "angolazione": n}
        | {"foto_query": a.format(n), "foto_rif": b.format(n)}
        for n in viste
    ]
    # nei CSV dei punteggi le due foto possono essere in ordine inverso
    foto = {"foto_a": b.format("tallone"), "foto_b": a.format("tallone")}
    letture = [
        {"file": a.format(viste[1]), "obj_id": "obj01", "codice": "315122-111", "testo": "US | 7"},
        {"file": b.format(viste[1]), "obj_id": "obj03", "codice": CODICE, "testo": CODICE},
    ]
    dati = {
        "coppie": coppie,
        "punteggi": [foto | {"punteggio": 40}],
        "somiglianze": [foto | {"somiglianza": 0.8}],
        "ocr": letture,
    }
    for nome, righe in dati.items():
        scrivi_csv(tmp_path / f"{nome}.csv", righe, list(righe[0]))

    [verifica] = carica(*(tmp_path / f"{nome}.csv" for nome in dati))

    assert verifica.punteggi == {"tallone": 40}  # l'etichetta si legge, non si confronta
    assert verifica.modello == 0.8
    assert (verifica.codice, verifica.righe_ocr) == (CODICE, ["US", "7"])


def test_grafico_salvato(verifiche, tmp_path):
    disegna(verifiche, tara(verifiche), tmp_path / "grafico.png")

    assert (tmp_path / "grafico.png").stat().st_size > 0


def test_env_example_uguale_ai_valori_di_default():
    esempio = Settings(_env_file=".env.example")
    default = Settings(_env_file=None)

    assert esempio == default
