"use client";
import { useState, type FormEvent } from "react";
import Link from "next/link";
import { isAddress, zeroAddress } from "viem";
import type { CertificatoPubblico } from "../../lib/services/consultazionePubblica";
import { useSessione } from "../account/sessione";
import { messaggio } from "../account/api";
import { Invito } from "../account/Profilo";
import { perCodice } from "../registro/consulta";
import Navigazione from "../Navigazione";
import Fotocamera from "./Fotocamera";

type Vista = "ricevi" | "cedi" | "foto";

export default function Offerte() {
  const { profilo, caricamento } = useSessione();
  if (caricamento) return <main className="sr-auth">Verifica della sessione…</main>;
  if (!profilo) return <Invito />;
  return <Pannello key={profilo.idUtente} wallet={profilo.indirizzoWallet} />;
}

function Pannello({ wallet }: { wallet: string | null }) {
  const [vista, scegli] = useState<Vista>("ricevi");
  return <>
    <main className="sr-auth sr-scambi">
      <p className="sr-wallet-occhiello">Area personale</p>
      <h1>Offerte e cessioni</h1>
      <div className="sr-scelta" role="group" aria-label="Operazione">
        {(["ricevi","cedi","foto"] as const).map((v,i) =>
          <button key={v} aria-pressed={vista === v} onClick={() => scegli(v)}>
            {["Ricevute","Cedi","Fotocamera"][i]}
          </button>)}
      </div>
      {vista === "foto" ? <Fotocamera /> : !wallet ? <>
        <aside>Configura il wallet per preparare una cessione.</aside>
        <Link className="sr-wallet-link" href="/account">Account e wallet</Link>
      </> : <Procedura key={vista} ricevi={vista === "ricevi"} wallet={wallet} />}
      <Link href="/portafoglio" className="sr-ritorno">Torna al portafoglio</Link>
    </main>
    <Navigazione attiva="offerte" />
  </>;
}

function Procedura({ ricevi, wallet }: { ricevi: boolean; wallet: string }) {
  const [bene, seleziona] = useState<CertificatoPubblico | null>(null);
  const [errore, segnala] = useState("");
  const [attesa, attendi] = useState(false);
  const [indirizzo, destinatario] = useState("");
  const [data, scadenza] = useState("");
  const [verifica, modifica] = useState(false);
  const [riepilogo, mostra] = useState(false);
  async function cerca(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (attesa) return;
    const id = String(new FormData(e.currentTarget).get("id")).trim();
    if (!/^0x[0-9a-f]{64}$/i.test(id)) return segnala("Inserisci 0x seguito da 64 cifre esadecimali.");
    attendi(true);
    segnala("");
    try { seleziona(await perCodice(id)); }
    catch (err) { segnala(messaggio(err)); }
    finally { attendi(false); }
  }
  function prepara(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!ricevi) {
      if (!isAddress(indirizzo) || indirizzo.toLowerCase() === zeroAddress)
        return segnala("Inserisci un indirizzo Ethereum valido.");
      if (indirizzo.toLowerCase() === wallet.toLowerCase())
        return segnala("Il compratore deve avere un wallet diverso dal tuo.");
      if (!(Date.parse(data) > Date.now())) return segnala("Scegli una scadenza futura.");
    }
    segnala("");
    mostra(true);
  }
  const ammesso = bene?.stato === (ricevi ? "InCessione" : "Attivo");
  return <>
    {!bene ? <>
      <h2>{ricevi ? "Offerte ricevute" : "Avvia una cessione"}</h2>
      <p>{ricevi ? "L’elenco delle offerte non è ancora disponibile. Puoi controllare lo stato di un certificato."
        : "Cerca un certificato attivo per preparare la proposta."}</p>
      <form onSubmit={cerca}>
        <label htmlFor="codice">ID certificato</label>
        <input id="codice" name="id" required autoCapitalize="none" autoCorrect="off" disabled={attesa} placeholder="0x…" />
        <button className="sr-wallet-primaria" disabled={attesa}>{attesa ? "Ricerca…" : "Controlla certificato"}</button>
      </form>
    </> : <>
      <section className="sr-pass-account">
        <small>{bene.stato === "InCessione" ? "In cessione" : bene.stato}</small>
        <strong>{[bene.marca,bene.modello].filter(Boolean).join(" ") || "Certificato digitale"}</strong>
        <code>{bene.idCertificato}</code>
      </section>
      {!ammesso ? <aside>{bene.stato === "Rubato" ? "Furto segnalato. La cessione è bloccata."
        : ricevi ? "Questo certificato non è in cessione." : "Questo certificato è già in cessione."}</aside>
      : <>
        <aside>Anteprima · Il registro pubblico non conferma chi sia il proprietario o il destinatario. Nessuna operazione sarà inviata.</aside>
        {riepilogo ? <>
          <h2>{ricevi ? "Riepilogo dell’accettazione" : "Riepilogo della proposta"}</h2>
          {ricevi ? <p>{verifica ? "Verifica visiva richiesta. Nessun verdetto disponibile." : "Cessione senza verifica visiva."}</p> :
          <dl><dt>Compratore</dt><dd>{indirizzo}</dd><dt>Scadenza locale</dt><dd>{new Date(data).toLocaleString("it-IT")}</dd></dl>}
          <aside>Firma e trasferimento saranno disponibili dopo il collegamento al servizio di cessione.</aside>
          <button className="sr-wallet-link" onClick={() => mostra(false)}>Modifica</button>
        </> : <form onSubmit={prepara}>
          {ricevi ? <>
            <h2>Come vuoi procedere?</h2>
            <label className="sr-check"><input type="checkbox" checked={verifica} onChange={e => modifica(e.target.checked)} />Richiedi verifica visiva</label>
            <p>{verifica ? "Gli scatti guidati si possono provare nella sezione Fotocamera." : "Senza verifica, la cessione risulterebbe non verificata."}</p>
          </> : <>
            <label htmlFor="dest">Wallet del compratore</label>
            <input id="dest" value={indirizzo} onChange={e => destinatario(e.target.value.trim())} placeholder="0x…" autoCorrect="off" autoCapitalize="none" required />
            <label htmlFor="fine">Scadenza dell’offerta · ora locale</label>
            <input id="fine" type="datetime-local" value={data} onChange={e => scadenza(e.target.value)} required />
          </>}
          <button className="sr-wallet-primaria">Vedi riepilogo</button>
        </form>}
      </>}
      <button className="sr-ritorno" onClick={() => { seleziona(null); segnala(""); mostra(false); destinatario(""); scadenza(""); modifica(false); }}>Cambia certificato</button>
    </>}
    {errore && <p role="alert">{errore}</p>}
  </>;
}
