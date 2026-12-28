import 'server-only';
import {
  concat,
  getAddress,
  keccak256,
  parseEventLogs,
  recoverTypedDataAddress,
  toHex,
  type Address,
  type Hex,
} from 'viem';
import {
  formatTokenIdHex,
  getBlockchainConfig,
  getContractRevertName,
  getEffectiveNowSeconds,
  getPublicClient,
  getRelayerWalletClient,
  isCertificatoInesistenteError,
  safeResaleAbi,
} from '@/lib/blockchain';
import { eliminaOggetto, salvaOggettoConFoto } from '@/lib/repositories/certificatiRepo';
import { calcolaIdCertificatoOnChain } from '@/lib/services/consultazionePubblica';
import { eliminaFoto, percorsoFoto, salvaFoto } from '@/lib/storage';
import { controllaQualita, getAngolazioni } from '@/lib/verificatore';

const VALIDITA_FIRMA_SECONDI = 300; // 5 minuti
const DIMENSIONE_MAX_FOTO = 8 * 1024 * 1024; // 8 MB

const RUOLO_EMITTENTE = keccak256(toHex('RUOLO_EMITTENTE'));

const EMISSIONE_CERTIFICATO_TYPES = {
  EmissioneCertificato: [
    { name: 'idCertificato', type: 'uint256' },
    { name: 'emittente', type: 'address' },
    { name: 'hashListaFoto', type: 'bytes32' },
    { name: 'scadenza', type: 'uint256' },
    { name: 'nonce', type: 'uint256' },
  ],
} as const;

export class ErroreEmissione extends Error {
  constructor(
    public status: number,
    message: string
  ) {
    super(message);
  }
}

export interface DatiOggetto {
  marca: string;
  modello: string;
  categoria: string;
  numeroDiSerie: string;
}

interface FotoControllata {
  angolazione: string;
  dati: Buffer;
  hash: Hex;
}

export interface PayloadFirmaEmissione {
  idCertificato: string;
  scadenzaFirma: number;
  typedData: {
    domain: {
      name: 'SafeResale';
      version: '1';
      chainId: number;
      verifyingContract: Address;
    };
    types: typeof EMISSIONE_CERTIFICATO_TYPES;
    primaryType: 'EmissioneCertificato';
    message: {
      idCertificato: string; // uint256 hex (convertire con BigInt sul client)
      emittente: Address;
      hashListaFoto: Hex;
      scadenza: string;      // uint256 decimale (convertire con BigInt sul client)
      nonce: string;         // uint256 decimale (convertire con BigInt sul client)
    };
  };
}

export interface RisultatoEmissione {
  idCertificato: string;
  txHash: Hex;
  stato: 'Attivo';
}

// Emissioni in corso: evita che due richieste insieme si sovrascrivano le foto
const emissioniInCorso = new Set<string>();

function buildDomain(chainId: number, verifyingContract: Address) {
  return {
    name: 'SafeResale' as const,
    version: '1' as const,
    chainId,
    verifyingContract,
  };
}

function calcolaHashListaFoto(foto: FotoControllata[]): Hex {
  return keccak256(concat(foto.map((f) => f.hash)));
}

async function verificaRuoloEmittente(emittente: Address) {
  const { contractAddress } = getBlockchainConfig();
  const autorizzato = await getPublicClient().readContract({
    address: contractAddress,
    abi: safeResaleAbi,
    functionName: 'hasRole',
    args: [RUOLO_EMITTENTE, emittente],
  });
  if (!autorizzato) {
    throw new ErroreEmissione(
      403,
      'Il tuo wallet non è ancora autorizzato a emettere certificati sulla blockchain.'
    );
  }
}

async function verificaCertificatoAssente(idCertificato: bigint) {
  const { contractAddress } = getBlockchainConfig();
  try {
    await getPublicClient().readContract({
      address: contractAddress,
      abi: safeResaleAbi,
      functionName: 'getCertificato',
      args: [idCertificato],
    });
  } catch (err) {
    if (isCertificatoInesistenteError(err)) return;
    throw err;
  }
  throw new ErroreEmissione(
    409,
    'Esiste già un certificato per questo oggetto (stessa marca, modello e numero di serie).'
  );
}

/**
 * Controlla che ci siano tutte le foto previste e che siano di buona qualità (RS-2.4, RS-2.5).
 * Le restituisce nell'ordine di scatto, lo stesso usato per gli hash on-chain.
 */
