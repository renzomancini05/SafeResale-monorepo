export type Operazione = "accesso" | "registrazione";
export type Profilo = {
  idUtente: string;
  email: string;
  indirizzoWallet: string | null;
  emittenteApprovato: boolean;
};

export class ErroreApi extends Error {
  constructor(public stato: number, testo: string) { super(testo); }
}

export function messaggio(e: unknown) {
  return e instanceof ErroreApi ? e.message : "Connessione non riuscita. Controlla la rete e riprova.";
}

export async function api<T>(url: string, dati?: object): Promise<T> {
  const controller = new AbortController();
  const multipart = dati instanceof FormData;
  const limite = multipart ? 180000 : url.startsWith("cessione/") ? 90000 : url === "auth/me" ? 8000 : url.startsWith("certificati/furto/") ? 90000 : 30000;
  const timer = setTimeout(() => controller.abort(), limite);
  try {
    const risposta = await fetch("/api/" + url, {
      signal: controller.signal,
      method: dati ? "POST" : "GET",
      credentials: "same-origin", cache: "no-store",
      headers: dati && !multipart ? { "Content-Type": "application/json" } : {},
      body: multipart ? dati : dati ? JSON.stringify(dati) : undefined,
    });
    const json = await risposta.json().catch(() => null);
    if (!risposta.ok || !json) {
      throw new ErroreApi(risposta.status, json?.error || "Risposta inattesa. Riprova.");
    }
    return json;
  } finally {
    clearTimeout(timer);
  }
}

export async function corrente() {
  const { user } = await api<{ user: Profilo }>("auth/me");
  return user;
}

export async function accedi(email: string, password: string) {
  const { user } = await api<{ user: Profilo }>("auth/login", { email, password });
  // Un login riuscito non garantisce che il browser abbia accettato il cookie.
  const confermato = await corrente();
  if (confermato.idUtente !== user.idUtente) throw new ErroreApi(401, "Sessione cambiata. Accedi di nuovo.");
  return confermato;
}
