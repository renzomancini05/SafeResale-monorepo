"""Configurazione del servizio di verifica.

Tutti i parametri (versione della pipeline, e in seguito soglie, chiavi e indirizzi)
si leggono dalle variabili d'ambiente o dal file `.env`, mai dal codice (RNF-MAN-03).
"""

from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Impostazioni del servizio lette dall'ambiente o dal file `.env`."""

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    pipeline_version: str = "0.1.0"

    # Soglie del controllo di qualità, tarate con eval/eval_quality.py
    qualita_nitidezza_min: float = 120.0
    qualita_luminosita_min: float = 30.0
    qualita_luminosita_max: float = 170.0
    qualita_bruciati_max: float = 0.02
    qualita_neri_max: float = 0.50
    qualita_luminosita_penombra: float = 65.0


@lru_cache
def get_settings() -> Settings:
    """Restituisce le impostazioni, lette una sola volta all'avvio."""
    return Settings()