async function controllaFoto(
  categoria: string,
  foto: Record<string, File>
): Promise<FotoControllata[]> {
  let angolazioni;
  try {
    angolazioni = await getAngolazioni(categoria);
  } catch (err) {
    console.error('[emissione] Servizio di verifica non raggiungibile:', err);
    throw new ErroreEmissione(
      503,
      'Controllo delle foto temporaneamente non disponibile. Riprova tra qualche istante.'
    );
  }
  if (!angolazioni) {
    throw new ErroreEmissione(400, `Categoria "${categoria}" non supportata.`);
  }

  const mancanti = angolazioni.filter((a) => !foto[a.id]);
  if (mancanti.length > 0) {
    throw new ErroreEmissione(
      400,
      `Foto mancanti: ${mancanti.map((a) => a.titolo).join(', ')}.`
    );
  }

  const controllate: FotoControllata[] = [];
  const problemi: string[] = [];
  for (const { id, titolo } of angolazioni) {
    if (foto[id].size > DIMENSIONE_MAX_FOTO) {
      throw new ErroreEmissione(400, `${titolo}: foto troppo grande (massimo 8 MB).`);
    }
    const dati = Buffer.from(await foto[id].arrayBuffer());
    if (dati[0] !== 0xff || dati[1] !== 0xd8) {
      throw new ErroreEmissione(400, `${titolo}: la foto deve essere in formato JPEG.`);
    }

    let esito;
    try {
      esito = await controllaQualita(dati, categoria, id);
    } catch (err) {
      console.error('[emissione] Controllo qualità non riuscito:', err);
      throw new ErroreEmissione(
        503,
        'Controllo delle foto temporaneamente non disponibile. Riprova tra qualche istante.'
      );
    }
    if (!esito.ok) {
      problemi.push(`${titolo}: ${esito.reason}. ${esito.action}.`);
    }
    controllate.push({ angolazione: id, dati, hash: keccak256(dati) });
  }

  if (problemi.length > 0) {
    throw new ErroreEmissione(422, problemi.join(' '));
  }
  return controllate;
}

function mappaErroreContratto(err: unknown): ErroreEmissione | null {
  const errorName = getContractRevertName(err);
  switch (errorName) {
    case 'EmittenteNonAutorizzato':
      return new ErroreEmissione(
        403,
        'Il tuo wallet non è ancora autorizzato a emettere certificati sulla blockchain.'
      );
    case 'CertificatoGiaEsistente':
      return new ErroreEmissione(
        409,
        'Esiste già un certificato per questo oggetto (stessa marca, modello e numero di serie).'
      );
    case 'FirmaScaduta':
      return new ErroreEmissione(
        422,
        "L'autorizzazione firmata è scaduta. Inserisci nuovamente il PIN per firmare e riprova."
      );
    case 'FirmaNonValida':
      return new ErroreEmissione(
        422,
        'Firma digitale non valida o già utilizzata. Ripeti la procedura inserendo il PIN.'
      );
    default:
      return null;
  }
}

async function salvaDatiEmissione(
  idCertificatoHex: string,
  oggetto: DatiOggetto,
  foto: FotoControllata[]
) {
  try {
    await Promise.all(
      foto.map((f) => salvaFoto(percorsoFoto(idCertificatoHex, f.angolazione), f.dati))
    );
    await salvaOggettoConFoto(
      { idCertificato: idCertificatoHex, ...oggetto },
      foto.map((f) => ({
        angolazione: f.angolazione,
        hashImmagine: f.hash,
        percorsoStorage: percorsoFoto(idCertificatoHex, f.angolazione),
      }))
    );
  } catch (err) {
    console.error('[emissione] Salvataggio non riuscito:', err);
    await annullaDatiEmissione(idCertificatoHex, foto);
    throw new ErroreEmissione(
      503,
      'Archivio delle foto temporaneamente non disponibile. Riprova tra qualche istante.'
    );
  }
}

async function annullaDatiEmissione(idCertificatoHex: string, foto: FotoControllata[]) {
  const esiti = await Promise.allSettled([
    eliminaOggetto(idCertificatoHex),
    eliminaFoto(foto.map((f) => percorsoFoto(idCertificatoHex, f.angolazione))),
  ]);
  for (const esito of esiti) {
    if (esito.status === 'rejected') {
      console.error('[emissione] Pulizia dei dati non riuscita:', esito.reason);
    }
  }
}

export async function preparaEmissione(params: {
  walletAddress: string;
  oggetto: DatiOggetto;
  foto: Record<string, File>;
}): Promise<PayloadFirmaEmissione> {
  const client = getPublicClient();
  const { contractAddress } = getBlockchainConfig();
  const { marca, modello, categoria, numeroDiSerie } = params.oggetto;
  const emittente = getAddress(params.walletAddress);

  const idCertificato = await calcolaIdCertificatoOnChain(marca, modello, numeroDiSerie);
  await Promise.all([
    verificaRuoloEmittente(emittente),
    verificaCertificatoAssente(idCertificato),
  ]);
  const foto = await controllaFoto(categoria, params.foto);

  const [chainId, nonce, block] = await Promise.all([
    client.getChainId(),
    client.readContract({
      address: contractAddress,
      abi: safeResaleAbi,
      functionName: 'nonceUtente',
      args: [emittente],
    }),
    client.getBlock(),
  ]);

  const scadenzaFirma =
    Number(getEffectiveNowSeconds(block.timestamp)) + VALIDITA_FIRMA_SECONDI;
  const idCanonical = formatTokenIdHex(idCertificato);

  return {
    idCertificato: idCanonical,
    scadenzaFirma,
    typedData: {
      domain: buildDomain(chainId, contractAddress),
      types: EMISSIONE_CERTIFICATO_TYPES,
      primaryType: 'EmissioneCertificato',
      message: {
        idCertificato: idCanonical,
        emittente,
        hashListaFoto: calcolaHashListaFoto(foto),
        scadenza: String(scadenzaFirma),
        nonce: nonce.toString(),
      },
    },
  };
}

