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
  getEffectiveNowSeconds,
  getPublicClient,
  getRelayerWalletClient,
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

const MAX_DURATA_OFFERTA_SECONDI = BigInt(7 * 24 * 60 * 60); // 7 giorni

const OFFERTA_CESSIONE_TYPES = {
  OffertaCessione: [
    { name: 'idCertificato', type: 'uint256' },
    { name: 'venditore', type: 'address' },
    { name: 'compratore', type: 'address' },
    { name: 'scadenza', type: 'uint256' },
    { name: 'nonce', type: 'uint256' },
  ],
} as const;

export class ErroreCessione extends Error {
  constructor(
    public status: number,
    message: string
  ) {
    super(message);
  }
}

export interface PayloadFirmaOfferta {
  idCertificato: string;
  compratore: string;
  scadenzaOfferta: number;
  typedData: {
    domain: {
      name: 'SafeResale';
      version: '1';
      chainId: number;
      verifyingContract: Address;
    };
    types: typeof OFFERTA_CESSIONE_TYPES;
    primaryType: 'OffertaCessione';
    message: {
      idCertificato: string; // uint256 hex (convertire con BigInt sul client)
      venditore: Address;
      compratore: Address;
      scadenza: string;      // uint256 decimale (convertire con BigInt sul client)
      nonce: string;         // uint256 decimale (convertire con BigInt sul client)
    };
  };
}

export interface RisultatoAvvioCessione {
  idCertificato: string;
  txHash: Hex;
  stato: 'InCessione';
  compratore: string;
  scadenzaOfferta: number;
  scadenza: string; // ISO-8601 UTC
}

export interface OffertaRicevuta {
  idCertificato: string;
  marca: string | null;
  modello: string | null;
  categoria: string | null;
  numeroDiSerie: string | null;
  nomeEmittente: string;
  dataEmissione: string; // ISO-8601 UTC
  stato: 'InCessione';
  numeroPassaggi: number;
  scadenza: string; // ISO-8601 UTC
  bloccataPerNonConformita: boolean;
}

function buildDomain(chainId: number, verifyingContract: Address) {
  return {
    name: 'SafeResale' as const,
    version: '1' as const,
    chainId,
    verifyingContract,
  };
}

function validaScadenzaOfferta(scadenza: bigint, nowSeconds: bigint) {
  if (scadenza <= nowSeconds) {
    throw new ErroreCessione(
      422,
      "La data di scadenza dell'offerta deve essere futura."
    );
  }
  if (scadenza > nowSeconds + MAX_DURATA_OFFERTA_SECONDI) {
    throw new ErroreCessione(
      422,
      "La durata massima dell'offerta è di 7 giorni. Scegli una scadenza più vicina."
    );
  }
}

function validaCompratore(walletLower: string, compratoreLower: string) {
  if (compratoreLower === walletLower) {
    throw new ErroreCessione(
      400,
      'Il compratore deve avere un indirizzo wallet diverso dal tuo.'
    );
  }
}

