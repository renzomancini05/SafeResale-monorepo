import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { trovaUtentePerId } from '@/lib/repositories/utentiRepo';
import { ErroreFurto, eseguiAzioneFurto } from '@/lib/services/furto';
import { azioneFurtoSchema, parseAndValidate } from '@/lib/validation';

const NO_STORE = { 'Cache-Control': 'no-store' };

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json(
      { error: 'Sessione non attiva. Effettua il login per continuare.' },
      { status: 401, headers: NO_STORE }
    );
  }

  const parsed = await parseAndValidate(req, azioneFurtoSchema);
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
    const risultato = await eseguiAzioneFurto({
      walletAddress,
      idCertificatoHex: parsed.data.idCertificato,
      segnala: true,
      scadenzaFirma: parsed.data.scadenzaFirma,
      firmaProprietario: parsed.data.firmaProprietario,
    });
    return NextResponse.json(risultato, { status: 200, headers: NO_STORE });
  } catch (err) {
    if (err instanceof ErroreFurto) {
      return NextResponse.json(
        { error: err.message },
        { status: err.status, headers: NO_STORE }
      );
    }
    console.error('[furto/segnala] Errore imprevisto:', err);
    return NextResponse.json(
      { error: 'Registro blockchain temporaneamente non disponibile. Riprova tra qualche istante.' },
      { status: 503, headers: NO_STORE }
    );
  }
}
