"""Test dell'hash e della firma EIP-712 del rapporto (app/report.py)."""

import re
from pathlib import Path

import pytest
from eth_account import Account
from eth_account.messages import encode_typed_data
from eth_utils import keccak
from pydantic import SecretStr, ValidationError

from app.config import Settings, get_settings
from app.report import TIPO, dominio, firma, indirizzo_verificatore
from app.schemas import Verdetto, VerificationReport

CHIAVE = "0x" + "11" * 32  # chiave finta, solo per i test
CONTRATTO = "0x" + "22" * 20
SOL = Path(__file__).parents[2] / "blockchain" / "contracts" / "SafeResale.sol"


def _rapporto(**modifiche) -> VerificationReport:
    dati = {
        "token_id": "0x2a",
        "offer_nonce": 3,
        "buyer": "0x" + "33" * 20,
        "verdict": Verdetto.CONFORME,
        "serial_read": "CW2288-111",
        "serial_match": True,
        "model_similarity": 0.9,
        "scores": {"tallone": 220, "laterale_esterno": 300},
        "decisive_angles": ["tallone"],
        "reason": "È la stessa scarpa.",
        "photo_hashes": {"tallone": "0x01"},
        "pipeline_version": "0.1.0",
        "issued_at": 1_800_000_000,
    }
    return VerificationReport(**dati | modifiche)


@pytest.fixture
def configurata(monkeypatch):
    monkeypatch.setattr(get_settings(), "verifier_private_key", SecretStr(CHIAVE))
    monkeypatch.setattr(get_settings(), "chain_id", 31337)
    monkeypatch.setattr(get_settings(), "contract_address", CONTRATTO)


def _chi_ha_firmato(firmato, verdetto: int) -> str:
    """L'indirizzo ricavato dalla firma, come fa il contratto."""
    messaggio = {
        "idCertificato": 0x2A,
        "verdetto": verdetto,
        "hashRapporto": bytes.fromhex(firmato.hash[2:]),
        "scadenza": firmato.scadenza,
    }
    busta = encode_typed_data(dominio(get_settings()), TIPO, messaggio)
    return Account.recover_message(busta, signature=firmato.firma)


@pytest.mark.parametrize(
    ("verdetto", "numero"),
    [(Verdetto.CONFORME, 0), (Verdetto.INCERTO, 1), (Verdetto.NON_CONFORME, 2)],
)
def test_la_firma_e_del_servizio(configurata, verdetto, numero):
    firmato = firma(_rapporto(verdict=verdetto))

    assert _chi_ha_firmato(firmato, numero) == indirizzo_verificatore()
    assert _chi_ha_firmato(firmato, (numero + 1) % 3) != indirizzo_verificatore()


def test_l_hash_si_ricalcola_dal_testo():
    firmato = firma(_rapporto())

    assert firmato.hash == "0x" + keccak(text=firmato.testo).hex()
    assert "È la stessa" in firmato.testo and ": " not in firmato.testo


def test_hash_uguale_solo_a_parita_di_contenuto():
    scambiati = {"laterale_esterno": 300, "tallone": 220}  # stesso contenuto, altro ordine

    assert firma(_rapporto()).hash == firma(_rapporto(scores=scambiati)).hash
    assert firma(_rapporto()).hash != firma(_rapporto(buyer="0x" + "44" * 20)).hash


def test_scadenza_dopo_15_minuti():
    assert firma(_rapporto()).scadenza == 1_800_000_000 + 15 * 60


def test_senza_chiave_il_rapporto_non_e_firmato(monkeypatch):
    monkeypatch.setattr(get_settings(), "verifier_private_key", None)

    assert firma(_rapporto()).firma is None
    assert indirizzo_verificatore() is None


def _impostazioni(**valori) -> Settings:
    return Settings(_env_file=None, **valori)


def test_configurazione_incompleta_o_sbagliata():
    with pytest.raises(ValidationError, match="CHAIN_ID"):
        _impostazioni(verifier_private_key=CHIAVE)
    with pytest.raises(ValidationError) as errore:
        _impostazioni(verifier_private_key="segreto", chain_id=1, contract_address=CONTRATTO)
    assert "segreto" not in str(errore.value)  # la chiave non finisce nei log
    assert _impostazioni(verifier_private_key="", chain_id="").verifier_private_key is None


@pytest.mark.skipif(not SOL.exists(), reason="serve il contratto nel monorepo")
def test_campi_uguali_a_quelli_del_contratto():
    campi = ",".join(f"{c['type']} {c['name']}" for c in TIPO["RapportoVerifica"])
    sorgente = SOL.read_text(encoding="utf-8")

    assert f'"RapportoVerifica({campi})"' in sorgente
    assert 'EIP712("SafeResale", "1")' in sorgente
    enum = re.search(r"enum Verdetto \{([^}]*)\}", sorgente)[1]
    assert re.findall(r"\w+", enum) == ["Conforme", "Incerto", "NonConforme"]
