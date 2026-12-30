# saferesale-app — Frontend e API REST

Applicazione web (Next.js App Router, PWA) e backend API REST di **SafeResale**.

## Requisiti

- Node.js 20+ e npm
- PostgreSQL 16 (con schema in `../db/init/schema.sql`)
- Nodo blockchain Hardhat con contratto `SafeResale` deployato (`../blockchain`)
- Storage S3 privato (`../storage`) e servizio `ai-verifier` (`../ai-verifier`)

## Installazione

```bash
npm ci
npx prisma generate
```

## Variabili d'ambiente

Per l'esecuzione con Docker Compose, le variabili vanno impostate nel file `.env` nella root del monorepo (copiato da `../.env.example`).

Per l'avvio locale diretto, creare `.env` in questa cartella con:

| Variabile | Descrizione |
| :--- | :--- |
| `DATABASE_URL` | Stringa di connessione PostgreSQL (`postgresql://user:pass@localhost:5432/saferesale?schema=public`) |
| `JWT_SECRET` | Segreto lungo e casuale per firmare il cookie JWT di sessione |
| `RPC_URL` | Endpoint JSON-RPC del nodo blockchain (es. `http://127.0.0.1:8545`) |
| `CONTRACT_ADDRESS` | Indirizzo del contratto `SafeResale` deployato |
| `CONTRACT_DEPLOY_BLOCK` | *(Opzionale)* Blocco di deploy del contratto per la lettura degli eventi (default `0`) |
| `RELAYER_PRIVATE_KEY` | Chiave privata del relayer che invia le transazioni pagando il gas |
| `AI_VERIFIER_URL` | URL del servizio `ai-verifier` (es. `http://127.0.0.1:8000`) |
| `STORAGE_ENDPOINT` | Host e porta dello storage S3 (es. `127.0.0.1:9000`) |
| `STORAGE_BACKEND_KEY` / `STORAGE_BACKEND_SECRET` | Credenziali S3 del backend (lettura/scrittura) |
| `DEV_HOST` | *(Opzionale)* IPv4 LAN per l'uso da smartphone tramite profilo `https` |

## Avvio locale e controlli

Dalla root del monorepo è consigliato avviare l'intero stack con `docker compose up` (vedi `../README.md`). In alternativa, con gli altri servizi già attivi:

```bash
npm run dev      # sviluppo su http://localhost:3000
npm run lint     # controllo ESLint
npm run build    # build di produzione
npm start        # avvio della build di produzione
```

## Script di supporto sviluppo (`test/`)

- `approva-emittente.mjs`: assegna `RUOLO_EMITTENTE` on-chain e imposta `approvato = true` nel DB.
- `revoca-emittente.mjs`: revoca `RUOLO_EMITTENTE` on-chain e imposta `approvato = false` nel DB.

La documentazione completa delle API è disponibile in [`docs/API.md`](./docs/API.md).
