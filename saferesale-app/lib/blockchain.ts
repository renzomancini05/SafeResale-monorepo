import 'server-only';
import {
  BaseError,
  ContractFunctionRevertedError,
  createPublicClient,
  createWalletClient,
  defineChain,
  http,
  parseAbi,
  type Address,
  type Hex,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';

export const safeResaleAbi = parseAbi([
  // Letture
  'function calcolaIdCertificato(string marca, string modello, string numeroDiSerie) pure returns (uint256)',
  'function getCertificato(uint256 idCertificato) view returns (address emittente, address proprietarioAttuale, uint256 dataEmissione, uint8 statoEffettivo, uint256 numeroPassaggi, bytes32[] hashFotoRiferimento)',
  'function offerteAttive(uint256 idCertificato) view returns (address compratore, uint256 scadenza, bool bloccataPerNonConformita)',
  'function tokensOfOwner(address proprietario) view returns (uint256[])',
  'function nonceUtente(address utente) view returns (uint256)',
  'function hasRole(bytes32 role, address account) view returns (bool)',

  // Scrittura emissione (RS-2.1..2.8)
  'function emettiCertificato(uint256 idCertificato, address emittente, bytes32[] hashFotoRiferimento, uint256 scadenzaFirma, bytes firmaEmittente)',

  // Scrittura cessione (RS-4.1..4.3, RS-6.4)
  'function avviaCessione(uint256 idCertificato, address compratore, uint256 scadenzaOfferta, bytes firmaVenditore)',
  'function completaCessione(uint256 idCertificato, bool conVerifica, uint8 verdetto, bytes32 hashRapporto, uint256 scadenzaRapporto, uint256 scadenzaFirmaCompratore, bytes firmaCompratore, bytes firmaVerificatore)',
  'function registraVerdettoNonConforme(uint256 idCertificato, bytes32 hashRapporto, uint256 scadenzaRapporto, bytes firmaVerificatore)',
  'function finalizzaScadenzaCessione(uint256 idCertificato)',

  // Scrittura furto (RS-6.1..6.7, RS-8.1)
  'function impostaStatoFurto(uint256 idCertificato, bool segnala, uint256 scadenzaFirma, bytes firmaProprietario)',

  // Eventi pubblici per ricostruzione cronologia (RS-7.1, RS-7.2, RNF-ISW-03)
  'event CertificatoEmesso(uint256 indexed idCertificato, address indexed emittente, uint256 dataEmissione)',
  'event CessioneAvviata(uint256 indexed idCertificato, address indexed venditore, address indexed compratore, uint256 scadenza)',
  'event CertificatoCeduto(uint256 indexed idCertificato, address indexed venditore, address indexed compratore, bool verificata, uint256 dataCessione)',
  'event FurtoSegnalato(uint256 indexed idCertificato, address indexed proprietario, uint256 dataSegnalazione)',
  'event FurtoRevocato(uint256 indexed idCertificato, address indexed proprietario, uint256 dataRevoca)',
  'event AnomaliaRegistrata(uint256 indexed idCertificato, uint8 tipoAnomalia, bytes32 hashDettagli, uint256 dataRegistrazione)',

  // Errori custom (contratto + ERC-721 v5)
  'error ERC721NonexistentToken(uint256 tokenId)',
  'error FirmaScaduta()',
  'error FirmaNonValida()',
  'error StatoNonValido()',
  'error CompratoreNonValido()',
  'error ScadenzaNonValida()',
  'error EmittenteNonAutorizzato()',
  'error CertificatoGiaEsistente()',
  'error CessioneBloccataPerNonConformita()',
  'error VerdettoNonConforme()',
]);

const ADDRESS_REGEX = /^0x[0-9a-fA-F]{40}$/;

export function getBlockchainConfig(): {
  rpcUrl: string;
  contractAddress: Address;
  deployBlock: bigint;
} {
  const rpcUrl = process.env.RPC_URL;
  const contractAddress = process.env.CONTRACT_ADDRESS;
  const deployBlockRaw = process.env.CONTRACT_DEPLOY_BLOCK ?? '0';

  if (!rpcUrl) {
    throw new Error("Variabile d'ambiente RPC_URL mancante.");
  }
  if (!contractAddress || !ADDRESS_REGEX.test(contractAddress)) {
    throw new Error("Variabile d'ambiente CONTRACT_ADDRESS mancante o non valida.");
  }
  if (!/^\d+$/.test(deployBlockRaw)) {
    throw new Error("Variabile d'ambiente CONTRACT_DEPLOY_BLOCK non valida.");
  }

  return {
    rpcUrl,
    contractAddress: contractAddress as Address,
    deployBlock: BigInt(deployBlockRaw),
  };
}

let cachedClient: ReturnType<typeof createPublicClient> | null = null;
let cachedRpcUrl: string | null = null;

export function getPublicClient() {
  const { rpcUrl } = getBlockchainConfig();
  if (!cachedClient || cachedRpcUrl !== rpcUrl) {
    cachedClient = createPublicClient({
      transport: http(rpcUrl, { timeout: 10_000 }),
    });
    cachedRpcUrl = rpcUrl;
  }
  return cachedClient;
}

export function formatTokenIdHex(id: bigint): Hex {
  return `0x${id.toString(16).padStart(64, '0')}`;
}

export function getEffectiveNowSeconds(blockTimestamp: bigint): bigint {
  // Su Hardhat inattivo l'ultimo blocco può restare fermo nel passato finché non si mina una tx.
  const wallNow = BigInt(Math.floor(Date.now() / 1000));
  return blockTimestamp > wallNow ? blockTimestamp : wallNow;
}

/**
 * Per le letture: se il certificato risulta InCessione (1), controlla anche la scadenza
 * di offerteAttive rispetto a max(block.timestamp, Date.now() / 1000) per evitare
 * stati stale su Hardhat inattivo. Nessuna chiamata RPC extra per Attivo/Rubato.
 */
export async function risolviStatoEffettivo(params: {
  idCertificato: bigint;
  statoCode: number;
  blockNumber?: bigint;
  nowSeconds?: bigint;
}): Promise<number> {
  if (params.statoCode !== 1) return params.statoCode;

  const client = getPublicClient();
  const { contractAddress } = getBlockchainConfig();

  const [, scadenza] = await client.readContract({
    address: contractAddress,
    abi: safeResaleAbi,
    functionName: 'offerteAttive',
    args: [params.idCertificato],
    ...(params.blockNumber !== undefined ? { blockNumber: params.blockNumber } : {}),
  });

  const now =
    params.nowSeconds ??
    getEffectiveNowSeconds(
      (
        await client.getBlock(
          params.blockNumber !== undefined ? { blockNumber: params.blockNumber } : undefined
        )
      ).timestamp
    );

  return now > scadenza ? 0 : 1;
}

export function isCertificatoInesistenteError(err: unknown): boolean {
  return getContractRevertName(err) === 'ERC721NonexistentToken';
}

export function getContractRevertName(err: unknown): string | null {
  if (!(err instanceof BaseError)) return null;
  const revertError = err.walk((e) => e instanceof ContractFunctionRevertedError);
  if (!(revertError instanceof ContractFunctionRevertedError)) return null;
  return revertError.data?.errorName ?? null;
}

const PRIVATE_KEY_REGEX = /^0x[0-9a-fA-F]{64}$/;

export async function getRelayerWalletClient() {
  const privateKey = process.env.RELAYER_PRIVATE_KEY;
  if (!privateKey || !PRIVATE_KEY_REGEX.test(privateKey)) {
    throw new Error("Variabile d'ambiente RELAYER_PRIVATE_KEY mancante o non valida.");
  }

  const { rpcUrl } = getBlockchainConfig();
  const publicClient = getPublicClient();
  const chainId = await publicClient.getChainId();
  const account = privateKeyToAccount(privateKey as Hex);

  const chain = defineChain({
    id: chainId,
    name: 'SafeResaleChain',
    nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
    rpcUrls: {
      default: { http: [rpcUrl] },
    },
  });

  const walletClient = createWalletClient({
    account,
    chain,
    transport: http(rpcUrl, { timeout: 15_000 }),
  });

  return { walletClient, publicClient, chainId };
}

/**
 * Sincronizza on-chain la scadenza di un'offerta quando block.timestamp e' rimasto
 * fermo prima della scadenza (es. Hardhat inattivo) ma l'orologio reale l'ha superata.
 */
export async function finalizzaScadenzaCessione(
  idCertificato: bigint,
  walletClient: Awaited<ReturnType<typeof getRelayerWalletClient>>['walletClient']
): Promise<void> {
  const publicClient = getPublicClient();
  const { contractAddress } = getBlockchainConfig();

  const { request } = await publicClient.simulateContract({
    address: contractAddress,
    abi: safeResaleAbi,
    functionName: 'finalizzaScadenzaCessione',
    args: [idCertificato],
    account: walletClient.account,
  });
  const txHash = await walletClient.writeContract({
    ...request,
    abi: safeResaleAbi,
  });
  const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
  if (receipt.status !== 'success') {
    throw new Error('Transazione di finalizzazione scadenza rifiutata dalla blockchain.');
  }
}
