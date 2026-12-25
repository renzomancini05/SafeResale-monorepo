"""Configurazione del servizio di verifica.

Tutti i parametri (versione della pipeline, e in seguito soglie, chiavi e indirizzi)
si leggono dalle variabili d'ambiente o dal file `.env`, mai dal codice (RNF-MAN-03).
"""

import re
from functools import lru_cache
from typing import Self

from pydantic import Field, SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Impostazioni del servizio lette dall'ambiente o dal file `.env`."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        hide_input_in_errors=True,  # un errore non deve mai mostrare la chiave
    )

    pipeline_version: str = "0.1.0"

    # Foto di riferimento: dallo storage S3, oppure da una cartella se l'endpoint non c'è
    storage_endpoint: str | None = None
    storage_access_key: str = ""
    storage_secret_key: SecretStr = SecretStr("")
    storage_bucket: str = "foto-riferimento"
    riferimenti_dir: str = "data/riferimenti"

    # Firma dei rapporti: senza chiave /verify funziona, ma il contratto non accetta il verdetto
    verifier_private_key: SecretStr | None = None
    chain_id: int | None = None
    contract_address: str | None = Field(default=None, pattern=r"^0x[0-9a-fA-F]{40}$")
    rapporto_durata_secondi: int = 900  # 15 minuti: limita il riuso di un rapporto

    # Soglie del controllo di qualità, tarate con eval/eval_quality.py
    qualita_nitidezza_min: float = 120.0
    qualita_luminosita_min: float = 30.0
    qualita_luminosita_max: float = 170.0
    qualita_bruciati_max: float = 0.02
    qualita_neri_max: float = 0.50
    qualita_luminosita_penombra: float = 65.0

    # Soglie del verdetto, tarate sulle sessioni V1-V2 con eval/calibrate.py
    verdetto_locale_acc: float = 80.0  # inlier di SuperPoint
    verdetto_locale_rif: float = 60.0
    verdetto_globale_acc: float = 0.74  # somiglianza DINOv2
    verdetto_globale_rif: float = 0.67

    @field_validator(
        "verifier_private_key", "chain_id", "contract_address", "storage_endpoint", mode="before"
    )
    @classmethod
    def _vuoto_vuol_dire_assente(cls, valore: object) -> object:
        """Nel file .env una riga come `CHAIN_ID=` vale come non scritta."""
        return None if valore == "" else valore

    @field_validator("verifier_private_key")
    @classmethod
    def _chiave_valida(cls, chiave: SecretStr | None) -> SecretStr | None:
        if chiave and not re.fullmatch(r"0x[0-9a-fA-F]{64}", chiave.get_secret_value()):
            raise ValueError("deve essere 0x seguito da 64 cifre esadecimali")
        return chiave

    @model_validator(mode="after")
    def _firma_completa(self) -> Self:
        """Con la chiave servono anche rete e contratto: meglio un errore subito all'avvio."""
        if self.verifier_private_key and not (self.chain_id and self.contract_address):
            raise ValueError("con VERIFIER_PRIVATE_KEY servono CHAIN_ID e CONTRACT_ADDRESS")
        return self


@lru_cache
def get_settings() -> Settings:
    """Restituisce le impostazioni, lette una sola volta all'avvio."""
    return Settings()
