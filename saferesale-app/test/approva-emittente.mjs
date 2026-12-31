// Approva un emittente: ruolo sulla blockchain + approvato = true nel database.
// SOLO sviluppo locale, da non caricare su GitHub.
//
// 1. L'utente crea il wallet e invia la richiesta di emittente dall'app.
// 2. Scrivi qui sotto l'indirizzo del suo wallet.
// 3. Con il progetto acceso (docker compose --profile dev up), dalla cartella di questo file:
//    PowerShell:  Get-Content approva-emittente.mjs | docker exec -i saferesale-app node --input-type=module -
//    Mac/Linux:   docker exec -i saferesale-app node --input-type=module - < approva-emittente.mjs

const WALLET_EMITTENTE = '0x...';

// Account 0 di Hardhat, l'amministratore del contratto: chiave di prova pubblica
const CHIAVE_ADMIN = '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80';

import { createPublicClient, createWalletClient, http, isAddress, keccak256, parseAbi, toHex } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { hardhat } from 'viem/chains';
import prismaClient from '@prisma/client';

const prisma = new prismaClient.PrismaClient();

async function main() {
  if (!isAddress(WALLET_EMITTENTE, { strict: false })) {
    throw new Error('Scrivi in WALLET_EMITTENTE un indirizzo valido (0x + 40 caratteri).');
  }

  const richiesta = await prisma.emittenti.findFirst({
    where: { utenti: { indirizzo_wallet: { equals: WALLET_EMITTENTE, mode: 'insensitive' } } },
  });
  if (!richiesta) {
    throw new Error("Nessuna richiesta di emittente per questo wallet: va prima inviata dall'app.");
  }

  // 1. Blockchain
  const transport = http(process.env.RPC_URL);
  const lettura = createPublicClient({ chain: hardhat, transport });
  const admin = createWalletClient({ account: privateKeyToAccount(CHIAVE_ADMIN), chain: hardhat, transport });
  const contratto = {
    address: process.env.CONTRACT_ADDRESS,
    abi: parseAbi([
      'function grantRole(bytes32 role, address account)',
      'function hasRole(bytes32 role, address account) view returns (bool)',
    ]),
    args: [keccak256(toHex('RUOLO_EMITTENTE')), WALLET_EMITTENTE.toLowerCase()],
  };
  const hash = await admin.writeContract({ ...contratto, functionName: 'grantRole' });
  await lettura.waitForTransactionReceipt({ hash });
  if (!(await lettura.readContract({ ...contratto, functionName: 'hasRole' }))) {
    throw new Error('Il ruolo non risulta assegnato sulla blockchain.');
  }
  console.log('OK blockchain: ruolo di emittente assegnato');

  // 2. Database
  await prisma.emittenti.update({
    where: { id_utente: richiesta.id_utente },
    data: { approvato: true },
  });
  console.log(`OK database: ${richiesta.ragione_sociale} approvato`);
}

main()
  .catch((err) => {
    console.error('ERRORE:', err.shortMessage ?? err.message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
