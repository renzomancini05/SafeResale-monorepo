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
