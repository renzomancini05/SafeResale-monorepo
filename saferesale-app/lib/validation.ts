import { NextResponse } from 'next/server';
import { z } from 'zod';

const textEncoder = new TextEncoder();
const utf8ByteLength = (s: string) => textEncoder.encode(s).length;

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const WALLET_LOWERCASE_REGEX = /^0x[0-9a-f]{40}$/;

type ValidationResult<T> =
  | { ok: true; data: T }
  | { ok: false; response: NextResponse };

export async function parseAndValidate<T extends z.ZodType>(
  req: Request,
  schema: T
): Promise<ValidationResult<z.infer<T>>> {
  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'JSON malformato nel corpo della richiesta.' },
        { status: 400 }
      ),
    };
  }

  const parsed = schema.safeParse(rawBody);
  if (!parsed.success) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Dati della richiesta non validi.' },
        { status: 400 }
      ),
    };
  }

  return { ok: true, data: parsed.data };
}

// Per le richieste con foto (multipart/form-data): separa i campi di testo dai file
export async function parseAndValidateForm<T extends z.ZodType>(
  req: Request,
  schema: T
): Promise<ValidationResult<{ campi: z.infer<T>; foto: Record<string, File> }>> {
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Corpo della richiesta non valido (atteso multipart/form-data, massimo 45 MB).' },
        { status: 400 }
      ),
    };
  }

  const testi: Record<string, string> = {};
  const foto: Record<string, File> = {};
  for (const [nome, valore] of form.entries()) {
    if (typeof valore === 'string') testi[nome] = valore;
    else foto[nome] = valore;
  }

  const parsed = schema.safeParse(testi);
  if (!parsed.success) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Dati della richiesta non validi.' },
        { status: 400 }
      ),
    };
  }

  return { ok: true, data: { campi: parsed.data, foto } };
}

// --- Schemi delle API di autenticazione e onboarding ---

export const registerSchema = z.object({
  email: z
    .string({ message: 'Email obbligatoria e deve essere una stringa.' })
    .trim()
    .toLowerCase()
    .max(255, 'Email troppo lunga (massimo 255 caratteri).')
    .regex(EMAIL_REGEX, 'Indirizzo email non valido.'),
  password: z
    .string({ message: 'Password obbligatoria e deve essere una stringa.' })
    .min(8, 'Password troppo corta. Inserisci almeno 8 caratteri.')
    .refine(
      (val) => utf8ByteLength(val) <= 72,
      'Password troppo lunga (massimo 72 byte).'
    ),
});

export const loginSchema = z.object({
  email: z
    .string({ message: 'Email obbligatoria.' })
    .trim()
    .toLowerCase()
    .min(1, 'Inserisci email e password.'),
  password: z
    .string({ message: 'Password obbligatoria.' })
    .min(1, 'Inserisci email e password.'),
});

export const associateWalletSchema = z.object({
  indirizzoWallet: z
    .string({ message: 'Indirizzo wallet obbligatorio.' })
    .trim()
    .toLowerCase()
    .regex(
      WALLET_LOWERCASE_REGEX,
      'Formato indirizzo wallet EVM non valido (atteso 0x seguito da 40 caratteri esadecimali).'
    ),
});

export const richiestaEmittenteSchema = z.object({
  ragioneSociale: z
    .string({ message: 'Ragione sociale obbligatoria.' })
    .trim()
    .min(1, 'Ragione sociale obbligatoria.')
    .max(255, 'Ragione sociale troppo lunga (massimo 255 caratteri).'),
  partitaIva: z
    .string({ message: 'Partita IVA obbligatoria.' })
    .trim()
    .toUpperCase()
    .min(1, 'Partita IVA obbligatoria.')
    .max(32, 'Partita IVA troppo lunga (massimo 32 caratteri).'),
});

// --- Schemi delle API di consultazione pubblica certificati ---

const TOKEN_ID_HEX_REGEX = /^0x[0-9a-f]{64}$/;

const normalizzaTesto = (val: string) =>
  val.trim().replace(/\s+/g, ' ').toLowerCase();

const campoRicerca = (nome: string) =>
  z
    .string({ message: `Inserisci il campo "${nome}" per cercare.` })
    .transform(normalizzaTesto)
    .pipe(
      z
        .string()
        .min(1, `Inserisci il campo "${nome}" per cercare.`)
        .max(120, `Il campo "${nome}" è troppo lungo (massimo 120 caratteri).`)
    );

export function validateSearchParams<T extends z.ZodType>(
  req: Request,
  schema: T
): ValidationResult<z.infer<T>> {
  const url = new URL(req.url);
  const raw = Object.fromEntries(url.searchParams.entries());
  const parsed = schema.safeParse(raw);

  if (!parsed.success) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Parametri di ricerca non validi.' },
        { status: 400 }
      ),
    };
  }

  return { ok: true, data: parsed.data };
}

export const consultaCertificatoQuerySchema = z.object({
  marca: campoRicerca('marca'),
  modello: campoRicerca('modello'),
  numeroDiSerie: campoRicerca('numeroDiSerie'),
});

export const idCertificatoSchema = z
  .string({ message: 'Identificativo certificato obbligatorio.' })
  .trim()
  .toLowerCase()
  .regex(
    TOKEN_ID_HEX_REGEX,
    'Identificativo certificato non valido (atteso 0x seguito da 64 caratteri esadecimali).'
  );

