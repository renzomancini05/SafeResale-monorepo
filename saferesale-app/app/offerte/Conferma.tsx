"use client";
import { useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useProteggiOperazione } from "../Navigazione";
import { useSessione } from "../account/sessione";
import { ErroreApi, messaggio } from "../account/api";
import { disponibile } from "../account/wallet";
import { firma, type Intento, type Preparazione } from "./firma";

export function Permesso({ children }: { children: ReactNode }) {
  const { profilo: p } = useSessione();
  if (typeof window === "undefined" || !window.isSecureContext || !window.crypto?.subtle)
    return <p>Per firmare, apri SafeResale con una connessione sicura.</p>;
  if (!p?.indirizzoWallet || !disponibile(p.idUtente, p.indirizzoWallet))
    return (
      <Link href="/account" className="sr-wallet-link">
        Configura o ripristina il wallet
      </Link>
    );

  return <>{children}</>;
}

type Props = {
  contratto: string;
  titolo: string;
  intento: Intento;
  children: ReactNode;
  prepara: () => Promise<Preparazione>;
  invia: (firma: string, dati: Preparazione) => Promise<void>;
  annulla: () => void;
};

export default function Conferma({ contratto, titolo, intento, children, prepara, invia, annulla }: Props) {
  const { profilo, aggiorna } = useSessione();
  const [errore, segnala] = useState("");
  const [fase, imposta] = useState("");
  useProteggiOperazione(!!fase);
  const modulo = useRef<HTMLFormElement>(null);
  return (
    <Permesso>
      <form
        className="sr-conferma"
        ref={modulo}
        onSubmit={async (e) => {
          e.preventDefault();
          if (fase || !profilo) return;
          const input = e.currentTarget.querySelector("input")!;
          const pin = input.value;
          input.value = "";
          let inviata = false;
          segnala("");
          try {
            imposta("Verifica dei dati…");
            const dati = await prepara();
            if (!modulo.current) return;
            imposta("Firma in corso...");
            const sig = await firma(dati, intento, profilo, contratto, pin);
            if (!modulo.current || !modulo.current.getClientRects().length) return;
            imposta("Conferma sulla blockchain…");
            inviata = true;
            await invia(sig, dati);
          } catch (e) {
            if (e instanceof ErroreApi && e.stato === 401) aggiorna(null, e.message);
            else
              segnala(
                inviata && (!(e instanceof ErroreApi) || e.stato >= 500)
                  ? "Esito non confermato. Controlla il registro prima di riprovare."
                  : messaggio(e),
              );
          } finally {
            imposta("");
          }
        }}
      >
        <h2>{titolo}</h2>
        {children}
        <code>{intento.id}</code>
        <label>
          PIN del wallet
          <input
            type="password"
            autoComplete="off"
            inputMode="numeric"
            pattern="[0-9]{6}"
            maxLength={6}
            required
            disabled={!!fase}
          />
        </label>
        {errore && <p role="alert">{errore}</p>}
        <button className="sr-wallet-primaria" disabled={!!fase}>
          {fase || "Firma e conferma"}
        </button>
        <button className="sr-wallet-link" type="button" disabled={!!fase} onClick={annulla}>
          Annulla
        </button>
      </form>
    </Permesso>
  );
}
