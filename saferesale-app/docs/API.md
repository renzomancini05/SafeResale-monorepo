# SafeResale App — Specifica delle API

Riferimento sintetico delle API REST attualmente implementate in `saferesale-app/app/api/`.

## Convenzioni

- **Base URL:** stessa origin dell'app Next.js (path relativi `/api/...`).
- **Formato:** JSON UTF-8 (`Content-Type: application/json`), nomi dei campi in **`camelCase`**. Le richieste con foto usano `multipart/form-data`.
- **Autenticazione:** cookie `HttpOnly`, `SameSite=Lax`, `Secure` (quando `NODE_ENV=production`), nome **`saferesale_session`**, validità **1 ora** (`Max-Age=3600`). Nelle chiamate `fetch` usare `credentials: "same-origin"`.
- **Protezione (`proxy.ts`):** tutte le route `/api/*` richiedono una sessione valida (`401` se assente o scaduta), eccetto:
  - `POST /api/auth/register`
  - `POST /api/auth/login`
  - `GET /api/certificati/pubblico` e `/api/certificati/pubblico/{idCertificato}`
- **Errori:** ogni risposta non-2xx restituisce:
  ```json
  { "error": "Descrizione del problema e azione correttiva." }
  ```

## Riepilogo endpoint

| Metodo | Path | Auth | Scopo |
|---|---|---|---|
| `POST` | `/api/auth/register` | No | Registrazione nuovo account |
| `POST` | `/api/auth/login` | No | Login e creazione sessione |
| `POST` | `/api/auth/logout` | Sì | Chiusura sessione |
| `GET` | `/api/auth/me` | Sì | Profilo utente corrente |
| `POST` | `/api/wallet/associate` | Sì | Associazione indirizzo pubblico del wallet |
| `POST` | `/api/emittenti/richiesta` | Sì | Richiesta ruolo di emittente |
| `GET` | `/api/certificati/pubblico` | No | Ricerca pubblica certificato per marca, modello e seriale |
| `GET` | `/api/certificati/pubblico/{idCertificato}` | No | Dettaglio pubblico certificato e cronologia tramite ID |
| `GET` | `/api/certificati/miei` | Sì | Elenco certificati attualmente posseduti dall'utente |
| `POST` | `/api/certificati/furto/prepare` | Sì | Prepara il payload EIP-712 `AzioneFurto` da firmare |
| `POST` | `/api/certificati/furto/segnala` | Sì | Inoltra la segnalazione di furto firmata |
| `POST` | `/api/certificati/furto/revoca` | Sì | Inoltra la revoca di furto firmata |
| `POST` | `/api/emissione/prepare` | Sì | Controlla dati e foto e prepara il payload EIP-712 `EmissioneCertificato` da firmare |
| `POST` | `/api/emissione/invia` | Sì | Salva le foto e inoltra l'emissione firmata dall'emittente |
| `POST` | `/api/cessione/offerta/prepare` | Sì | Prepara il payload EIP-712 `OffertaCessione` da firmare |
| `POST` | `/api/cessione/offerta/invia` | Sì | Inoltra l'avvio di cessione firmato dal venditore |
| `GET` | `/api/cessione/offerte` | Sì | Elenco offerte di cessione ricevute e non scadute |
| `POST` | `/api/cessione/verifica` | Sì | Verifica visiva dell'oggetto con le foto del compratore (facoltativa) |
| `POST` | `/api/cessione/completa/prepare` | Sì | Prepara il payload EIP-712 `AccettazioneCessione` da firmare |
| `POST` | `/api/cessione/completa/invia` | Sì | Inoltra l'accettazione firmata dal compratore e trasferisce il certificato |

---

## POST `/api/auth/register`

Crea un nuovo account. **Non** imposta il cookie di sessione (`createSession` disabilitata): dopo la registrazione occorre effettuare il login.

- **Auth:** No
- **Body:**
  ```json
  {
    "email": "mario@esempio.it",
    "password": "PasswordSicura123"
  }
  ```
- **Validazione:**
  - `email`: stringa, `trim`, lowercase, max `255` caratteri, formato email valido.
  - `password`: stringa, min `8` caratteri, max `72` byte UTF-8 (non viene eseguito `trim`).
- **Risposta `201 Created`:**
  ```json
  {
    "user": {
      "idUtente": "d290f1ee-6c54-4b01-90e6-d701748f0851",
      "email": "mario@esempio.it",
      "indirizzoWallet": null,
      "emittenteApprovato": false
    }
  }
  ```
