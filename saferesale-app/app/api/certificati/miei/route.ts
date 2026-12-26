import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { trovaUtentePerId } from '@/lib/repositories/utentiRepo';
import { getCertificatiPosseduti } from '@/lib/services/certificatiUtente';
import {
  mieiCertificatiQuerySchema,
  validateSearchParams,
} from '@/lib/validation';

const NO_STORE = { 'Cache-Control': 'no-store' };

export async function GET(req: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json(
      { error: 'Sessione non attiva. Effettua il login per continuare.' },
      { status: 401, headers: NO_STORE }
    );
  }

  const parsed = validateSearchParams(req, mieiCertificatiQuerySchema);
  if (!parsed.ok) return parsed.response;

  let walletAddress: string | null;
  try {
    const utente = await trovaUtentePerId(session.userId);
    if (!utente) {
      return NextResponse.json(
        { error: 'Account non trovato. Effettua nuovamente il login.' },
        { status: 401, headers: NO_STORE }
      );
    }
    walletAddress = utente.indirizzoWallet;
  } catch {
    return NextResponse.json(
      { error: "Errore interno durante il recupero dell'account. Riprova tra qualche istante." },
      { status: 500, headers: NO_STORE }
    );
  }

  if (!walletAddress) {
    return NextResponse.json(
      { error: 'Nessun wallet associato a questo account. Generare un wallet.' },
      { status: 400, headers: NO_STORE }
    );
  }

  try {
    const certificati = await getCertificatiPosseduti(
      walletAddress,
      parsed.data.stato
    );
    return NextResponse.json({ certificati }, { status: 200, headers: NO_STORE });
  } catch {
    return NextResponse.json(
      {
        error:
          'Registro blockchain temporaneamente non disponibile. Riprova tra qualche istante.',
      },
      { status: 503, headers: NO_STORE }
    );
  }
}
