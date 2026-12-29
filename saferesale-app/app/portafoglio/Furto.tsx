"use client";
import { useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { isAddress } from "viem";
import type { PayloadFirmaFurto, RisultatoAzioneFurto } from "../../lib/services/furto";
import type { CertificatoPosseduto } from "../../lib/services/certificatiUtente";
import { api, corrente, ErroreApi, messaggio } from "../account/api";
import { useSessione } from "../account/sessione";
import { disponibile, sblocca } from "../account/wallet";

const tipi = {
  AzioneFurto: [
    { name: "idCertificato", type: "uint256" },
    { name: "proprietario", type: "address" },
    { name: "segnala", type: "bool" },
    { name: "scadenza", type: "uint256" },
    { name: "nonce", type: "uint256" },
  ],
} as const;

type Props = {
  bene: CertificatoPosseduto;
  contratto: string;
  completata: (esito: RisultatoAzioneFurto) => void;
};

export default function Furto({ bene, contratto, completata }: Props) {
  const { profilo, aggiorna } = useSessione();
  const dialogo = useRef<HTMLDialogElement>(null);
  const [errore, segnalaErrore] = useState("");
  const [attesa, attendi] = useState(false);
  const { idCertificato, stato } = bene;
  const segnala = stato !== "Rubato";
  const titolo = segnala ? "Segnala furto" : "Revoca segnalazione";
  const wallet = profilo?.indirizzoWallet;
  if (!profilo || !wallet) return null;
  const id = profilo.idUtente;
  if (!window.isSecureContext || !window.crypto?.subtle)
    return <p className="sr-nota-furto">Per segnalare un furto o revocare la segnalazione, apri SafeResale con una connessione sicura.</p>;
  if (!disponibile(id, wallet))
    return <Link className="sr-torna" href="/account">Ripristina il wallet per firmare</Link>;

  async function invia(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (attesa || !wallet) return;
    const campo = e.currentTarget.querySelector("input")!;
    const pin = campo.value;
    campo.value = "";
    attendi(true);
    segnalaErrore("");
    let inviata = false;
    try {
      const sessione = await corrente();
      if (sessione.idUtente !== id || sessione.indirizzoWallet !== wallet) {
        aggiorna(sessione);
        return;
      }
      const payload = await api<PayloadFirmaFurto>("certificati/furto/prepare", { idCertificato, segnala });
      const { domain, message, primaryType } = payload.typedData;
      const { scadenzaFirma } = payload;
      // Firma solo l'azione confermata sul contratto configurato per Hardhat locale.
      if (primaryType !== "AzioneFurto" || domain.name !== "SafeResale" || domain.version !== "1" ||
          domain.chainId !== 31337 || !isAddress(contratto) ||
          domain.verifyingContract.toLowerCase() !== contratto.toLowerCase() ||
          payload.idCertificato !== idCertificato || message.idCertificato !== idCertificato ||
          message.proprietario.toLowerCase() !== wallet.toLowerCase() ||
          payload.segnala !== segnala || message.segnala !== segnala ||
          String(scadenzaFirma) !== message.scadenza || !Number.isSafeInteger(scadenzaFirma) ||
          scadenzaFirma <= Date.now()/1000 || !/^\d+$/.test(message.nonce)) {
        return segnalaErrore("Dati di firma inattesi o scaduti. Aggiorna il portafoglio e riprova.");
      }
      const account = await sblocca(id, wallet, pin).catch(() => null);
      if (!account) return segnalaErrore("PIN errato o wallet non accessibile su questo dispositivo.");
      if (!dialogo.current?.open) return;
      const firmaProprietario = await account.signTypedData({
        domain, types: tipi, primaryType,
        message: { idCertificato: BigInt(idCertificato), proprietario: account.address,
          segnala, scadenza: BigInt(scadenzaFirma), nonce: BigInt(message.nonce) },
      });
      if (!dialogo.current?.open) return;
      inviata = true;
      const esito = await api<RisultatoAzioneFurto>("certificati/furto/" + (segnala ? "segnala" : "revoca"),
        { idCertificato, scadenzaFirma, firmaProprietario });
      dialogo.current?.close();
      completata(esito);
    } catch (e) {
      if (e instanceof ErroreApi && e.stato === 401) aggiorna(null, e.message);
      else if (inviata && (!(e instanceof ErroreApi) || e.stato >= 500))
        segnalaErrore("Conferma non ricevuta. Controlla lo storico prima di riprovare.");
      else segnalaErrore(messaggio(e));
    } finally { attendi(false); }
  }

  return <>
    <button className="sr-furto" onClick={() => { segnalaErrore(""); dialogo.current?.showModal(); }}>{titolo}</button>
    <dialog className="sr-firma" ref={dialogo} aria-labelledby="titolo-firma"
      onCancel={e => { if (attesa) e.preventDefault(); }} onClose={e => e.currentTarget.querySelector("form")?.reset()}>
      <h2 id="titolo-firma">{titolo}</h2>
      <p>{!segnala ? "Il certificato tornerà attivo e potrà essere ceduto."
        : stato === "InCessione" ? "Se la cessione è ancora aperta, verrà registrata solo un’anomalia. Se è scaduta, il bene risulterà rubato."
        : "Il bene risulterà rubato e la cessione sarà bloccata."}</p>
      <code>{idCertificato}</code>
      <form onSubmit={invia}>
        <label>PIN del wallet
          <input type="password" autoComplete="off" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required disabled={attesa}/>
        </label>
        {errore && <p role="alert" className="sr-errore">{errore}</p>}
        <button className="sr-avanti" disabled={attesa}>{attesa ? "Attendi la conferma…" : segnala ? "Firma e segnala" : "Firma e revoca"}</button>
        <button type="button" className="sr-torna" disabled={attesa} onClick={() => dialogo.current?.close()}>Annulla</button>
      </form>
    </dialog>
  </>;
}
