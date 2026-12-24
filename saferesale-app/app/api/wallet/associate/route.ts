import { NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { getSession } from '@/lib/auth';
import { associaWalletUtente } from '@/lib/repositories/utentiRepo';
import { parseAndValidate, associateWalletSchema } from '@/lib/validation';

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json(
      { error: 'Non sei autenticato. Effettua il login prima di associare il wallet.' },
      { status: 401 }
    );
  }

  try {
    const parsed = await parseAndValidate(req, associateWalletSchema);
    if (!parsed.ok) return parsed.response;

    const { indirizzoWallet } = parsed.data;

    const salvato = await associaWalletUtente(session.userId, indirizzoWallet);
    if (!salvato) {
      return NextResponse.json(
        { error: 'Questo account ha già un wallet associato. Usa la frase di recupero di 12 parole per ripristinarlo.' },
        { status: 409 }
      );
    }

    return NextResponse.json({ indirizzoWallet: salvato });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      return NextResponse.json(
        { error: 'Questo indirizzo wallet è già collegato a un altro account.' },
        { status: 409 }
      );
    }
    return NextResponse.json(
      { error: 'Impossibile salvare l\'indirizzo del wallet. Riprova tra qualche istante.' },
      { status: 500 }
    );
  }
}