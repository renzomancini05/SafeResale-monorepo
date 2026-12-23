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
  return (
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
      <button type="button" disabled title="Prossimamente">Offerte</button>
    </nav>
  );
}
