import 'server-only';
import {
  getAddress,
  parseEventLogs,
  recoverTypedDataAddress,
  zeroHash,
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
import { trovaOggettoPubblicoPerId } from '@/lib/repositories/certificatiRepo';
import {
  salvaRapporto,
  trovaRapportiPerCertificato,
  type RapportoVerifica,
} from '@/lib/repositories/rapportiRepo';
import { ErroreCessione } from '@/lib/services/cessioni';
import { STATO_MAP } from '@/lib/services/consultazionePubblica';
import {
  ErroreVerificatore,
  eseguiVerifica,
  getAngolazioni,
  type Angolazione,
  type VerdettoVerifica,
} from '@/lib/verificatore';

const VALIDITA_FIRMA_SECONDI = 300; // 5 minuti

const ACCETTAZIONE_CESSIONE_TYPES = {
  AccettazioneCessione: [
    { name: 'idCertificato', type: 'uint256' },
    { name: 'compratore', type: 'address' },
    { name: 'conVerifica', type: 'bool' },
    { name: 'scadenza', type: 'uint256' },
    { name: 'nonce', type: 'uint256' },
  ],
} as const;

const VERDETTO_DB = {
  CONFORME: 'Conforme',
  INCERTO: 'Incerto',
  NON_CONFORME: 'NonConforme',
} as const;

// Stesso ordine dell'enum Verdetto del contratto
const VERDETTO_ONCHAIN = { Conforme: 0, Incerto: 1, NonConforme: 2 } as const;

const VERIFICA_NON_DISPONIBILE =
  'Verifica visiva temporaneamente non disponibile. Riprova tra qualche istante oppure completa la cessione senza verifica.';
const CESSIONE_BLOCCATA =
  "La cessione è bloccata: la verifica visiva ha dato esito non conforme. Attendi la scadenza dell'offerta.";

export interface RisultatoVerifica {
  idCertificato: string;
  idRapporto: string;
  verdetto: VerdettoVerifica;
  motivo: string;
  angolazioniDecisive: string[];
  punteggi: Record<string, number>;
  numeroDiSerieLetto: string | null;
  numeroDiSerieCorrisponde: boolean;
  scadenzaRapporto: number;
  cessioneBloccata: boolean;
  mappeDifferenze: Record<string, string>; // JPEG in base64
}

export interface PayloadFirmaAccettazione {
  idCertificato: string;
  idRapporto: string | null;
  scadenzaFirma: number;
  typedData: {
    domain: {
      name: 'SafeResale';
      version: '1';
      chainId: number;
      verifyingContract: Address;
    };
    types: typeof ACCETTAZIONE_CESSIONE_TYPES;
    primaryType: 'AccettazioneCessione';
    message: {
      idCertificato: string; // uint256 hex (convertire con BigInt sul client)
      compratore: Address;
      conVerifica: boolean;
      scadenza: string;      // uint256 decimale (convertire con BigInt sul client)
      nonce: string;         // uint256 decimale (convertire con BigInt sul client)
    };
  };
}

export interface RisultatoCompletamento {
  idCertificato: string;
  txHash: Hex;
  stato: 'Attivo';
  verificata: boolean;
}

interface OffertaInCorso {
  numero: number; // 1 = prima offerta del certificato, 2 = seconda, ...
  nowSeconds: bigint;
}

function buildDomain(chainId: number, verifyingContract: Address) {
  return {
    name: 'SafeResale' as const,
    version: '1' as const,
    chainId,
    verifyingContract,
  };
}

/**
 * Controlla che ci sia un'offerta attiva, non scaduta e non bloccata, destinata a questo wallet.
 */
async function verificaOffertaPerCompratore(
  idCertificato: bigint,
  walletLower: string
): Promise<OffertaInCorso> {
  const client = getPublicClient();
  const { contractAddress, deployBlock } = getBlockchainConfig();

  let letture;
  try {
    letture = await Promise.all([
      client.readContract({
        address: contractAddress,
        abi: safeResaleAbi,
        functionName: 'getCertificato',
        args: [idCertificato],
      }),
      client.readContract({
        address: contractAddress,
        abi: safeResaleAbi,
        functionName: 'offerteAttive',
        args: [idCertificato],
      }),
      client.getBlock(),
      client.getContractEvents({
        address: contractAddress,
        abi: safeResaleAbi,
        eventName: 'CessioneAvviata',
        args: { idCertificato },
        fromBlock: deployBlock,
      }),
    ]);
  } catch (err) {
    if (isCertificatoInesistenteError(err)) {
      throw new ErroreCessione(404, 'Certificato non trovato sulla blockchain.');
    }
    throw err;
  }

  const [certificato, [compratore, scadenza, bloccata], block, offerte] = letture;
  const nowSeconds = getEffectiveNowSeconds(block.timestamp);

  if (STATO_MAP[Number(certificato[3])] !== 'InCessione' || scadenza <= nowSeconds) {
    throw new ErroreCessione(
      409,
      "Per questo certificato non c'è un'offerta di cessione attiva (potrebbe essere scaduta)."
    );
  }
  if (compratore.toLowerCase() !== walletLower) {
    throw new ErroreCessione(403, 'Questa offerta di cessione non è destinata a te.');
  }
  if (bloccata) {
    throw new ErroreCessione(409, CESSIONE_BLOCCATA);
  }

  return { numero: offerte.length, nowSeconds };
}

// Un rapporto vale solo per l'offerta e il compratore per cui è stato prodotto
function appartieneAllOfferta(
  rapporto: RapportoVerifica,
  numeroOfferta: number,
  walletLower: string
): boolean {
  const { offerNonce, buyer } = JSON.parse(rapporto.rapportoJson) as {
    offerNonce: number;
    buyer: string;
  };
  return offerNonce === numeroOfferta && buyer.toLowerCase() === walletLower;
}

/**
 * Recupera il rapporto scelto dal compratore. Ritorna null se la cessione è senza verifica.
 * Un esito non conforme blocca la cessione anche senza verifica (RS-4.9).
 */
async function scegliRapporto(params: {
  idCertificatoHex: string;
  idRapporto: string | null;
  walletLower: string;
  offerta: OffertaInCorso;
}): Promise<RapportoVerifica | null> {
  let rapporti;
  try {
    rapporti = await trovaRapportiPerCertificato(params.idCertificatoHex);
  } catch (err) {
    console.error('[cessione/completa] Rapporti non disponibili:', err);
    throw new ErroreCessione(
      503,
      'Archivio dei rapporti temporaneamente non disponibile. Riprova tra qualche istante.'
    );
  }

  const validi = rapporti.filter((r) =>
    appartieneAllOfferta(r, params.offerta.numero, params.walletLower)
  );
  if (validi.some((r) => r.verdetto === 'NonConforme')) {
    throw new ErroreCessione(409, CESSIONE_BLOCCATA);
  }
  if (!params.idRapporto) return null;

  const rapporto = validi.find((r) => r.idRapporto === params.idRapporto);
  if (!rapporto) {
    throw new ErroreCessione(404, 'Rapporto di verifica non trovato per questa cessione.');
  }
  if (rapporto.scadenzaFirma.getTime() / 1000 <= Number(params.offerta.nowSeconds)) {
    throw new ErroreCessione(
      422,
      'Il rapporto di verifica è scaduto. Ripeti la verifica visiva oppure completa la cessione senza verifica.'
    );
  }
  return rapporto;
}

function mappaErroreContratto(err: unknown): ErroreCessione | null {
  const errorName = getContractRevertName(err);
  switch (errorName) {
    case 'ERC721NonexistentToken':
      return new ErroreCessione(404, 'Certificato non trovato sulla blockchain.');
    case 'StatoNonValido':
      return new ErroreCessione(
        409,
        "Per questo certificato non c'è un'offerta di cessione attiva (potrebbe essere scaduta)."
      );
    case 'CessioneBloccataPerNonConformita':
    case 'VerdettoNonConforme':
      return new ErroreCessione(409, CESSIONE_BLOCCATA);
    case 'FirmaScaduta':
      return new ErroreCessione(
        422,
        "L'autorizzazione firmata è scaduta. Inserisci nuovamente il PIN per firmare e riprova."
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

function mappaErroreVerificatore(err: unknown, angolazioni: Angolazione[]): ErroreCessione {
  if (err instanceof ErroreVerificatore) {
    if (err.status === 404) {
      return new ErroreCessione(
        409,
        'Foto di riferimento non disponibili per questo certificato. Puoi completare la cessione senza verifica.'
      );
    }
    if (err.status === 422) {
      const { angle, reason, action } = (err.detail ?? {}) as Record<string, string | undefined>;
      if (!angle) {
        return new ErroreCessione(422, 'Una o più foto non sono leggibili. Scattale di nuovo.');
      }
      const titolo = angolazioni.find((a) => a.id === angle)?.titolo ?? angle;
      return new ErroreCessione(422, `${titolo}: ${reason}. ${action}.`);
    }
  }
  console.error('[cessione/verifica] Verifica non riuscita:', err);
  return new ErroreCessione(503, VERIFICA_NON_DISPONIBILE);
}

/**
 * Registra on-chain l'esito non conforme: blocca la cessione e segnala l'anomalia (RS-4.9, RS-8.2).
 */
async function registraNonConforme(params: {
  idCertificato: bigint;
  hashRapporto: Hex;
  scadenzaRapporto: bigint;
  firmaVerificatore: Hex;
}) {
  const publicClient = getPublicClient();
  const { contractAddress } = getBlockchainConfig();
  const { walletClient } = await getRelayerWalletClient();

  const { request } = await publicClient.simulateContract({
    address: contractAddress,
    abi: safeResaleAbi,
    functionName: 'registraVerdettoNonConforme',
    args: [
      params.idCertificato,
      params.hashRapporto,
      params.scadenzaRapporto,
      params.firmaVerificatore,
    ],
    account: walletClient.account,
  });
  const txHash = await walletClient.writeContract({ ...request, abi: safeResaleAbi });
  const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
  if (receipt.status !== 'success') {
    throw new Error('Transazione del verdetto non conforme rifiutata dalla blockchain.');
  }
}

export async function verificaVisiva(params: {
  walletAddress: string;
  idCertificatoHex: string;
  foto: Record<string, File>;
}): Promise<RisultatoVerifica> {
  const idCertificato = BigInt(params.idCertificatoHex);
  const idCanonical = formatTokenIdHex(idCertificato);
  const offerta = await verificaOffertaPerCompratore(
    idCertificato,
    params.walletAddress.toLowerCase()
  );

  const oggetto = await trovaOggettoPubblicoPerId(idCanonical);
  if (!oggetto) {
    throw new ErroreCessione(
      409,
      'Foto di riferimento non disponibili per questo certificato. Puoi completare la cessione senza verifica.'
    );
  }

  let angolazioni;
  try {
    angolazioni = await getAngolazioni(oggetto.categoria);
  } catch (err) {
    throw mappaErroreVerificatore(err, []);
  }
  if (!angolazioni) {
    throw new ErroreCessione(
      409,
      `La verifica visiva non è prevista per la categoria "${oggetto.categoria}". Puoi completare la cessione senza verifica.`
    );
  }
  const mancanti = angolazioni.filter((a) => !params.foto[a.id]);
  if (mancanti.length > 0) {
    throw new ErroreCessione(
      400,
      `Foto mancanti: ${mancanti.map((a) => a.titolo).join(', ')}.`
    );
  }

  let esito;
  try {
    esito = await eseguiVerifica({
      idCertificatoHex: idCanonical,
      numeroOfferta: offerta.numero,
      compratore: getAddress(params.walletAddress),
      categoria: oggetto.categoria,
      numeroDiSerie: oggetto.numeroDiSerie,
      foto: Object.fromEntries(angolazioni.map((a) => [a.id, params.foto[a.id]])),
    });
  } catch (err) {
    throw mappaErroreVerificatore(err, angolazioni);
  }
  if (!esito.signature) {
    console.error('[cessione/verifica] ai-verifier non ha la chiave per firmare i rapporti.');
    throw new ErroreCessione(503, VERIFICA_NON_DISPONIBILE);
  }

  const { report } = esito;
  const idRapporto = await salvaRapporto({
    idCertificato: idCanonical,
    verdetto: VERDETTO_DB[report.verdict],
    punteggi: report.scores,
    numeroDiSerieLetto: report.serialRead,
    versionePipeline: report.pipelineVersion,
    hashRapporto: esito.reportHash,
    rapportoJson: esito.reportJson,
    scadenzaFirma: new Date(esito.expiresAt * 1000),
    firmaVerificatore: esito.signature,
  });

  const cessioneBloccata = report.verdict === 'NON_CONFORME';
  if (cessioneBloccata) {
    await registraNonConforme({
      idCertificato,
      hashRapporto: esito.reportHash as Hex,
      scadenzaRapporto: BigInt(esito.expiresAt),
      firmaVerificatore: esito.signature as Hex,
    });
  }

  return {
    idCertificato: idCanonical,
    idRapporto,
    verdetto: report.verdict,
    motivo: report.reason,
    angolazioniDecisive: report.decisiveAngles,
    punteggi: report.scores,
    numeroDiSerieLetto: report.serialRead,
    numeroDiSerieCorrisponde: report.serialMatch,
    scadenzaRapporto: esito.expiresAt,
    cessioneBloccata,
    mappeDifferenze: esito.heatmaps,
  };
}

export async function preparaCompletamento(params: {
  walletAddress: string;
  idCertificatoHex: string;
  idRapporto: string | null;
}): Promise<PayloadFirmaAccettazione> {
  const client = getPublicClient();
  const { contractAddress } = getBlockchainConfig();
  const idCertificato = BigInt(params.idCertificatoHex);
  const idCanonical = formatTokenIdHex(idCertificato);
  const walletLower = params.walletAddress.toLowerCase();
  const compratore = getAddress(params.walletAddress);

  const offerta = await verificaOffertaPerCompratore(idCertificato, walletLower);
  const rapporto = await scegliRapporto({
    idCertificatoHex: idCanonical,
    idRapporto: params.idRapporto,
    walletLower,
    offerta,
  });

  const [chainId, nonce] = await Promise.all([
    client.getChainId(),
    client.readContract({
      address: contractAddress,
      abi: safeResaleAbi,
      functionName: 'nonceUtente',
      args: [compratore],
    }),
  ]);
  const scadenzaFirma = Number(offerta.nowSeconds) + VALIDITA_FIRMA_SECONDI;

  return {
    idCertificato: idCanonical,
    idRapporto: params.idRapporto,
    scadenzaFirma,
    typedData: {
      domain: buildDomain(chainId, contractAddress),
      types: ACCETTAZIONE_CESSIONE_TYPES,
      primaryType: 'AccettazioneCessione',
      message: {
        idCertificato: idCanonical,
        compratore,
        conVerifica: rapporto !== null,
        scadenza: String(scadenzaFirma),
        nonce: nonce.toString(),
      },
    },
  };
}

export async function completaCessione(params: {
  walletAddress: string;
  idCertificatoHex: string;
  idRapporto: string | null;
  scadenzaFirma: number;
  firmaCompratore: string;
}): Promise<RisultatoCompletamento> {
  const publicClient = getPublicClient();
  const { contractAddress } = getBlockchainConfig();
  const idCertificato = BigInt(params.idCertificatoHex);
  const idCanonical = formatTokenIdHex(idCertificato);
  const walletLower = params.walletAddress.toLowerCase();
  const compratore = getAddress(params.walletAddress);
  const scadenzaBigInt = BigInt(params.scadenzaFirma);

  const [offerta, chainId, nonce] = await Promise.all([
    verificaOffertaPerCompratore(idCertificato, walletLower),
    publicClient.getChainId(),
    publicClient.readContract({
      address: contractAddress,
      abi: safeResaleAbi,
      functionName: 'nonceUtente',
      args: [compratore],
    }),
  ]);

  if (offerta.nowSeconds > scadenzaBigInt) {
    throw new ErroreCessione(
      422,
      "L'autorizzazione firmata è scaduta. Inserisci nuovamente il PIN per firmare e riprova."
    );
  }

  const rapporto = await scegliRapporto({
    idCertificatoHex: idCanonical,
    idRapporto: params.idRapporto,
    walletLower,
    offerta,
  });

  // Verifica esplicita: firmatario == utente.indirizzoWallet
  let firmatario: Address;
  try {
    firmatario = await recoverTypedDataAddress({
      domain: buildDomain(chainId, contractAddress),
      types: ACCETTAZIONE_CESSIONE_TYPES,
      primaryType: 'AccettazioneCessione',
      message: {
        idCertificato,
        compratore,
        conVerifica: rapporto !== null,
        scadenza: scadenzaBigInt,
        nonce,
      },
      signature: params.firmaCompratore as Hex,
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
      'La firma digitale non appartiene al wallet associato al tuo account (oppure la scelta della verifica o il nonce sono cambiati).'
    );
  }

  const { walletClient } = await getRelayerWalletClient();

  // Verdetto e firma arrivano dal rapporto salvato, mai dal client
  const datiVerifica = rapporto
    ? {
        verdetto: VERDETTO_ONCHAIN[rapporto.verdetto],
        hash: rapporto.hashRapporto as Hex,
        scadenza: BigInt(Math.floor(rapporto.scadenzaFirma.getTime() / 1000)),
        firma: rapporto.firmaVerificatore as Hex,
      }
    : {
        // Ignorati dal contratto quando conVerifica e' false
        verdetto: VERDETTO_ONCHAIN.Incerto,
        hash: zeroHash,
        scadenza: BigInt(0),
        firma: '0x' as Hex,
      };

  let request;
  try {
    const simulated = await publicClient.simulateContract({
      address: contractAddress,
      abi: safeResaleAbi,
      functionName: 'completaCessione',
      args: [
        idCertificato,
        rapporto !== null,
        datiVerifica.verdetto,
        datiVerifica.hash,
        datiVerifica.scadenza,
        scadenzaBigInt,
        params.firmaCompratore as Hex,
        datiVerifica.firma,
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
  const eventi = parseEventLogs({
    abi: safeResaleAbi,
    eventName: 'CertificatoCeduto',
    logs: logsContratto,
  });
  if (eventi.length === 0) {
    throw new Error('Transazione confermata ma evento CertificatoCeduto assente nella ricevuta.');
  }

  return {
    idCertificato: idCanonical,
    txHash,
    stato: 'Attivo',
    verificata: eventi[0].args.verificata,
  };
}
