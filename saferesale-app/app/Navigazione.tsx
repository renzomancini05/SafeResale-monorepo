"use client";
import { useRef } from "react";
import Link from "next/link";
import "./navigazione.css";

const sezioni = [
  { id: "registro", titolo: "Cerca" },
  { id: "portafoglio", titolo: "Portafoglio" },
] as const;

type Props = {
  attiva?: (typeof sezioni)[number]["id"];
  tornaInizio?: () => void;
};

export default function Navigazione({ attiva, tornaInizio }: Props) {
  const offerte = useRef<HTMLDialogElement>(null);
  return (<>
    <nav className="sr-nav" aria-label="Navigazione principale">
      {sezioni.map(({ id, titolo }) =>
        id === attiva ? (
          <button key={id} type="button" aria-current="page" onClick={tornaInizio}>
            {titolo}
          </button>
        ) : (
          <Link key={id} href={"/" + id}>{titolo}</Link>
        )
      )}
      <button type="button" onClick={() => offerte.current?.showModal()} aria-haspopup="dialog">Offerte</button>
    </nav>
    <dialog ref={offerte} aria-labelledby="titolo-offerte" className="sr-offerte">
      <h2 id="titolo-offerte">Offerte ricevute</h2>
      <p>La consultazione delle offerte non è ancora disponibile.</p>
      <form method="dialog"><button>Chiudi</button></form>
    </dialog>
  </>);
}
