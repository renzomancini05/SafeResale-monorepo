import 'server-only';
import type { Address } from 'viem';
import {
  formatTokenIdHex,
  getBlockchainConfig,
  getEffectiveNowSeconds,
  getPublicClient,
  isCertificatoInesistenteError,
  risolviStatoEffettivo,
  safeResaleAbi,
} from '@/lib/blockchain';
import {
  trovaNomiEmittentiDaWallets,
  trovaOggettiPubbliciPerIds,
  type MetadatiOggettoPubblico,
} from '@/lib/repositories/certificatiRepo';
import {
  STATO_MAP,
  toIsoDate,
  type StatoCertificato,
} from '@/lib/services/consultazionePubblica';

export interface CertificatoPosseduto {
  idCertificato: string;
  marca: string | null;
  modello: string | null;
  categoria: string | null;
  numeroDiSerie: string | null;
  nomeEmittente: string;
  dataEmissione: string; // ISO-8601 UTC
  stato: StatoCertificato;
  numeroPassaggi: number;
}

/**
 * Elenca i certificati attualmente posseduti da un wallet reperendoli interamente on-chain
 * tramite ERC721Enumerable (tokensOfOwner) e getCertificato sullo stesso blockNumber.
 * Il DB viene usato solo per arricchimento opzionale (ragione sociale emittente e metadati oggetto).
 * Non include la cronologia.
 */
export async function getCertificatiPosseduti(
  walletAddress: string,
  filtroStato?: StatoCertificato
): Promise<CertificatoPosseduto[]> {
  const client = getPublicClient();
  const { contractAddress } = getBlockchainConfig();
  const wallet = walletAddress as Address;
  const walletLower = walletAddress.toLowerCase();

  // 1. Snapshot atomico del blocco per evitare incoerenze tra elenco ID e lettura stati
  const blockNumber = await client.getBlockNumber();
  const [block, tokenIds] = await Promise.all([
    client.getBlock({ blockNumber }),
    client.readContract({
      address: contractAddress,
      abi: safeResaleAbi,
      functionName: 'tokensOfOwner',
      args: [wallet],
      blockNumber,
    }),
  ]);

  if (tokenIds.length === 0) {
    return [];
  }

  const nowSeconds = getEffectiveNowSeconds(block.timestamp);

  // 2. Legge lo stato effettivo on-chain per ciascun token nello stesso blocco
  const letture = await Promise.all(
    tokenIds.map(async (idCertificato) => {
      try {
        const dati = await client.readContract({
          address: contractAddress,
          abi: safeResaleAbi,
          functionName: 'getCertificato',
          args: [idCertificato],
          blockNumber,
        });
        const statoEffettivoCode = await risolviStatoEffettivo({
          idCertificato,
          statoCode: Number(dati[3]),
          blockNumber,
          nowSeconds,
        });
        return { idCertificato, dati, statoEffettivoCode };
      } catch (err) {
        if (isCertificatoInesistenteError(err)) return null;
        throw err;
      }
    })
  );

  const posseduti = letture.flatMap((entry) => {
    if (!entry) return [];
    const [emittenteAddr, proprietarioAttuale, dataEmissione, , numeroPassaggi] =
      entry.dati;

    if (proprietarioAttuale.toLowerCase() !== walletLower) return [];

    const stato = STATO_MAP[entry.statoEffettivoCode];
    if (!stato) {
      throw new Error(
        `Stato certificato sconosciuto ricevuto dal contratto: ${entry.statoEffettivoCode}`
      );
    }
    if (filtroStato && stato !== filtroStato) return [];

    return [
      {
        idCertificatoHex: formatTokenIdHex(entry.idCertificato),
        emittenteLower: emittenteAddr.toLowerCase(),
        dataEmissioneMs: Number(dataEmissione) * 1000,
        dataEmissioneIso: toIsoDate(dataEmissione),
        stato,
        numeroPassaggi: Number(numeroPassaggi),
      },
    ];
  });

  if (posseduti.length === 0) {
    return [];
  }

  // 3. Arricchimento batch opzionale da DB (se il DB è offline, ripiega sui soli dati on-chain)
  const idsHex = posseduti.map((p) => p.idCertificatoHex);
  const emittentiAddrs = posseduti.map((p) => p.emittenteLower);

  const [nomiEmittenti, oggettiMap] = await Promise.all([
    trovaNomiEmittentiDaWallets(emittentiAddrs).catch((err) => {
      console.warn(
        'DB non disponibile per nomi emittenti:',
        err instanceof Error ? err.message : err
      );
      return new Map<string, string>();
    }),
    trovaOggettiPubbliciPerIds(idsHex).catch((err) => {
      console.warn(
        'DB non disponibile per metadati oggetti:',
        err instanceof Error ? err.message : err
      );
      return new Map<string, MetadatiOggettoPubblico>();
    }),
  ]);

  posseduti.sort((a, b) => {
    if (a.dataEmissioneMs !== b.dataEmissioneMs) {
      return b.dataEmissioneMs - a.dataEmissioneMs;
    }
    return a.idCertificatoHex.localeCompare(b.idCertificatoHex);
  });

  return posseduti.map((p) => {
    const meta = oggettiMap.get(p.idCertificatoHex);
    return {
      idCertificato: p.idCertificatoHex,
      marca: meta?.marca ?? null,
      modello: meta?.modello ?? null,
      categoria: meta?.categoria ?? null,
      numeroDiSerie: meta?.numeroDiSerie ?? null,
      nomeEmittente: nomiEmittenti.get(p.emittenteLower) ?? 'Emittente autorizzato',
      dataEmissione: p.dataEmissioneIso,
      stato: p.stato,
      numeroPassaggi: p.numeroPassaggi,
    };
  });
}
