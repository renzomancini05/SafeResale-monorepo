# ai-verifier — Specifica dell'interfaccia (v0.1)

Contratto tra il **servizio di verifica visiva** e chi lo usa: backend, app e smart contract.
Riferimenti: SRS §3.1.5 (RS-5.x), RS-2.4, RS-2.5, RNF-AFF-02, RNF-ICO-01/02, RNF-SIC-03/07.

- **Formato:** JSON UTF-8. Le foto si inviano come `multipart/form-data` (RNF-ICO-02).
- **Nomi dei campi JSON:** in camelCase (`pipelineVersion`, `tokenId`…).
- **Documentazione interattiva:** con il servizio acceso, `GET /docs`.
- **Quando si chiama `/verify`:** **solo se il compratore sceglie di fare la verifica** (RS-4.6). Il servizio non decide se la cessione può avvenire: produce un verdetto firmato che backend e contratto registrano.

| Endpoint | Stato | A cosa serve |
|---|---|---|
| `GET /health` | ✅ disponibile | sapere se il servizio è acceso |
| `GET /angles/{categoria}` | ✅ disponibile | sapere quali foto scattare e come |
| `POST /quality` | ✅ disponibile | controllare subito una singola foto |
| `POST /verify` | in sviluppo (12/12) | verifica completa → rapporto firmato |

---

## GET /health

```json
{ "status": "ok", "pipelineVersion": "0.1.0" }
```
- Se non risponde o va in errore, l'app avvisa il compratore che la verifica non è disponibile: può riprovare o procedere senza verifica (RNF-AFF-02).

## GET /angles/{categoria}

Le angolazioni da fotografare, nell'ordine di scatto (RS-2.4, RS-5.2). Nel prototipo l'unica categoria è `sneaker`.

```json
{
  "scarpa": "destra",
  "angolazioni": [
    { "id": "laterale_esterno",  "titolo": "Lato esterno", "istruzioni": "…", "distanza_cm": 40, "ruolo": "modello" },
    { "id": "tallone",           "titolo": "Tallone", "istruzioni": "…", "distanza_cm": 30, "ruolo": "modello" },
    { "id": "etichetta_seriale", "titolo": "Etichetta interna", "istruzioni": "…", "distanza_cm": 10, "ruolo": "seriale" },
    { "id": "texture_punta",     "titolo": "Primo piano della punta", "istruzioni": "…", "distanza_cm": 8, "ruolo": "dettaglio" },
    { "id": "cuciture_tallone",  "titolo": "Primo piano delle cuciture", "istruzioni": "…", "distanza_cm": 8, "ruolo": "dettaglio" }
  ]
}
```
- `scarpa`: il certificato è del paio, ma si fotografa **sempre la scarpa destra**, sia all'emissione sia alla verifica.
- Categoria inesistente → `404`.
- Fonte unica: `app/angles.yaml`.

## POST /quality

Controlla una foto appena scattata, all'emissione (RS-2.5) e alla verifica (RS-5.3).

**Richiesta (multipart):** `image` (file JPEG/PNG), `category` (es. `sneaker`), `angle` (id dell'angolazione).

**Risposta:**
```json
{ "ok": false, "reason": "Foto mossa o sfocata", "action": "Tieni fermo il telefono e tocca lo schermo sulla scarpa per mettere a fuoco" }
```
Con `ok: true`, `reason` e `action` sono `null`.

**Errori:** `404` se la categoria non esiste, `422` se l'angolazione non è prevista per la categoria o il file non è un'immagine leggibile.

## POST /verify *(in sviluppo)*

**Richiesta (multipart):**

| Campo | Tipo | Significato |
|---|---|---|
| `tokenId` | stringa `0x…` (uint256) | certificato da verificare |
| `offerNonce` | intero | numero dell'offerta di cessione in corso |
| `buyer` | indirizzo `0x…` | compratore che esegue la verifica |
| `category` | stringa | `sneaker` |
| `expectedSerial` | stringa | numero di serie registrato nel certificato |
| un file per angolazione | JPEG | campo con lo stesso nome dell'`id` (es. `tallone`) |

Le **foto di riferimento** non vanno inviate: il servizio le legge dallo storage privato tramite `tokenId`.
Le foto ricevute vengono **cancellate** a fine elaborazione (RNF-DAT-05).

**Risposta:**
```json
{
  "report": {
    "tokenId": "0x…",
    "offerNonce": 3,
    "buyer": "0x…",
    "verdict": "NON_CONFORME",
    "serialRead": "315122-111",
    "serialMatch": true,
    "scores": { "laterale_esterno": 312, "tallone": 280, "etichetta_seriale": 190, "texture_punta": 41, "cuciture_tallone": 37 },
    "decisiveAngles": ["texture_punta", "cuciture_tallone"],
    "reason": "Il seriale coincide, ma i primi piani non corrispondono all'esemplare registrato.",
    "photoHashes": { "laterale_esterno": "0x…", "…": "…" },
    "pipelineVersion": "0.1.0",
    "issuedAt": 1765900000
  },
  "signature": "0x…"
}
```

**Regole del verdetto** (soglie `T_ACC` e `T_RIF` tarate sul dataset):
- `CONFORME`: il seriale coincide **e** ogni punteggio è ≥ `T_ACC` (RS-5.6);
- `NON_CONFORME`: il seriale è diverso **oppure** almeno un punteggio è < `T_RIF` (RS-5.7);
- `INCERTO`: tutti gli altri casi (RS-5.8).

Il verdetto attesta la **corrispondenza con l'esemplare registrato**, non l'autenticità assoluta (RNF-EST-02).

---

## Firma del rapporto (EIP-712)

Il servizio firma il rapporto con la **propria chiave**, che non è accessibile né al backend né all'app (RNF-SIC-07). Il contratto accetta solo rapporti firmati da quell'indirizzo (RNF-SIC-03).

```
VerificationReport(
  uint256 tokenId,
  uint256 offerNonce,
  address buyer,
  uint8   verdict,      // 0 = CONFORME, 1 = INCERTO, 2 = NON_CONFORME (come nel contratto)
  bytes32 reportHash,   // keccak256 del JSON di "report" in forma canonica
  uint64  issuedAt
)
```
- **JSON canonico:** chiavi in ordine alfabetico, nessuno spazio, UTF-8. Lo stesso rapporto dà sempre lo stesso hash.
- Legare la firma a **`offerNonce` e `buyer`** impedisce di riusare un vecchio "conforme" su un'altra cessione o con un altro compratore.

## Da concordare

**Con chi sviluppa lo smart contract:**
1. Dominio EIP-712: `name`, `version`, `chainId`, `verifyingContract`.
2. Conferma che il contratto controlla `tokenId`, `offerNonce` e `buyer` del rapporto, e accetta solo la firma del servizio di verifica.

**Con chi sviluppa il backend:**
3. Indirizzo e credenziali **in sola lettura** dello storage delle foto di riferimento, e schema dei nomi dei file (es. `{tokenId}/{angolazione}.jpg`).
4. Indirizzo del servizio dentro Docker (proposta: `http://ai-verifier:8000`).
