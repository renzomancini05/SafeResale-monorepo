"""Lettura delle angolazioni per categoria dal file `angles.yaml` (RS-2.4)."""

from functools import lru_cache
from pathlib import Path
from typing import Literal

import yaml
from pydantic import BaseModel

ANGLES_FILE = Path(__file__).with_name("angles.yaml")


class Angolazione(BaseModel):
    """Una delle foto da scattare: cosa inquadrare e a cosa serve."""

    id: str
    titolo: str
    istruzioni: str
    distanza_cm: int
    ruolo: Literal["modello", "seriale", "dettaglio"]


class Categoria(BaseModel):
    """Le regole di scatto di una categoria di oggetti (es. sneaker)."""

    scarpa: Literal["destra", "sinistra"]
    angolazioni: list[Angolazione]


@lru_cache
def load_categories(path: Path = ANGLES_FILE) -> dict[str, Categoria]:
    """Legge e valida tutte le categorie dal file YAML.

    Args:
        path: percorso del file YAML (di default `app/angles.yaml`).

    Returns:
        Un dizionario nome categoria -> regole di scatto.
    """
    raw = yaml.safe_load(path.read_text(encoding="utf-8"))
    return {nome: Categoria.model_validate(dati) for nome, dati in raw.items()}


def get_category(categoria: str) -> Categoria:
    """Restituisce le regole di una categoria.

    Raises:
        KeyError: se la categoria non esiste nel file.
    """
    categorie = load_categories()
    if categoria not in categorie:
        disponibili = ", ".join(sorted(categorie))
        raise KeyError(f"Categoria '{categoria}' sconosciuta. Disponibili: {disponibili}")
    return categorie[categoria]


def angle_ids(categoria: str) -> list[str]:
    """Restituisce gli id delle angolazioni di una categoria, nell'ordine di scatto."""
    return [a.id for a in get_category(categoria).angolazioni]
