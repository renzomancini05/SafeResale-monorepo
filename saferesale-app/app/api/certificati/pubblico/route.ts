import { NextResponse } from 'next/server';
import {
  calcolaIdCertificatoOnChain,
  getCertificatoPubblico,
} from '@/lib/services/consultazionePubblica';
import {
  consultaCertificatoQuerySchema,
  validateSearchParams,
} from '@/lib/validation';

const NO_STORE = { 'Cache-Control': 'no-store' };

export async function GET(req: Request) {
  const parsed = validateSearchParams(req, consultaCertificatoQuerySchema);
  if (!parsed.ok) return parsed.response;

  const { marca, modello, numeroDiSerie } = parsed.data;

  try {
    const idCertificato = await calcolaIdCertificatoOnChain(
      marca,
      modello,
      numeroDiSerie
    );

    const certificato = await getCertificatoPubblico(idCertificato, {
      marca,
      modello,
      numeroDiSerie,
    });

    if (!certificato) {
      return NextResponse.json(
        {
          error:
            "Nessun certificato trovato per i dati inseriti. L'assenza di un certificato non dimostra che l'oggetto sia contraffatto. Controlla marca, modello e numero di serie e riprova.",
        },
        { status: 404, headers: NO_STORE }
      );
    }

    return NextResponse.json({ certificato }, { status: 200, headers: NO_STORE });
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
