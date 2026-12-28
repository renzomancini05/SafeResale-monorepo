import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { trovaUtentePerId } from '@/lib/repositories/utentiRepo';
import { ErroreEmissione, preparaEmissione } from '@/lib/services/emissione';
import { parseAndValidateForm, preparaEmissioneSchema } from '@/lib/validation';

const NO_STORE = { 'Cache-Control': 'no-store' };

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json(
      { error: 'Sessione non attiva. Effettua il login per continuare.' },
      { status: 401, headers: NO_STORE }
    );
  }

  const parsed = await parseAndValidateForm(req, preparaEmissioneSchema);
  if (!parsed.ok) return parsed.response;

  let walletAddress: string | null;
  let emittenteApprovato: boolean;
  try {
    const utente = await trovaUtentePerId(session.userId);
    if (!utente) {
      return NextResponse.json(
        { error: 'Account non trovato. Effettua nuovamente il login.' },
        { status: 401, headers: NO_STORE }
      );
    }
    walletAddress = utente.indirizzoWallet;
    emittenteApprovato = utente.emittenteApprovato;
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

  if (!emittenteApprovato) {
    return NextResponse.json(
      { error: 'Solo gli emittenti approvati possono emettere certificati.' },
      { status: 403, headers: NO_STORE }
    );
  }

  try {
    const payload = await preparaEmissione({
      walletAddress,
      oggetto: parsed.data.campi,
      foto: parsed.data.foto,
    });
    return NextResponse.json(payload, { status: 200, headers: NO_STORE });
  } catch (err) {
    if (err instanceof ErroreEmissione) {
      return NextResponse.json(
        { error: err.message },
        { status: err.status, headers: NO_STORE }
      );
    }
    console.error('[emissione/prepare] Errore imprevisto:', err);
    return NextResponse.json(
      { error: 'Registro blockchain temporaneamente non disponibile. Riprova tra qualche istante.' },
      { status: 503, headers: NO_STORE }
    );
  }
}
