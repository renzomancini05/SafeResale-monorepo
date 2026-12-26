"use client";
import { useState } from "react";
import { api, corrente, ErroreApi, messaggio, type Profilo } from "./api";
import { useSessione } from "./sessione";
import { conserva, crea } from "./wallet";

export default function Configura({ utente }: { utente: Profilo }) {
  const { aggiorna } = useSessione();
  const recupero = !!utente.indirizzoWallet;
  const [frase, scrivi] = useState("");
  const [conferma, confermaFrase] = useState("");
  const [pin, imposta] = useState("");
  const [ripeti, ripetiPin] = useState("");
  const [errore, segnala] = useState("");
  const [attesa, attendi] = useState(false);

  function genera() {
    try { scrivi(crea()); segnala(""); }
    catch { segnala("Generazione non riuscita. Controlla le impostazioni del browser."); }
  }

  async function salva() {
    if (attesa) return;
    const parole = (recupero ? frase : conferma).trim().toLowerCase().replace(/\s+/g, " ");
    if (parole.split(" ").length !== 12 || (!recupero && parole !== frase))
      return segnala("Controlla le 12 parole e il loro ordine.");
    if (!/^\d{6}$/.test(pin)) return segnala("Scegli un PIN di 6 cifre.");
    if (pin !== ripeti) return segnala("I PIN non coincidono.");
    attendi(true);
    segnala("");
    try {
      const sessione = await corrente();
      if (sessione.idUtente !== utente.idUtente || sessione.indirizzoWallet !== utente.indirizzoWallet) {
        aggiorna(sessione);
        return;
      }
      const indirizzoWallet = await conserva(utente.idUtente, parole, pin, utente.indirizzoWallet);
      if (!indirizzoWallet) return segnala("Le parole non corrispondono al wallet di questo account.");
      if (!recupero) {
        const risultato = await api<{ indirizzoWallet: string }>("wallet/associate", { indirizzoWallet });
        if (risultato.indirizzoWallet !== indirizzoWallet) throw new Error();
      }
      aggiorna({ ...utente, indirizzoWallet });
    } catch (e) {
      if (e instanceof ErroreApi && e.stato === 401) aggiorna(null, e.message);
      else if (e instanceof ErroreApi && e.stato === 409) segnala(e.message + " Ricarica il profilo.");
      else if (e instanceof ErroreApi || e instanceof TypeError) segnala(messaggio(e));
      else segnala("Controlla le parole e verifica che il browser consenta il salvataggio locale.");
    } finally { attendi(false); }
  }

  if (typeof window === "undefined" || !window.isSecureContext || !window.crypto?.subtle) return <>
    <h1>Connessione sicura richiesta</h1>
    <p>Per configurare il wallet apri SafeResale tramite HTTPS sul telefono o localhost sul computer.</p>
  </>;

  return <>
    <h1>{recupero ? "Ripristina wallet" : "Crea il tuo wallet"}</h1>
    <p>{recupero ? "Inserisci le 12 parole del wallet associato e scegli il PIN per questo dispositivo."
      : "Il wallet sarà creato su questo dispositivo. Annota le 12 parole in ordine e custodiscile al sicuro."}</p>
    <aside>Non condividere mai la frase o il PIN. Usa solo wallet di prova in sviluppo.</aside>
    {!recupero && !frase ? <button className="sr-wallet-primaria" onClick={genera}>Genera le 12 parole</button> : <>
      {!recupero && <ol className="sr-parole" translate="no">
        {frase.split(" ").map((parola, i) => <li key={i}>{parola}</li>)}
      </ol>}
      <label htmlFor="frase">{recupero ? "Frase di recupero" : "Riscrivi le parole per confermare il backup"}</label>
      <textarea id="frase" rows={3} value={recupero ? frase : conferma} autoComplete="off"
        autoCapitalize="none" autoCorrect="off" spellCheck={false} disabled={attesa}
        onChange={e => (recupero ? scrivi : confermaFrase)(e.target.value)} />
      <label htmlFor="pin">PIN del dispositivo · 6 cifre</label>
      <input id="pin" type="password" inputMode="numeric" autoComplete="off" maxLength={6}
        value={pin} onChange={e => imposta(e.target.value)} disabled={attesa} />
      <label htmlFor="ripeti">Conferma PIN</label>
      <input id="ripeti" type="password" inputMode="numeric" autoComplete="off" maxLength={6}
        value={ripeti} onChange={e => ripetiPin(e.target.value)} disabled={attesa} />
      <button className="sr-wallet-primaria" disabled={attesa} onClick={salva}>
        {attesa ? "Salvataggio…" : recupero ? "Ripristina wallet" : "Associa wallet"}
      </button>
    </>}
    {errore && <p role="alert">{errore}</p>}
  </>;
}
