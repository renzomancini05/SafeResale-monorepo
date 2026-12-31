import 'server-only';
import {
  getAddress,
  parseEventLogs,
  recoverTypedDataAddress,
  type Address,
  type Hex,
} from 'viem';
import {
  finalizzaScadenzaCessione,
  formatTokenIdHex,
  getBlockchainConfig,
  getContractRevertName,
  getPublicClient,
  getRelayerWalletClient,
  isCertificatoInesistenteError,
  risolviStatoEffettivo,
  safeResaleAbi,
} from '@/lib/blockchain';
import { STATO_MAP, type StatoCertificato } from '@/lib/services/consultazionePubblica';

const VALIDITA_FIRMA_SECONDI = 300; // 5 minuti

const AZIONE_FURTO_TYPES = {
  AzioneFurto: [
    { name: 'idCertificato', type: 'uint256' },
    { name: 'proprietario', type: 'address' },
    { name: 'segnala', type: 'bool' },
    { name: 'scadenza', type: 'uint256' },
    { name: 'nonce', type: 'uint256' },
  ],
} as const;

export type EsitoFurto = 'RUBATO' | 'ANOMALIA_REGISTRATA' | 'REVOCATO';

export class ErroreFurto extends Error {
  constructor(
    public status: number,
    message: string
  ) {
    super(message);
  }
}

export interface PayloadFirmaFurto {
  idCertificato: string;
  segnala: boolean;
  scadenzaFirma: number;
  typedData: {
    domain: {
      name: 'SafeResale';
      version: '1';
      chainId: number;
      verifyingContract: Address;
    };
    types: typeof AZIONE_FURTO_TYPES;
    primaryType: 'AzioneFurto';
    message: {
      idCertificato: string; // uint256 hex (convertire con BigInt sul client)
      proprietario: Address;
      segnala: boolean;
      scadenza: string;      // uint256 decimale (convertire con BigInt sul client)
      nonce: string;         // uint256 decimale (convertire con BigInt sul client)
    };
  };
}

export interface RisultatoAzioneFurto {
  idCertificato: string;
  txHash: Hex;
  esito: EsitoFurto;
  stato: StatoCertificato;
}

function buildDomain(chainId: number, verifyingContract: Address) {
  return {
    name: 'SafeResale' as const,
    version: '1' as const,
    chainId,
    verifyingContract,
  };
}

function validaPrecondizioniStato(stato: StatoCertificato, segnala: boolean) {
  if (segnala && stato === 'Rubato') {
    throw new ErroreFurto(
      409,
      'Questo certificato risulta già segnalato come rubato.'
    );
  }
  if (!segnala && stato !== 'Rubato') {
    throw new ErroreFurto(
      409,
      'Questo certificato non risulta segnalato come rubato, quindi non è possibile revocare la segnalazione.'
    );
  }
}

async function verificaProprietarioEStato(
  idCertificato: bigint,
  walletLower: string,
  segnala: boolean
): Promise<{ stato: StatoCertificato; scadenzaDaFinalizzare: boolean }> {
  const client = getPublicClient();
  const { contractAddress } = getBlockchainConfig();

  let dati;
  try {
    dati = await client.readContract({
      address: contractAddress,
      abi: safeResaleAbi,
      functionName: 'getCertificato',
      args: [idCertificato],
    });
  } catch (err) {
    if (isCertificatoInesistenteError(err)) {
      throw new ErroreFurto(404, 'Certificato non trovato sulla blockchain.');
    }
    throw err;
  }

  const [, proprietarioAttuale, , statoCode] = dati;
  if (proprietarioAttuale.toLowerCase() !== walletLower) {
    throw new ErroreFurto(
      403,
      'Non sei il proprietario attuale di questo certificato. Solo il titolare può segnalare o revocare un furto.'
    );
  }

  const statoCodeOnChain = Number(statoCode);
  const statoEffettivoCode = await risolviStatoEffettivo({
    idCertificato,
    statoCode: statoCodeOnChain,
  });

  const stato = STATO_MAP[statoEffettivoCode];
  if (!stato) {
    throw new Error(`Stato certificato sconosciuto ricevuto dal contratto: ${statoEffettivoCode}`);
  }

  validaPrecondizioniStato(stato, segnala);
  return {
    stato,
    scadenzaDaFinalizzare: statoCodeOnChain === 1 && statoEffettivoCode === 0,
  };
}

