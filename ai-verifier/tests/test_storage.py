"""Test della lettura delle foto di riferimento (app/storage.py)."""

from types import SimpleNamespace

import pytest
import urllib3
from minio.error import S3Error

from app import storage
from app.config import get_settings
from app.storage import StorageNonDisponibile, foto_riferimento, nome_cartella

CARTELLA = "0x" + "0" * 62 + "2a"


def _errore_s3(codice: str) -> S3Error:
    return S3Error(None, codice, "messaggio", None, None, None)


@pytest.fixture
def s3(monkeypatch):
    """Uno storage finto: un dizionario nome -> contenuto."""
    file = {}

    def leggi(bucket, nome):
        contenuto = file.get(nome, _errore_s3("NoSuchKey"))
        if isinstance(contenuto, Exception):
            raise contenuto
        return SimpleNamespace(
            read=lambda: contenuto, close=lambda: None, release_conn=lambda: None
        )

    monkeypatch.setattr(get_settings(), "storage_endpoint", "storage:9000")
    monkeypatch.setattr(storage, "_client", lambda: SimpleNamespace(get_object=leggi))
    return file


@pytest.mark.parametrize("token", ["0x2a", "0x2A", "0x002a", CARTELLA])
def test_stesso_certificato_stessa_cartella(token):
    assert nome_cartella(token) == CARTELLA


def test_legge_dallo_storage(s3):
    s3[f"{CARTELLA}/tallone.jpg"] = b"foto"

    assert foto_riferimento("0x2A", ["tallone"]) == {"tallone": b"foto"}


def test_foto_che_manca(s3):
    with pytest.raises(FileNotFoundError):
        foto_riferimento("0x2a", ["tallone"])


@pytest.mark.parametrize(
    "errore", [_errore_s3("AccessDenied"), urllib3.exceptions.HTTPError("spento")]
)
def test_storage_che_non_risponde(s3, errore):
    s3[f"{CARTELLA}/tallone.jpg"] = errore

    with pytest.raises(StorageNonDisponibile):
        foto_riferimento("0x2a", ["tallone"])


def test_senza_endpoint_usa_la_cartella(tmp_path, monkeypatch):
    (tmp_path / CARTELLA).mkdir()
    (tmp_path / CARTELLA / "tallone.jpg").write_bytes(b"locale")
    monkeypatch.setattr(get_settings(), "storage_endpoint", None)
    monkeypatch.setattr(get_settings(), "riferimenti_dir", str(tmp_path))

    assert foto_riferimento("0x2a", ["tallone"]) == {"tallone": b"locale"}
