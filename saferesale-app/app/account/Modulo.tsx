"use client";

import Link from "next/link";
import Navigazione from "../Navigazione";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { accedi, api, messaggio, type Operazione } from "./api";
import { useSessione } from "./sessione";

type Errori = Partial<Record<"email" | "password" | "conferma" | "richiesta", string>>;

export default function Modulo({ modo }: { modo: Operazione }) {
  const nuovo = modo === "registrazione";
  const router = useRouter();
  const { aggiorna, avviso } = useSessione();
  const [errori, segnala] = useState<Errori>({});
  const [visibile, mostra] = useState(false);
  const [attesa, attendi] = useState(false);

  async function invio(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (attesa) return;
    const form = evento.currentTarget;
    const campo = (nome: string) => form.elements.namedItem(nome) as HTMLInputElement;
    const email = campo("email").value.trim();
    const password = campo("password").value;
    const problemi: Errori = {};
    if (!campo("email").validity.valid || !/@[^@]+[.][^.]+$/.test(email)) {
      problemi.email = "Inserisci un indirizzo email completo, ad esempio nome@esempio.it.";
    }
    if (!password) problemi.password = "Inserisci la password.";
    if (nuovo && password.length < 8) problemi.password = "Usa almeno 8 caratteri.";
    if (nuovo && new TextEncoder().encode(password).length > 72) problemi.password = "La password supera 72 byte. Accorciala.";
    if (nuovo && password !== campo("conferma").value) problemi.conferma = "Le password non coincidono. Ripeti la password.";
    segnala(problemi);
    const primo = Object.keys(problemi)[0];
    if (primo) {
      campo(primo).focus();
      return;
    }
    attendi(true);
    let registrato = false;
    try {
      if (nuovo) {
        await api("auth/register", { email, password });
        registrato = true;
      }
      const profilo = await accedi(email, password);
      form.reset();
      mostra(false);
      aggiorna(profilo);
      router.replace("/account");
    } catch (e) {
      if (registrato) {
        form.reset();
        aggiorna(null, "Account creato. Accesso automatico non riuscito. Accedi qui.");
        router.replace("/accesso");
      } else segnala({ richiesta: messaggio(e) });
    } finally {
      attendi(false);
    }
  }

  return (<>
    <main className="sr-auth">
      <p className="sr-wallet-occhiello">{nuovo ? "Registrazione" : "Area personale"}</p>
      <h1>{nuovo ? "Crea il tuo account" : "Accedi a SafeResale"}</h1>
      <p>{nuovo ? "Dopo la registrazione potrai configurare il tuo wallet." : "Entra per consultare i tuoi certificati."}</p>
      {avviso && <aside role="status">{avviso}</aside>}
      <form method="post" onSubmit={invio} noValidate aria-busy={attesa}>
        <label htmlFor="email">Email</label>
        <input id="email" name="email" type="email" required maxLength={255} autoComplete="email"
          placeholder="nome@esempio.it" aria-invalid={!!errori.email} aria-describedby={errori.email ? "err-email" : undefined} />
        {errori.email && <p id="err-email" role="alert">{errori.email}</p>}
        <label htmlFor="password">Password</label>
        <div className="sr-segreto">
          <input id="password" name="password" type={visibile ? "text" : "password"} required
            autoComplete={nuovo ? "new-password" : "current-password"} placeholder={nuovo ? "Almeno 8 caratteri" : "Inserisci la password"}
            aria-invalid={!!errori.password} aria-describedby={errori.password ? "err-password" : undefined} />
          <button type="button" onClick={() => mostra(!visibile)} aria-pressed={visibile}>
            {visibile ? "Nascondi" : "Mostra"}
          </button>
        </div>
        {errori.password && <p id="err-password" role="alert">{errori.password}</p>}
        {nuovo && <>
          <label htmlFor="conferma">Conferma password</label>
          <input id="conferma" name="conferma" type={visibile ? "text" : "password"} required
            autoComplete="new-password" placeholder="Ripeti la password" aria-invalid={!!errori.conferma}
            aria-describedby={errori.conferma ? "err-conferma" : undefined} />
          {errori.conferma && <p id="err-conferma" role="alert">{errori.conferma}</p>}
        </>}
        {errori.richiesta && <p role="alert">{errori.richiesta}</p>}
        <button type="submit" className="sr-wallet-primaria" disabled={attesa}>
          {attesa ? "Attendi…" : nuovo ? "Registrati" : "Accedi"}
        </button>
      </form>
      <Link className="sr-wallet-link" href={nuovo ? "/accesso" : "/registrazione"}>
        <span className="sr-alternativa">
          {nuovo ? "Hai già un account?" : "Non hai un account?"}{" "}
          <strong>{nuovo ? "Accedi" : "Registrati"}</strong>
        </span>
      </Link>
      <Link className="sr-ritorno" href="/registro">Consulta il registro pubblico</Link>
    </main>
    <Navigazione />
  </>);
}
