"""Hash e firma EIP-712 del rapporto di verifica (RS-5.10).

Lo smart contract accetta un verdetto solo se è firmato dal servizio: i campi firmati e il
dominio devono essere identici a quelli di SafeResale.sol.
"""

import json
from dataclasses import dataclass

from eth_account import Account
from eth_utils import keccak

from app.config import Settings, get_settings
from app.schemas import Verdetto, VerificationReport

TIPO = {
    "RapportoVerifica": [
        {"name": "idCertificato", "type": "uint256"},
        {"name": "verdetto", "type": "uint8"},
        {"name": "hashRapporto", "type": "bytes32"},
        {"name": "scadenza", "type": "uint256"},
    ]
}
NUMERO_VERDETTO = {Verdetto.CONFORME: 0, Verdetto.INCERTO: 1, Verdetto.NON_CONFORME: 2}


@dataclass(frozen=True)
class RapportoFirmato:
    """Ciò che serve al contratto, più il testo da conservare per ricontrollare l'hash."""

    testo: str
    hash: str
    scadenza: int
    firma: str | None  # None se la firma non è configurata


def testo_canonico(rapporto: VerificationReport) -> str:
    """Il rapporto in JSON con chiavi ordinate e senza spazi: stesso contenuto, stesso testo."""
    dati = rapporto.model_dump(by_alias=True, mode="json")
    return json.dumps(dati, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def dominio(impostazioni: Settings) -> dict:
    """Il dominio EIP-712: lega la firma a un contratto preciso su una rete precisa."""
    return {
        "name": "SafeResale",
        "version": "1",
        "chainId": impostazioni.chain_id,
        "verifyingContract": impostazioni.contract_address,
    }


def firma(rapporto: VerificationReport) -> RapportoFirmato:
    """Calcola l'hash del rapporto e lo firma con la chiave del servizio."""
    impostazioni = get_settings()
    testo = testo_canonico(rapporto)
    impronta = keccak(text=testo)
    scadenza = rapporto.issued_at + impostazioni.rapporto_durata_secondi
    firmato = None
    if impostazioni.verifier_private_key:
        messaggio = {
            "idCertificato": int(rapporto.token_id, 16),
            "verdetto": NUMERO_VERDETTO[rapporto.verdict],
            "hashRapporto": impronta,
            "scadenza": scadenza,
        }
        chiave = impostazioni.verifier_private_key.get_secret_value()
        busta = Account.sign_typed_data(chiave, dominio(impostazioni), TIPO, messaggio)
        firmato = "0x" + bytes(busta.signature).hex()
    return RapportoFirmato(testo, "0x" + impronta.hex(), scadenza, firmato)


def indirizzo_verificatore() -> str | None:
    """L'indirizzo pubblico del servizio, da registrare nel contratto come verificatore."""
    chiave = get_settings().verifier_private_key
    return Account.from_key(chiave.get_secret_value()).address if chiave else None
