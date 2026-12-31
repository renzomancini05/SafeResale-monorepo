"""Applicazione FastAPI del servizio di verifica visiva."""

from typing import Annotated

from fastapi import FastAPI, File, Form, HTTPException, UploadFile

from app.angles import Categoria, angle_ids, get_category
from app.config import get_settings
from app.pipeline.quality import controlla
from app.pipeline.verify import FotoDaRifare, verifica
from app.report import firma, indirizzo_verificatore
from app.schemas import HealthResponse, QualityResponse, VerifyResponse
from app.storage import StorageNonDisponibile, foto_riferimento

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
    return HealthResponse(
        status="ok",
        pipeline_version=get_settings().pipeline_version,
        verifier_address=indirizzo_verificatore(),
    )


@app.get("/angles/{categoria}", response_model=Categoria)
def angles(categoria: str) -> Categoria:
    """Restituisce le angolazioni da fotografare per una categoria (RS-2.4, RS-5.2).

    L'app le usa per guidare la fotocamera: titolo, istruzioni e distanza di ogni scatto.
    """
    try:
        return get_category(categoria)
    except KeyError as errore:
        raise HTTPException(status_code=404, detail=str(errore)) from errore


@app.post("/quality", response_model=QualityResponse)
def quality(
    image: Annotated[UploadFile, File()],
    category: Annotated[str, Form()],
    angle: Annotated[str, Form()],
) -> QualityResponse:
    """Controlla una foto appena scattata e, se non va, dice perché e cosa fare (RS-5.3)."""
    try:
        angolazioni = angle_ids(category)
    except KeyError as errore:
        raise HTTPException(status_code=404, detail=str(errore)) from errore
    if angle not in angolazioni:
        raise HTTPException(
            status_code=422, detail=f"Angolazione '{angle}' non prevista per '{category}'"
        )
    try:
        return controlla(image.file.read())
    except ValueError as errore:
        raise HTTPException(status_code=422, detail=str(errore)) from errore


@app.post("/verify", response_model=VerifyResponse)
def verify(
    token_id: Annotated[str, Form(alias="tokenId", pattern=r"^0x[0-9a-fA-F]{1,64}$")],
    offer_nonce: Annotated[int, Form(alias="offerNonce", ge=0)],
    buyer: Annotated[str, Form(pattern=r"^0x[0-9a-fA-F]{40}$")],
    category: Annotated[str, Form()],
    expected_serial: Annotated[str, Form(alias="expectedSerial", min_length=1, max_length=120)],
    laterale_esterno: Annotated[UploadFile, File()],
    tallone: Annotated[UploadFile, File()],
    etichetta_seriale: Annotated[UploadFile, File()],
    texture_punta: Annotated[UploadFile, File()],
    cuciture_tallone: Annotated[UploadFile, File()],
) -> VerifyResponse:
    """Confronta le foto del compratore con quelle del certificato e dà il verdetto (RS-5.x).

    Le foto ricevute non vengono salvate: si cancellano a fine richiesta, anche in caso di
    errore (RNF-DAT-05).
    """
    ricevute = {
        "laterale_esterno": laterale_esterno,
        "tallone": tallone,
        "etichetta_seriale": etichetta_seriale,
        "texture_punta": texture_punta,
        "cuciture_tallone": cuciture_tallone,
    }
    try:
        foto = {nome: ricevute[nome].file.read() for nome in angle_ids(category)}
        rapporto, heatmap = verifica(
            foto,
            foto_riferimento(token_id, list(foto)),
            token_id=token_id,
            offer_nonce=offer_nonce,
            buyer=buyer,
            category=category,
            expected_serial=expected_serial,
        )
        firmato = firma(rapporto)
        return VerifyResponse(
            report=rapporto,
            report_json=firmato.testo,
            report_hash=firmato.hash,
            expires_at=firmato.scadenza,
            signature=firmato.firma,
            heatmaps=heatmap,
        )
    except KeyError as errore:
        raise HTTPException(status_code=404, detail=str(errore)) from errore
    except FileNotFoundError as errore:
        raise HTTPException(
            status_code=404, detail="Foto di riferimento non trovate per questo certificato"
        ) from errore
    except StorageNonDisponibile as errore:
        raise HTTPException(
            status_code=503, detail="Archivio delle foto non disponibile"
        ) from errore
    except FotoDaRifare as errore:
        raise HTTPException(status_code=422, detail=errore.dettagli) from errore
    except ValueError as errore:
        raise HTTPException(status_code=422, detail=str(errore)) from errore
    finally:
        for file in ricevute.values():
            file.file.close()  # il file temporaneo sparisce dal disco