export async function emettiCertificato(params: {
  walletAddress: string;
  oggetto: DatiOggetto;
  foto: Record<string, File>;
  scadenzaFirma: number;
  firmaEmittente: string;
}): Promise<RisultatoEmissione> {
  const { marca, modello, numeroDiSerie } = params.oggetto;
  const idCertificato = await calcolaIdCertificatoOnChain(marca, modello, numeroDiSerie);
  const idCanonical = formatTokenIdHex(idCertificato);

  if (emissioniInCorso.has(idCanonical)) {
    throw new ErroreEmissione(409, "L'emissione di questo certificato è già in corso.");
  }
  emissioniInCorso.add(idCanonical);
  try {
    return await eseguiEmissione(idCertificato, params);
  } finally {
    emissioniInCorso.delete(idCanonical);
  }
}

async function eseguiEmissione(
  idCertificato: bigint,
  params: Parameters<typeof emettiCertificato>[0]
): Promise<RisultatoEmissione> {
  const publicClient = getPublicClient();
  const { contractAddress } = getBlockchainConfig();
  const walletLower = params.walletAddress.toLowerCase();
  const emittente = getAddress(params.walletAddress);
  const scadenzaBigInt = BigInt(params.scadenzaFirma);
  const idCanonical = formatTokenIdHex(idCertificato);

  const [, , chainId, nonce, block] = await Promise.all([
    verificaRuoloEmittente(emittente),
    verificaCertificatoAssente(idCertificato),
    publicClient.getChainId(),
    publicClient.readContract({
      address: contractAddress,
      abi: safeResaleAbi,
      functionName: 'nonceUtente',
      args: [emittente],
    }),
    publicClient.getBlock(),
  ]);

  if (getEffectiveNowSeconds(block.timestamp) > scadenzaBigInt) {
    throw new ErroreEmissione(
      422,
      "L'autorizzazione firmata è scaduta. Inserisci nuovamente il PIN per firmare e riprova."
    );
  }

  const foto = await controllaFoto(params.oggetto.categoria, params.foto);

  // Verifica esplicita: firmatario == utente.indirizzoWallet
  let firmatario: Address;
  try {
    firmatario = await recoverTypedDataAddress({
      domain: buildDomain(chainId, contractAddress),
      types: EMISSIONE_CERTIFICATO_TYPES,
      primaryType: 'EmissioneCertificato',
      message: {
        idCertificato,
        emittente,
        hashListaFoto: calcolaHashListaFoto(foto),
        scadenza: scadenzaBigInt,
        nonce,
      },
      signature: params.firmaEmittente as Hex,
    });
  } catch {
    throw new ErroreEmissione(
      422,
      'Firma digitale malformata o non verificabile. Ripeti la procedura inserendo il PIN.'
    );
  }

  if (firmatario.toLowerCase() !== walletLower) {
    throw new ErroreEmissione(
      403,
      'La firma digitale non appartiene al wallet associato al tuo account (oppure i dati, le foto o il nonce sono cambiati).'
    );
  }

  const { walletClient } = await getRelayerWalletClient();

  let request;
  try {
    const simulated = await publicClient.simulateContract({
      address: contractAddress,
      abi: safeResaleAbi,
      functionName: 'emettiCertificato',
      args: [
        idCertificato,
        emittente,
        foto.map((f) => f.hash),
        scadenzaBigInt,
        params.firmaEmittente as Hex,
      ],
      account: walletClient.account,
    });
    request = simulated.request;
  } catch (err) {
    const mappato = mappaErroreContratto(err);
    if (mappato) throw mappato;
    throw err;
  }

  // Prima i dati off-chain: un certificato on-chain non deve mai restare senza foto
  await salvaDatiEmissione(idCanonical, params.oggetto, foto);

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
    if (mappato) {
      await annullaDatiEmissione(idCanonical, foto);
      throw mappato;
    }
    // Esito incerto (es. timeout): i dati restano, un nuovo tentativo li sostituisce
    throw err;
  }

  const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
  if (receipt.status !== 'success') {
    await annullaDatiEmissione(idCanonical, foto);
    throw new ErroreEmissione(
      422,
      'Transazione rifiutata dalla blockchain. Verifica i dati del certificato e riprova.'
    );
  }

  const logsContratto = receipt.logs.filter(
    (log) => log.address.toLowerCase() === contractAddress.toLowerCase()
  );
  const eventi = parseEventLogs({ abi: safeResaleAbi, logs: logsContratto });
  if (!eventi.some((e) => e.eventName === 'CertificatoEmesso')) {
    throw new Error('Transazione confermata ma evento CertificatoEmesso assente nella ricevuta.');
  }

  return { idCertificato: idCanonical, txHash, stato: 'Attivo' };
}
