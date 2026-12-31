"use client";
import { useEffect, useRef, useState } from "react";
import Cedi from "../offerte/Cedi";
import type {RisultatoAvvioCessione} from "../../lib/services/cessioni";
import Furto from "./Furto";
import type { RisultatoAzioneFurto } from "../../lib/services/furto";
import Link from "next/link";
import type { CertificatoPosseduto } from "../../lib/services/certificatiUtente";
import type { CertificatoPubblico } from "../../lib/services/consultazionePubblica";
import AreaPersonale from "../account/Profilo";
import { api, ErroreApi, messaggio } from "../account/api";
import { useSessione } from "../account/sessione";
import Navigazione, { useInizioSezione } from "../Navigazione";
import Registro from "../registro/Registro";
import { perCodice } from "../registro/consulta";
import "../registro/registro.css";

export default function Portafoglio({ contratto }: { contratto: string }) {
  const { versione } = useInizioSezione();
  const { profilo, caricamento } = useSessione();
  if (caricamento || !profilo?.indirizzoWallet) return <AreaPersonale attiva="portafoglio" />;
  return <Elenco key={profilo.idUtente + profilo.indirizzoWallet + versione}
    contratto={contratto} email={profilo.email} wallet={profilo.indirizzoWallet} />;
}

const stati = { Attivo: "Attivo", InCessione: "In cessione", Rubato: "Rubato" };

function Elenco({ email, wallet, contratto }: { contratto: string; email: string; wallet: string }) {
  const { aggiorna, profilo } = useSessione();
  const [esito, conferma] = useState<RisultatoAzioneFurto | RisultatoAvvioCessione | null>(null);
  const [lista, imposta] = useState<CertificatoPosseduto[] | null>(null);
  const [filtro, filtra] = useState("");
  const [errore, segnala] = useState("");
  const [versione, ricarica] = useState(0);
  const [dettaglio, mostra] = useState<CertificatoPubblico | null>(null);
  const [apertura, apri] = useState("");
  const richiesta = useRef(0);

  useEffect(() => {
    let attivo = true;
    api<{ certificati: CertificatoPosseduto[] }>("certificati/miei")
      .then(({ certificati }) => {
        if (!Array.isArray(certificati)) throw new ErroreApi(500, "Elenco non disponibile.");
        if (attivo) imposta(certificati);
      })
      .catch(e => {
        if (!attivo) return;
        if (e instanceof ErroreApi && e.stato === 401) aggiorna(null, e.message);
        else segnala(messaggio(e));
      });
    return () => { attivo = false; };
  }, [aggiorna, versione]);

  function aggiornaLista() {
    richiesta.current++;
    apri("");
    mostra(null);
    segnala("");
    imposta(null);
    ricarica(v => v + 1);
    window.scrollTo(0, 0);
  }

  async function consulta(id: string) {
    conferma(null);
    const numero = ++richiesta.current;
    apri(id);
    segnala("");
    try {
      const certificato = await perCodice(id);
      if (numero !== richiesta.current) return;
      mostra(certificato);
      window.scrollTo(0, 0);
    } catch (e) {
      if (numero === richiesta.current) segnala(messaggio(e));
    } finally {
      if (numero === richiesta.current) apri("");
    }
  }

  if (dettaglio) return <Registro iniziale={dettaglio} torna={aggiornaLista}
    azioni={<>
      {dettaglio.stato==="Attivo" && <Cedi idCertificato={dettaglio.idCertificato} contratto={contratto}
        fatto={r=>{conferma(r);filtra("");aggiornaLista();}}/>}
      <Furto contratto={contratto} bene={dettaglio} completata={risposta => {
      conferma(risposta);
      filtra("");
      aggiornaLista();
    }} /></>} />;
  const visibili = lista?.filter(c => !filtro || c.stato === filtro);
  return <>
    <main className="sr-auth">
      <p className="sr-wallet-occhiello">Portafoglio</p>
      <h1>I miei certificati</h1>
      <section className="sr-pass-account">
        <small>Wallet associato</small>
        <strong>{email}</strong>
        <code>{wallet}</code>
      </section>
      {esito && <aside role="status" className="sr-esito">
        <strong>{"compratore" in esito ? "Offerta inviata. Il certificato è in cessione." : esito.esito === "RUBATO" ? "Furto segnalato." : esito.esito === "REVOCATO"
          ? "Segnalazione revocata." : "Anomalia registrata. La cessione resta aperta."}</strong>
        <details><summary>Dettagli della transazione</summary><code>{esito.txHash}</code></details>
      </aside>}
      {profilo?.emittenteApprovato && <Link className="sr-wallet-primaria" href="/emissione">Emetti un certificato</Link>}
      {!lista && !errore && <p role="status">Caricamento dei certificati…</p>}
      {lista?.length === 0 && <aside>Questo wallet non possiede ancora certificati.</aside>}
      {lista && lista.length > 0 && <>
        <div className="sr-filtri">
          <label htmlFor="filtro-stato">Stato del certificato</label>
          <select id="filtro-stato" value={filtro} disabled={!!apertura}
            onChange={e => { filtra(e.target.value); segnala(""); }}>
            <option value="">Tutti ({lista.length})</option>
            {Object.entries(stati).map(([k,v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
        {!visibili?.length && <aside>Nessun certificato con questo stato.</aside>}
        <ul className="sr-wallet-lista">
          {visibili?.map(c => {
            const id = c.idCertificato;
            const nome = [c.marca, c.modello].filter(Boolean).join(" ").toUpperCase();
            return <li key={id}>
              <button className="sr-wallet-card" disabled={!!apertura} onClick={() => consulta(id)}>
                <span><small>{c.categoria || "Certificato digitale"}</small>
                  <strong>{nome || "Certificato"}</strong>
                  {apertura === id ? "Apertura…" : c.numeroDiSerie?.toUpperCase() || id.slice(0,8) + "…" + id.slice(-6)}
                </span>
                <b data-stato={stati[c.stato]}>{stati[c.stato]}</b>
              </button>
            </li>;
          })}
        </ul>
      </>}
      {errore && <p role="alert">{errore}</p>}
      {(lista || errore) && <button className="sr-wallet-link" onClick={aggiornaLista}>
        {errore && !lista ? "Riprova" : "Aggiorna elenco"}
      </button>}
      <Link href="/registro" className="sr-wallet-primaria">Cerca nel registro</Link>
      <Link href="/offerte" className="sr-wallet-link">Offerte e cessioni</Link>
      <Link href="/account" className="sr-wallet-link">Account e wallet</Link>
    </main>
    <Navigazione attiva="portafoglio" tornaInizio={() => { filtra(""); aggiornaLista(); }} />
  </>;
}
