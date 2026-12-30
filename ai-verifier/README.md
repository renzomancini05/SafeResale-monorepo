# ai-verifier — Servizio di verifica visiva

Servizio Python (FastAPI) che confronta le foto scattate dal compratore con le foto
di riferimento registrate all'emissione del certificato e restituisce un verdetto
firmato: conforme, non conforme o incerto (SRS §3.1.5).

Gira su CPU, senza GPU (RNF-VIN-03).

## Struttura
- `app/` — API e configurazione (`angles.yaml`, `config.py`, `main.py`, `report.py`)
- `app/pipeline/` — stadi della pipeline (qualità, segmentazione, DINOv2, OCR, matching, mappa delle differenze, verdetto)
- `eval/` — script di valutazione sul dataset
- `tests/` — test automatici

## Requisiti
- Python 3.11

## Installazione

```bash
python -m venv .venv
source .venv/bin/activate        # su Windows PowerShell: .venv\Scripts\Activate.ps1
pip install -r requirements-dev.txt
pip install --no-deps -r requirements-lightglue.txt
```

*(Per l'esecuzione senza strumenti di test/lint è sufficiente `requirements.txt` al posto di `requirements-dev.txt`.)*

## Configurazione (`.env`)

Copiare `.env.example` in `.env` e impostare i valori necessari:

- `PIPELINE_VERSION`: versione riportata nei rapporti di verifica.
- `STORAGE_ENDPOINT`, `STORAGE_ACCESS_KEY`, `STORAGE_SECRET_KEY`: accesso in sola lettura allo storage S3 delle foto di riferimento (se `STORAGE_ENDPOINT` è vuoto usa `RIFERIMENTI_DIR`).
- `VERIFIER_PRIVATE_KEY`, `CHAIN_ID`, `CONTRACT_ADDRESS`, `RAPPORTO_DURATA_SECONDI`: firma EIP-712 dei rapporti.
- `QUALITA_*` e `VERDETTO_*`: soglie del controllo qualità e del verdetto.

## Avvio locale e controlli

```bash
uvicorn app.main:app --host 0.0.0.0 --port 8000
```

Con Docker Compose dalla root del monorepo il servizio viene avviato automaticamente sulla rete interna Docker (esposto solo su `127.0.0.1:8000`).

Lint e test:

```bash
ruff check .
pytest
```

La documentazione delle API è disponibile in [`docs/API.md`](./docs/API.md).
