import 'server-only';
import {
  BaseError,
  ContractFunctionRevertedError,
  createPublicClient,
  http,
  parseAbi,
  type Address,
  type Hex,
} from 'viem';

export const safeResaleAbi = parseAbi([
  // Letture
  'function calcolaIdCertificato(string marca, string modello, string numeroDiSerie) pure returns (uint256)',
  'function getCertificato(uint256 idCertificato) view returns (address emittente, address proprietarioAttuale, uint256 dataEmissione, uint8 statoEffettivo, uint256 numeroPassaggi, bytes32[] hashFotoRiferimento)',
  'function tokensOfOwner(address proprietario) view returns (uint256[])',

  // Eventi pubblici per ricostruzione cronologia (RS-7.1, RS-7.2, RNF-ISW-03)
  'event CertificatoEmesso(uint256 indexed idCertificato, address indexed emittente, uint256 dataEmissione)',
  'event CertificatoCeduto(uint256 indexed idCertificato, address indexed venditore, address indexed compratore, bool verificata, uint256 dataCessione)',
  'event FurtoSegnalato(uint256 indexed idCertificato, address indexed proprietario, uint256 dataSegnalazione)',
  'event FurtoRevocato(uint256 indexed idCertificato, address indexed proprietario, uint256 dataRevoca)',
  'event AnomaliaRegistrata(uint256 indexed idCertificato, uint8 tipoAnomalia, bytes32 hashDettagli, uint256 dataRegistrazione)',

  // Errore ERC-721 v5 lanciato da ownerOf() quando il token non esiste
  'error ERC721NonexistentToken(uint256 tokenId)',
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

export function isCertificatoInesistenteError(err: unknown): boolean {
  if (!(err instanceof BaseError)) return false;
  const revertError = err.walk((e) => e instanceof ContractFunctionRevertedError);
  return (
    revertError instanceof ContractFunctionRevertedError &&
    revertError.data?.errorName === 'ERC721NonexistentToken'
  );
}
