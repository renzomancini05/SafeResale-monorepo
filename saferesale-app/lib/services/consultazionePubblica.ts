import 'server-only';
import {
  formatTokenIdHex,
  getBlockchainConfig,
  getPublicClient,
  isCertificatoInesistenteError,
  risolviStatoEffettivo,
  safeResaleAbi,
} from '@/lib/blockchain';
import {
  trovaNomeEmittenteDaWallet,
  trovaOggettoPubblicoPerId,
} from '@/lib/repositories/certificatiRepo';

export type StatoCertificato = 'Attivo' | 'InCessione' | 'Rubato';

export type TipoEventoStorico =
  | 'EMISSIONE'
  | 'CESSIONE_VERIFICATA'
  | 'CESSIONE_NON_VERIFICATA'
  | 'SEGNALAZIONE_FURTO'
  | 'REVOCA_FURTO'
  | 'ANOMALIA';

export interface EventoStoricoPubblico {
  tipo: TipoEventoStorico;
  data: string; // ISO-8601 UTC
  dettaglio?: string;
}

export interface CertificatoPubblico {
  idCertificato: string;
  marca: string | null;
  modello: string | null;
  categoria: string | null;
  numeroDiSerie: string | null;
  nomeEmittente: string;
  dataEmissione: string; // ISO-8601 UTC
  stato: StatoCertificato;
  numeroPassaggi: number;
  cronologia: EventoStoricoPubblico[];
}

export const STATO_MAP: Record<number, StatoCertificato> = {
  0: 'Attivo',
  1: 'InCessione',
  2: 'Rubato',
};

const ANOMALIA_LABEL: Record<number, string> = {
  0: 'Segnalazione di furto durante una cessione in corso',
  1: 'Verifica visiva con esito non conforme',
};

type EventoOrdinabile = EventoStoricoPubblico & {
  blockNumber: bigint;
  logIndex: number;
};

export function toIsoDate(unixSeconds: bigint): string {
  return new Date(Number(unixSeconds) * 1000).toISOString();
}

function compareLogs(a: EventoOrdinabile, b: EventoOrdinabile): number {
  if (a.blockNumber < b.blockNumber) return -1;
  if (a.blockNumber > b.blockNumber) return 1;
  return a.logIndex - b.logIndex;
}

export async function calcolaIdCertificatoOnChain(
  marca: string,
  modello: string,
  numeroDiSerie: string
): Promise<bigint> {
  const client = getPublicClient();
  const { contractAddress } = getBlockchainConfig();

  return client.readContract({
    address: contractAddress,
    abi: safeResaleAbi,
    functionName: 'calcolaIdCertificato',
    args: [marca, modello, numeroDiSerie],
  });
}

/**
 * Restituisce scheda pubblica + cronologia ricostruita dagli eventi on-chain.
 * Ritorna null se il certificato non esiste sulla blockchain (RS-3.7).
 * Esclude sempre foto (RS-3.5) e dati personali/indirizzi di proprietari (RS-3.6).
 */