- **Errori:** `400` (JSON malformato o dati non validi), `409` (email già registrata), `500` (errore interno).

---

## POST `/api/auth/login`

Verifica le credenziali, imposta il cookie `saferesale_session` (validità 1 ora) e restituisce il profilo utente.

- **Auth:** No
- **Body:**
  ```json
  {
    "email": "mario@esempio.it",
    "password": "PasswordSicura123"
  }
  ```
- **Validazione:** `email` (stringa non vuota, `trim`, lowercase), `password` (stringa non vuota).
- **Risposta `200 OK`:** *(con header `Set-Cookie: saferesale_session=...`)*
  ```json
  {
    "user": {
      "idUtente": "d290f1ee-6c54-4b01-90e6-d701748f0851",
      "email": "mario@esempio.it",
      "indirizzoWallet": "0x28f1c9a0b3e4f5a6d7c8e9f01234567890abc047",
      "emittenteApprovato": false
    }
  }
  ```
- **Errori:** `400` (JSON malformato o campi mancanti), `401` (credenziali errate), `500` (errore interno).

---

## POST `/api/auth/logout`

Elimina il cookie di sessione `saferesale_session`. Non rimuove il wallet salvato localmente nel dispositivo.

- **Auth:** Sì
- **Body:** nessuno
- **Risposta `200 OK`:**
  ```json
  { "message": "Disconnessione effettuata con successo." }
  ```
- **Errori:** `401` (sessione assente o scaduta).

---

## GET `/api/auth/me`

Restituisce il profilo dell'utente autenticato.

- **Auth:** Sì
- **Risposta `200 OK`:**
  ```json
  {
    "user": {
      "idUtente": "d290f1ee-6c54-4b01-90e6-d701748f0851",
      "email": "mario@esempio.it",
      "indirizzoWallet": null,
      "emittenteApprovato": false
    }
  }
  ```
- **Errori:** `401` (sessione non attiva, scaduta o account non trovato), `500` (errore interno).

---

## POST `/api/wallet/associate`

Associa una tantum l'**indirizzo pubblico** del wallet all'account corrente. Non inviare mai chiave privata, frase di recupero o PIN.

- **Auth:** Sì
- **Body:**
  ```json
  {
    "indirizzoWallet": "0x28f1c9a0b3e4f5a6d7c8e9f01234567890abc047"
  }
  ```
- **Validazione:** stringa, `trim`, convertita in **lowercase**, formato `/^0x[0-9a-f]{40}$/`.
- **Risposta `200 OK`:**
  ```json
  {
    "indirizzoWallet": "0x28f1c9a0b3e4f5a6d7c8e9f01234567890abc047"
  }
  ```
- **Errori:** `400` (JSON malformato o formato indirizzo non valido), `401` (non autenticato), `409` (account con wallet già associato oppure indirizzo già collegato a un altro account), `500` (errore interno).

---

## POST `/api/emittenti/richiesta`

Invia la richiesta per il ruolo di emittente (inizialmente `approvato: false`). Richiede che l'account abbia già un `indirizzoWallet` associato.

- **Auth:** Sì
- **Body:**
  ```json
  {
    "ragioneSociale": "Atelier Nove S.r.l.",
    "partitaIva": "IT12345678901"
  }
  ```
- **Validazione:**
  - `ragioneSociale`: stringa non vuota (`trim`), max `255` caratteri.
  - `partitaIva`: stringa non vuota (`trim`, convertita in **uppercase**), max `32` caratteri.
- **Risposta `201 Created`:**
  ```json
  {
    "richiesta": {
      "idUtente": "d290f1ee-6c54-4b01-90e6-d701748f0851",
      "ragioneSociale": "Atelier Nove S.r.l.",
      "partitaIva": "IT12345678901",
      "approvato": false
    }
  }
  ```
- **Errori:** `400` (wallet non ancora associato, JSON malformato o dati non validi), `401` (non autenticato), `404` (utente non trovato), `409` (richiesta già inviata o partita IVA già registrata), `500` (errore interno).

---

## GET `/api/certificati/pubblico`

Cerca un certificato sulla blockchain tramite `marca`, `modello` e `numeroDiSerie`, restituendo scheda pubblica e cronologia ricostruita dagli eventi (senza foto né dati personali o indirizzi wallet). Risposta servita con `Cache-Control: no-store`.

