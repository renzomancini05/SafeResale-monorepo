import { network } from "hardhat";
import { concat, keccak256, toBytes, type Address } from "viem";

const CONTRACT_ADDRESS = (process.env.CONTRACT_ADDRESS ||
  "0x5FbDB2315678afecb367f032d93F642f64180aa3") as Address;

const TYPES = {
  EmissioneCertificato: [
    { name: "idCertificato", type: "uint256" },
    { name: "emittente", type: "address" },
    { name: "hashListaFoto", type: "bytes32" },
    { name: "scadenza", type: "uint256" },
    { name: "nonce", type: "uint256" },
  ],
  OffertaCessione: [
    { name: "idCertificato", type: "uint256" },
    { name: "venditore", type: "address" },
    { name: "compratore", type: "address" },
    { name: "scadenza", type: "uint256" },
    { name: "nonce", type: "uint256" },
  ],
  AccettazioneCessione: [
    { name: "idCertificato", type: "uint256" },
    { name: "compratore", type: "address" },
    { name: "conVerifica", type: "bool" },
    { name: "scadenza", type: "uint256" },
    { name: "nonce", type: "uint256" },
  ],
  RapportoVerifica: [
    { name: "idCertificato", type: "uint256" },
    { name: "verdetto", type: "uint8" },
    { name: "hashRapporto", type: "bytes32" },
    { name: "scadenza", type: "uint256" },
  ],
  AzioneFurto: [
    { name: "idCertificato", type: "uint256" },
    { name: "proprietario", type: "address" },
    { name: "segnala", type: "bool" },
    { name: "scadenza", type: "uint256" },
    { name: "nonce", type: "uint256" },
  ],
} as const;

