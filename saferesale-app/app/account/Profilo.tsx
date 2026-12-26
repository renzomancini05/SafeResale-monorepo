"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useSessione } from "./sessione";
import { api, ErroreApi, messaggio, type Profilo } from "./api";
import Configura from "./Configura";
import { disponibile } from "./wallet";
import Navigazione from "../Navigazione";

export function Invito() {
  return <main className="sr-auth">
    <p className="sr-wallet-occhiello">Area personale</p>
    <h1>Accedi al tuo account</h1>
    <p>Per vedere il portafoglio accedi o crea un account.</p>
    <Link href="/accesso" className="sr-wallet-primaria">Accedi</Link>
    <Link href="/registrazione" className="sr-wallet-link">Registrati</Link>
    <Link href="/registro" className="sr-ritorno">Registro pubblico</Link>
  </main>;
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

export default function AreaPersonale() {
  const { profilo, caricamento, aggiorna } = useSessione();
  const router = useRouter();
  const [nota, informa] = useState("");
  if (caricamento) return <main className="sr-auth">Verifica della sessione…</main>;
  if (!profilo) return <Invito />;
  const sicuro = typeof window !== "undefined" && window.isSecureContext && !!window.crypto?.subtle;
  async function termina() {
    try {
      await api("auth/logout", {});
    } catch (e) {
      if (!(e instanceof ErroreApi && e.stato === 401)) return informa(messaggio(e));
    }
    aggiorna(null);
    router.replace("/accesso");
  }
  return <>
    <main className="sr-auth">
      <p className="sr-wallet-occhiello">Area personale</p>
      {pronto(profilo) || !sicuro ? <>
        <h1>Account e wallet</h1>
        <section className="sr-pass-account">
          <small>{profilo.emittenteApprovato ? "Emittente approvato" : "Account"}</small>
          <strong>{profilo.email}</strong>
          <small>Indirizzo pubblico</small>
          <code>{profilo.indirizzoWallet ?? "Wallet da configurare"}</code>
        </section>
        {!sicuro && !profilo.indirizzoWallet && <aside role="status">
          Puoi consultare il registro. Per creare il wallet, apri SafeResale su localhost dal computer o in HTTPS.
        </aside>}
        {profilo.indirizzoWallet && <Link className="sr-wallet-primaria" href="/portafoglio">I miei certificati</Link>}
        <Link className="sr-wallet-link" href="/registro">Consulta il registro pubblico</Link>
        {profilo.indirizzoWallet && !profilo.emittenteApprovato && <Richiesta key={profilo.idUtente} />}
      </> : <Configura key={profilo.idUtente + profilo.indirizzoWallet} utente={profilo} />}
      {nota && <p role="alert">{nota}</p>}
      <button className="sr-esci" onClick={termina}>Esci dalla sessione</button>
    </main>
    <Navigazione />
  </>;
}
