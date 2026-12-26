"use client";

import Link from "next/link";
import AreaPersonale, { pronto } from "../account/Profilo";
import { useSessione } from "../account/sessione";
import Navigazione from "../Navigazione";
import { useRef, useState } from "react";
import type { Certificato } from "./demo";


function Campo({ label, valore }: { label: string; valore: string }) {
  return <div className="sr-wallet-campo"><dt>{label}</dt><dd>{valore}</dd></div>;
}

export default function Portafoglio({ certificati }: { certificati: Certificato[] }) {
  const { profilo, caricamento } = useSessione();
  if (caricamento || !profilo || !pronto(profilo)) return <AreaPersonale />;
  return <Elenco key={profilo.email + (profilo.indirizzoWallet ?? "")}
    emittente={profilo.emittenteApprovato} certificati={profilo.indirizzoWallet ? certificati : []} />;
}

function Elenco({ certificati, emittente }: { certificati: Certificato[]; emittente: boolean }) {
  const [bene, seleziona] = useState<Certificato | null>(null);
  const [storico, mostraStorico] = useState(false);
  const [azione, impostaAzione] = useState("");
  const dialogo = useRef<HTMLDialogElement>(null);
  const titolo = useRef<HTMLHeadingElement>(null);
  const rubato = bene?.stato === "Rubato";

  function apri(scelta: Certificato | null, cronologia = false) {
    seleziona(scelta);
    mostraStorico(cronologia);
    requestAnimationFrame(() => {
      titolo.current?.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    });
  }

  function anteprima(nome: string, primaria = false) {
    return (
      <button className={primaria ? "sr-wallet-primaria" : "sr-wallet-link"} onClick={() => {
        impostaAzione(nome);
        dialogo.current?.showModal();
      }}>{nome}</button>
    );
  }

  const numero = certificati.length;
  const conteggio = numero === 0 ? "Nessun bene associato al tuo wallet"
    : numero === 1 ? "1 bene associato al tuo wallet" : numero + " certificati di esempio · dati simulati";
  const etichetta = !bene ? "Area personale" : storico ? "Eventi del certificato"
    : rubato ? "Attenzione · Furto segnalato" : "I miei certificati";

  return (
    <>
    <main className="sr-wallet-main">
      <p className="sr-wallet-occhiello">{etichetta}</p>
      <h1 tabIndex={-1} ref={titolo}>{storico ? "Cronologia" : bene?.modello ?? "I miei certificati"}</h1>
      <p className="sr-wallet-info">{!bene ? conteggio : storico
        ? bene.modello + " · " + bene.seriale : bene.emittente + " · " + bene.categoria}</p>

      {!bene ? (
        <>
          <ul className="sr-wallet-lista">
            {certificati.map(c => (
              <li key={c.seriale}>
                <button className="sr-wallet-card" onClick={() => apri(c)}>
                  <span><small>{c.categoria}</small><strong>{c.modello}</strong>{c.seriale}</span>
                  <b data-stato={c.stato}>{c.stato}</b>
                </button>
              </li>
            ))}
          </ul>
          <div className="sr-wallet-menu">
            {emittente && anteprima("Emetti un certificato")}
            <Link href="/account" className="sr-wallet-link">Account e wallet</Link>
            {anteprima("Offerte ricevute")}
          </div>
        </>
      ) : (
        <>
          <dl className={storico ? "sr-wallet-eventi" : "sr-wallet-dati"}>
            {storico ? (
              <>
                <Campo label="Emissione" valore={bene.emissione + " · " + bene.emittente} />
                {bene.eventi.map(([tipo, data], i) => <Campo key={i} label={tipo} valore={data} />)}
              </>
            ) : (
              <>
                <Campo label="Numero di serie" valore={bene.seriale} />
                <Campo label="Stato del certificato" valore={bene.stato} />
                <Campo label="Ente emittente · Data di emissione" valore={bene.emittente + " · " + bene.emissione} />
              </>
            )}
          </dl>
          {!storico && (
            <div className="sr-wallet-azioni">
              <button className="sr-wallet-link" onClick={() => apri(bene, true)}>Vedi cronologia</button>
              {anteprima(rubato ? "Revoca segnalazione" : bene.stato === "Attivo"
                ? "Avvia cessione" : "Dettagli offerta", true)}
              {rubato ? <p>La cessione è bloccata finché il furto è attivo.</p> : anteprima("Segnala furto")}
            </div>
          )}
          <button className="sr-wallet-indietro" onClick={() => apri(storico ? bene : null)}>
            {storico ? "Torna al certificato" : "Torna ai miei certificati"}
          </button>
        </>
      )}
      <footer>Dati dimostrativi</footer>
      <dialog ref={dialogo} aria-labelledby="azione">
        <h2 id="azione">{azione}</h2>
        <p>Questa funzione non è ancora disponibile nell’anteprima. Nessuna operazione è stata inviata.</p>
        <button className="sr-wallet-primaria" onClick={() => dialogo.current?.close()}>Chiudi</button>
      </dialog>
    </main>
    <Navigazione attiva="portafoglio" tornaInizio={() => apri(null)} />
    </>
  );
}