export const mieiCertificatiQuerySchema = z.object({
  stato: z
    .enum(['Attivo', 'InCessione', 'Rubato'], {
      message: 'Stato non valido. Valori ammessi: Attivo, InCessione, Rubato.',
    })
    .optional(),
});

// --- Schemi delle API di segnalazione e revoca furto ---

const SIGNATURE_HEX_REGEX = /^0x[0-9a-f]{130}$/;

export const preparaFurtoSchema = z.object({
  idCertificato: idCertificatoSchema,
  segnala: z.boolean({ message: 'Il campo "segnala" deve essere booleano.' }),
});

export const azioneFurtoSchema = z.object({
  idCertificato: idCertificatoSchema,
  scadenzaFirma: z
    .number({ message: 'Il campo "scadenzaFirma" deve essere un timestamp numerico (secondi).' })
    .int('Il campo "scadenzaFirma" deve essere un intero.')
    .positive('Il campo "scadenzaFirma" deve essere positivo.'),
  firmaProprietario: z
    .string({ message: 'Firma EIP-712 del proprietario obbligatoria.' })
    .trim()
    .toLowerCase()
    .regex(
      SIGNATURE_HEX_REGEX,
      'Formato firma non valido (attesi 65 byte in formato 0x...).'
    ),
});

// --- Schemi delle API di cessione (avvio offerta) ---

const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';

const compratoreSchema = z
  .string({ message: 'Indirizzo wallet del compratore obbligatorio.' })
  .trim()
  .toLowerCase()
  .regex(
    WALLET_LOWERCASE_REGEX,
    'Formato indirizzo wallet del compratore non valido (atteso 0x seguito da 40 caratteri esadecimali).'
  )
  .refine(
    (addr) => addr !== ZERO_ADDRESS,
    'Indirizzo wallet del compratore non valido (indirizzo nullo).'
  );

const scadenzaOffertaSchema = z
  .number({ message: 'Il campo "scadenzaOfferta" deve essere un timestamp numerico (secondi).' })
  .int('Il campo "scadenzaOfferta" deve essere un intero.')
  .positive('Il campo "scadenzaOfferta" deve essere positivo.');

export const preparaCessioneSchema = z.object({
  idCertificato: idCertificatoSchema,
  compratore: compratoreSchema,
  scadenzaOfferta: scadenzaOffertaSchema,
});

export const avviaCessioneSchema = z.object({
  idCertificato: idCertificatoSchema,
  compratore: compratoreSchema,
  scadenzaOfferta: scadenzaOffertaSchema,
  firmaVenditore: z
    .string({ message: 'Firma EIP-712 del venditore obbligatoria.' })
    .trim()
    .toLowerCase()
    .regex(
      SIGNATURE_HEX_REGEX,
      'Formato firma non valido (attesi 65 byte in formato 0x...).'
    ),
});

// --- Schemi delle API di emissione certificato ---

const campoOggetto = (nome: string, max: number) =>
  z
    .string({ message: `Il campo "${nome}" è obbligatorio.` })
    .transform(normalizzaTesto)
    .pipe(
      z
        .string()
        .min(1, `Il campo "${nome}" è obbligatorio.`)
        .max(max, `Il campo "${nome}" è troppo lungo (massimo ${max} caratteri).`)
    );

export const preparaEmissioneSchema = z.object({
  marca: campoOggetto('marca', 120),
  modello: campoOggetto('modello', 120),
  categoria: campoOggetto('categoria', 80),
  numeroDiSerie: campoOggetto('numeroDiSerie', 120),
});

export const emissioneSchema = preparaEmissioneSchema.extend({
  scadenzaFirma: z.coerce
    .number({ message: 'Il campo "scadenzaFirma" deve essere un timestamp numerico (secondi).' })
    .int('Il campo "scadenzaFirma" deve essere un intero.')
    .positive('Il campo "scadenzaFirma" deve essere positivo.'),
  firmaEmittente: z
    .string({ message: "Firma EIP-712 dell'emittente obbligatoria." })
    .trim()
    .toLowerCase()
    .regex(
      SIGNATURE_HEX_REGEX,
      'Formato firma non valido (attesi 65 byte in formato 0x...).'
    ),
});

// --- Schemi delle API di verifica visiva e completamento cessione ---

export const verificaCessioneSchema = z.object({
  idCertificato: idCertificatoSchema,
});

// idRapporto assente o null = cessione senza verifica visiva
export const preparaCompletamentoSchema = z.object({
  idCertificato: idCertificatoSchema,
  idRapporto: z
    .uuid('Identificativo del rapporto di verifica non valido.')
    .nullish()
    .transform((id) => id ?? null),
});

export const completaCessioneSchema = preparaCompletamentoSchema.extend({
  scadenzaFirma: z
    .number({ message: 'Il campo "scadenzaFirma" deve essere un timestamp numerico (secondi).' })
    .int('Il campo "scadenzaFirma" deve essere un intero.')
    .positive('Il campo "scadenzaFirma" deve essere positivo.'),
  firmaCompratore: z
    .string({ message: 'Firma EIP-712 del compratore obbligatoria.' })
    .trim()
    .toLowerCase()
    .regex(
      SIGNATURE_HEX_REGEX,
      'Formato firma non valido (attesi 65 byte in formato 0x...).'
    ),
});
