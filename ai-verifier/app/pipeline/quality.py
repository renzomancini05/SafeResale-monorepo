"""Controllo di qualità di una foto: esposizione e sfocatura (RS-5.3)."""

from dataclasses import dataclass

import cv2
import numpy as np

from app.config import get_settings
from app.schemas import QualityResponse

LATO_ANALISI = 1024  # le misure si fanno sempre sulla foto ridotta a questo lato lungo
GRIGLIA = 4  # per la nitidezza la foto si divide in 4x4 riquadri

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
    """Limiti oltre i quali la foto va rifatta."""

    nitidezza_min: float
    luminosita_min: float
    luminosita_max: float
    bruciati_max: float
    neri_max: float
    luminosita_penombra: float


@dataclass(frozen=True)
class Misure:
    """I numeri misurati su una foto."""

    nitidezza: float  # Laplaciano del riquadro più nitido: bassa = foto mossa o sfocata
    luminosita: float  # media dei grigi, da 0 (nero) a 255 (bianco)
    bruciati: float  # frazione di pixel quasi bianchi
    neri: float  # frazione di pixel quasi neri


def soglie_configurate() -> Soglie:
    """Le soglie lette dalla configurazione (file .env)."""
    impostazioni = get_settings()
    return Soglie(
        nitidezza_min=impostazioni.qualita_nitidezza_min,
        luminosita_min=impostazioni.qualita_luminosita_min,
        luminosita_max=impostazioni.qualita_luminosita_max,
        bruciati_max=impostazioni.qualita_bruciati_max,
        neri_max=impostazioni.qualita_neri_max,
        luminosita_penombra=impostazioni.qualita_luminosita_penombra,
    )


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


def nitidezza(grigio: np.ndarray) -> float:
    """Varianza del Laplaciano nel riquadro più nitido: basta che la scarpa sia a fuoco."""
    bordi = cv2.Laplacian(grigio, cv2.CV_64F)
    return max(
        float(riquadro.var())
        for fascia in np.array_split(bordi, GRIGLIA, axis=0)
        for riquadro in np.array_split(fascia, GRIGLIA, axis=1)
    )


def misura(grigio: np.ndarray) -> Misure:
    """Calcola nitidezza ed esposizione di una foto in grigio."""
    piccola = riduci(grigio)
    return Misure(
        nitidezza=nitidezza(piccola),
        luminosita=float(piccola.mean()),
        bruciati=float((piccola >= 250).mean()),
        neri=float((piccola <= 5).mean()),
    )


def problema(misure: Misure, soglie: Soglie | None = None) -> str | None:
    """Restituisce il difetto della foto ("scura", "bruciata", "mossa") o None se va bene."""
    soglie = soglie or soglie_configurate()
    if misure.luminosita < soglie.luminosita_min or misure.neri > soglie.neri_max:
        return "scura"
    if misure.luminosita > soglie.luminosita_max or misure.bruciati > soglie.bruciati_max:
        return "bruciata"
    if misure.nitidezza < soglie.nitidezza_min:
        # in penombra i bordi si vedono poco: la causa è la luce, non il movimento
        return "scura" if misure.luminosita < soglie.luminosita_penombra else "mossa"
    return None


def controlla(dati: bytes, soglie: Soglie | None = None) -> QualityResponse:
    """Dice se la foto è utilizzabile e, se no, perché e cosa fare."""
    difetto = problema(misura(leggi_grigio(dati)), soglie)
    if difetto is None:
        return QualityResponse(ok=True)
    motivo, azione = MESSAGGI[difetto]
    return QualityResponse(ok=False, reason=motivo, action=azione)