- **Auth:** No
- **Query params:**
  - `marca` (obbligatorio, max `120` caratteri)
  - `modello` (obbligatorio, max `120` caratteri)
  - `numeroDiSerie` (obbligatorio, max `120` caratteri)
  - Tutti e tre vengono normalizzati con `trim`, collasso spazi interni e **lowercase** prima di calcolare l'ID on-chain.
- **Esempio chiamata:** `GET /api/certificati/pubblico?marca=nike&modello=air%20force%201&numeroDiSerie=315122-111`
- **Risposta `200 OK`:**
  ```json
  {
    "certificato": {
      "idCertificato": "0xccd2186183ab8df1f4f6b700e5b7cde6f22fb37989c8135673d5622c989e514e",
      "marca": "nike",
      "modello": "air force 1",
      "categoria": "sneaker",
      "numeroDiSerie": "315122-111",
      "nomeEmittente": "Nike Italy S.r.l.",
      "dataEmissione": "2026-12-23T18:00:00.000Z",
      "stato": "Attivo",
      "numeroPassaggi": 1,
      "cronologia": [
        { "tipo": "EMISSIONE", "data": "2026-12-23T18:00:00.000Z" },
        { "tipo": "CESSIONE_VERIFICATA", "data": "2026-12-24T10:15:00.000Z" }
      ]
    }
  }
  ```
- **Valori enumerati:**
  - `stato`: `"Attivo" | "InCessione" | "Rubato"`
  - `cronologia[].tipo`: `"EMISSIONE" | "CESSIONE_VERIFICATA" | "CESSIONE_NON_VERIFICATA" | "SEGNALAZIONE_FURTO" | "REVOCA_FURTO" | "ANOMALIA"` (`dettaglio` presente solo per `"ANOMALIA"`).
  - `cronologia` è ordinata dal più vecchio al più recente (`blockNumber`, `logIndex`); tutte le date sono ISO-8601 UTC.
  - `marca`, `modello`, `categoria` e `numeroDiSerie` possono essere `null` se non presenti nel database off-chain; se l'emittente non è censito off-chain, `nomeEmittente` vale `"Emittente autorizzato"`.
