import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { createSession } from '@/lib/auth';
import { trovaUtentePerEmail } from '@/lib/repositories/utentiRepo';
import { parseAndValidate, loginSchema } from '@/lib/validation';

export async function POST(req: Request) {
  try {
    const parsed = await parseAndValidate(req, loginSchema);
    if (!parsed.ok) return parsed.response;
    const { email, password } = parsed.data;
    
    const user = await trovaUtentePerEmail(email);
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      return NextResponse.json(
        { error: 'Email o password errati. Verifica i dati inseriti e riprova.' },
        { status: 401 }
      );
    }

    await createSession({
      userId: user.idUtente,
      email: user.email,
    });

    return NextResponse.json({
      user: {
        idUtente: user.idUtente,
        email: user.email,
        indirizzoWallet: user.indirizzoWallet,
        emittenteApprovato: user.emittenteApprovato,
      },
    });
  } catch {
    return NextResponse.json(
      { error: 'Errore interno durante il login. Riprova tra qualche istante.' },
      { status: 500 }
    );
  }
}