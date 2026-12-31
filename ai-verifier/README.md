# ai-verifier — Servizio di verifica visiva

Servizio Python (FastAPI) che confronta le foto scattate dal compratore con le foto
di riferimento registrate all'emissione del certificato e restituisce un verdetto
firmato: conforme, non conforme o incerto (SRS §3.1.5).

Gira su CPU, senza GPU (RNF-VIN-03).

## Struttura
- `app/` — API e configurazione
- `app/pipeline/` — stadi della pipeline (qualità, sfondo, DINOv2, OCR, SuperPoint, mappa delle differenze, verdetto)
- `eval/` — script di valutazione sul dataset
- `tests/` — test automatici
- `docs/` — documentazione

## Avvio con Docker

Dalla cartella principale del progetto, dopo aver copiato `.env.example` in `.env`:

```bash
docker compose up --build ai-verifier
```

Partono il servizio e lo storage delle foto. La prima build scarica anche i modelli, quindi richiede qualche minuto.

- Stato del servizio: http://localhost:8000/health
- Prova delle API dal browser: http://localhost:8000/docs

## Avvio senza Docker

Serve **Python 3.11**. Da `ai-verifier/`:

```bash
py -3.11 -m venv .venv            # Linux e macOS: python3.11 -m venv .venv
.venv\Scripts\activate            # Linux e macOS: source .venv/bin/activate
pip install -r requirements-dev.txt
pip install --no-deps -r requirements-lightglue.txt
copy .env.example .env            # Linux e macOS: cp .env.example .env
uvicorn app.main:app --port 8000
```

LightGlue si installa a parte con `--no-deps`, altrimenti porta una seconda versione di OpenCV.

## Configurazione

Tutto si legge dal file `.env`, mai dal codice. I valori sono spiegati in [.env.example](.env.example).

| Variabili | A cosa servono |
|---|---|
| `STORAGE_*` | storage delle foto di riferimento; senza `STORAGE_ENDPOINT` si usa la cartella `RIFERIMENTI_DIR` |
| `VERIFIER_PRIVATE_KEY`, `CHAIN_ID`, `CONTRACT_ADDRESS` | firma del rapporto; se vuote il servizio funziona, ma il rapporto non è firmato |
| `RAPPORTO_DURATA_SECONDI` | validità del rapporto |
| `QUALITA_*`, `VERDETTO_*` | soglie, tarate sul dataset |

La chiave privata è segreta: il file `.env` non va su GitHub.

## Test e stile

```bash
pytest
ruff check .
ruff format --check .
```

GitHub esegue `pytest` e `ruff check` a ogni PR che modifica questa cartella.

## Valutazione

Metodo, risultati, limiti e comandi per rifare le misure sono nel [rapporto di valutazione](docs/rapporto_valutazione.md). Il dataset non è nel repository.

## Altri documenti
- [Specifica dell'interfaccia](docs/API.md)
- [Licenze di librerie e modelli](../LICENSES.md): i pesi di SuperPoint **non sono per uso commerciale**
