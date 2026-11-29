"""Applicazione FastAPI del servizio di verifica visiva."""

from fastapi import FastAPI, HTTPException

from app.angles import Categoria, get_category
from app.config import get_settings
from app.schemas import HealthResponse

app = FastAPI(
    title="SafeResale ai-verifier",
    description="Servizio di verifica visiva delle sneaker (SRS §3.1.5).",
    version=get_settings().pipeline_version,
)


@app.get("/health", response_model=HealthResponse)
def health() -> HealthResponse:
    """Indica che il servizio è acceso e quale versione della pipeline sta usando.

    Non decide se fare la verifica: la scelta è del compratore (RS-4.6).
    Serve all'app per avvisare il compratore se il servizio non risponde (RNF-AFF-02)
    e a Docker per controllare che il container sia partito.
    """
    return HealthResponse(status="ok", pipeline_version=get_settings().pipeline_version)


@app.get("/angles/{categoria}", response_model=Categoria)
def angles(categoria: str) -> Categoria:
    """Restituisce le angolazioni da fotografare per una categoria (RS-2.4, RS-5.2).

    L'app le usa per guidare la fotocamera: titolo, istruzioni e distanza di ogni scatto.
    """
    try:
        return get_category(categoria)
    except KeyError as errore:
        raise HTTPException(status_code=404, detail=str(errore)) from errore