async function verificaProprietarioEStatoAttivo(
  idCertificato: bigint,
  walletLower: string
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
      throw new ErroreCessione(404, 'Certificato non trovato sulla blockchain.');
    }
    throw err;
  }

  const [, proprietarioAttuale, , statoCode] = dati;
  if (proprietarioAttuale.toLowerCase() !== walletLower) {
    throw new ErroreCessione(
      403,
      'Non sei il proprietario attuale di questo certificato. Solo il titolare può avviare una cessione.'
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

  if (stato === 'Rubato') {
    throw new ErroreCessione(
      409,
      'Questo certificato risulta segnalato come rubato e non può essere ceduto. Revoca prima la segnalazione di furto.'
    );
  }
  if (stato === 'InCessione') {
    throw new ErroreCessione(
      409,
      'Per questo certificato esiste già una procedura di cessione attiva.'
    );
  }

  return {
    stato,
    scadenzaDaFinalizzare: statoCodeOnChain === 1 && statoEffettivoCode === 0,
  };
}

function mappaErroreContratto(err: unknown): ErroreCessione | null {
  const errorName = getContractRevertName(err);
  switch (errorName) {
    case 'ERC721NonexistentToken':
      return new ErroreCessione(404, 'Certificato non trovato sulla blockchain.');
    case 'CompratoreNonValido':
      return new ErroreCessione(
        400,
        'Indirizzo del compratore non valido (deve essere diverso da zero e dal tuo wallet).'
      );
    case 'ScadenzaNonValida':
      return new ErroreCessione(
        422,
        "La data di scadenza dell'offerta deve essere futura e non superare i 7 giorni."
      );
    case 'StatoNonValido':
      return new ErroreCessione(
        409,
        'Il certificato non è nello stato Attivo (potrebbe essere rubato o già in cessione).'
      );
    case 'FirmaNonValida':
      return new ErroreCessione(
        422,
        'Firma digitale non valida o già utilizzata. Ripeti la procedura inserendo il PIN.'
      );
    default:
      return null;
  }
}

export async function preparaAvvioCessione(params: {
  walletAddress: string;
  idCertificatoHex: string;
  compratore: string;
  scadenzaOfferta: number;
}): Promise<PayloadFirmaOfferta> {
  const client = getPublicClient();
  const { contractAddress } = getBlockchainConfig();
  const idCertificato = BigInt(params.idCertificatoHex);
  const walletLower = params.walletAddress.toLowerCase();
  const compratoreLower = params.compratore.toLowerCase();
  const venditoreAddr = getAddress(params.walletAddress);
  const compratoreAddr = getAddress(params.compratore);

  validaCompratore(walletLower, compratoreLower);

  const [, chainId, nonce, block] = await Promise.all([
    verificaProprietarioEStatoAttivo(idCertificato, walletLower),
    client.getChainId(),
    client.readContract({
      address: contractAddress,
      abi: safeResaleAbi,
      functionName: 'nonceUtente',
      args: [venditoreAddr],
    }),
    client.getBlock(),
  ]);

  const nowSeconds = getEffectiveNowSeconds(block.timestamp);
  validaScadenzaOfferta(BigInt(params.scadenzaOfferta), nowSeconds);

  const idCanonical = formatTokenIdHex(idCertificato);

  return {
    idCertificato: idCanonical,
    compratore: compratoreLower,
    scadenzaOfferta: params.scadenzaOfferta,
    typedData: {
      domain: buildDomain(chainId, contractAddress),
      types: OFFERTA_CESSIONE_TYPES,
      primaryType: 'OffertaCessione',
      message: {
        idCertificato: idCanonical,
        venditore: venditoreAddr,
        compratore: compratoreAddr,
        scadenza: String(params.scadenzaOfferta),
        nonce: nonce.toString(),
      },
    },
  };
}

export async function avviaCessione(params: {
  walletAddress: string;
  idCertificatoHex: string;
  compratore: string;
  scadenzaOfferta: number;
  firmaVenditore: string;
}): Promise<RisultatoAvvioCessione> {
  const publicClient = getPublicClient();
  const { contractAddress } = getBlockchainConfig();
  const idCertificato = BigInt(params.idCertificatoHex);
  const walletLower = params.walletAddress.toLowerCase();
  const compratoreLower = params.compratore.toLowerCase();
  const venditoreAddr = getAddress(params.walletAddress);
  const compratoreAddr = getAddress(params.compratore);
  const scadenzaBigInt = BigInt(params.scadenzaOfferta);

  validaCompratore(walletLower, compratoreLower);

  const [{ scadenzaDaFinalizzare }, chainId, nonce, block] = await Promise.all([
    verificaProprietarioEStatoAttivo(idCertificato, walletLower),
    publicClient.getChainId(),
    publicClient.readContract({
      address: contractAddress,
      abi: safeResaleAbi,
      functionName: 'nonceUtente',
      args: [venditoreAddr],
    }),
    publicClient.getBlock(),
  ]);

  const nowSeconds = getEffectiveNowSeconds(block.timestamp);
  validaScadenzaOfferta(scadenzaBigInt, nowSeconds);

  // Verifica esplicita: firmatario == utente.indirizzoWallet
  let firmatario: Address;
  try {
    firmatario = await recoverTypedDataAddress({
      domain: buildDomain(chainId, contractAddress),
      types: OFFERTA_CESSIONE_TYPES,
      primaryType: 'OffertaCessione',
      message: {
        idCertificato,
        venditore: venditoreAddr,
        compratore: compratoreAddr,
        scadenza: scadenzaBigInt,
        nonce,
      },
      signature: params.firmaVenditore as Hex,
    });
  } catch {
    throw new ErroreCessione(
      422,
      'Firma digitale malformata o non verificabile. Ripeti la procedura inserendo il PIN.'
    );
  }

  if (firmatario.toLowerCase() !== walletLower) {
    throw new ErroreCessione(
      403,
      'La firma digitale non appartiene al wallet associato al tuo account (oppure il nonce non è più valido).'
    );
  }

  const { walletClient } = await getRelayerWalletClient();

  if (scadenzaDaFinalizzare) {
    try {
      await finalizzaScadenzaCessione(idCertificato, walletClient);
    } catch (err) {
      const mappato = mappaErroreContratto(err);
      if (mappato) throw mappato;
      throw err;
    }
  }

  let request;
  try {
    const simulated = await publicClient.simulateContract({
      address: contractAddress,
      abi: safeResaleAbi,
      functionName: 'avviaCessione',
      args: [
        idCertificato,
        compratoreAddr,
        scadenzaBigInt,
        params.firmaVenditore as Hex,
      ],
      account: walletClient.account,
    });
    request = simulated.request;
  } catch (err) {
    const mappato = mappaErroreContratto(err);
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
    const mappato = mappaErroreContratto(err);
    if (mappato) throw mappato;
    throw err;
  }

  const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
  if (receipt.status !== 'success') {
    throw new ErroreCessione(
      422,
      'Transazione rifiutata dalla blockchain. Verifica lo stato del certificato e riprova.'
    );
  }

  const logsContratto = receipt.logs.filter(
    (log) => log.address.toLowerCase() === contractAddress.toLowerCase()
  );
  const eventi = parseEventLogs({ abi: safeResaleAbi, logs: logsContratto });
  const avviata = eventi.find((e) => e.eventName === 'CessioneAvviata');
  if (!avviata) {
    throw new Error('Transazione confermata ma evento CessioneAvviata assente nella ricevuta.');
  }

  return {
    idCertificato: formatTokenIdHex(idCertificato),
    txHash,
    stato: 'InCessione',
    compratore: compratoreLower,
    scadenzaOfferta: params.scadenzaOfferta,
    scadenza: toIsoDate(scadenzaBigInt),
  };
}

/**
 * Elenca le offerte di cessione attualmente aperte e non scadute verso il wallet del compratore,
 * reperendole on-chain tramite eventi CessioneAvviata + offerteAttive + getCertificato
 * allo stesso snapshot di blocco. Include le offerte bloccate per non conformità (flag esplicito).
 */
export async function getCessioniRicevute(
  walletAddress: string
): Promise<OffertaRicevuta[]> {
  const client = getPublicClient();
  const { contractAddress, deployBlock } = getBlockchainConfig();
  const wallet = walletAddress as Address;
  const walletLower = walletAddress.toLowerCase();

  // Snapshot atomico del blocco
  const blockNumber = await client.getBlockNumber();
  const [block, logs] = await Promise.all([
    client.getBlock({ blockNumber }),
    client.getContractEvents({
      address: contractAddress,
      abi: safeResaleAbi,
      eventName: 'CessioneAvviata',
      args: { compratore: wallet },
      fromBlock: deployBlock,
      toBlock: blockNumber,
    }),
  ]);

  const candidati = Array.from(
    new Set(
      logs
        .map((log) => log.args.idCertificato)
        .filter((id): id is bigint => id !== undefined)
    )
  );

  if (candidati.length === 0) {
    return [];
  }

  const nowSeconds = getEffectiveNowSeconds(block.timestamp);

  const letture = await Promise.all(
    candidati.map(async (idCertificato) => {
      try {
        const [offerta, certificato] = await Promise.all([
          client.readContract({
            address: contractAddress,
            abi: safeResaleAbi,
            functionName: 'offerteAttive',
            args: [idCertificato],
            blockNumber,
          }),
          client.readContract({
            address: contractAddress,
            abi: safeResaleAbi,
            functionName: 'getCertificato',
            args: [idCertificato],
            blockNumber,
          }),
        ]);
        return { idCertificato, offerta, certificato };
      } catch (err) {
        if (isCertificatoInesistenteError(err)) return null;
        throw err;
      }
    })
  );

  const attive = letture.flatMap((entry) => {
    if (!entry) return [];
    const [compratoreOfferta, scadenza, bloccataPerNonConformita] = entry.offerta;
    const [emittenteAddr, , dataEmissione, statoCode, numeroPassaggi] = entry.certificato;

    if (STATO_MAP[Number(statoCode)] !== 'InCessione') return [];
    if (compratoreOfferta.toLowerCase() !== walletLower) return [];
    if (scadenza < nowSeconds) return [];

    return [
      {
        idCertificatoHex: formatTokenIdHex(entry.idCertificato),
        emittenteLower: emittenteAddr.toLowerCase(),
        dataEmissioneIso: toIsoDate(dataEmissione),
        numeroPassaggi: Number(numeroPassaggi),
        scadenzaMs: Number(scadenza) * 1000,
        scadenzaIso: toIsoDate(scadenza),
        bloccataPerNonConformita,
      },
    ];
  });

  if (attive.length === 0) {
    return [];
  }

  // Arricchimento batch opzionale da DB (con fallback se il DB è offline)
  const idsHex = attive.map((a) => a.idCertificatoHex);
  const emittentiAddrs = attive.map((a) => a.emittenteLower);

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

  attive.sort((a, b) => {
    if (a.scadenzaMs !== b.scadenzaMs) {
      return a.scadenzaMs - b.scadenzaMs;
    }
    return a.idCertificatoHex.localeCompare(b.idCertificatoHex);
  });

  return attive.map((a) => {
    const meta = oggettiMap.get(a.idCertificatoHex);
    return {
      idCertificato: a.idCertificatoHex,
      marca: meta?.marca ?? null,
      modello: meta?.modello ?? null,
      categoria: meta?.categoria ?? null,
      numeroDiSerie: meta?.numeroDiSerie ?? null,
      nomeEmittente: nomiEmittenti.get(a.emittenteLower) ?? 'Emittente autorizzato',
      dataEmissione: a.dataEmissioneIso,
      stato: 'InCessione',
      numeroPassaggi: a.numeroPassaggi,
      scadenza: a.scadenzaIso,
      bloccataPerNonConformita: a.bloccataPerNonConformita,
    };
  });
}
