"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import type { OffertaRicevuta } from "../../lib/services/cessioni";
import type {
  PayloadFirmaAccettazione,
  RisultatoCompletamento,
  RisultatoVerifica,
} from "../../lib/services/completamentoCessione";
import { useSessione } from "../account/sessione";
import { api, ErroreApi, messaggio } from "../account/api";
import { Invito } from "../account/Profilo";
import Navigazione, { useInizioSezione, useProteggiOperazione } from "../Navigazione";
import Conferma, { Permesso } from "./Conferma";
import Fotocamera from "./Fotocamera";

const data = (v: string | number) => new Date(v).toLocaleString("it-IT");
const nome = (o: OffertaRicevuta) =>
  [o.marca, o.modello].filter(Boolean).join(" ").toUpperCase() || "Certificato digitale";

export default function Offerte({ contratto }: { contratto: string }) {
  const { profilo } = useSessione();
  const { versione, riparti } = useInizioSezione();
  if (!profilo) return <Invito attiva="offerte" />;
  return (
    <>
      <main className="sr-auth sr-scambi">
        <p className="sr-wallet-occhiello">Area personale</p>
        <h1>Offerte ricevute</h1>
        {profilo.indirizzoWallet ? (
          <Ricevute key={profilo.idUtente + profilo.indirizzoWallet + ":" + versione} contratto={contratto} />
        ) : (
          <Link className="sr-wallet-link" href="/account">
            Configura il wallet
          </Link>
        )}
        <Link href="/portafoglio" className="sr-ritorno">
          Torna al portafoglio
        </Link>
      </main>
      <Navigazione attiva="offerte" tornaInizio={riparti} />
    </>
  );
}

