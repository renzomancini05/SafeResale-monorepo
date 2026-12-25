import { NextResponse } from 'next/server';
import { getCertificatoPubblico } from '@/lib/services/consultazionePubblica';
import { idCertificatoSchema } from '@/lib/validation';

const NO_STORE = { 'Cache-Control': 'no-store' };

export async function GET(
  _req: Request,
  context: { params: Promise<{ idCertificato: string }> }
) {
  const { idCertificato: rawId } = await context.params;
  const parsed = idCertificatoSchema.safeParse(rawId);

  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Identificativo certificato non valido.' },
      { status: 400, headers: NO_STORE }
    );
  }

  try {
    const certificato = await getCertificatoPubblico(BigInt(parsed.data));

    if (!certificato) {
      return NextResponse.json(
        {
          error:
            "Nessun certificato trovato con questo identificativo. L'assenza di un certificato non dimostra che l'oggetto sia contraffatto.",
        },
        { status: 404, headers: NO_STORE }
      );
    }

    return NextResponse.json({ certificato }, { status: 200, headers: NO_STORE });
  } catch (err) {
    console.log(err);
    return NextResponse.json(
      {
        error:
          'Registro blockchain temporaneamente non disponibile. Riprova tra qualche istante.',
      },
      { status: 503, headers: NO_STORE }
    );
  }
}
