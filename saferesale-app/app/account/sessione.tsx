"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { corrente, ErroreApi, messaggio, type Profilo } from "./api";

type Sessione = {
  profilo: Profilo | null;
  caricamento: boolean;
  avviso: string;
  aggiorna: (utente: Profilo | null, nota?: string) => void;
};
const Contesto = createContext<Sessione | null>(null);

export function SessioneUtente({ children }: { children: ReactNode }) {
  const [profilo, imposta] = useState<Profilo | null>(null);
  const [caricamento, attendi] = useState(true);
  const [avviso, avvisa] = useState("");
  const versione = useRef(0);
  const aggiorna = useCallback((utente: Profilo | null, nota = "") => {
    versione.current++;
    imposta(utente);
    avvisa(nota);
    attendi(false);
  }, []);
  useEffect(() => {
    let attivo = true;
    async function verifica() {
      const richiesta = ++versione.current;
      try {
        const utente = await corrente();
        if (attivo && richiesta === versione.current) aggiorna(utente);
      } catch (e) {
        if (!attivo || richiesta !== versione.current) return;
        if (e instanceof ErroreApi && e.stato === 401) {
          if (profilo || caricamento) aggiorna(null, profilo ? "Sessione scaduta. Accedi di nuovo." : "");
        } else if (caricamento) aggiorna(null, "Impossibile verificare la sessione. " + messaggio(e));
      }
    }
    // Durante il primo controllo il ritorno alla scheda non deve riavviare l’attesa.
    if (caricamento) {
      void verifica();
      return () => { attivo = false; };
    }
    const timer = setInterval(() => { if (!document.hidden && profilo) void verifica(); }, 60000);
    window.addEventListener("focus", verifica);
    return () => {
      attivo = false;
      clearInterval(timer);
      window.removeEventListener("focus", verifica);
    };
  }, [aggiorna, caricamento, profilo]);
  return <Contesto.Provider value={{ profilo, caricamento, avviso, aggiorna }}>{children}</Contesto.Provider>;
}

export function useSessione() {
  const valore = useContext(Contesto);
  if (!valore) throw new Error("SessioneUtente mancante");
  return valore;
}

export function CollegamentoAccount() {
  const { profilo } = useSessione();
  return <Link href={profilo ? "/account" : "/accesso"} className="sr-profilo">
    {profilo ? "Account" : "Accedi"}
  </Link>;
}
