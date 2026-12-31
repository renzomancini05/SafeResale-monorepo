# saferesale-app — Frontend e API REST

Applicazione web (Next.js App Router, PWA) e backend API REST di **SafeResale**.

## Struttura
- `app/` — pagine dell'interfaccia utente e route handler in `app/api/`
- `lib/` — autenticazione, servizi applicativi, repository Prisma, client blockchain, storage e verificatore AI
- `prisma/` — schema e configurazione Prisma per PostgreSQL
- `public/` — asset statici e icone PWA
- `docs/` — documentazione delle API
- `test/` — script locali di supporto allo sviluppo (esclusi da Git)

## Avvio con Docker

Dalla cartella principale del progetto, dopo aver copiato `.env.example` in `.env`:

```bash
docker compose up --build web
```

Partono l'app e i servizi da cui dipende (`db`, `blockchain`, `storage` e `ai-verifier`).

- Applicazione web: http://localhost:3000
- Per l'accesso da smartphone in rete locale con HTTPS (`docker compose --profile https up`), vedere il [README principale](../README.md).

## Avvio senza Docker

Serve **Node.js 20+**, con gli altri servizi già attivi: PostgreSQL 16 (schema in `../db/init/schema.sql`), nodo blockchain con `SafeResale` deployato (`../blockchain`), storage S3 (`../storage`) e `ai-verifier` (`../ai-verifier`). Da `saferesale-app/`:

```bash
npm ci
npx prisma generate
# creare .env con le variabili indicate nella sezione Configurazione
npm run dev
```

- Applicazione in sviluppo: http://localhost:3000
- Per la build di produzione: `npm run build` e poi `npm start`

## Configurazione

Con Docker Compose le variabili si impostano nel `.env` nella root del monorepo (copiato da `../.env.example`). Per l'avvio senza Docker vanno definite in `saferesale-app/.env`.

| Variabili | A cosa servono |
|---|---|
| `DATABASE_URL` | connessione PostgreSQL (es. `postgresql://user:pass@localhost:5432/saferesale?schema=public`) |
| `JWT_SECRET` | segreto per firmare il cookie di sessione |
| `RPC_URL`, `CONTRACT_ADDRESS`, `CONTRACT_DEPLOY_BLOCK` | endpoint del nodo blockchain, indirizzo del contratto e *(opzionale)* blocco di deploy per leggere gli eventi |
| `RELAYER_PRIVATE_KEY` | chiave privata del relayer che invia le transazioni pagando il gas |
| `AI_VERIFIER_URL` | URL del servizio `ai-verifier` (es. `http://127.0.0.1:8000`) |
| `STORAGE_ENDPOINT`, `STORAGE_BACKEND_KEY`, `STORAGE_BACKEND_SECRET` | host/porta e credenziali S3 del backend (lettura e scrittura foto di riferimento) |
| `DEV_HOST` | *(opzionale)* IPv4 in LAN per l'uso da smartphone tramite profilo `https` |

Chiavi private e segreti sono riservati: i file `.env` non vanno su GitHub.

## Test e stile

```bash
npm run lint
npm run build
```

Per l'abilitazione/revoca locale di un emittente su ambiente di sviluppo sono presenti gli script `test/approva-emittente.mjs` e `test/revoca-emittente.mjs` (cartella ignorata da Git).

## Altri documenti
- [Specifica dell'interfaccia API](docs/API.md)
- [Licenze di librerie e modelli](../LICENSES.md)
