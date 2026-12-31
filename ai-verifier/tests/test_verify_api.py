"""Test di POST /verify: le reti sono sostituite da risultati finti, per provare il resto."""

import json
from tempfile import SpooledTemporaryFile

import cv2
import numpy as np
import pytest
from fastapi.testclient import TestClient

from app import main
from app.angles import angle_ids
from app.config import get_settings
from app.pipeline import ocr, verify
from app.pipeline.verify import Confronto, hash_foto
from app.storage import nome_cartella

client = TestClient(main.app)
TOKEN = "0x2A"
DATI = {
    "tokenId": TOKEN,
    "offerNonce": 3,
    "buyer": "0x000000000000000000000000000000000000dEaD",
    "category": "sneaker",
    "expectedSerial": "CW2288-111",
}


def _jpeg(grigio: np.ndarray) -> bytes:
    return cv2.imencode(".jpg", grigio)[1].tobytes()


NITIDA = _jpeg(np.random.default_rng(0).integers(20, 230, (600, 800), dtype=np.uint8))
NERA = _jpeg(np.zeros((600, 800), np.uint8))


@pytest.fixture(autouse=True)
def ambiente(tmp_path, monkeypatch):
    """Foto di riferimento in una cartella temporanea e pipeline finta che dice "uguale"."""
    cartella = tmp_path / nome_cartella(TOKEN)
    cartella.mkdir()
    for angolazione in angle_ids("sneaker"):
        (cartella / f"{angolazione}.jpg").write_bytes(NITIDA)
    monkeypatch.setattr(get_settings(), "riferimenti_dir", str(tmp_path))
    monkeypatch.setattr(ocr, "leggi", lambda colore: ["US 7", "CW2288-111"])
    monkeypatch.setattr(verify, "confronta", lambda *_: Confronto(300, 0.9, b"jpeg"))


def _invia(dati=None, **foto):
    file = {a: (f"{a}.jpg", foto.get(a, NITIDA), "image/jpeg") for a in angle_ids("sneaker")}
    return client.post("/verify", data=DATI | (dati or {}), files=file)


def test_rapporto_conforme():
    risposta = _invia()

    assert risposta.status_code == 200
    rapporto = risposta.json()["report"]
    assert rapporto["verdict"] == "CONFORME"
    assert (rapporto["tokenId"], rapporto["offerNonce"]) == (TOKEN, 3)
    assert rapporto["serialRead"] == "CW2288-111" and rapporto["serialMatch"]
    assert "etichetta_seriale" not in rapporto["scores"]  # si legge, non si confronta
    assert set(rapporto["photoHashes"]) == set(angle_ids("sneaker"))
    assert set(risposta.json()["heatmaps"]) == set(rapporto["scores"])
    assert json.loads(risposta.json()["reportJson"]) == rapporto  # il testo da conservare
    assert risposta.json()["expiresAt"] == rapporto["issuedAt"] + 15 * 60


def test_una_vista_diversa(monkeypatch):
    monkeypatch.setattr(
        verify, "confronta", lambda a, *_: Confronto(20 if a == "tallone" else 300, 0.9, None)
    )

    rapporto = _invia().json()["report"]

    assert rapporto["verdict"] == "NON_CONFORME"
    assert rapporto["decisiveAngles"] == ["tallone"]


def test_foto_da_rifare_dice_quale():
    risposta = _invia(tallone=NERA)

    assert risposta.status_code == 422
    assert risposta.json()["detail"]["angle"] == "tallone"
    assert risposta.json()["detail"]["action"]


@pytest.mark.parametrize(
    ("dati", "codice"),
    [
        ({"tokenId": "0x99"}, 404),  # certificato senza foto
        ({"tokenId": "../../segreto"}, 422),
        ({"buyer": "0x12"}, 422),
        ({"offerNonce": -1}, 422),
        ({"category": "borsa"}, 404),
    ],
)
def test_richieste_sbagliate(dati, codice):
    assert _invia(dati).status_code == codice


def test_file_che_non_e_una_foto():
    assert _invia(tallone=b"ciao").status_code == 422


@pytest.mark.parametrize("errore", [None, RuntimeError("guasto")])
def test_le_foto_ricevute_si_cancellano_sempre(monkeypatch, errore):
    temporanei = []

    def crea(*args, **kwargs):
        temporanei.append(SpooledTemporaryFile(*args, **kwargs))
        return temporanei[-1]

    def confronta(*_):
        if errore:
            raise errore
        return Confronto(300, 0.9, None)

    monkeypatch.setattr("starlette.formparsers.SpooledTemporaryFile", crea)
    monkeypatch.setattr(verify, "confronta", confronta)
    file = {a: (f"{a}.jpg", NITIDA, "image/jpeg") for a in angle_ids("sneaker")}

    risposta = TestClient(main.app, raise_server_exceptions=False).post(
        "/verify", data=DATI, files=file
    )

    assert risposta.status_code == (500 if errore else 200)
    assert len(temporanei) == 5 and all(f.closed for f in temporanei)


def test_hash_foto_e_keccak256():
    vuoto = "0xc5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470"
    assert hash_foto(b"") == vuoto


def test_i_campi_foto_sono_quelli_di_angles_yaml():
    schema = main.app.openapi()["components"]["schemas"]["Body_verify_verify_post"]["properties"]

    assert set(angle_ids("sneaker")) <= set(schema)
