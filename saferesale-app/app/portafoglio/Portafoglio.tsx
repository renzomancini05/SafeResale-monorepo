"use client";
import Link from "next/link";
import AreaPersonale from "../account/Profilo";
import { useSessione } from "../account/sessione";
import Navigazione from "../Navigazione";

export default function Portafoglio() {
  const { profilo, caricamento } = useSessione();
  if (caricamento || !profilo?.indirizzoWallet) return <AreaPersonale />;
  return <>
    <main className="sr-auth">
      <p className="sr-wallet-occhiello">Portafoglio</p>
      <h1>I miei certificati</h1>
      <section className="sr-pass-account">
        <small>Wallet associato</small>
        <strong>{profilo.email}</strong>
        <code>{profilo.indirizzoWallet}</code>
      </section>
      <aside>L’elenco personale non è ancora disponibile. Puoi consultare un certificato tramite il suo ID o i dati del bene.</aside>
      <Link href="/registro" className="sr-wallet-primaria">Cerca nel registro</Link>
      <Link href="/offerte" className="sr-wallet-link">Offerte e cessioni</Link>
      <Link href="/account" className="sr-wallet-link">Account e wallet</Link>
    </main>
    <Navigazione attiva="portafoglio"/>
  </>;
}
