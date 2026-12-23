"""Test del formato JSON concordato con backend e app (docs/API.md)."""

from app.schemas import Verdetto, VerificationReport


def _rapporto_di_esempio() -> VerificationReport:
    return VerificationReport(
        token_id="0x01",
        offer_nonce=3,
        buyer="0x000000000000000000000000000000000000dEaD",
        verdict=Verdetto.NON_CONFORME,
        serial_read="315122-111",
        serial_match=True,
        model_similarity=0.9,
        scores={"texture_punta": 41.0},
        decisive_angles=["texture_punta"],
        reason="Il primo piano della punta non corrisponde.",
        photo_hashes={"texture_punta": "0xabc"},
        pipeline_version="0.1.0",
        issued_at=1765900000,
    )


def test_il_json_usa_i_nomi_camel_case():
    dati = _rapporto_di_esempio().model_dump(by_alias=True)

    assert {"tokenId", "offerNonce", "serialRead", "decisiveAngles", "issuedAt"} <= dati.keys()
    assert "token_id" not in dati


def test_il_verdetto_e_una_stringa_leggibile():
    dati = _rapporto_di_esempio().model_dump(by_alias=True, mode="json")

    assert dati["verdict"] == "NON_CONFORME"


def test_il_rapporto_si_rilegge_dal_json_del_backend():
    """Il backend ci rimanda il JSON in camelCase: deve tornare lo stesso rapporto."""
    originale = _rapporto_di_esempio()
    riletto = VerificationReport.model_validate(originale.model_dump(by_alias=True))

    assert riletto == originale