async function main() {
  const { viem } = await network.getOrCreate();
  const publicClient = await viem.getPublicClient();
  const [admin, verificatoreAI, emittente, utenteA, utenteB] =
    await viem.getWalletClients();

  const contract = await viem.getContractAt("SafeResale", CONTRACT_ADDRESS);
  const chainId = await publicClient.getChainId();

  // Dominio EIP-712 identico al constructor di SafeResale
  const domain = {
    name: "SafeResale",
    version: "1",
    chainId,
    verifyingContract: CONTRACT_ADDRESS,
  } as const;

  const scadenzaFutura = async () => {
    const block = await publicClient.getBlock();
    return block.timestamp + 3600n;
  };

  async function emetti(marca: string, modello: string, seriale: string) {
    const id = await contract.read.calcolaIdCertificato([
      marca,
      modello,
      seriale,
    ]);
    const hashFoto = [
      keccak256(toBytes(`foto-1-${seriale}`)),
      keccak256(toBytes(`foto-2-${seriale}`)),
    ];
    const hashListaFoto = keccak256(concat(hashFoto));
    const scadenza = await scadenzaFutura();
    const nonce = await contract.read.nonceUtente([emittente.account.address]);

    const firma = await emittente.signTypedData({
      domain,
      types: { EmissioneCertificato: TYPES.EmissioneCertificato },
      primaryType: "EmissioneCertificato",
      message: {
        idCertificato: id,
        emittente: emittente.account.address,
        hashListaFoto,
        scadenza,
        nonce,
      },
    });

    const hash = await contract.write.emettiCertificato([
      id,
      emittente.account.address,
      hashFoto,
      scadenza,
      firma,
    ]);
    await publicClient.waitForTransactionReceipt({ hash });
    return id;
  }

  async function avvia(
    id: bigint,
    venditore: typeof emittente,
    compratoreAddr: Address
  ) {
    const scadenza = await scadenzaFutura();
    const nonce = await contract.read.nonceUtente([venditore.account.address]);

    const firma = await venditore.signTypedData({
      domain,
      types: { OffertaCessione: TYPES.OffertaCessione },
      primaryType: "OffertaCessione",
      message: {
        idCertificato: id,
        venditore: venditore.account.address,
        compratore: compratoreAddr,
        scadenza,
        nonce,
      },
    });

    const hash = await contract.write.avviaCessione([
      id,
      compratoreAddr,
      scadenza,
      firma,
    ]);
    await publicClient.waitForTransactionReceipt({ hash });
  }

  // 0. Assegna RUOLO_EMITTENTE all'account #2 (se non l'ha già)
  const RUOLO_EMITTENTE = await contract.read.RUOLO_EMITTENTE();
  const haRuolo = await contract.read.hasRole([
    RUOLO_EMITTENTE,
    emittente.account.address,
  ]);
  if (!haRuolo) {
    const hash = await contract.write.grantRole(
      [RUOLO_EMITTENTE, emittente.account.address],
      { account: admin.account }
    );
    await publicClient.waitForTransactionReceipt({ hash });
    console.log(`RUOLO_EMITTENTE assegnato a: ${emittente.account.address}`);
  }

  // 1. Certificato ATTIVO (appena emesso, 0 passaggi)
  const idAttivo = await emetti("Rolex", "Submariner", `SN-${Date.now()}-1`);

  // 2. Certificato CEDUTO con verifica AI "Conforme" (1 passaggio -> utenteA)
  const idCeduto = await emetti("Omega", "Speedmaster", `SN-${Date.now()}-2`);
  await avvia(idCeduto, emittente, utenteA.account.address);
  {
    const scadenza = await scadenzaFutura();
    const nonce = await contract.read.nonceUtente([utenteA.account.address]);
    const hashRapporto = keccak256(toBytes("rapporto-ai-ok"));

    const firmaCompratore = await utenteA.signTypedData({
      domain,
      types: { AccettazioneCessione: TYPES.AccettazioneCessione },
      primaryType: "AccettazioneCessione",
      message: {
        idCertificato: idCeduto,
        compratore: utenteA.account.address,
        conVerifica: true,
        scadenza,
        nonce,
      },
    });

    const firmaAI = await verificatoreAI.signTypedData({
      domain,
      types: { RapportoVerifica: TYPES.RapportoVerifica },
      primaryType: "RapportoVerifica",
      message: {
        idCertificato: idCeduto,
        verdetto: 0, // 0 = Conforme
        hashRapporto,
        scadenza,
      },
    });

    const hash = await contract.write.completaCessione([
      idCeduto,
      true,
      0,
      hashRapporto,
      scadenza,
      scadenza,
      firmaCompratore,
      firmaAI,
    ]);
    await publicClient.waitForTransactionReceipt({ hash });
  }

  // 3. Certificato IN CESSIONE (offerta aperta verso utenteB)
  const idInCessione = await emetti("Hermes", "Birkin", `SN-${Date.now()}-3`);
  await avvia(idInCessione, emittente, utenteB.account.address);

  // 4. Certificato RUBATO (emesso e poi segnalato come rubato)
  const idRubato = await emetti("Leica", "M11", `SN-${Date.now()}-4`);
  {
    const scadenza = await scadenzaFutura();
    const nonce = await contract.read.nonceUtente([emittente.account.address]);

    const firmaFurto = await emittente.signTypedData({
      domain,
      types: { AzioneFurto: TYPES.AzioneFurto },
      primaryType: "AzioneFurto",
      message: {
        idCertificato: idRubato,
        proprietario: emittente.account.address,
        segnala: true,
        scadenza,
        nonce,
      },
    });

    const hash = await contract.write.impostaStatoFurto([
      idRubato,
      true,
      scadenza,
      firmaFurto,
    ]);
    await publicClient.waitForTransactionReceipt({ hash });
  }

  const toIdHex = (id: bigint) => `0x${id.toString(16).padStart(64, "0")}`;

  console.log("\n=== SEED COMPLETATO ===");
  console.log("Emittente (#2):", emittente.account.address);
  console.log("Utente A  (#3):", utenteA.account.address);
  console.log("Utente B  (#4):", utenteB.account.address);
  console.log("-----------------------------------");
  console.log("1. ATTIVO:     ", toIdHex(idAttivo));
  console.log("2. CEDUTO:     ", toIdHex(idCeduto));
  console.log("3. IN CESSIONE:", toIdHex(idInCessione));
  console.log("4. RUBATO:     ", toIdHex(idRubato));
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});