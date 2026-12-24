#!/bin/sh
set -e

# Avvia il nodo Hardhat in background
npx hardhat node --hostname 0.0.0.0 &
NODE_PID=$!

# Attende che il nodo risponda sulla porta 8545
echo "In attesa del nodo Hardhat..."
until nc -z 127.0.0.1 8545; do
  sleep 1
done

# Esegue il deploy sul nodo appena avviato
echo "Deploy dello smart contract..."
npx hardhat ignition deploy ./ignition/modules/SafeResale.ts --network localhost --reset
# Esegue scripts per generazione certificati di test
npx hardhat run scripts/seed.ts --network localhost

# Mantiene il container attivo sul processo del nodo
wait $NODE_PID