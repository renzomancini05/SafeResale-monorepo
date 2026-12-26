# SafeResale App — Specifica delle API

Riferimento sintetico delle API REST attualmente implementate in `saferesale-app/app/api/`.

## Convenzioni

- **Base URL:** stessa origin dell'app Next.js (path relativi `/api/...`).
- **Formato:** JSON UTF-8 (`Content-Type: application/json`), nomi dei campi in **`camelCase`**.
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
