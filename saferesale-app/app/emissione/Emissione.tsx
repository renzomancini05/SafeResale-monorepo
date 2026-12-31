"use client";
import Link from "next/link";
import { useState } from "react";
import type { DatiOggetto, PayloadFirmaEmissione, RisultatoEmissione } from "../../lib/services/emissione";
import { useSessione } from "../account/sessione";
import { Invito } from "../account/Profilo";
import { api, ErroreApi } from "../account/api";
import Navigazione from "../Navigazione";
import Fotocamera from "../offerte/Fotocamera";
import Conferma, { Permesso } from "../offerte/Conferma";
import { emissione, type Intento } from "../offerte/firma";

export default function Emissione({ contratto }: { contratto: string }) {
  const { profilo } = useSessione();
  if (!profilo) return <Invito attiva="portafoglio" />;
  return (
    <>
      <main className="sr-auth sr-scambi">
        <p className="sr-wallet-occhiello">Area emittente</p>
        <h1>Emetti un certificato</h1>
        {profilo.emittenteApprovato && profilo.indirizzoWallet ? (
          <Permesso>
            <Procedura key={profilo.idUtente + profilo.indirizzoWallet} contratto={contratto} />
          </Permesso>
        ) : (
          <Link className="sr-wallet-link" href="/account">
            Richiedi l’abilitazione come emittente
          </Link>
        )}
        <Link href="/portafoglio" className="sr-ritorno">
          Torna al portafoglio
        </Link>
      </main>
      <Navigazione attiva="portafoglio" />
    </>
  );
}

const campi = [
  ["marca", "Marca"],
  ["modello", "Modello"],
  ["numeroDiSerie", "Numero di serie"],
] as const;
function Procedura({ contratto }: { contratto: string }) {
  const [bene, salva] = useState<DatiOggetto | null>(null);
  const [pronta, prepara] = useState<{
    modulo: FormData;
    dati: PayloadFirmaEmissione;
    intento: Intento;
  } | null>(null);
  const [esito, conferma] = useState<RisultatoEmissione | null>(null);
  const [errore, avvisa] = useState("");
  const [inControllo, controlla] = useState(false);
  const [modifica, cambia] = useState(true);
  if (esito)
    return (
      <aside role="status" className="sr-esito">
        <h2>Certificato emesso</h2>
        <p>Il bene è attivo nel tuo portafoglio.</p>
        <code>{esito.idCertificato}</code>
        <p>Transazione</p>
        <code>{esito.txHash}</code>
        <button
          className="sr-wallet-primaria"
          onClick={() => {
            salva(null);
            conferma(null);
            cambia(true);
          }}
        >
          Emetti un altro certificato
        </button>
      </aside>
    );
  if (modifica || !bene)
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const leggi = (k: string) => String(f.get(k)).trim().replace(/\s+/g, " ").toLowerCase();
          if (campi.some(([k]) => !leggi(k))) return avvisa("Compila tutti i campi.");
          salva({
            marca: leggi("marca"),
            modello: leggi("modello"),
            numeroDiSerie: leggi("numeroDiSerie"),
            categoria: "sneaker",
          });
          cambia(false);
          avvisa("");
        }}
      >
        <aside>
          Categoria · Sneaker
          <br />
          Fotograferai la scarpa destra da cinque angolazioni. Le foto di riferimento saranno archiviate
          nello storage privato.
        </aside>
        {campi.map(([k, t]) => (
          <label key={k}>
            {t}
            <input name={k} defaultValue={bene?.[k]} required maxLength={120} autoCorrect="off" />
          </label>
        ))}
        {errore && <p role="alert">{errore}</p>}
        <button className="sr-wallet-primaria">Continua con le foto</button>
      </form>
    );
  return (
    <>
      <aside>
        <strong>
          {bene.marca.toUpperCase()} · {bene.modello.toUpperCase()}
        </strong>
        <br />
        {bene.numeroDiSerie.toUpperCase()}
      </aside>
      <div hidden={!!pronta}>
        <Fotocamera
          pulsante="Controlla qualità e dati"
          invia={async (modulo, immagini) => {
            Object.entries(bene).forEach(([k, v]) => modulo.set(k, v));
            controlla(true);
            try {
              const intento = await emissione(bene, immagini);
              const dati = await api<PayloadFirmaEmissione>("emissione/prepare", modulo);
              prepara({ intento, dati, modulo });
            } finally {
              controlla(false);
            }
          }}
        />
        <button className="sr-ritorno" disabled={inControllo} onClick={() => cambia(true)}>
          Modifica dati e ripeti gli scatti
        </button>
      </div>
      {pronta && (
        <Conferma
          contratto={contratto}
          titolo="Conferma emissione"
          intento={pronta.intento}
          prepara={async () => pronta.dati}
          annulla={() => prepara(null)}
          invia={async (firmaEmittente) => {
            const { modulo, dati } = pronta;
            if (dati.scadenzaFirma <= Date.now() / 1000)
              throw new ErroreApi(422, "Firma scaduta. Annulla e ricontrolla le foto.");
            modulo.set("scadenzaFirma", String(dati.scadenzaFirma));
            modulo.set("firmaEmittente", firmaEmittente);
            conferma(await api<RisultatoEmissione>("emissione/invia", modulo));
            prepara(null);
          }}
        >
          <p>
            Cinque foto accettate. Firma entro le{" "}
            {new Date(pronta.dati.scadenzaFirma * 1000).toLocaleTimeString("it-IT")}.
          </p>
        </Conferma>
      )}
    </>
  );
}
