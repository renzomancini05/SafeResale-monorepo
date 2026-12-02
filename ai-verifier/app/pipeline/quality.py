"""Controllo di qualità di una foto: esposizione e sfocatura (RS-5.3)."""

from dataclasses import dataclass

import cv2
import numpy as np

from app.schemas import QualityResponse

LATO_ANALISI = 1024  # le misure si fanno sempre sulla foto ridotta a questo lato lungo

MESSAGGI = {
    "scura": (
        "Foto troppo scura",
        "Spostati in un punto più illuminato, senza usare il flash",
    ),
    "bruciata": (
        "Foto troppo chiara o con riflessi",
        "Evita la luce diretta del sole o di una lampada sulla scarpa",
    ),
    "mossa": (
        "Foto mossa o sfocata",
        "Tieni fermo il telefono e tocca lo schermo sulla scarpa per mettere a fuoco",
    ),
}


@dataclass(frozen=True)
class Soglie:
    """Limiti oltre i quali la foto va rifatta (da tarare sulle foto di qualita/)."""

    nitidezza_min: float = 100.0
    luminosita_min: float = 40.0
    luminosita_max: float = 215.0
    bruciati_max: float = 0.20
    neri_max: float = 0.40


@dataclass(frozen=True)
class Misure:
    """I numeri misurati su una foto."""

    nitidezza: float  # varianza del Laplaciano: bassa = foto mossa o sfocata
    luminosita: float  # media dei grigi, da 0 (nero) a 255 (bianco)
    bruciati: float  # frazione di pixel quasi bianchi
    neri: float  # frazione di pixel quasi neri


def leggi_grigio(dati: bytes) -> np.ndarray:
    """Decodifica una foto (JPEG o PNG) in scala di grigi."""
    if not dati:
        raise ValueError("file vuoto")
    grigio = cv2.imdecode(np.frombuffer(dati, np.uint8), cv2.IMREAD_GRAYSCALE)
    if grigio is None:
        raise ValueError("il file non è un'immagine leggibile")
    return grigio


def riduci(grigio: np.ndarray, lato: int = LATO_ANALISI) -> np.ndarray:
    """Riduce la foto a `lato` px sul lato lungo, così le misure non dipendono dal telefono."""
    scala = lato / max(grigio.shape)
    if scala >= 1:
        return grigio
    return cv2.resize(grigio, None, fx=scala, fy=scala, interpolation=cv2.INTER_AREA)


def misura(grigio: np.ndarray) -> Misure:
    """Calcola nitidezza ed esposizione di una foto in grigio."""
    piccola = riduci(grigio)
    return Misure(
        nitidezza=float(cv2.Laplacian(piccola, cv2.CV_64F).var()),
        luminosita=float(piccola.mean()),
        bruciati=float((piccola >= 250).mean()),
        neri=float((piccola <= 5).mean()),
    )


def problema(misure: Misure, soglie: Soglie | None = None) -> str | None:
    """Restituisce il difetto della foto ("scura", "bruciata", "mossa") o None se va bene."""
    soglie = soglie or Soglie()
    if misure.luminosita < soglie.luminosita_min or misure.neri > soglie.neri_max:
        return "scura"
    if misure.luminosita > soglie.luminosita_max or misure.bruciati > soglie.bruciati_max:
        return "bruciata"
    if misure.nitidezza < soglie.nitidezza_min:
        return "mossa"
    return None


def controlla(dati: bytes, soglie: Soglie | None = None) -> QualityResponse:
    """Dice se la foto è utilizzabile e, se no, perché e cosa fare."""
    difetto = problema(misura(leggi_grigio(dati)), soglie)
    if difetto is None:
        return QualityResponse(ok=True)
    motivo, azione = MESSAGGI[difetto]
    return QualityResponse(ok=False, reason=motivo, action=azione)
