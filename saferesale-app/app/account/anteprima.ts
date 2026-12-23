import type { Profilo } from "./sessione";

export type Operazione = "accesso" | "registrazione";
export type Credenziali = { email: string; password: string };

// Punto di integrazione provvisorio per le API. Non verifica né conserva password.
// Due scenari visivi distinti, senza persistenza o chiamate di rete.
export async function invia(modo: Operazione, dati: Credenziali): Promise<Profilo> {
  return {
    email: dati.email,
    emittenteApprovato: modo === "accesso",
    indirizzoWallet: modo === "accesso" ? "0x28F1…C047" : null,
  };
}

export async function esci() {
  // Il backend terminerà la sessione prima della pulizia del profilo.
}
