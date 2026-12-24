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
| `POST /verify` | ✅ disponibile | verifica completa → rapporto firmato |

---

## GET /health

```json
{ "status": "ok", "pipelineVersion": "0.1.0", "verifierAddress": "0x…" }
```
- `verifierAddress`: indirizzo pubblico del servizio, da registrare nel contratto come verificatore; `null` se la firma non è configurata.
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

## POST /verify

**Richiesta (multipart):**

| Campo | Tipo | Significato |
|---|---|---|
| `tokenId` | stringa `0x…` (uint256) | certificato da verificare |
| `offerNonce` | intero | numero dell'offerta di cessione in corso |
| `buyer` | indirizzo `0x…` | compratore che esegue la verifica |
| `category` | stringa | `sneaker` |
| `expectedSerial` | stringa | numero di serie registrato nel certificato |
| un file per angolazione | JPEG | campo con lo stesso nome dell'`id` (es. `tallone`) |

Le **foto di riferimento** non vanno inviate: il servizio le legge dallo storage tramite `tokenId`. Finché non c'è MinIO le prende da una cartella locale (`RIFERIMENTI_DIR`), con percorso `{tokenId}/{angolazione}.jpg` e `tokenId` scritto come `0x` + 64 cifre esadecimali minuscole.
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
    "modelSimilarity": 0.87,
    "scores": { "laterale_esterno": 312, "tallone": 280, "texture_punta": 41, "cuciture_tallone": 37 },
    "decisiveAngles": ["texture_punta", "cuciture_tallone"],
    "reason": "I dettagli non corrispondono all'esemplare registrato.",
    "photoHashes": { "laterale_esterno": "0x…", "…": "…" },
    "pipelineVersion": "0.1.0",
    "issuedAt": 1765900000
  },
  "reportJson": "{\"buyer\":\"0x…\",…}",
  "reportHash": "0x…",
  "expiresAt": 1765903600,
  "signature": "0x…",
  "heatmaps": { "laterale_esterno": "…", "…": "…" }
}
```
- `serialRead`: il codice trovato sull'etichetta; `null` se non si legge.
- `modelSimilarity`: somiglianza DINOv2 con il riferimento, da 0 a 1 (stesso modello di scarpa?).
- `scores`: inlier per angolazione. L'etichetta non c'è, perché si legge con l'OCR.
- `reportJson`: il rapporto come testo, esattamente quello da cui è calcolato `reportHash`. **È questo da salvare**: riscrivendo `report` in un altro linguaggio l'hash potrebbe cambiare.
- `expiresAt`: scadenza della firma, in secondi (di default 1 ora dopo `issuedAt`).
- `signature`: firma EIP-712 da passare al contratto; `null` se il servizio non ha la chiave.
- `heatmaps`: JPEG in base64, blu = uguale e rosso = diverso. Spiegano il verdetto, non lo decidono; mancano se le foto non si riescono ad allineare.

**Errori:**

| Codice | Quando |
|---|---|
| `404` | categoria inesistente, oppure mancano le foto di riferimento del certificato |
| `422` con `detail: { angle, reason, action }` | una foto è da rifare: dice quale, perché e cosa fare (RS-5.3) |
| `422` | campi non validi o file che non è un'immagine |

**Regole del verdetto** (soglie nel file `.env`, tarate con `eval/calibrate.py`):
- `NON_CONFORME`: il codice letto è diverso, **oppure** il modello non è quello registrato, **oppure** almeno un punteggio è < `T_RIF` (RS-5.7);
- `CONFORME`: il codice coincide, il modello è riconosciuto **e** ogni punteggio è ≥ `T_ACC` (RS-5.6);
- `INCERTO`: tutti gli altri casi, compreso il codice illeggibile (RS-5.8).

Il verdetto attesta la **corrispondenza con l'esemplare registrato**, non l'autenticità assoluta (RNF-EST-02).

---

## Firma del rapporto (EIP-712)

Il servizio firma il rapporto con la **propria chiave**, che non è accessibile né al backend né all'app (RNF-SIC-07). Il contratto accetta solo rapporti firmati da quell'indirizzo (RNF-SIC-03).

Dominio: `name` = `SafeResale`, `version` = `1`, più `chainId` e `verifyingContract` presi dal file `.env`.

```
RapportoVerifica(
  uint256 idCertificato,  // tokenId
  uint8   verdetto,       // 0 = CONFORME, 1 = INCERTO, 2 = NON_CONFORME
  bytes32 hashRapporto,   // reportHash
  uint256 scadenza        // expiresAt
)
```
- **`hashRapporto`:** keccak256 di `reportJson` in UTF-8. Il testo ha le chiavi in ordine alfabetico e nessuno spazio.
- **Nel file `.env`:** `VERIFIER_PRIVATE_KEY` (segreta), `CHAIN_ID` e `CONTRACT_ADDRESS`. O tutte e tre o nessuna.
- **Limite attuale:** la firma non contiene compratore e numero dell'offerta, quindi fino alla scadenza lo stesso rapporto vale per più cessioni dello stesso certificato. Da aggiungere insieme al contratto.

## Da concordare

**Con chi sviluppa lo smart contract:**
1. Valori di `chainId` e `verifyingContract` dopo la pubblicazione del contratto.
2. Compratore e numero dell'offerta tra i campi firmati, per non poter riusare un rapporto.

**Con chi sviluppa il backend:**
3. Indirizzo e credenziali **in sola lettura** dello storage delle foto di riferimento, e schema dei nomi dei file (es. `{tokenId}/{angolazione}.jpg`).
4. Indirizzo del servizio dentro Docker (proposta: `http://ai-verifier:8000`).
