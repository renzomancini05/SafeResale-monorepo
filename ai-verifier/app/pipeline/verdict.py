"""Verdetto finale (stadio 7 della pipeline, RS-5.6–5.9).

Unisce i tre controlli già fatti: codice dell'etichetta (OCR), modello (DINOv2) e
dettagli dell'esemplare (inlier di SuperPoint + LightGlue). Nel dubbio dice INCERTO.
"""

from dataclasses import dataclass

from app.config import get_settings
from app.schemas import Verdetto


@dataclass(frozen=True)
class Soglie:
    """Limiti del verdetto: da `acc` in su va bene, sotto `rif` è un'altra scarpa."""

    locale_acc: float
    locale_rif: float
    globale_acc: float
    globale_rif: float


@dataclass(frozen=True)
class Esito:
    """Il verdetto, perché è stato preso e quali angolazioni lo hanno deciso."""

    verdetto: Verdetto
    motivo: str
    angolazioni: list[str]


def soglie_configurate() -> Soglie:
    """Le soglie lette dalla configurazione (file .env)."""
    impostazioni = get_settings()
    return Soglie(
        locale_acc=impostazioni.verdetto_locale_acc,
        locale_rif=impostazioni.verdetto_locale_rif,
        globale_acc=impostazioni.verdetto_globale_acc,
        globale_rif=impostazioni.verdetto_globale_rif,
    )


def decidi(
    codice_letto: str | None,
    codice_uguale: bool,
    somiglianza: float,
    punteggi: dict[str, float],
    soglie: Soglie | None = None,
) -> Esito:
    """Decide il verdetto.

    Args:
        codice_letto: il codice trovato sull'etichetta, None se non si legge.
        codice_uguale: True se è quello registrato nel certificato.
        somiglianza: somiglianza DINOv2 con le foto di riferimento, media delle angolazioni.
        punteggi: inlier per angolazione (esclusa l'etichetta).
        soglie: di default quelle della configurazione.
    """
    if not punteggi:
        raise ValueError("serve almeno un punteggio")
    soglie = soglie or soglie_configurate()

    diverse = [a for a, p in punteggi.items() if p < soglie.locale_rif]
    motivi = []
    if codice_letto is not None and not codice_uguale:
        motivi.append(f"il codice sull'etichetta ({codice_letto}) non è quello registrato")
    if somiglianza < soglie.globale_rif:
        motivi.append("il modello della scarpa non è quello registrato")
    if diverse:
        motivi.append("i dettagli non corrispondono all'esemplare registrato")
    if motivi:
        return Esito(Verdetto.NON_CONFORME, _frase(motivi), diverse)

    dubbie = [a for a, p in punteggi.items() if p < soglie.locale_acc]
    if codice_letto is None:
        motivi.append("il codice sull'etichetta non è leggibile")
    if somiglianza < soglie.globale_acc:
        motivi.append("il modello della scarpa non è riconosciuto con certezza")
    if dubbie:
        motivi.append("alcuni dettagli non bastano per confermare l'esemplare")
    if motivi:
        return Esito(Verdetto.INCERTO, _frase(motivi), dubbie)

    motivo = "Codice, modello e dettagli corrispondono all'esemplare registrato."
    return Esito(Verdetto.CONFORME, motivo, list(punteggi))


def _frase(motivi: list[str]) -> str:
    """Unisce i motivi in una frase con la maiuscola e il punto."""
    testo = "; ".join(motivi)
    return testo[0].upper() + testo[1:] + "."
