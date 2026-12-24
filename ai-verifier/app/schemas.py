"""Formato delle richieste e delle risposte del servizio (contratto con backend e app).

In Python i campi sono in snake_case; nel JSON scambiato con il backend (JavaScript)
diventano camelCase, per esempio `pipeline_version` -> `pipelineVersion`.
Il formato completo è descritto in `docs/API.md`.
"""

from enum import StrEnum

from pydantic import BaseModel, ConfigDict
from pydantic.alias_generators import to_camel


class CamelModel(BaseModel):
    """Base comune: JSON in camelCase, ma si può costruire anche con i nomi Python."""

    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)


class Verdetto(StrEnum):
    """I tre esiti possibili della verifica visiva (RS-5.6, RS-5.7, RS-5.8)."""

    CONFORME = "CONFORME"
    NON_CONFORME = "NON_CONFORME"
    INCERTO = "INCERTO"


class HealthResponse(CamelModel):
    """Risposta di GET /health."""

    status: str
    pipeline_version: str
    verifier_address: str | None = None  # None se la firma non è configurata


class QualityResponse(CamelModel):
    """Risposta di POST /quality: la foto è utilizzabile? Se no, perché e cosa fare (RS-5.3)."""

    ok: bool
    reason: str | None = None
    action: str | None = None


class VerificationReport(CamelModel):
    """Rapporto di verifica (RS-5.10). Il suo hash viene firmato con EIP-712."""

    token_id: str
    offer_nonce: int
    buyer: str
    verdict: Verdetto
    serial_read: str | None
    serial_match: bool
    model_similarity: float
    scores: dict[str, int]
    decisive_angles: list[str]
    reason: str
    photo_hashes: dict[str, str]
    pipeline_version: str
    issued_at: int


class VerifyResponse(CamelModel):
    """Risposta di POST /verify: rapporto firmato e mappe delle differenze (JPEG in base64)."""

    report: VerificationReport
    report_json: str  # il testo esatto da cui è calcolato report_hash
    report_hash: str
    expires_at: int
    signature: str | None  # None se la firma non è configurata
    heatmaps: dict[str, str] = {}
