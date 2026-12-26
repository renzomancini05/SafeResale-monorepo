"use client";
import Link from "next/link";
import "./navigazione.css";

const sezioni = [
  { id: "registro", titolo: "Cerca" },
  { id: "portafoglio", titolo: "Portafoglio" },
  { id: "offerte", titolo: "Offerte" },
] as const;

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