function mappaErroreContratto(err: unknown, segnala: boolean): ErroreFurto | null {
  const errorName = getContractRevertName(err);
  switch (errorName) {
    case 'ERC721NonexistentToken':
      return new ErroreFurto(404, 'Certificato non trovato sulla blockchain.');
    case 'FirmaScaduta':
      return new ErroreFurto(
        422,
        "L'autorizzazione firmata è scaduta. Inserisci nuovamente il PIN per firmare e riprova."
      );
    case 'FirmaNonValida':
      return new ErroreFurto(
        422,
        'Firma digitale non valida o già utilizzata. Ripeti la procedura inserendo il PIN.'
      );
    case 'StatoNonValido':
      return new ErroreFurto(
        409,
        segnala
          ? 'Questo certificato risulta già segnalato come rubato.'
          : 'Questo certificato non risulta segnalato come rubato.'
      );
    default:
      return null;
  }
}

export async function preparaAzioneFurto(params: {
  walletAddress: string;
  idCertificatoHex: string;
  segnala: boolean;
}): Promise<PayloadFirmaFurto> {
  const client = getPublicClient();
  const { contractAddress } = getBlockchainConfig();
  const idCertificato = BigInt(params.idCertificatoHex);
  const proprietario = getAddress(params.walletAddress);

  await verificaProprietarioEStato(
    idCertificato,
    params.walletAddress.toLowerCase(),
    params.segnala
  );

  const [chainId, nonce, block] = await Promise.all([
    client.getChainId(),
    client.readContract({
      address: contractAddress,
      abi: safeResaleAbi,
      functionName: 'nonceUtente',
      args: [proprietario],
    }),
    client.getBlock(),
  ]);

  const nowSeconds = Math.max(Number(block.timestamp), Math.floor(Date.now() / 1000));
  const scadenzaFirma = nowSeconds + VALIDITA_FIRMA_SECONDI;
  const idCanonical = formatTokenIdHex(idCertificato);

  return {
    idCertificato: idCanonical,
    segnala: params.segnala,
    scadenzaFirma,
    typedData: {
      domain: buildDomain(chainId, contractAddress),
      types: AZIONE_FURTO_TYPES,
      primaryType: 'AzioneFurto',
      message: {
        idCertificato: idCanonical,
        proprietario,
        segnala: params.segnala,
        scadenza: String(scadenzaFirma),
        nonce: nonce.toString(),
      },
    },
  };
}

