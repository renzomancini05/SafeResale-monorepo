# blockchain — Smart Contract SafeResale

Modulo Hardhat 3 contenente lo smart contract ERC-721 / EIP-712 `SafeResale.sol`, lo script di deploy Ignition, i dati di seed e la suite di test.

## Struttura
- `contracts/` — smart contract [`SafeResale.sol`](contracts/SafeResale.sol)
- `ignition/` — modulo di deploy Ignition
- `scripts/` — script di seed con certificati di prova
- `test/` — test automatici dello smart contract
- `entrypoint.sh` — script di avvio automatico usato dal container Docker

## Avvio con Docker

Dalla cartella principale del progetto:

```bash
docker compose up --build blockchain
```

Il container esegue [`entrypoint.sh`](entrypoint.sh), che avvia il nodo Hardhat su `0.0.0.0:8545`, fa il deploy di `SafeResale` con Ignition (`--reset`) e popola i dati iniziali con `scripts/seed.ts`.

- Endpoint JSON-RPC locale: http://localhost:8545

## Avvio senza Docker

Serve **Node.js 22+**. Da `blockchain/`:

```bash
npm ci
npx hardhat compile
npx hardhat node --hostname 0.0.0.0
```

In un secondo terminale, sempre da `blockchain/`, eseguire deploy e seed sul nodo locale:

```bash
npx hardhat ignition deploy ./ignition/modules/SafeResale.ts --network localhost --reset
npx hardhat run scripts/seed.ts --network localhost
```

## Configurazione

Tutte le variabili seguenti sono opzionali per l'esecuzione sul nodo Hardhat locale:

| Variabili | A cosa servono |
|---|---|
| `ADMIN_ADDRESS`, `VERIFIER_ADDRESS` | indirizzi assegnati a `DEFAULT_ADMIN_ROLE` e `RUOLO_VERIFICATORE` durante il deploy Ignition (default account `#0` e `#1` di Hardhat) |
| `CONTRACT_ADDRESS` | indirizzo del contratto usato da `scripts/seed.ts` (default primo indirizzo deterministico Hardhat) |
| `SEPOLIA_RPC_URL`, `SEPOLIA_PRIVATE_KEY` | configurazione opzionale per deploy su testnet Sepolia |

Eventuali file `.env` con chiavi private non vanno caricati su GitHub.

## Test

```bash
npm test
```

Esegue `hardhat test` sulla suite in `test/SafeResale.test.ts`.

## Altri documenti
- [Smart contract SafeResale.sol](contracts/SafeResale.sol)
- [Licenze di librerie e modelli](../LICENSES.md)
