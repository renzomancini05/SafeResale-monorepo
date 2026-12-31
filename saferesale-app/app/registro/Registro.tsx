"use client";

import { useRef, useState, type FormEvent } from "react";
import type { CertificatoPubblico, TipoEventoStorico } from "../../lib/services/consultazionePubblica";
import { perCodice, perDati } from "./consulta";
import { messaggio } from "../account/api";
import Navigazione, { useInizioSezione } from "../Navigazione";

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

type Props = { azioni?: React.ReactNode; iniziale?: CertificatoPubblico; torna?: () => void };

export default function Registro(props: Props) {
  const { versione } = useInizioSezione();
  return <Consultazione key={versione} {...props} />;
}

function Consultazione({ iniziale, torna, azioni }: Props) {
  const [metodo, impostaMetodo] = useState<"dati" | "id">("dati");
  const [bene, seleziona] = useState<CertificatoPubblico | null>(iniziale ?? null);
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
    const perId = parametri.has("id");
    impostaMetodo(perId ? "id" : "dati");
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
      {stato === "Rubato" && (
        <p className="sr-allerta" role="alert">
          {torna
            ? "Furto segnalato. La cessione è bloccata."
            : "Questo bene è stato segnalato come rubato."}
        </p>
      )}
      <p className="sr-voce">Registro pubblico</p>
      <h1 tabIndex={-1} ref={titolo}>{!bene ? "Cerca un certificato" : storico ? "Storico del bene" : bene.modello?.toUpperCase() ?? "Certificato digitale"}</h1>
      {!bene ? <>
        <p className="sr-sottotitolo">Usa i dati del bene oppure l’ID del certificato.</p>
        <form className="sr-ricerca" aria-label="Ricerca per dati del bene" onSubmit={cerca}>
          <div className="sr-dati-bene">
            {campi.map(([k,label]) => <label key={k}>{label}
              <input id={k} name={k} required autoCorrect="off" autoCapitalize="none" spellCheck={false} autoComplete="off" />
            </label>)}
          </div>
          {metodo === "dati" && errore && <p role="alert" className="sr-errore">{errore}</p>}
          <button type="submit" disabled={attesa} className="sr-cerca">
            <Lente />{attesa && metodo === "dati" ? "Ricerca…" : "Cerca nel registro"}
          </button>
        </form>
        <div className="sr-oppure">oppure</div>
        <form className="sr-ricerca" aria-label="Ricerca per ID certificato" onSubmit={cerca}>
          <label>ID certificato
            <input required name="id" placeholder="0x…" autoCorrect="off" autoCapitalize="none" spellCheck={false} autoComplete="off" />
          </label>
          {metodo === "id" && errore && <p role="alert" className="sr-errore">{errore}</p>}
          <button type="submit" disabled={attesa} className="sr-cerca sr-cerca-id">
            <Lente />{attesa && metodo === "id" ? "Ricerca…" : "Cerca nel registro"}
          </button>
        </form>
      </> : storico ? <>
        <p className="sr-sottotitolo">{bene.modello?.toUpperCase() ?? "Certificato digitale"} · Dal più recente</p>
        <ol>{bene.cronologia.slice().reverse().map((evento,i) => <li key={i}>
          <small>{data(evento.data)}</small><h2>{eventi[evento.tipo]}</h2>
          {evento.dettaglio && <p>{evento.dettaglio}</p>}
        </li>)}</ol>
        {!bene.cronologia.length && <p>Nessun evento disponibile.</p>}
        <button className="sr-torna" onClick={() => apri(bene)}>Torna al certificato</button>
      </> : <>
        <div className="sr-pass"><span>{bene.categoria ?? "Certificato ERC-721"}</span>
          <strong>{bene.marca?.toUpperCase() ?? "ID certificato"}</strong><code>{bene.idCertificato}</code></div>
        <b data-stato={stato}>{stato}</b>
        <dl>
          <div><dt>Numero di serie</dt><dd>{bene.numeroDiSerie?.toUpperCase() ?? "Non disponibile"}</dd></div>
          <div><dt>Emittente</dt><dd>{bene.nomeEmittente.toUpperCase()}</dd></div>
          <div><dt>Emissione</dt><dd>{data(bene.dataEmissione)}</dd></div>
          <div><dt>Passaggi di proprietà</dt><dd>{bene.numeroPassaggi}</dd></div>
        </dl>
        <button className="sr-avanti" onClick={() => apri(bene,true)}>Consulta lo storico</button>
        {azioni}
        <button className="sr-torna" onClick={torna ?? (() => apri(null))}>{torna ? "Torna al portafoglio" : "Nuova ricerca"}</button>
      </>}
    </main>
    <Navigazione attiva={torna ? "portafoglio" : "registro"} tornaInizio={torna ?? (() => apri(null))} />
  </div>;
}

function Lente() {
  return <svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24"
    fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round">
    <circle cx="10.5" cy="10.5" r="7" />
    <path d="m16 16 5 5" />
  </svg>;
}
