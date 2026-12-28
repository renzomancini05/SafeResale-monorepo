import 'server-only';

export interface EsitoQualita {
  ok: boolean;
  reason: string | null;
  action: string | null;
}

export interface Angolazione {
  id: string;
  titolo: string;
}

function getVerificatoreUrl(): string {
  const url = process.env.AI_VERIFIER_URL;
  if (!url) {
    throw new Error("Variabile d'ambiente AI_VERIFIER_URL mancante.");
  }
  return url;
}

/**
 * Angolazioni da fotografare per la categoria, nell'ordine di scatto (RS-2.4).
 * Ritorna null se la categoria non è supportata.
 */
export async function getAngolazioni(categoria: string): Promise<Angolazione[] | null> {
  const res = await fetch(
    `${getVerificatoreUrl()}/angles/${encodeURIComponent(categoria)}`,
    { signal: AbortSignal.timeout(5_000) }
  );
  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error(`Servizio di verifica: /angles ha risposto ${res.status}.`);
  }
  const { angolazioni } = (await res.json()) as { angolazioni: Angolazione[] };
  return angolazioni;
}

/**
 * Controllo di qualità di una singola foto (RS-2.5).
 */
export async function controllaQualita(
  foto: Buffer,
  categoria: string,
  angolazione: string
): Promise<EsitoQualita> {
  const form = new FormData();
  form.set('image', new Blob([new Uint8Array(foto)], { type: 'image/jpeg' }), `${angolazione}.jpg`);
  form.set('category', categoria);
  form.set('angle', angolazione);

  const res = await fetch(`${getVerificatoreUrl()}/quality`, {
    method: 'POST',
    body: form,
    signal: AbortSignal.timeout(20_000),
  });
  if (res.status === 422) {
    return { ok: false, reason: 'Immagine non leggibile', action: 'Scatta di nuovo la foto' };
  }
  if (!res.ok) {
    throw new Error(`Servizio di verifica: /quality ha risposto ${res.status}.`);
  }
  return (await res.json()) as EsitoQualita;
}

export type VerdettoVerifica = 'CONFORME' | 'INCERTO' | 'NON_CONFORME';

export interface EsitoVerifica {
  report: {
    offerNonce: number;
    buyer: string;
    verdict: VerdettoVerifica;
    serialRead: string | null;
    serialMatch: boolean;
    scores: Record<string, number>;
    decisiveAngles: string[];
    reason: string;
    pipelineVersion: string;
  };
  reportJson: string;
  reportHash: string;
  expiresAt: number;
  signature: string | null;
  heatmaps: Record<string, string>; // JPEG in base64
}

export class ErroreVerificatore extends Error {
  constructor(
    public status: number,
    public detail: unknown
  ) {
    super(`Servizio di verifica: /verify ha risposto ${status}.`);
  }
}

/**
 * Verifica visiva completa: confronta le foto del compratore con quelle dell'emissione (RS-5.x).
 */
export async function eseguiVerifica(params: {
  idCertificatoHex: string;
  numeroOfferta: number;
  compratore: string;
  categoria: string;
  numeroDiSerie: string;
  foto: Record<string, File>;
}): Promise<EsitoVerifica> {
  const form = new FormData();
  form.set('tokenId', params.idCertificatoHex);
  form.set('offerNonce', String(params.numeroOfferta));
  form.set('buyer', params.compratore);
  form.set('category', params.categoria);
  form.set('expectedSerial', params.numeroDiSerie);
  for (const [angolazione, file] of Object.entries(params.foto)) {
    form.set(angolazione, file, `${angolazione}.jpg`);
  }

  const res = await fetch(`${getVerificatoreUrl()}/verify`, {
    method: 'POST',
    body: form,
    signal: AbortSignal.timeout(120_000), // RNF-PRE-01: 2 minuti
  });
  if (!res.ok) {
    const corpo = (await res.json().catch(() => null)) as { detail?: unknown } | null;
    throw new ErroreVerificatore(res.status, corpo?.detail);
  }
  return (await res.json()) as EsitoVerifica;
}
