"use client";

import { useRef, useState, type FormEvent } from "react";
import type { CertificatoPubblico, TipoEventoStorico } from "../../lib/services/consultazionePubblica";
import { perCodice, perDati } from "./consulta";
import { messaggio } from "../account/api";
import Navigazione from "../Navigazione";

const eventi: Record<TipoEventoStorico, string> = {
  EMISSIONE: "Emissione",
  CESSIONE_VERIFICATA: "Cessione verificata",
  CESSIONE_NON_VERIFICATA: "Cessione non verificata",
  SEGNALAZIONE_FURTO: "Furto segnalato",
  REVOCA_FURTO: "Segnalazione revocata",
  ANOMALIA: "Anomalia registrata",
};
const data = (iso: string) => new Date(iso).toLocaleString("it-IT", { dateStyle: "medium", timeStyle: "short" });
const campi = [["marca","Marca"], ["modello","Modello"], ["numeroDiSerie","Numero di serie"]] as const;

export default function Registro() {
  const [perId, cambia] = useState(false);
  const [bene, seleziona] = useState<CertificatoPubblico | null>(null);
  const [storico, mostra] = useState(false);
  const [errore, segnala] = useState("");
  const [attesa, attendi] = useState(false);
  const titolo = useRef<HTMLHeadingElement>(null);
  const richiesta = useRef(0);

  function apri(scelta: CertificatoPubblico | null, dettagli = false) {
    richiesta.current++;
    attendi(false);
    seleziona(scelta);
    mostra(dettagli);
    segnala("");
    requestAnimationFrame(() => { titolo.current?.focus(); window.scrollTo(0, 0); });
  }

  async function cerca(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (attesa) return;
    const valori = new FormData(e.currentTarget);
    const parametri = new URLSearchParams();
    for (const [k,v] of valori) parametri.set(k, String(v).trim());
    const id = parametri.get("id") ?? "";
    if (perId && !/^0x[0-9a-f]{64}$/i.test(id)) {
      segnala("Inserisci l’ID completo, con 0x e 64 cifre esadecimali.");
      return;
    }
    const numero = ++richiesta.current;
    segnala("");
    attendi(true);
    try {
      const certificato = await (perId ? perCodice(id) : perDati(parametri));
      if (numero === richiesta.current) apri(certificato);
    } catch (errore) {
      if (numero === richiesta.current) segnala(messaggio(errore));
    } finally {
      if (numero === richiesta.current) attendi(false);
    }
  }

  const stato = bene?.stato === "InCessione" ? "In cessione" : bene?.stato;
  return <div className="sr-public">
    <main>
      {stato === "Rubato" && <p className="sr-allerta" role="alert">Furto segnalato. La cessione è bloccata.</p>}
      <p className="sr-voce">Registro pubblico</p>
      <h1 tabIndex={-1} ref={titolo}>{!bene ? "Cerca un certificato" : storico ? "Storico del bene" : bene.modello ?? "Certificato digitale"}</h1>
      {!bene ? <>
        <p className="sr-sottotitolo">{perId ? "Inserisci il codice del certificato." : "Rispetta maiuscole e minuscole riportate sul bene."}</p>
        <div className="sr-pass"><span>Registro pubblico</span><strong>Certificati SafeResale</strong><code>ERC-721 · Consultazione libera</code></div>
        <form key={String(perId)} onSubmit={cerca}>
          {perId ? <label>ID certificato<input required name="id" placeholder="0x…" autoCorrect="off" autoCapitalize="none" spellCheck={false}/></label>
            : campi.map(([k,label]) => <label key={k}>{label}
              <input id={k} name={k} required autoCorrect="off" autoCapitalize="none" spellCheck={false} autoComplete="off" />
            </label>)}
          {errore && <p role="alert" className="sr-errore">{errore}</p>}
          <button disabled={attesa} className="sr-avanti">{attesa ? "Ricerca…" : "Cerca nel registro"}</button>
          <button disabled={attesa} className="sr-torna" type="button" onClick={() => { cambia(!perId); segnala(""); }}>
            {perId ? "Cerca con i dati del bene" : "Cerca per ID certificato"}
          </button>
        </form>
      </> : storico ? <>
        <p className="sr-sottotitolo">{bene.modello ?? "Certificato digitale"} · Dal più recente</p>
        <ol>{bene.cronologia.slice().reverse().map((evento,i) => <li key={i}>
          <small>{data(evento.data)}</small><h2>{eventi[evento.tipo]}</h2>
          {evento.dettaglio && <p>{evento.dettaglio}</p>}
        </li>)}</ol>
        {!bene.cronologia.length && <p>Nessun evento disponibile.</p>}
        <button className="sr-torna" onClick={() => apri(bene)}>Torna al certificato</button>
      </> : <>
        <div className="sr-pass"><span>{bene.categoria ?? "Certificato ERC-721"}</span>
          <strong>{bene.marca ?? "ID certificato"}</strong><code>{bene.idCertificato}</code></div>
        <b data-stato={stato}>{stato}</b>
        <dl>
          <div><dt>Numero di serie</dt><dd>{bene.numeroDiSerie ?? "Non disponibile"}</dd></div>
          <div><dt>Emittente</dt><dd>{bene.nomeEmittente}</dd></div>
          <div><dt>Emissione</dt><dd>{data(bene.dataEmissione)}</dd></div>
          <div><dt>Passaggi di proprietà</dt><dd>{bene.numeroPassaggi}</dd></div>
        </dl>
        <button className="sr-avanti" onClick={() => apri(bene,true)}>Consulta lo storico</button>
        <button className="sr-torna" onClick={() => apri(null)}>Nuova ricerca</button>
      </>}
    </main>
    <Navigazione attiva="registro" tornaInizio={() => apri(null)} />
  </div>;
}
