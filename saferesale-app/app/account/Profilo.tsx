"use client";

import Link from "next/link";
import { useState } from "react";
import { useSessione } from "./sessione";
import { api, ErroreApi, messaggio, type Profilo } from "./api";
import Configura from "./Configura";
import { disponibile } from "./wallet";
import Navigazione from "../Navigazione";

type Sezione = { attiva?: "portafoglio" | "offerte" };

export function Invito({ attiva }: Sezione) {
  const { avviso } = useSessione();
  return <>
    <main className="sr-auth">
      <p className="sr-wallet-occhiello">{attiva ?? "Area personale"}</p>
      <h1>Accedi al tuo account</h1>
      <p>{attiva === "offerte" ? "Accedi per consultare le offerte e gestire le cessioni."
        : "Accedi per consultare i certificati del tuo portafoglio."}</p>
      {avviso && <aside role="status">
        {avviso}
        <button type="button" className="sr-wallet-link" onClick={() => window.location.reload()}>Riprova</button>
      </aside>}
      <Link href="/accesso" className="sr-wallet-primaria">Accedi</Link>
      <Link href="/registrazione" className="sr-wallet-link">Registrati</Link>
      <Link href="/registro" className="sr-ritorno">Registro pubblico</Link>
    </main>
    <Navigazione attiva={attiva} />
  </>;
}

function Richiesta() {
  const { aggiorna } = useSessione();
  const [stato, cambia] = useState("pronta");
  const [errore, segnala] = useState("");
  if (stato === "inviata") return <p role="status">Richiesta inviata. Attendi l’approvazione.</p>;
  return <details>
    <summary className="sr-wallet-link">Richiedi ruolo emittente</summary>
    <form method="post" onSubmit={async e => {
      e.preventDefault();
      const dati = new FormData(e.currentTarget);
      cambia("invio");
      segnala("");
      try {
        await api("emittenti/richiesta", Object.fromEntries(dati));
        cambia("inviata");
      } catch (err) {
        if (err instanceof ErroreApi && err.stato === 401) aggiorna(null, err.message);
        segnala(messaggio(err));
        cambia("pronta");
      }
    }}>
      <label htmlFor="azienda">Ragione sociale</label>
      <input id="azienda" name="ragioneSociale" required maxLength={255} />
      <label htmlFor="iva">Partita IVA</label>
      <input id="iva" name="partitaIva" required maxLength={32} />
      {errore && <p role="alert">{errore}</p>}
      <button className="sr-wallet-primaria" disabled={stato === "invio"}>Invia richiesta</button>
    </form>
  </details>;
}

export function pronto(p: Profilo) {
  return !!p.indirizzoWallet && disponibile(p.idUtente, p.indirizzoWallet);
}

export default function AreaPersonale({ attiva }: Sezione) {
  const { profilo, aggiorna } = useSessione();
  const [uscita, esci] = useState(false);
  const [salvataggio, salva] = useState(false);
  const [nota, informa] = useState("");
  if (!profilo) return <Invito attiva={attiva} />;
  const sicuro = typeof window !== "undefined" && window.isSecureContext && !!window.crypto?.subtle;
  async function termina() {
    if (uscita || salvataggio) return;
    esci(true);
    informa("");
    try {
      await api("auth/logout", {});
    } catch (e) {
      if (!(e instanceof ErroreApi && e.stato === 401)) { esci(false); return informa(messaggio(e)); }
    }
    aggiorna(null);
    // Elimina anche le viste conservate dal router per il profilo precedente.
    window.location.replace("/accesso");
  }
  return <>
    <main className="sr-auth">
      <p className="sr-wallet-occhiello">Area personale</p>
      {pronto(profilo) || !sicuro ? <>
        <h1>{profilo.indirizzoWallet ? "Account e wallet" : "Configura il wallet"}</h1>
        <section className="sr-pass-account">
          <small>{profilo.emittenteApprovato ? "Emittente approvato" : "Account"}</small>
          <strong>{profilo.email}</strong>
          <small>Indirizzo pubblico</small>
          <code>{profilo.indirizzoWallet ?? "Wallet da configurare"}</code>
        </section>
        {!sicuro && !profilo.indirizzoWallet && <aside role="status">
          <strong>Accesso riuscito. Il wallet non è ancora stato creato.</strong>
          <p>Per continuare, apri SafeResale in HTTPS sul telefono oppure vai su
            {" "}<code>http://localhost:3000</code> sul Mac e accedi con la stessa email.</p>
          <p>Vedrai la procedura per generare le 12 parole e scegliere il PIN.</p>
        </aside>}
        {profilo.indirizzoWallet && profilo.emittenteApprovato && <Link className="sr-wallet-link" href="/emissione">Emetti un certificato</Link>}
        {profilo.indirizzoWallet && <Link className="sr-wallet-primaria" href="/portafoglio">I miei certificati</Link>}
        <Link className="sr-wallet-link" href="/registro">Consulta il registro pubblico</Link>
        {profilo.indirizzoWallet && !profilo.emittenteApprovato && <Richiesta key={profilo.idUtente} />}
      </> : <Configura key={profilo.idUtente + profilo.indirizzoWallet} utente={profilo} occupato={salva} uscita={uscita} />}
      {nota && <p role="alert">{nota}</p>}
      <button className="sr-esci" disabled={uscita || salvataggio} onClick={termina}>{uscita ? "Disconnessione…" : "Esci dalla sessione"}</button>
    </main>
    <Navigazione attiva={attiva ?? "portafoglio"} />
  </>;
}
