# blockchain — Smart Contract SafeResale

Modulo Hardhat 3 contenente lo smart contract ERC-721 / EIP-712 [`SafeResale.sol`](./contracts/SafeResale.sol), lo script di deploy Ignition, i dati di seed e la suite di test.

## Requisiti

- Node.js 22+ e npm

## Installazione

```bash
npm ci
```

## Variabili d'ambiente

- `ADMIN_ADDRESS`: *(opzionale)* indirizzo dell'amministratore (`DEFAULT_ADMIN_ROLE`) usato da Ignition; default account `#0` di Hardhat.
- `VERIFIER_ADDRESS`: *(opzionale)* indirizzo del verificatore AI (`RUOLO_VERIFICATORE`) usato da Ignition; default account `#1` di Hardhat.
- `CONTRACT_ADDRESS`: *(opzionale)* indirizzo del contratto usato da `scripts/seed.ts`; default primo indirizzo deterministico Hardhat.
- `SEPOLIA_RPC_URL` e `SEPOLIA_PRIVATE_KEY`: *(opzionali)* solo per deploy su testnet Sepolia.

## Compilazione e test

```bash
npx hardhat compile
npm test
```

## Avvio locale, deploy e seed

In un terminale avviare il nodo Hardhat locale:

```bash
npx hardhat node --hostname 0.0.0.0
```

In un secondo terminale eseguire il deploy e il seed di prova:

```bash
npx hardhat ignition deploy ./ignition/modules/SafeResale.ts --network localhost --reset
npx hardhat run scripts/seed.ts --network localhost
```

Nel Docker Compose della root del monorepo questi passaggi vengono eseguiti automaticamente da [`entrypoint.sh`](./entrypoint.sh).