- **Errori:** `400` (parametri mancanti o troppo lunghi), `404` (certificato inesistente; l'assenza non dimostra contraffazione), `503` (registro blockchain temporaneamente non disponibile; se solo il DB è offline risponde `200` con valori di fallback).

---

## GET `/api/certificati/pubblico/{idCertificato}`

Restituisce la stessa struttura di `GET /api/certificati/pubblico` cercando direttamente per `idCertificato`. Risposta servita con `Cache-Control: no-store`.

- **Auth:** No
- **Path param:** `idCertificato` — stringa esadecimale `0x` seguita da 64 caratteri esadecimali (normalizzata in lowercase, `/^0x[0-9a-f]{64}$/`).
- **Risposta `200 OK`:** stesso payload `{ "certificato": { ... } }` di `GET /api/certificati/pubblico`.
- **Errori:** `400` (formato `idCertificato` non valido), `404` (certificato inesistente), `503` (registro blockchain temporaneamente non disponibile; se solo il DB è offline risponde `200` con valori di fallback).

---

## GET `/api/certificati/miei`

Restituisce i certificati attualmente posseduti dal wallet associato all'utente autenticato, letti on-chain tramite `ERC721Enumerable` (`tokensOfOwner`) e arricchiti con i metadati del DB se disponibile. **Non** include la `cronologia` (ottenibile tramite `GET /api/certificati/pubblico/{idCertificato}`). Risposta servita con `Cache-Control: no-store`.

- **Auth:** Sì
- **Query params (opzionali):**
  - `stato`: `"Attivo" | "InCessione" | "Rubato"`
- **Risposta `200 OK`:**
  ```json
  {
    "certificati": [
      {
        "idCertificato": "0xccd2186183ab8df1f4f6b700e5b7cde6f22fb37989c8135673d5622c989e514e",
        "marca": "nike",
        "modello": "air force 1",
        "categoria": "sneaker",
        "numeroDiSerie": "315122-111",
        "nomeEmittente": "Nike Italy S.r.l.",
        "dataEmissione": "2026-12-23T18:00:00.000Z",
        "stato": "Attivo",
        "numeroPassaggi": 1
      }
    ]
  }
  ```
  - Se l'utente non possiede certificati, restituisce `{ "certificati": [] }`.
  - Elenco ordinato per `dataEmissione` decrescente (tie-breaker su `idCertificato`).
  - Se il DB non risponde durante l'arricchimento, restituisce comunque i dati on-chain (`marca`, `modello`, `categoria`, `numeroDiSerie` a `null`, `nomeEmittente: "Emittente autorizzato"`).
- **Errori:** `400` (valore di `stato` non valido oppure nessun wallet associato all'account), `401` (sessione assente/scaduta o account non trovato), `500` (errore DB nel recupero dell'account/wallet), `503` (registro blockchain temporaneamente non disponibile).

---

## POST `/api/certificati/furto/prepare`

Verifica titolarità e stato compatibile del certificato e restituisce il payload EIP-712 (`AzioneFurto`) da firmare localmente con il wallet prima di chiamare `/segnala` o `/revoca`. Risposta servita con `Cache-Control: no-store`.

- **Auth:** Sì (proprietario attuale con wallet associato)
- **Body:**
  ```json
  {
    "idCertificato": "0xccd2186183ab8df1f4f6b700e5b7cde6f22fb37989c8135673d5622c989e514e",
    "segnala": true
  }
  ```
- **Risposta `200 OK`:**
  ```json
  {
    "idCertificato": "0xccd2186183ab8df1f4f6b700e5b7cde6f22fb37989c8135673d5622c989e514e",
    "segnala": true,
    "scadenzaFirma": 1798374000,
    "typedData": {
      "domain": {
        "name": "SafeResale",
        "version": "1",
        "chainId": 31337,
        "verifyingContract": "0x..."
      },
      "types": {
        "AzioneFurto": [
          { "name": "idCertificato", "type": "uint256" },
          { "name": "proprietario", "type": "address" },
          { "name": "segnala", "type": "bool" },
          { "name": "scadenza", "type": "uint256" },
          { "name": "nonce", "type": "uint256" }
        ]
      },
      "primaryType": "AzioneFurto",
      "message": {
        "idCertificato": "0xccd2186183ab8df1f4f6b700e5b7cde6f22fb37989c8135673d5622c989e514e",
        "proprietario": "0x...",
        "segnala": true,
        "scadenza": "1798374000",
        "nonce": "0"
      }
    }
  }
  ```
  *(Per firmare con `viem`, convertire `idCertificato`, `scadenza` e `nonce` con `BigInt(...)`.)*
- **Errori:** `400` (JSON malformato, campi non validi o nessun wallet associato), `401` (sessione assente/scaduta), `403` (utente non proprietario), `404` (certificato inesistente), `409` (stato già `Rubato` per `segnala: true`, oppure non `Rubato` per `segnala: false`), `500` (errore DB account), `503` (registro blockchain temporaneamente non disponibile).

---

## POST `/api/certificati/furto/segnala`

Verifica scadenza, corrispondenza esplicita `firmatario == utente.indirizzoWallet` (`recoverTypedDataAddress`), simula la transazione e la inoltra tramite relayer a `SafeResale.impostaStatoFurto(..., true, ...)`. Risposta servita con `Cache-Control: no-store`.

- **Auth:** Sì (proprietario attuale con wallet associato)
- **Prerequisito server:** variabile d'ambiente `RELAYER_PRIVATE_KEY`.
- **Body:**
  ```json
  {
    "idCertificato": "0xccd2186183ab8df1f4f6b700e5b7cde6f22fb37989c8135673d5622c989e514e",
    "scadenzaFirma": 1798374000,
    "firmaProprietario": "0x...130 caratteri esadecimali..."
  }
  ```
- **Risposta `200 OK`:**
  ```json
  {
    "idCertificato": "0xccd2186183ab8df1f4f6b700e5b7cde6f22fb37989c8135673d5622c989e514e",
    "txHash": "0x...",
    "esito": "RUBATO",
    "stato": "Rubato"
  }
  ```
  - Se il certificato è in stato `InCessione` (offerta non scaduta), lo stato resta invariato e viene emessa un'anomalia: `"esito": "ANOMALIA_REGISTRATA"`, `"stato": "InCessione"`.
- **Errori:** `400` (dati/formato firma non validi o nessun wallet associato), `401` (sessione assente/scaduta), `403` (non proprietario oppure firma non appartenente al wallet dell'utente / nonce variato), `404` (certificato inesistente), `409` (già segnalato come `Rubato`), `422` (firma scaduta, malformata o transazione rifiutata), `500` (errore DB account), `503` (registro blockchain temporaneamente non disponibile).

---

## POST `/api/certificati/furto/revoca`

Stesso body, validazioni ed errori di `POST /api/certificati/furto/segnala`, ma inoltra `SafeResale.impostaStatoFurto(..., false, ...)` per revocare una segnalazione di furto attiva (riportando lo stato a `Attivo`).

- **Auth:** Sì (proprietario attuale con wallet associato)
- **Risposta `200 OK`:**
  ```json
  {
    "idCertificato": "0xccd2186183ab8df1f4f6b700e5b7cde6f22fb37989c8135673d5622c989e514e",
    "txHash": "0x...",
    "esito": "REVOCATO",
    "stato": "Attivo"
  }
  ```
- **Errori:** stessi di `/segnala`, con `409` se il certificato non risulta nello stato `Rubato`.

---

## POST `/api/emissione/prepare`

Calcola l'identificativo dell'oggetto, verifica che l'utente sia un emittente autorizzato e che il certificato non esista già, controlla la qualità di ogni foto con `ai-verifier` e restituisce il payload EIP-712 (`EmissioneCertificato`) da firmare localmente con il wallet. Non salva nulla. Risposta servita con `Cache-Control: no-store`.

- **Auth:** Sì (emittente approvato con wallet associato)
- **Prerequisito server:** variabile d'ambiente `AI_VERIFIER_URL`.
- **Body:** `multipart/form-data`

  | Campo | Tipo | Note |
  |---|---|---|
  | `marca`, `modello`, `numeroDiSerie` | testo | max `120` caratteri |
  | `categoria` | testo | max `80` caratteri; nel prototipo solo `sneaker` |
  | `laterale_esterno`, `tallone`, `etichetta_seriale`, `texture_punta`, `cuciture_tallone` | file JPEG | una foto per angolazione, max `8 MB` ciascuna |

  I testi vengono normalizzati (`trim`, spazi singoli, lowercase) come nella ricerca pubblica.
- **Risposta `200 OK`:**
  ```json
  {
    "idCertificato": "0xccd2186183ab8df1f4f6b700e5b7cde6f22fb37989c8135673d5622c989e514e",
    "scadenzaFirma": 1798380300,
    "typedData": {
      "domain": {
        "name": "SafeResale",
        "version": "1",
        "chainId": 31337,
        "verifyingContract": "0x..."
      },
      "types": {
        "EmissioneCertificato": [
          { "name": "idCertificato", "type": "uint256" },
          { "name": "emittente", "type": "address" },
          { "name": "hashListaFoto", "type": "bytes32" },
          { "name": "scadenza", "type": "uint256" },
          { "name": "nonce", "type": "uint256" }
        ]
      },
      "primaryType": "EmissioneCertificato",
      "message": {
        "idCertificato": "0xccd2186183ab8df1f4f6b700e5b7cde6f22fb37989c8135673d5622c989e514e",
        "emittente": "0x...",
        "hashListaFoto": "0x...",
        "scadenza": "1798380300",
        "nonce": "0"
      }
    }
  }
  ```
  *(Per firmare con `viem`, convertire `idCertificato`, `scadenza` e `nonce` con `BigInt(...)`. La firma vale 5 minuti.)*
- **Errori:** `400` (dati non validi, categoria non supportata, foto mancante, troppo grande o non JPEG, nessun wallet associato), `401` (sessione assente/scaduta), `403` (emittente non approvato o senza ruolo on-chain), `409` (certificato già esistente), `422` (una o più foto da rifare: il messaggio dice quali, perché e cosa fare), `500` (errore DB account), `503` (blockchain o servizio di verifica temporaneamente non disponibili).

---

## POST `/api/emissione/invia`

Ripete i controlli di `prepare`, verifica scadenza e corrispondenza `firmatario == utente.indirizzoWallet`, simula la transazione, salva le foto nello storage privato (`{idCertificato}/{angolazione}.jpg`) e i dati nel DB, poi inoltra tramite relayer `SafeResale.emettiCertificato(...)`. Se la blockchain rifiuta l'emissione, i dati salvati vengono eliminati. Risposta servita con `Cache-Control: no-store`.

- **Auth:** Sì (emittente approvato con wallet associato)
- **Prerequisito server:** variabili d'ambiente `RELAYER_PRIVATE_KEY`, `AI_VERIFIER_URL`, `STORAGE_ENDPOINT`, `STORAGE_BACKEND_KEY`, `STORAGE_BACKEND_SECRET`.
- **Body:** `multipart/form-data` con gli stessi campi e le **stesse foto** di `prepare`, più:

  | Campo | Tipo | Note |
  |---|---|---|
  | `scadenzaFirma` | testo | valore restituito da `prepare` |
  | `firmaEmittente` | testo | `0x` + 130 caratteri esadecimali |
- **Risposta `201 Created`:**
  ```json
  {
    "idCertificato": "0xccd2186183ab8df1f4f6b700e5b7cde6f22fb37989c8135673d5622c989e514e",
    "txHash": "0x...",
    "stato": "Attivo"
  }
  ```
- **Errori:** come `prepare`, più: `400` (formato firma o scadenza non valido), `403` (firma non appartenente al wallet dell'utente, oppure dati, foto o nonce cambiati), `409` (emissione già in corso), `422` (firma scaduta o malformata, transazione rifiutata), `503` (storage o database temporaneamente non disponibili).

---

## POST `/api/cessione/offerta/prepare`

Verifica titolarità, stato `Attivo`, indirizzo del compratore (valido, non nullo, diverso dal venditore) e `scadenzaOfferta` futura (massimo **7 giorni**), poi restituisce il payload EIP-712 (`OffertaCessione`) da firmare localmente con il wallet. Risposta servita con `Cache-Control: no-store`.

- **Auth:** Sì (proprietario attuale con wallet associato)
- **Body:**
  ```json
  {
    "idCertificato": "0xccd2186183ab8df1f4f6b700e5b7cde6f22fb37989c8135673d5622c989e514e",
    "compratore": "0x90f79bf6eb2c4f870365e785982e1f101e93b906",
    "scadenzaOfferta": 1798380000
  }
  ```
- **Risposta `200 OK`:**
  ```json
  {
    "idCertificato": "0xccd2186183ab8df1f4f6b700e5b7cde6f22fb37989c8135673d5622c989e514e",
    "compratore": "0x90f79bf6eb2c4f870365e785982e1f101e93b906",
    "scadenzaOfferta": 1798380000,
    "typedData": {
      "domain": {
        "name": "SafeResale",
        "version": "1",
        "chainId": 31337,
        "verifyingContract": "0x..."
      },
      "types": {
        "OffertaCessione": [
          { "name": "idCertificato", "type": "uint256" },
          { "name": "venditore", "type": "address" },
          { "name": "compratore", "type": "address" },
          { "name": "scadenza", "type": "uint256" },
          { "name": "nonce", "type": "uint256" }
        ]
      },
      "primaryType": "OffertaCessione",
      "message": {
        "idCertificato": "0xccd2186183ab8df1f4f6b700e5b7cde6f22fb37989c8135673d5622c989e514e",
        "venditore": "0x...",
        "compratore": "0x...",
        "scadenza": "1798380000",
        "nonce": "0"
      }
    }
  }
  ```
  *(Per firmare con `viem`, convertire `idCertificato`, `scadenza` e `nonce` con `BigInt(...)`.)*
- **Errori:** `400` (JSON malformato, indirizzo compratore non valido/nullo/uguale al venditore o nessun wallet associato), `401` (sessione assente/scaduta), `403` (utente non proprietario), `404` (certificato inesistente), `409` (certificato `Rubato` o già `InCessione`), `422` (`scadenzaOfferta` non futura o oltre 7 giorni), `500` (errore DB account), `503` (registro blockchain temporaneamente non disponibile).

---

## POST `/api/cessione/offerta/invia`

Verifica scadenza, corrispondenza esplicita `firmatario == utente.indirizzoWallet` (`recoverTypedDataAddress`), simula e inoltra tramite relayer `SafeResale.avviaCessione(...)`. Risposta servita con `Cache-Control: no-store`.

- **Auth:** Sì (proprietario attuale con wallet associato)
- **Prerequisito server:** variabile d'ambiente `RELAYER_PRIVATE_KEY`.
- **Body:**
  ```json
  {
    "idCertificato": "0xccd2186183ab8df1f4f6b700e5b7cde6f22fb37989c8135673d5622c989e514e",
    "compratore": "0x90f79bf6eb2c4f870365e785982e1f101e93b906",
    "scadenzaOfferta": 1798380000,
    "firmaVenditore": "0x...130 caratteri esadecimali..."
  }
  ```
- **Risposta `200 OK`:**
  ```json
  {
    "idCertificato": "0xccd2186183ab8df1f4f6b700e5b7cde6f22fb37989c8135673d5622c989e514e",
    "txHash": "0x...",
    "stato": "InCessione",
    "compratore": "0x90f79bf6eb2c4f870365e785982e1f101e93b906",
    "scadenzaOfferta": 1798380000,
    "scadenza": "2026-12-27T14:00:00.000Z"
  }
  ```
- **Errori:** `400` (dati/formato firma/compratore non validi o nessun wallet associato), `401` (sessione assente/scaduta), `403` (non proprietario oppure firma non appartenente al wallet dell'utente / nonce variato), `404` (certificato inesistente), `409` (certificato `Rubato` o già `InCessione`), `422` (`scadenzaOfferta` non futura o oltre 7 giorni, firma malformata o transazione rifiutata), `500` (errore DB account), `503` (registro blockchain temporaneamente non disponibile).

---

## GET `/api/cessione/offerte`

Restituisce le offerte di cessione attive e non scadute indirizzate al wallet dell'utente autenticato, reperite on-chain (`CessioneAvviata` + `offerteAttive` + `getCertificato` sullo stesso `blockNumber`) e arricchite in batch dal DB (con fallback se il DB è offline). Include anche le offerte con `bloccataPerNonConformita: true`. Risposta servita con `Cache-Control: no-store`.

- **Auth:** Sì (utente con wallet associato)
- **Risposta `200 OK`:**
  ```json
  {
    "offerte": [
      {
        "idCertificato": "0x7e93198410f01486721c40db2871d077c5f0a0c534702650970c0e62f60cd4c8",
        "marca": "hermes",
        "modello": "birkin",
        "categoria": "borsa",
        "numeroDiSerie": "sn-00003",
        "nomeEmittente": "Hermès",
        "dataEmissione": "2026-12-27T12:11:35.000Z",
        "stato": "InCessione",
        "numeroPassaggi": 0,
        "scadenza": "2026-12-27T13:11:35.000Z",
        "bloccataPerNonConformita": false
      }
    ]
  }
  ```
  - Ordinate per `scadenza` crescente (tie-breaker su `idCertificato`).
  - Se il DB è offline durante l'arricchimento, restituisce comunque i dati on-chain (`marca`, `modello`, `categoria`, `numeroDiSerie` a `null`, `nomeEmittente: "Emittente autorizzato"`).
- **Errori:** `400` (nessun wallet associato), `401` (sessione assente/scaduta), `500` (errore DB account), `503` (registro blockchain temporaneamente non disponibile).

---

## POST `/api/cessione/verifica`

Confronta le foto del compratore con quelle dell'emissione tramite `ai-verifier` e salva il rapporto firmato in `rapporti_verifica`. È facoltativa (RS-4.6). Con esito `NON_CONFORME` registra subito l'anomalia on-chain (`registraVerdettoNonConforme`) e la cessione resta bloccata fino alla scadenza dell'offerta. Le foto ricevute non vengono salvate. Risposta servita con `Cache-Control: no-store`.

- **Auth:** Sì (compratore dell'offerta, con wallet associato)
- **Prerequisito server:** variabili d'ambiente `AI_VERIFIER_URL` e `RELAYER_PRIVATE_KEY`; `ai-verifier` con la chiave di firma.
- **Durata:** circa 30 secondi, massimo 2 minuti.
- **Body:** `multipart/form-data` con `idCertificato` e una foto per angolazione, come in `/api/emissione/prepare`.
- **Risposta `200 OK`:**
  ```json
  {
    "idCertificato": "0xccd2186183ab8df1f4f6b700e5b7cde6f22fb37989c8135673d5622c989e514e",
    "idRapporto": "d290f1ee-6c54-4b01-90e6-d701748f0851",
    "verdetto": "CONFORME",
    "motivo": "Codice, modello e dettagli corrispondono all'esemplare registrato.",
    "angolazioniDecisive": [],
    "punteggi": { "laterale_esterno": 111, "tallone": 100, "texture_punta": 224, "cuciture_tallone": 121 },
    "numeroDiSerieLetto": "315122-111",
    "numeroDiSerieCorrisponde": true,
    "scadenzaRapporto": 1798380900,
    "cessioneBloccata": false,
    "mappeDifferenze": { "tallone": "...JPEG in base64..." }
  }
  ```
  - `verdetto`: `CONFORME`, `INCERTO` o `NON_CONFORME`.
  - `scadenzaRapporto`: il rapporto vale 15 minuti; poi la verifica va ripetuta.
- **Errori:** `400` (id non valido, foto mancante o nessun wallet associato), `401` (sessione assente/scaduta), `403` (offerta non destinata all'utente), `404` (certificato inesistente), `409` (nessuna offerta attiva, cessione già bloccata o foto di riferimento non disponibili), `422` (foto da rifare: il messaggio dice quale, perché e cosa fare), `500` (errore DB account), `503` (verifica temporaneamente non disponibile: si può riprovare o completare senza verifica).

---

## POST `/api/cessione/completa/prepare`

Controlla che l'offerta sia attiva, destinata all'utente e non bloccata, e che il rapporto (se indicato) sia valido per questa offerta, poi restituisce il payload EIP-712 (`AccettazioneCessione`) da firmare localmente con il wallet. Risposta servita con `Cache-Control: no-store`.

- **Auth:** Sì (compratore dell'offerta, con wallet associato)
- **Body:**
  ```json
  {
    "idCertificato": "0xccd2186183ab8df1f4f6b700e5b7cde6f22fb37989c8135673d5622c989e514e",
    "idRapporto": "d290f1ee-6c54-4b01-90e6-d701748f0851"
  }
  ```
  - `idRapporto`: quello restituito da `/api/cessione/verifica`; assente o `null` per completare **senza verifica**.
- **Risposta `200 OK`:**
  ```json
  {
    "idCertificato": "0xccd2186183ab8df1f4f6b700e5b7cde6f22fb37989c8135673d5622c989e514e",
    "idRapporto": "d290f1ee-6c54-4b01-90e6-d701748f0851",
    "scadenzaFirma": 1798380300,
    "typedData": {
      "domain": {
        "name": "SafeResale",
        "version": "1",
        "chainId": 31337,
        "verifyingContract": "0x..."
      },
      "types": {
        "AccettazioneCessione": [
          { "name": "idCertificato", "type": "uint256" },
          { "name": "compratore", "type": "address" },
          { "name": "conVerifica", "type": "bool" },
          { "name": "scadenza", "type": "uint256" },
          { "name": "nonce", "type": "uint256" }
        ]
      },
      "primaryType": "AccettazioneCessione",
      "message": {
        "idCertificato": "0xccd2186183ab8df1f4f6b700e5b7cde6f22fb37989c8135673d5622c989e514e",
        "compratore": "0x...",
        "conVerifica": true,
        "scadenza": "1798380300",
        "nonce": "0"
      }
    }
  }
  ```
  *(Per firmare con `viem`, convertire `idCertificato`, `scadenza` e `nonce` con `BigInt(...)`. La firma vale 5 minuti.)*
- **Errori:** `400` (dati non validi o nessun wallet associato), `401` (sessione assente/scaduta), `403` (offerta non destinata all'utente), `404` (certificato o rapporto inesistente per questa cessione), `409` (nessuna offerta attiva o cessione bloccata per non conformità), `422` (rapporto scaduto), `500` (errore DB account), `503` (blockchain o archivio dei rapporti temporaneamente non disponibili).

---

## POST `/api/cessione/completa/invia`

Ripete i controlli di `prepare`, verifica la corrispondenza `firmatario == utente.indirizzoWallet`, simula e inoltra tramite relayer `SafeResale.completaCessione(...)`. Verdetto e firma del rapporto sono letti dal DB, mai dal client. Risposta servita con `Cache-Control: no-store`.

- **Auth:** Sì (compratore dell'offerta, con wallet associato)
- **Prerequisito server:** variabile d'ambiente `RELAYER_PRIVATE_KEY`.
- **Body:** gli stessi campi di `prepare`, più:
  ```json
  {
    "scadenzaFirma": 1798380300,
    "firmaCompratore": "0x...130 caratteri esadecimali..."
  }
  ```
- **Risposta `200 OK`:**
  ```json
  {
    "idCertificato": "0xccd2186183ab8df1f4f6b700e5b7cde6f22fb37989c8135673d5622c989e514e",
    "txHash": "0x...",
    "stato": "Attivo",
    "verificata": true
  }
  ```
  - `verificata`: `true` solo con rapporto `CONFORME`; `false` senza verifica o con esito `INCERTO`.
- **Errori:** come `prepare`, più: `400` (formato firma non valido), `403` (firma non appartenente al wallet dell'utente, oppure scelta della verifica o nonce cambiati), `422` (firma scaduta o malformata, transazione rifiutata).
