import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { trovaUtentePerId } from '@/lib/repositories/utentiRepo';

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json(
      { error: 'Sessione non attiva. Effettua il login per continuare.' },
      { status: 401 }
    );
  }

  try{
    const user = await trovaUtentePerId(session.userId);
    if (!user) {
      return NextResponse.json(
        { error: 'Account non trovato. Effettua nuovamente il login.' },
        { status: 401 }
      );
    }

    return NextResponse.json({ user });
  } catch {
    return NextResponse.json(
      { error: 'Errore interno durante l\'invio della richiesta. Riprova tra qualche istante.' },
      { status: 500 }
    );
  }
}