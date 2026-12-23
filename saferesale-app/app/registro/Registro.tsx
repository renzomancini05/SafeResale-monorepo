"use client";

import Navigazione from "../Navigazione";
import { useRef, useState, type FormEvent } from "react";
import type { Certificato } from "../portafoglio/demo";

type Bene = Pick<Certificato,
  "marca" | "modello" | "categoria" | "seriale" | "emittente" | "emissione" | "stato" | "eventi"
>;
const vuoto = { marca: "", modello: "", seriale: "" };
const campi = [["marca", "Marca"], ["modello", "Modello"], ["seriale", "Numero di serie"]] as const;
// Solo per la ricerca sui dati dimostrativi.
const normalizza = (testo: string) => testo.trim().replace(/\s+/g, " ").toLowerCase();

export default function Registro({ beni }: { beni: Bene[] }) {
  const [dati, impostaDati] = useState(vuoto);
  const [bene, seleziona] = useState<Bene | null>(null);
  const [storico, mostraStorico] = useState(false);
  const [errore, segnala] = useState("");
  const titolo = useRef<HTMLHeadingElement>(null);

  function apri(scelta: Bene | null, eventi = false) {
    seleziona(scelta);
    mostraStorico(eventi);
    segnala("");
    requestAnimationFrame(() => {
      titolo.current?.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    });
  }

  function cerca(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const mancante = campi.find(([chiave]) => !dati[chiave].trim());
    if (mancante) {
      segnala("Inserisci il campo “" + mancante[1] + "” per cercare.");
      document.getElementById(mancante[0])?.focus();
      return;
    }
    const risultato = beni.find(b => campi.every(([k]) => normalizza(b[k]) === normalizza(dati[k])));
    if (risultato) apri(risultato);
    else segnala("Certificato non trovato. Questo non dimostra che l’oggetto sia contraffatto. Controlla marca, modello e numero di serie e riprova.");
  }

  function nuovaRicerca() {
    impostaDati(vuoto);
    apri(null);
  }

  return (
    <div className="sr-public">
      <main>
        {bene?.stato === "Rubato" && <p className="sr-allerta" role="alert">
          Attenzione · Furto segnalato. La cessione è bloccata.
        </p>}
        <p className="sr-voce">{!bene ? "Archivio pubblico" : storico ? "Registro pubblico / Provenienza" : "Registro pubblico / Certificato"}</p>
        <h1 tabIndex={-1} ref={titolo}>{!bene ? "Cerca un certificato" : storico ? "Storico del bene" : bene.modello}</h1>
        <p className="sr-sottotitolo">{!bene ? "Inserisci i dati riportati sul tuo oggetto." : storico
          ? bene.modello + " · " + bene.seriale : bene.marca + " · " + bene.categoria}</p>

        {!storico && <div className="sr-pass">
          <span>{bene ? "Certificato digitale" : "Passaporto digitale"}</span>
          <strong>{bene?.modello ?? "Registro dei beni"}</strong>
          <code>{bene ? "S/N  " + bene.seriale : "SAFERESALE  /  ERC-721"}</code>
        </div>}

        {!bene ? (
          <form onSubmit={cerca} noValidate>
            {campi.map(([chiave, label]) => (
              <label key={chiave}>{label}
                <input id={chiave} required value={dati[chiave]} autoComplete="off"
                  placeholder={beni[0]?.[chiave]} spellCheck={false}
                  onChange={e => { impostaDati({ ...dati, [chiave]: e.target.value }); segnala(""); }} />
              </label>
            ))}
            {errore && <p role="alert" className="sr-errore">{errore}</p>}
            <details>
              <summary>Prova i dati di esempio</summary>
              {beni.map(b => <button key={JSON.stringify([b.marca, b.modello, b.seriale])} type="button" onClick={e => {
                impostaDati({marca:b.marca, modello:b.modello, seriale:b.seriale});
                segnala("");
                e.currentTarget.closest("details")?.removeAttribute("open");
                document.getElementById("marca")?.focus();
              }}>{b.modello} · {b.stato}</button>)}
            </details>
            <button className="sr-avanti">Cerca nel registro</button>
          </form>
        ) : storico ? (
          <>
            <ol>
              {[...bene.eventi].reverse().map(([tipo, data], i) => (
                <li key={i}><small>{data}</small>
                  <h2>{tipo.startsWith("Cessione") ? "Passaggio di proprietà" : tipo}</h2>
                  {tipo.startsWith("Cessione") && <p>{tipo === "Cessione verificata"
                    ? "Cessione con verifica visiva" : tipo === "Cessione senza verifica" ? "Cessione senza verifica visiva" : tipo}</p>}
                </li>
              ))}
              <li><small>{bene.emissione}</small><h2>Emissione</h2><p>Certificato emesso da {bene.emittente}</p></li>
            </ol>
            <button className="sr-torna" onClick={() => apri(bene)}>Torna al certificato</button>
          </>
        ) : (
          <>
            <b data-stato={bene.stato}>●　{bene.stato}</b>
            <dl>
              <div><dt>Ente emittente</dt><dd>{bene.emittente}</dd></div>
              <div><dt>Emissione</dt><dd>{bene.emissione}</dd></div>
              <div><dt>Passaggi di proprietà</dt><dd>{bene.eventi.filter(([tipo]) => tipo.startsWith("Cessione")).length}</dd></div>
            </dl>
            <button className="sr-avanti" onClick={() => apri(bene, true)}>Consulta lo storico</button>
            <button className="sr-torna" onClick={nuovaRicerca}>Nuova ricerca</button>
          </>
        )}
        <footer>Dati dimostrativi</footer>
      </main>
      <Navigazione attiva="registro" tornaInizio={nuovaRicerca} />
    </div>
  );
}