export async function eseguiAzioneFurto(params: {
  walletAddress: string;
  idCertificatoHex: string;
  segnala: boolean;
  scadenzaFirma: number;
  firmaProprietario: string;
}): Promise<RisultatoAzioneFurto> {
  const publicClient = getPublicClient();
  const { contractAddress } = getBlockchainConfig();
  const idCertificato = BigInt(params.idCertificatoHex);
  const walletLower = params.walletAddress.toLowerCase();
  const proprietario = getAddress(params.walletAddress);
  const scadenzaBigInt = BigInt(params.scadenzaFirma);

  const [{ scadenzaDaFinalizzare }, chainId, nonce, block] = await Promise.all([
    verificaProprietarioEStato(idCertificato, walletLower, params.segnala),
    publicClient.getChainId(),
    publicClient.readContract({
      address: contractAddress,
      abi: safeResaleAbi,
      functionName: 'nonceUtente',
      args: [proprietario],
    }),
    publicClient.getBlock(),
  ]);

  // Usa il massimo tra block.timestamp e l'orologio reale: su Hardhat inattivo
  // l'ultimo blocco può essere fermo nel passato finché non viene minata la tx.
  const wallNow = BigInt(Math.floor(Date.now() / 1000));
  const nowSeconds = block.timestamp > wallNow ? block.timestamp : wallNow;
  if (nowSeconds > scadenzaBigInt) {
    throw new ErroreFurto(
      422,
      "L'autorizzazione firmata è scaduta. Inserisci nuovamente il PIN per firmare e riprova."
    );
  }

  // Verifica esplicita: firmatario == utente.indirizzoWallet
  let firmatario: Address;
  try {
    firmatario = await recoverTypedDataAddress({
      domain: buildDomain(chainId, contractAddress),
      types: AZIONE_FURTO_TYPES,
      primaryType: 'AzioneFurto',
      message: {
        idCertificato,
        proprietario,
        segnala: params.segnala,
        scadenza: scadenzaBigInt,
        nonce,
      },
      signature: params.firmaProprietario as Hex,
    });
  } catch {
    throw new ErroreFurto(
      422,
      'Firma digitale malformata o non verificabile. Ripeti la procedura inserendo il PIN.'
    );
  }

  if (firmatario.toLowerCase() !== walletLower) {
    throw new ErroreFurto(
      403,
      'La firma digitale non appartiene al wallet associato al tuo account (oppure il nonce non è più valido).'
    );
  }

  const { walletClient } = await getRelayerWalletClient();

  if (params.segnala && scadenzaDaFinalizzare) {
    try {
      await finalizzaScadenzaCessione(idCertificato, walletClient);
    } catch (err) {
      const mappato = mappaErroreContratto(err, params.segnala);
      if (mappato) throw mappato;
      throw err;
    }
  }

  let request;
  try {
    const simulated = await publicClient.simulateContract({
      address: contractAddress,
      abi: safeResaleAbi,
      functionName: 'impostaStatoFurto',
      args: [
        idCertificato,
        params.segnala,
        scadenzaBigInt,
        params.firmaProprietario as Hex,
      ],
      account: walletClient.account,
    });
    request = simulated.request;
  } catch (err) {
    const mappato = mappaErroreContratto(err, params.segnala);
    if (mappato) throw mappato;
    throw err;
  }

  let txHash: Hex;
  try {
    // Passa l'ABI completa: simulateContract riduce request.abi alla sola funzione
    // e impedirebbe a viem di decodificare i custom error in caso di revert al mining.
    txHash = await walletClient.writeContract({
      ...request,
      abi: safeResaleAbi,
    });
  } catch (err) {
    const mappato = mappaErroreContratto(err, params.segnala);
    if (mappato) throw mappato;
    throw err;
  }

  const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });

  if (receipt.status !== 'success') {
    throw new ErroreFurto(
      422,
      'Transazione rifiutata dalla blockchain. Verifica lo stato del certificato e riprova.'
    );
  }

  const logsContratto = receipt.logs.filter(
    (log) => log.address.toLowerCase() === contractAddress.toLowerCase()
  );
  const eventi = parseEventLogs({ abi: safeResaleAbi, logs: logsContratto });
  const idCanonical = formatTokenIdHex(idCertificato);

  if (eventi.some((e) => e.eventName === 'FurtoSegnalato')) {
    return { idCertificato: idCanonical, txHash, esito: 'RUBATO', stato: 'Rubato' };
  }
  if (eventi.some((e) => e.eventName === 'AnomaliaRegistrata')) {
    // Aggancio futuro per notifiche anomalia a venditore e compratore (RS-8.3)
    return {
      idCertificato: idCanonical,
      txHash,
      esito: 'ANOMALIA_REGISTRATA',
      stato: 'InCessione',
    };
  }
  if (eventi.some((e) => e.eventName === 'FurtoRevocato')) {
    return { idCertificato: idCanonical, txHash, esito: 'REVOCATO', stato: 'Attivo' };
  }

  throw new Error('Transazione confermata ma nessun evento furto/anomalia trovato nella ricevuta.');
}
