import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { Prisma } from '@prisma/client';
//import { createSession } from '@/lib/auth';
import { creaUtente } from '@/lib/repositories/utentiRepo';
import { parseAndValidate, registerSchema } from '@/lib/validation';

export async function POST(req: Request) {
  try {
    const parsed = await parseAndValidate(req, registerSchema);
    if (!parsed.ok) return parsed.response;
    const { email, password } = parsed.data;
    
    const passwordHash = await bcrypt.hash(password, 12);

    const user = await creaUtente(email, passwordHash);
    //await createSession({ userId: user.idUtente, email: user.email });

    return NextResponse.json({ user }, { status: 201 });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      return NextResponse.json(
        { error: 'Questo indirizzo email è già registrato. Accedi con le tue credenziali oppure usa un\'altra email.' },
        { status: 409 }
      );
    }
    return NextResponse.json(
      { error: 'Errore interno durante la registrazione. Riprova tra qualche istante.' },
      { status: 500 }
    );
  }
}