"""Lettura delle foto di riferimento, una per angolazione: {tokenId}/{angolazione}.jpg.

Si leggono dallo storage privato compatibile S3, con un utente che può solo leggere.
Senza STORAGE_ENDPOINT si usa la cartella locale RIFERIMENTI_DIR (prove e sviluppo).
"""

from functools import cache
from pathlib import Path

import urllib3
from minio import Minio
from minio.error import MinioException, S3Error

from app.config import get_settings


class StorageNonDisponibile(RuntimeError):
    """Lo storage non risponde o rifiuta le credenziali: non è colpa della richiesta."""


def nome_cartella(token_id: str) -> str:
    """Il tokenId in forma unica: 0x e 64 cifre esadecimali minuscole."""
    return f"0x{int(token_id, 16):064x}"


@cache
def _client() -> Minio:
    impostazioni = get_settings()
    return Minio(
        impostazioni.storage_endpoint,
        access_key=impostazioni.storage_access_key,
        secret_key=impostazioni.storage_secret_key.get_secret_value(),
        secure=False,  # rete interna di Docker
        region="us-east-1",
        http_client=urllib3.PoolManager(timeout=urllib3.Timeout(connect=3, read=20), retries=1),
    )


def _scarica(nome: str) -> bytes:
    """Un file dallo storage S3."""
    try:
        risposta = _client().get_object(get_settings().storage_bucket, nome)
        try:
            return risposta.read()
        finally:
            risposta.close()
            risposta.release_conn()
    except S3Error as errore:
        if errore.code == "NoSuchKey":
            raise FileNotFoundError(nome) from errore
        raise StorageNonDisponibile(errore.code) from errore
    except (MinioException, urllib3.exceptions.HTTPError) as errore:
        raise StorageNonDisponibile(type(errore).__name__) from errore


def foto_riferimento(token_id: str, angolazioni: list[str]) -> dict[str, bytes]:
    """Le foto scattate all'emissione del certificato.

    Raises:
        FileNotFoundError: se manca anche una sola foto.
        StorageNonDisponibile: se lo storage non risponde.
    """
    cartella = nome_cartella(token_id)
    if get_settings().storage_endpoint:
        return {a: _scarica(f"{cartella}/{a}.jpg") for a in angolazioni}
    locale = Path(get_settings().riferimenti_dir) / cartella
    return {a: (locale / f"{a}.jpg").read_bytes() for a in angolazioni}
