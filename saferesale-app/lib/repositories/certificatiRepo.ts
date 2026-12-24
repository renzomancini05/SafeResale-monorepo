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