function Ricevute({ contratto }: { contratto: string }) {
  const { aggiorna } = useSessione();
  const [lista, mostra] = useState<OffertaRicevuta[] | null>(null);
  const [errore, avvisa] = useState("");
  const [versione, ricarica] = useState(0);
  const [offerta, apri] = useState<OffertaRicevuta | null>(null);
  const [esito, salva] = useState<RisultatoCompletamento | null>(null);
  function rinfresca() {
    apri(null);
    avvisa("");
    mostra(null);
    ricarica((v) => v + 1);
    window.scrollTo(0, 0);
  }
  useEffect(() => {
    let attivo = true;
    api<{ offerte: OffertaRicevuta[] }>("cessione/offerte")
      .then((r) => {
        if (attivo) mostra(r.offerte);
      })
      .catch((e) => {
        if (!attivo) return;
        if (e instanceof ErroreApi && e.stato === 401) aggiorna(null, e.message);
        else avvisa(messaggio(e));
      });
    return () => {
      attivo = false;
    };
  }, [versione, aggiorna]);
  if (offerta)
    return (
      <Dettaglio
        o={offerta}
        contratto={contratto}
        torna={rinfresca}
        fatto={(r) => {
          salva(r);
          rinfresca();
        }}
      />
    );
  return (
    <>
      {esito && (
        <aside role="status" className="sr-esito">
          <strong>
            Cessione completata · {esito.verificata ? "verificata" : "non verificata"}
          </strong>
          <details>
            <summary>Dettagli della transazione</summary>
            <code>{esito.txHash}</code>
          </details>
          <Link className="sr-wallet-link" href="/portafoglio">
            Vai ai miei certificati
          </Link>
        </aside>
      )}
      {errore ? (
        <p role="alert">{errore}</p>
      ) : !lista ? (
        <p role="status">Caricamento…</p>
      ) : !lista.length ? (
        <p>Non hai offerte attive. Per cedere un bene apri un certificato attivo nel portafoglio.</p>
      ) : (
        <ul>
          {lista.map((o) => (
            <li key={o.idCertificato}>
              <button
                className="sr-offerta"
                onClick={() => {
                  salva(null);
                  apri(o);
                  window.scrollTo(0, 0);
                }}
              >
                <small>{o.bloccataPerNonConformita ? "Bloccata" : "In cessione"}</small>
                <strong>{nome(o)}</strong>
                <span>{o.numeroDiSerie?.toUpperCase() || o.idCertificato}</span>
                <span>Scade il {data(o.scadenza)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {(lista || errore) && (
        <button className="sr-wallet-link" onClick={rinfresca}>
          Aggiorna offerte
        </button>
      )}
    </>
  );
}

type Props = {
  o: OffertaRicevuta;
  contratto: string;
  torna: () => void;
  fatto: (r: RisultatoCompletamento) => void;
};
function Dettaglio({ o, contratto, torna, fatto }: Props) {
  const { idCertificato } = o;
  const [fase, vai] = useState<"scelta" | "foto" | "firma">("scelta");
  const [rapporto, salva] = useState<RisultatoVerifica | null>(null);
  const [ora, tempo] = useState(() => Date.now());
  const [inVerifica, attendi] = useState(false);
  useProteggiOperazione(inVerifica, fase === "foto");
  useEffect(() => {
    const timer = setInterval(() => tempo(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const bloccata =
    o.bloccataPerNonConformita || rapporto?.cessioneBloccata || rapporto?.verdetto === "NON_CONFORME";
  const scaduta = ora >= Date.parse(o.scadenza);
  const daRipetere = rapporto && ora >= rapporto.scadenzaRapporto * 1000;
  const idRapporto = rapporto?.idRapporto ?? null;
  const dati = { idCertificato, idRapporto };
  return (
    <>
      <section className="sr-pass-account">
        <small>{o.categoria ?? "Certificato"}</small>
        <strong>{nome(o)}</strong>
        <code>{idCertificato}</code>
        <span>Serie · {o.numeroDiSerie?.toUpperCase() ?? "Non disponibile"}</span>
        <span>{o.nomeEmittente.toUpperCase()}</span>
        <span>Scade il {data(o.scadenza)}</span>
      </section>
      {rapporto && <Rapporto r={rapporto} />}
      {scaduta ? (
        <p role="alert">Offerta scaduta.</p>
      ) : bloccata ? (
        <p className="sr-allerta" role="alert">
          Cessione bloccata per non conformità fino alla scadenza.
        </p>
      ) : (
        <Permesso>
          {daRipetere ? (
            <>
              <p>Rapporto scaduto. Ripeti la verifica oppure continua senza verifica.</p>
              <button
                className="sr-wallet-link"
                onClick={() => {
                  salva(null);
                  vai("scelta");
                }}
              >
                Scegli come proseguire
              </button>
            </>
          ) : fase === "foto" ? (
            <>
              <Fotocamera
                pulsante="Verifica il bene"
                invia={async (modulo) => {
                  attendi(true);
                  try {
                    modulo.set("idCertificato", idCertificato);
                    const r = await api<RisultatoVerifica>("cessione/verifica", modulo);
                    if (
                      r.idCertificato !== idCertificato ||
                      !r.idRapporto ||
                      !["CONFORME", "INCERTO", "NON_CONFORME"].includes(r.verdetto)
                    )
                      throw new Error("Rapporto non valido. Aggiorna le offerte.");
                    salva(r);
                    vai("scelta");
                    window.scrollTo(0, 0);
                  } finally {
                    attendi(false);
                  }
                }}
              />
              <button className="sr-wallet-link" disabled={inVerifica} onClick={() => vai("scelta")}>
                Annulla gli scatti
              </button>
            </>
          ) : fase === "firma" ? (
            <Conferma
              contratto={contratto}
              titolo="Accetta la cessione"
              intento={{ tipo: "AccettazioneCessione", id: idCertificato, rapporto: idRapporto }}
              prepara={() => api<PayloadFirmaAccettazione>("cessione/completa/prepare", dati)}
              invia={async (firmaCompratore, p) => {
                if (!("scadenzaFirma" in p)) throw new ErroreApi(422, "Firma non valida.");
                fatto(
                  await api<RisultatoCompletamento>("cessione/completa/invia", {
                    ...dati,
                    scadenzaFirma: p.scadenzaFirma,
                    firmaCompratore,
                  }),
                );
              }}
              annulla={() => vai("scelta")}
            >
              <p>
                Il certificato passerà al tuo wallet. La cessione sarà registrata come{" "}
                <strong>{rapporto?.verdetto === "CONFORME" ? "verificata" : "non verificata"}</strong>.
              </p>
            </Conferma>
          ) : (
            <>
              {!rapporto &&
                (o.categoria?.toLowerCase() === "sneaker" ? (
                  <>
                    <p>
                      La verifica è facoltativa. Un esito non conforme blocca la cessione fino alla scadenza
                      dell’offerta.
                    </p>
                    <button className="sr-wallet-primaria" onClick={() => vai("foto")}>
                      Verifica con la fotocamera
                    </button>
                  </>
                ) : (
                  <p>Verifica fotografica non disponibile per questo certificato.</p>
                ))}
              <button
                className={rapporto ? "sr-wallet-primaria" : "sr-wallet-link"}
                onClick={() => vai("firma")}
              >
                {!rapporto
                  ? "Accetta senza verifica"
                  : rapporto.verdetto === "INCERTO"
                    ? "Accetta come non verificata"
                    : "Accetta con verifica"}
              </button>
            </>
          )}
        </Permesso>
      )}
      <button className="sr-ritorno" disabled={inVerifica} onClick={torna}>
        Tutte le offerte
      </button>
    </>
  );
}

function Rapporto({ r }: { r: RisultatoVerifica }) {
  return (
    <aside role="status">
      <h2>{{ CONFORME: "Conforme", INCERTO: "Incerto", NON_CONFORME: "Non conforme" }[r.verdetto]}</h2>
      <p>{r.motivo}</p>
      <p>
        <strong>Nota:</strong>{" "}
        {"la verifica visiva attesta la corrispondenza con l'esemplare registrato all'emissione e non l'autenticità materiale assoluta dell'oggetto."}
      </p>
      {r.numeroDiSerieLetto && <p>Codice letto · {r.numeroDiSerieLetto}</p>}
      {r.angolazioniDecisive?.length > 0 && (
        <p>Dettagli decisivi · {r.angolazioniDecisive.map((a) => a.replaceAll("_", " ")).join(", ")}</p>
      )}
      <p>Rapporto valido fino al {data(r.scadenzaRapporto * 1000)}</p>
      {Object.entries(r.mappeDifferenze ?? {}).map(([nome, jpeg]) => (
        <details key={nome}>
          <summary>Differenze · {nome.replaceAll("_", " ")}</summary>
          <Image
            unoptimized
            width={420}
            height={315}
            src={"data:image/jpeg;base64," + jpeg}
            alt={"Differenze " + nome}
          />
        </details>
      ))}
    </aside>
  );
}
