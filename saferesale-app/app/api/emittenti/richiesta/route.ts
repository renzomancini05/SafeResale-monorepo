import { NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { getSession } from '@/lib/auth';
import { creaRichiestaEmittente, trovaUtentePerId } from '@/lib/repositories/utentiRepo';
import { parseAndValidate, richiestaEmittenteSchema } from '@/lib/validation';

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json(
      { error: 'Non sei autenticato. Effettua il login per inviare la richiesta.' },
      { status: 401 }
    );
  }

  try {
    const utente = await trovaUtentePerId(session.userId);

    if (!utente) {
      return NextResponse.json(
        { error: 'Utente non trovato.' },
        { status: 404 }
      );
    }

    if (!utente.indirizzoWallet) {
      return NextResponse.json(
        { error: 'Devi prima creare o associare un wallet prima di richiedere il ruolo di emittente.' },
        { status: 400 }
      );
    }
    
    const parsed = await parseAndValidate(req, richiestaEmittenteSchema);
    if (!parsed.ok) return parsed.response;
    
    const { ragioneSociale, partitaIva } = parsed.data;

    const richiesta = await creaRichiestaEmittente(
      session.userId,
      ragioneSociale,
      partitaIva
    );

    return NextResponse.json({ richiesta }, { status: 201 });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      return NextResponse.json(
        { error: 'Hai già inviato una richiesta oppure questa partita IVA è già registrata.' },
        { status: 409 }
      );
    }
    return NextResponse.json(
      { error: 'Errore interno durante l\'invio della richiesta. Riprova tra qualche istante.' },
      { status: 500 }
    );
  }
}