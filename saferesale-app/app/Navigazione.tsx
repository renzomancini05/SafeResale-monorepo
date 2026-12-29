"use client";
import { useEffect, useLayoutEffect, useState } from "react";
import Link from "next/link";
import "./navigazione.css";

const sezioni = [
  { id: "registro", titolo: "Cerca" },
  { id: "portafoglio", titolo: "Portafoglio" },
  { id: "offerte", titolo: "Offerte" },
] as const;

// Next conserva le pagine nascoste. Al rientro ripartiamo dalla vista iniziale.
export function useInizioSezione() {
  const [versione, cambia] = useState(0);
  useLayoutEffect(() => () => cambia(v => v + 1), []);
  function riparti() {
    cambia(v => v + 1);
    window.scrollTo(0, 0);
  }
  return { versione, riparti };
}

// Protegge gli scatti e le richieste già inviate anche dal link Account.
export function useProteggiOperazione(inCorso: boolean, scatti = false) {
  useEffect(() => {
    if (!inCorso && !scatti) return;
    function controlla(e: MouseEvent) {
      if (!(e.target instanceof Element) || !e.target.closest("a, .sr-nav button")) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      if (inCorso) window.alert("Attendi la conclusione dell’operazione.");
      else if (window.confirm("Uscire dalla verifica? Gli scatti andranno persi.")) return;
      e.preventDefault();
      e.stopPropagation();
    }
    document.addEventListener("click", controlla, true);
    return () => document.removeEventListener("click", controlla, true);
  }, [inCorso, scatti]);
}

type Props = {
  attiva?: (typeof sezioni)[number]["id"];
  tornaInizio?: () => void;
};

export default function Navigazione({ attiva, tornaInizio }: Props) {
  return (
    <nav className="sr-nav" aria-label="Navigazione principale">
      {sezioni.map(({ id, titolo }) =>
        id === attiva && tornaInizio ? (
          <button key={id} type="button" aria-current="page" onClick={tornaInizio}>
            {titolo}
          </button>
        ) : (
          <Link key={id} aria-current={id === attiva ? "page" : undefined} href={"/" + id}>{titolo}</Link>
        )
      )}
    </nav>
  );
}
