import { generateMnemonic, english, mnemonicToAccount, privateKeyToAccount } from "viem/accounts";
import { toHex } from "viem";
import { validateMnemonic } from "@scure/bip39";

// Una voce per account e indirizzo, anche sullo stesso browser.
const nome = (id: string, indirizzo: string) => "sr.wallet.v1:" + id + ":" + indirizzo.toLowerCase();
const utf8 = new TextEncoder();
const codifica = (b: Uint8Array) => btoa(String.fromCharCode(...b));
const decodifica = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0));

export function disponibile(id: string, indirizzo: string) {
  try {
    const voce = JSON.parse(localStorage.getItem(nome(id, indirizzo)) ?? "null");
    return !!(voce?.testo && voce.iv && voce.sale);
  } catch { return false; }
}

export function crea() {
  return generateMnemonic(english, 128);
}

async function chiave(pin: string, salt: Uint8Array<ArrayBuffer>) {
  if (!/^\d{6}$/.test(pin)) throw new Error();
  const base = await crypto.subtle.importKey("raw", utf8.encode(pin), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: 600000, hash: "SHA-256" },
    base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]
  );
}

export async function conserva(id: string, frase: string, pin: string, previsto: string | null) {
  if (!validateMnemonic(frase, english)) throw new Error();
  const wallet = mnemonicToAccount(frase);
  const privata = wallet.getHdKey().privateKey;
  if (!privata) throw new Error();
  const indirizzo = wallet.address.toLowerCase();
  if (previsto && previsto.toLowerCase() !== indirizzo) return null;
  const voce = nome(id, indirizzo);
  const sale = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const dati = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: utf8.encode(voce) },
    await chiave(pin, sale), new Uint8Array(privata)
  );
  localStorage.setItem(voce, JSON.stringify({
    iv: codifica(iv), sale: codifica(sale), testo: codifica(new Uint8Array(dati)),
  }));
  return indirizzo;
}

// Da richiamare con il PIN per ogni operazione di firma, senza tenere la chiave in sessione.
export async function sblocca(id: string, indirizzo: string, pin: string) {
  const voce = nome(id, indirizzo);
  const dati = JSON.parse(localStorage.getItem(voce) ?? "null");
  const byte = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: decodifica(dati.iv), additionalData: utf8.encode(voce) },
    await chiave(pin, decodifica(dati.sale)), decodifica(dati.testo)
  );
  const wallet = privateKeyToAccount(toHex(new Uint8Array(byte)));
  if (wallet.address.toLowerCase() !== indirizzo.toLowerCase()) throw new Error();
  return wallet;
}
