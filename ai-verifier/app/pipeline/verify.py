"""Verifica completa: esegue gli stadi della pipeline e prepara il rapporto (RS-5.x)."""

import base64
import time
from dataclasses import dataclass

import cv2
import numpy as np
from eth_utils import keccak

from app.angles import get_category
from app.config import get_settings
from app.pipeline import matcher, ocr
from app.pipeline.alignment import disegna, mappa_differenze, omografia, riporta
from app.pipeline.global_check import impronta, somiglianza
from app.pipeline.quality import controlla, leggi_grigio
from app.pipeline.segmentation import leggi_colore, maschera
from app.pipeline.verdict import decidi
from app.schemas import VerificationReport

AREA_MINIMA = 0.02  # sotto il 2% della foto rembg non ha trovato la scarpa
MIN_INLIER_MAPPA = 12  # con meno punti (altro modello) le foto non si allineano davvero


class FotoDaRifare(ValueError):
    """Una foto non è utilizzabile: dice quale, perché e cosa fare (RS-5.3)."""

    def __init__(self, angolazione: str, motivo: str, azione: str):
        super().__init__(f"{angolazione}: {motivo}")
        self.dettagli = {"angle": angolazione, "reason": motivo, "action": azione}


@dataclass(frozen=True)
class Confronto:
    """Risultato del confronto di una angolazione con il riferimento."""

    punteggio: int
    somiglianza: float
    heatmap: bytes | None  # JPEG; None se le foto non si riescono ad allineare


def hash_foto(dati: bytes) -> str:
    """keccak256 dei byte del file, come lo calcola lo smart contract."""
    return "0x" + keccak(dati).hex()


def controlla_foto(foto: dict[str, bytes]) -> None:
    """Ferma la verifica alla prima foto di qualità insufficiente."""
    for angolazione, dati in foto.items():
        esito = controlla(dati)
        if not esito.ok:
            raise FotoDaRifare(angolazione, esito.reason, esito.action)


def confronta(angolazione: str, nuova: bytes, riferimento: bytes) -> Confronto:
    """Confronta una foto con quella di riferimento, senza lo sfondo."""
    colori = [leggi_colore(nuova), leggi_colore(riferimento)]
    aree = [maschera(c) for c in colori]
    if aree[0].mean() < AREA_MINIMA:
        raise FotoDaRifare(
            angolazione, "Scarpa non riconosciuta nella foto", "Inquadra bene la scarpa e riscatta"
        )
    if aree[1].mean() < AREA_MINIMA:  # meglio un errore che un verdetto sbagliato
        raise RuntimeError(f"foto di riferimento non utilizzabile: {angolazione}")
    a = matcher.estrai(leggi_grigio(nuova), aree[0])
    b = matcher.estrai(leggi_grigio(riferimento), aree[1])
    coppie = matcher.corrispondenze(a, b)
    impronte = [impronta(c, m) for c, m in zip(colori, aree, strict=True)]
    punteggio = matcher.inlier(a, b, coppie)
    matrice = omografia(a, b, coppie) if punteggio >= MIN_INLIER_MAPPA else None
    return Confronto(
        punteggio=punteggio,
        somiglianza=somiglianza(*impronte),
        heatmap=_heatmap(*colori, matrice, aree),
    )


def _heatmap(
    nuova: np.ndarray,
    riferimento: np.ndarray,
    matrice: np.ndarray | None,
    aree: list[np.ndarray],
) -> bytes | None:
    """La mappa sulla foto del compratore: quella di riferimento è privata e non va mostrata."""
    if matrice is None:
        return None
    mappa, valida = mappa_differenze(nuova, riferimento, matrice, aree[1])
    figura = disegna(nuova, *riporta(mappa, valida, matrice, aree[0]))
    return cv2.imencode(".jpg", figura)[1].tobytes()


def verifica(
    foto: dict[str, bytes],
    riferimenti: dict[str, bytes],
    *,
    token_id: str,
    offer_nonce: int,
    buyer: str,
    category: str,
    expected_serial: str,
) -> tuple[VerificationReport, dict[str, str]]:
    """Esegue la pipeline e restituisce il rapporto e le heatmap (JPEG in base64)."""
    controlla_foto(foto)
    confronti: dict[str, Confronto] = {}
    righe: list[str] = []
    for angolazione in get_category(category).angolazioni:
        nome = angolazione.id
        if angolazione.ruolo == "seriale":  # l'etichetta si legge, non si confronta
            righe += ocr.leggi(leggi_colore(foto[nome]))
        else:
            confronti[nome] = confronta(nome, foto[nome], riferimenti[nome])

    letto = ocr.codice_letto(righe, expected_serial)
    uguale = letto is not None and ocr.contiene_codice(righe, expected_serial)
    media = float(np.mean([c.somiglianza for c in confronti.values()]))
    punteggi = {nome: c.punteggio for nome, c in confronti.items()}
    esito = decidi(letto, uguale, media, punteggi)
    rapporto = VerificationReport(
        token_id=token_id,
        offer_nonce=offer_nonce,
        buyer=buyer,
        verdict=esito.verdetto,
        serial_read=letto,
        serial_match=uguale,
        model_similarity=round(media, 4),
        scores=punteggi,
        decisive_angles=esito.angolazioni,
        reason=esito.motivo,
        photo_hashes={nome: hash_foto(dati) for nome, dati in foto.items()},
        pipeline_version=get_settings().pipeline_version,
        issued_at=int(time.time()),
    )
    heatmap = {n: base64.b64encode(c.heatmap).decode() for n, c in confronti.items() if c.heatmap}
    return rapporto, heatmap
