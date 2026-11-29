"""Regole comuni del dataset, condivise da ingest.py e check_dataset.py.

Vedi il protocollo di raccolta: sessione R (riferimento, 1 scatto per angolazione)
e sessioni V1–V4 (verifica, 2 scatti per angolazione).
"""

import csv
import re
from pathlib import Path

SESSIONI = ["R", "V1", "V2", "V3", "V4"]

# Righe del foglio "SafeResale_scarpe" esportato in CSV
COLONNE_SCARPE = ["proprietario", "scarpa", "modello", "codice_etichetta", "gemella_di"]

# Esempio: obj03_V2_texture_punta_2.jpg
NOME_FILE = re.compile(
    r"^(?P<obj_id>obj\d{2})_(?P<sessione>R|V[1-4])_(?P<angolazione>[a-z_]+)_(?P<scatto>\d)\.jpg$"
)


def scatti_per_angolazione(sessione: str) -> int:
    """Quante foto per angolazione si scattano in una sessione: 1 in R, 2 in V1–V4."""
    if sessione not in SESSIONI:
        raise ValueError(f"Sessione '{sessione}' sconosciuta. Valide: {', '.join(SESSIONI)}")
    return 1 if sessione == "R" else 2


def nome_file(obj_id: str, sessione: str, angolazione: str, scatto: int) -> str:
    """Costruisce il nome standard di una foto del dataset."""
    return f"{obj_id}_{sessione}_{angolazione}_{scatto}.jpg"


def lato_da_nome(scarpa: str) -> str:
    """Ricava il lato dal suffisso del nome della cartella (es. AF1usate_sx -> sx)."""
    suffisso = scarpa.rsplit("_", 1)[-1].lower()
    return suffisso if suffisso in ("sx", "dx") else ""


def normalizza_intestazione(testo: str) -> str:
    """Rende standard un'intestazione del foglio.

    Esempio: "scarpa (= nome cartella su Drive)" -> "scarpa", "gemella di" -> "gemella_di".
    """
    return testo.split("(")[0].strip().lower().replace(" ", "_")


def leggi_csv(path: Path) -> list[dict[str, str]]:
    """Legge un CSV (anche con BOM, come quelli esportati da Excel o Google Fogli)."""
    with path.open(encoding="utf-8-sig", newline="") as file:
        return list(csv.DictReader(file))


def scrivi_csv(path: Path, righe: list[dict[str, str]], colonne: list[str]) -> None:
    """Scrive un CSV in UTF-8 con le colonne nell'ordine dato."""
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="") as file:
        writer = csv.DictWriter(file, fieldnames=colonne)
        writer.writeheader()
        writer.writerows(righe)
