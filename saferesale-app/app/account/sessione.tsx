"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import Link from "next/link";

export type Profilo = { email: string; indirizzoWallet: string | null; emittenteApprovato: boolean };
type Sessione = {
  profilo: Profilo | null;
  aggiorna: (profilo: Profilo | null) => void;
};

const Contesto = createContext<Sessione | null>(null);

// Stato di presentazione effimero. Nessuna autorizzazione o sessione reale.
export function SessioneDemo({ children }: { children: ReactNode }) {
  const [profilo, aggiorna] = useState<Profilo | null>(null);
  return <Contesto.Provider value={{ profilo, aggiorna }}>{children}</Contesto.Provider>;
}

export function useSessione() {
  const sessione = useContext(Contesto);
  if (!sessione) throw new Error("SessioneDemo mancante");
  return sessione;
}

export function CollegamentoAccount() {
  const { profilo } = useSessione();
  return <Link href={profilo ? "/account" : "/accesso"} className="sr-profilo">
    {profilo ? "Account" : "Accedi"}
  </Link>;
}
