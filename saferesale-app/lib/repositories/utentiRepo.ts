import 'server-only';
import { prisma } from '@/lib/prisma';

export interface UtentePubblico {
  idUtente: string;
  email: string;
  indirizzoWallet: string | null;
  emittenteApprovato: boolean;
}

export interface UtenteConPassword extends UtentePubblico {
  passwordHash: string;
}

export interface RichiestaEmittente {
  idUtente: string;
  ragioneSociale: string;
  partitaIva: string;
  approvato: boolean;
}

export async function creaUtente(
  email: string,
  passwordHash: string
): Promise<UtentePubblico> {
  const user = await prisma.utenti.create({
    data: { email, password_hash: passwordHash },
    select: { id_utente: true, email: true, indirizzo_wallet: true },
  });

  return {
    idUtente: user.id_utente,
    email: user.email,
    indirizzoWallet: user.indirizzo_wallet,
    emittenteApprovato: false,
  };
}

export async function trovaUtentePerEmail(
  email: string
): Promise<UtenteConPassword | null> {
  const user = await prisma.utenti.findUnique({
    where: { email },
    include: {
      emittenti: { select: { approvato: true } },
    },
  });

  if (!user) return null;

  return {
    idUtente: user.id_utente,
    email: user.email,
    passwordHash: user.password_hash,
    indirizzoWallet: user.indirizzo_wallet,
    emittenteApprovato: user.emittenti?.approvato ?? false,
  };
}

export async function trovaUtentePerId(
  idUtente: string
): Promise<UtentePubblico | null> {
  const user = await prisma.utenti.findUnique({
    where: { id_utente: idUtente },
    select: {
      id_utente: true,
      email: true,
      indirizzo_wallet: true,
      emittenti: { select: { approvato: true } },
    },
  });

  if (!user) return null;

  return {
    idUtente: user.id_utente,
    email: user.email,
    indirizzoWallet: user.indirizzo_wallet,
    emittenteApprovato: user.emittenti?.approvato ?? false,
  };
}

export async function associaWalletUtente(
  idUtente: string,
  indirizzoWallet: string
): Promise<string | null> {
  const result = await prisma.utenti.updateMany({
    where: { id_utente: idUtente, indirizzo_wallet: null },
    data: { indirizzo_wallet: indirizzoWallet },
  });

  return result.count > 0 ? indirizzoWallet : null;
}

export async function creaRichiestaEmittente(
  idUtente: string,
  ragioneSociale: string,
  partitaIva: string
): Promise<RichiestaEmittente> {
  const richiesta = await prisma.emittenti.create({
    data: {
      id_utente: idUtente,
      ragione_sociale: ragioneSociale,
      partita_iva: partitaIva,
      approvato: false,
    },
    select: {
      id_utente: true,
      ragione_sociale: true,
      partita_iva: true,
      approvato: true,
    },
  });

  return {
    idUtente: richiesta.id_utente,
    ragioneSociale: richiesta.ragione_sociale,
    partitaIva: richiesta.partita_iva,
    approvato: richiesta.approvato,
  };
}