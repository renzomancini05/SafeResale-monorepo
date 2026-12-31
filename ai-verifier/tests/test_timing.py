"""Test della misura dei tempi (eval/timing.py)."""

import httpx
import pytest

from eval.timing import cronometra, disegna, prepara, raggruppa, riassunto, token_id

FOTO = "foto/obj01/obj01_V3_{}_1.jpg"
RIGHE = [
    {
        "verifica": "v1",
        "tipo": "gemella",
        "angolazione": a,
        "foto_query": FOTO.format(a),
        "foto_rif": f"foto/obj03/obj03_R_{a}_1.jpg",
    }
    for a in ("tallone", "etichetta_seriale")
]


@pytest.fixture
def voce(tmp_path):
    (tmp_path / "foto/obj01").mkdir(parents=True)
    for riga in RIGHE:
        (tmp_path / riga["foto_query"]).write_bytes(b"foto")
    return raggruppa(RIGHE)[0]


def _client(risposta):
    trasporto = httpx.MockTransport(risposta)
    return httpx.Client(base_url="http://prova", transport=trasporto)


def test_raggruppa_le_foto_di_una_verifica():
    (voce,) = raggruppa(RIGHE)
    assert voce["certificato"] == "obj03"
    assert voce["foto"]["tallone"] == FOTO.format("tallone")
    assert len(voce["foto"]) == 2


def test_prepara_copia_le_foto_del_certificato(tmp_path):
    cartella = tmp_path / "foto/obj03"
    cartella.mkdir(parents=True)
    (cartella / "obj03_R_tallone_1.jpg").write_bytes(b"originale")
    (cartella / "obj03_V1_tallone_1.jpg").write_bytes(b"altra")
    prepara(tmp_path)
    copiate = list((tmp_path / "riferimenti").rglob("*.jpg"))
    assert copiate == [tmp_path / "riferimenti" / token_id("obj03") / "tallone.jpg"]
    assert copiate[0].read_bytes() == b"originale"


def test_cronometra_una_verifica(tmp_path, voce):
    def risposta(richiesta):
        assert token_id("obj03").encode() in richiesta.content
        rapporto = {"verdict": "NON_CONFORME", "scores": {"tallone": 12}}
        return httpx.Response(200, json={"report": rapporto})

    riga = cronometra(_client(risposta), voce, "CW2288-111", tmp_path)
    assert (riga["verdetto"], riga["punteggi"]) == ("NON_CONFORME", "tallone=12")
    assert riga["secondi"] >= 0


def test_foto_da_rifare_non_conta(tmp_path, voce):
    client = _client(lambda _: httpx.Response(422, json={"detail": {}}))
    assert cronometra(client, voce, "CW2288-111", tmp_path) is None


def test_errore_del_servizio_ferma_la_misura(tmp_path, voce):
    client = _client(lambda _: httpx.Response(503))
    with pytest.raises(httpx.HTTPStatusError):
        cronometra(client, voce, "CW2288-111", tmp_path)


def test_riassunto_e_grafico(tmp_path):
    secondi = [30.0] * 9 + [130.0]
    r = riassunto(secondi)
    assert (r["mediana"], r["massimo"], r["entro il limite"]) == (30, 130, 0.9)
    assert r["p90"] == pytest.approx(40)
    disegna(secondi, tmp_path / "tempi.png")
    assert (tmp_path / "tempi.png").stat().st_size > 0
