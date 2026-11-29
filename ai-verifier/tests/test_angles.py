"""Test delle angolazioni (angles.yaml) e dell'endpoint /angles."""

from fastapi.testclient import TestClient

from app.angles import angle_ids, get_category
from app.main import app

client = TestClient(app)

ORDINE_SNEAKER = [
    "laterale_esterno",
    "tallone",
    "etichetta_seriale",
    "texture_punta",
    "cuciture_tallone",
]


def test_sneaker_ha_cinque_angolazioni_nell_ordine_di_scatto():
    """L'ordine del file è l'ordine di scatto usato anche dagli script del dataset."""
    assert angle_ids("sneaker") == ORDINE_SNEAKER


def test_sneaker_ha_un_seriale_e_due_dettagli():
    """Serve almeno un'etichetta per l'OCR e due primi piani per i gemelli."""
    ruoli = [a.ruolo for a in get_category("sneaker").angolazioni]
    assert ruoli.count("seriale") == 1
    assert ruoli.count("dettaglio") == 2


def test_endpoint_angles_restituisce_la_categoria():
    risposta = client.get("/angles/sneaker")

    assert risposta.status_code == 200
    dati = risposta.json()
    assert dati["scarpa"] == "destra"
    assert [a["id"] for a in dati["angolazioni"]] == ORDINE_SNEAKER


def test_endpoint_angles_categoria_sconosciuta_da_404():
    risposta = client.get("/angles/orologio")

    assert risposta.status_code == 404
    assert "sneaker" in risposta.json()["detail"]