export async function getCertificatoPubblico(
  idCertificato: bigint,
  fallbackMetadati?: { marca: string; modello: string; numeroDiSerie: string }
): Promise<CertificatoPubblico | null> {
  const client = getPublicClient();
  const { contractAddress, deployBlock } = getBlockchainConfig();

  let datiOnChain;
  try {
    datiOnChain = await client.readContract({
      address: contractAddress,
      abi: safeResaleAbi,
      functionName: 'getCertificato',
      args: [idCertificato],
    });
  } catch (err) {
    if (isCertificatoInesistenteError(err)) {
      return null;
    }
    throw err;
  }

  // Nota privacy: proprietarioAttuale (indice 1) e hashFotoRiferimento (indice 5) vengono volutamente ignorati
  const [emittenteAddr, , dataEmissione, statoCode, numeroPassaggi] = datiOnChain;
  const idCertificatoHex = formatTokenIdHex(idCertificato);

  const [
    emessi,
    ceduti,
    furtiSegnalati,
    furtiRevocati,
    anomalie,
    statoEffettivoCode,
    nomeEmittenteDb,
    oggettoDb,
  ] = await Promise.all([
    client.getContractEvents({
      address: contractAddress,
      abi: safeResaleAbi,
      eventName: 'CertificatoEmesso',
      args: { idCertificato },
      fromBlock: deployBlock,
      toBlock: 'latest',
    }),
    client.getContractEvents({
      address: contractAddress,
      abi: safeResaleAbi,
      eventName: 'CertificatoCeduto',
      args: { idCertificato },
      fromBlock: deployBlock,
      toBlock: 'latest',
    }),
    client.getContractEvents({
      address: contractAddress,
      abi: safeResaleAbi,
      eventName: 'FurtoSegnalato',
      args: { idCertificato },
      fromBlock: deployBlock,
      toBlock: 'latest',
    }),
    client.getContractEvents({
      address: contractAddress,
      abi: safeResaleAbi,
      eventName: 'FurtoRevocato',
      args: { idCertificato },
      fromBlock: deployBlock,
      toBlock: 'latest',
    }),
    client.getContractEvents({
      address: contractAddress,
      abi: safeResaleAbi,
      eventName: 'AnomaliaRegistrata',
      args: { idCertificato },
      fromBlock: deployBlock,
      toBlock: 'latest',
    }),
    risolviStatoEffettivo({
      idCertificato,
      statoCode: Number(statoCode),
    }),
    trovaNomeEmittenteDaWallet(emittenteAddr).catch((err) => {
      console.warn(
        'DB non disponibile per nomeEmittente:',
        err instanceof Error ? err.message : err
      );
      return null;
    }),
    trovaOggettoPubblicoPerId(idCertificatoHex).catch((err) => {
      console.warn(
        'DB non disponibile per metadati oggetto:',
        err instanceof Error ? err.message : err
      );
      return null;
    }),
  ]);

  const ZERO_BLOCK = BigInt(0);

  const eventi: EventoOrdinabile[] = [
    ...emessi.map((log) => ({
      tipo: 'EMISSIONE' as const,
      data: toIsoDate(log.args.dataEmissione!),
      blockNumber: log.blockNumber ?? ZERO_BLOCK,
      logIndex: log.logIndex ?? 0,
    })),
    ...ceduti.map((log) => ({
      tipo: log.args.verificata
        ? ('CESSIONE_VERIFICATA' as const)
        : ('CESSIONE_NON_VERIFICATA' as const),
      data: toIsoDate(log.args.dataCessione!),
      blockNumber: log.blockNumber ?? ZERO_BLOCK,
      logIndex: log.logIndex ?? 0,
    })),
    ...furtiSegnalati.map((log) => ({
      tipo: 'SEGNALAZIONE_FURTO' as const,
      data: toIsoDate(log.args.dataSegnalazione!),
      blockNumber: log.blockNumber ?? ZERO_BLOCK,
      logIndex: log.logIndex ?? 0,
    })),
    ...furtiRevocati.map((log) => ({
      tipo: 'REVOCA_FURTO' as const,
      data: toIsoDate(log.args.dataRevoca!),
      blockNumber: log.blockNumber ?? ZERO_BLOCK,
      logIndex: log.logIndex ?? 0,
    })),
    ...anomalie.map((log) => ({
      tipo: 'ANOMALIA' as const,
      data: toIsoDate(log.args.dataRegistrazione!),
      dettaglio: ANOMALIA_LABEL[Number(log.args.tipoAnomalia)] ?? 'Anomalia registrata',
      blockNumber: log.blockNumber ?? ZERO_BLOCK,
      logIndex: log.logIndex ?? 0,
    })),
  ];

  eventi.sort(compareLogs);

  const stato = STATO_MAP[statoEffettivoCode];
  if (!stato) {
    throw new Error(`Stato certificato sconosciuto ricevuto dal contratto: ${statoEffettivoCode}`);
  }

  return {
    idCertificato: idCertificatoHex,
    marca: oggettoDb?.marca ?? fallbackMetadati?.marca ?? null,
    modello: oggettoDb?.modello ?? fallbackMetadati?.modello ?? null,
    categoria: oggettoDb?.categoria ?? null,
    numeroDiSerie: oggettoDb?.numeroDiSerie ?? fallbackMetadati?.numeroDiSerie ?? null,
    nomeEmittente: nomeEmittenteDb ?? 'Emittente autorizzato',
    dataEmissione: toIsoDate(dataEmissione),
    stato,
    numeroPassaggi: Number(numeroPassaggi),
    cronologia: eventi.map(({ tipo, data, dettaglio }) =>
      dettaglio ? { tipo, data, dettaglio } : { tipo, data }
    ),
  };
}
