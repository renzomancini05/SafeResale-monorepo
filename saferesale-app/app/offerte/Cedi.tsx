"use client";
import { useState } from "react";
import { isAddress, zeroAddress } from "viem";
import type { PayloadFirmaOfferta, RisultatoAvvioCessione } from "../../lib/services/cessioni";
import { useSessione } from "../account/sessione";
import { api } from "../account/api";
import Conferma, { Permesso } from "./Conferma";

export default function Cedi({
  idCertificato,
  contratto,
  fatto,
}: {
  idCertificato: string;
  contratto: string;
  fatto: (esito: RisultatoAvvioCessione) => void;
}) {
  const { profilo } = useSessione();
  const [aperto, apri] = useState(false);
  const [errore, avvisa] = useState("");
  const [dati, salva] = useState<{ compratore: string; scadenzaOfferta: number } | null>(null);
  if (!aperto)
    return (
      <button className="sr-avanti" onClick={() => apri(true)}>
        Avvia cessione
      </button>
    );
  if (dati)
    return (
      <Conferma
        titolo="Conferma offerta"
        contratto={contratto}
        intento={{
          tipo: "OffertaCessione",
          id: idCertificato,
          destinatario: dati.compratore,
          fine: dati.scadenzaOfferta,
        }}
        prepara={() => api<PayloadFirmaOfferta>("cessione/offerta/prepare", { idCertificato, ...dati })}
        invia={async (firmaVenditore) =>
          fatto(
            await api<RisultatoAvvioCessione>("cessione/offerta/invia", {
              idCertificato,
              ...dati,
              firmaVenditore,
            }),
          )
        }
        annulla={() => salva(null)}
      >
        <p>Destinatario</p>
        <code>{dati.compratore}</code>
        <p>
          Scade il {new Date(dati.scadenzaOfferta * 1000).toLocaleString("it-IT")}. Il certificato passerà
          al compratore solo dopo la sua accettazione.
        </p>
      </Conferma>
    );
  return (
    <Permesso>
      <form
        className="sr-conferma"
        onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          const indirizzo = String(form.get("compratore")).trim();
          if (!isAddress(indirizzo) || indirizzo.toLowerCase() === zeroAddress)
            return avvisa("Controlla l’indirizzo del compratore.");
          const compratore = indirizzo.toLowerCase();
          if (compratore === profilo?.indirizzoWallet?.toLowerCase())
            return avvisa("Indica un wallet diverso dal tuo.");
          const scadenzaOfferta = Math.floor(Date.parse(String(form.get("fine"))) / 1000);
          const durata = scadenzaOfferta - Date.now() / 1000;
          if (!Number.isFinite(durata) || durata <= 0 || durata > 604800)
            return avvisa("Scegli una scadenza futura entro 7 giorni.");
          avvisa("");
          salva({ compratore, scadenzaOfferta });
        }}
      >
        <h2>Avvia cessione</h2>
        <label>
          Wallet del compratore
          <input required name="compratore" autoCapitalize="none" spellCheck={false} placeholder="0x…" />
        </label>
        <label>
          Scadenza entro 7 giorni
          <input type="datetime-local" name="fine" required />
        </label>
        {errore && <p role="alert">{errore}</p>}
        <button className="sr-avanti">Controlla offerta</button>
        <button className="sr-torna" type="button" onClick={() => apri(false)}>
          Annulla
        </button>
      </form>
    </Permesso>
  );
}
