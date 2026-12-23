"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useSessione } from "./sessione";
import { esci } from "./anteprima";
import Navigazione from "../Navigazione";

export function Invito() {
  return <main className="sr-auth">
    <p className="sr-wallet-occhiello">Area personale</p>
    <h1>Accedi al tuo account</h1>
    <p>Per vedere il portafoglio accedi o crea un account di prova.</p>
    <Link href="/accesso" className="sr-wallet-primaria">Accedi</Link>
    <Link href="/registrazione" className="sr-wallet-link">Registrati</Link>
    <Link href="/registro" className="sr-ritorno">Registro pubblico</Link>
  </main>;
}

export default function AreaPersonale() {
  const { profilo, aggiorna } = useSessione();
  const router = useRouter();
  const [nota, informa] = useState("");
  if (!profilo) return <Invito />;
  const wallet = profilo.indirizzoWallet;
  async function termina() {
    try {
      await esci();
      aggiorna(null);
      router.replace("/accesso");
    } catch {
      informa("Uscita non riuscita. Riprova.");
    }
  }
  return <>
    <main className="sr-auth">
      <p className="sr-wallet-occhiello">Area personale</p>
      <h1>Account e wallet</h1>
      <p>Sessione di prova. Se ricarichi la pagina, dovrai accedere di nuovo.</p>
      <section className="sr-pass-account">
        <small>{profilo.emittenteApprovato ? "Emittente · Demo" : "Nuovo utente · Demo"}</small>
        <strong>{profilo.email}</strong>
        <small>{wallet ? "Indirizzo pubblico" : "Primo accesso"}</small>
        <code>{wallet ?? "Wallet da configurare"}</code>
      </section>
      {!wallet && <p>Configura il wallet su questo dispositivo per ricevere certificati.</p>}
      <button className={wallet ? "sr-wallet-link" : "sr-wallet-primaria"} onClick={() =>
        informa("Questa funzione sarà disponibile con il modulo wallet. Nessuna chiave è stata generata.")}>
        {wallet ? "Ripristina wallet su un nuovo dispositivo" : "Crea wallet"}
      </button>
      {nota && <p role="status">{nota}</p>}
      <Link className={wallet ? "sr-wallet-primaria" : "sr-wallet-link"} href="/portafoglio">I miei certificati</Link>
      <button type="button" className="sr-esci" onClick={termina}>Esci dalla sessione</button>
    </main>
    <Navigazione />
  </>;
}
