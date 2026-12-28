import 'server-only';
import { prisma } from '@/lib/prisma';

export interface MetadatiOggettoPubblico {
  idCertificato: string;
  marca: string;
  modello: string;
  categoria: string;
  numeroDiSerie: string;
}

/**
 * Risolve il nome aziendale (ragione sociale) dall'indirizzo pubblico dell'emittente.
 * Usa mode: 'insensitive' per gestire anche eventuali indirizzi checksum seedati nel DB.
 */
export async function trovaNomeEmittenteDaWallet(
  indirizzoWallet: string
): Promise<string | null> {
  const utente = await prisma.utenti.findFirst({
    where: {
      indirizzo_wallet: {
        equals: indirizzoWallet,
        mode: 'insensitive',
      },
    },
    select: {
      emittenti: {
        select: { ragione_sociale: true },
      },
    },
  });

  return utente?.emittenti?.ragione_sociale ?? null;
}

/**
 * Recupera i metadati descrittivi dell'oggetto off-chain (senza foto né dati personali).
 */
export async function trovaOggettoPubblicoPerId(
  idCertificatoHex: string
): Promise<MetadatiOggettoPubblico | null> {
  const oggetto = await prisma.oggetti.findUnique({
    where: { id_certificato: idCertificatoHex },
    select: {
      id_certificato: true,
      marca: true,
      modello: true,
      categoria: true,
      numero_di_serie: true,
    },
  });

  if (!oggetto) return null;

  return {
    idCertificato: oggetto.id_certificato,
    marca: oggetto.marca,
    modello: oggetto.modello,
    categoria: oggetto.categoria,
    numeroDiSerie: oggetto.numero_di_serie,
  };
}

/**
 * Risolve in batch la ragione sociale per più indirizzi emittente.
 * Restituisce una Map con chiave indirizzo in lowercase.
 */
export async function trovaNomiEmittentiDaWallets(
  indirizziWallet: string[]
): Promise<Map<string, string>> {
  const unici = Array.from(new Set(indirizziWallet.map((a) => a.toLowerCase())));
  if (unici.length === 0) return new Map();

  const utenti = await prisma.utenti.findMany({
    where: {
      OR: unici.map((addr) => ({
        indirizzo_wallet: { equals: addr, mode: 'insensitive' },
      })),
    },
    select: {
      indirizzo_wallet: true,
      emittenti: { select: { ragione_sociale: true } },
    },
  });

  const mappa = new Map<string, string>();
  for (const u of utenti) {
    if (u.indirizzo_wallet && u.emittenti?.ragione_sociale) {
      mappa.set(u.indirizzo_wallet.trim().toLowerCase(), u.emittenti.ragione_sociale);
    }
  }
  return mappa;
}

/**
 * Recupera in batch i metadati descrittivi degli oggetti (senza foto né dati personali).
 * Restituisce una Map con chiave idCertificato in hex lowercase.
 */
export async function trovaOggettiPubbliciPerIds(
  idCertificatiHex: string[]
): Promise<Map<string, MetadatiOggettoPubblico>> {
  if (idCertificatiHex.length === 0) return new Map();

  const oggetti = await prisma.oggetti.findMany({
    where: { id_certificato: { in: idCertificatiHex } },
    select: {
      id_certificato: true,
      marca: true,
      modello: true,
      categoria: true,
      numero_di_serie: true,
    },
  });

  const mappa = new Map<string, MetadatiOggettoPubblico>();
  for (const o of oggetti) {
    mappa.set(o.id_certificato, {
      idCertificato: o.id_certificato,
      marca: o.marca,
      modello: o.modello,
      categoria: o.categoria,
      numeroDiSerie: o.numero_di_serie,
    });
  }
  return mappa;
}

export interface FotoRiferimento {
  angolazione: string;
  hashImmagine: string;
  percorsoStorage: string;
}

/**
 * Salva i dati dell'oggetto e delle foto di riferimento all'emissione.
 * Sostituisce eventuali dati rimasti da un'emissione non completata.
 */
export async function salvaOggettoConFoto(
  oggetto: MetadatiOggettoPubblico,
  foto: FotoRiferimento[]
): Promise<void> {
  await prisma.$transaction([
    prisma.oggetti.deleteMany({ where: { id_certificato: oggetto.idCertificato } }),
    prisma.oggetti.create({
      data: {
        id_certificato: oggetto.idCertificato,
        marca: oggetto.marca,
        modello: oggetto.modello,
        categoria: oggetto.categoria,
        numero_di_serie: oggetto.numeroDiSerie,
        foto_riferimento: {
          create: foto.map((f) => ({
            angolazione: f.angolazione,
            hash_immagine: f.hashImmagine,
            percorso_storage: f.percorsoStorage,
          })),
        },
      },
    }),
  ]);
}

export async function eliminaOggetto(idCertificatoHex: string): Promise<void> {
  await prisma.oggetti.deleteMany({ where: { id_certificato: idCertificatoHex } });
}
