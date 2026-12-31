import { concat, encodeAbiParameters, isAddress, keccak256, type Hex } from "viem";
import type { PayloadFirmaEmissione, DatiOggetto } from "../../lib/services/emissione";
import type { PayloadFirmaOfferta } from "../../lib/services/cessioni";
import type { PayloadFirmaAccettazione } from "../../lib/services/completamentoCessione";
import { ErroreApi, corrente, type Profilo } from "../account/api";
import { sblocca } from "../account/wallet";

export type Preparazione = PayloadFirmaEmissione | PayloadFirmaOfferta | PayloadFirmaAccettazione;
export type Intento =
  | { tipo: "EmissioneCertificato"; id: string; hash: Hex }
  | { tipo: "OffertaCessione"; id: string; destinatario: string; fine: number }
  | { tipo: "AccettazioneCessione"; id: string; rapporto: string | null };

const id = { name: "idCertificato", type: "uint256" } as const;
const fine = [
  { name: "scadenza", type: "uint256" },
  { name: "nonce", type: "uint256" },
] as const;
const tipi = {
  EmissioneCertificato: [
    id,
    { name: "emittente", type: "address" },
    { name: "hashListaFoto", type: "bytes32" },
    ...fine,
  ],
  OffertaCessione: [
    id,
    { name: "venditore", type: "address" },
    { name: "compratore", type: "address" },
    ...fine,
  ],
  AccettazioneCessione: [
    id,
    { name: "compratore", type: "address" },
    { name: "conVerifica", type: "bool" },
    ...fine,
  ],
} as const;

export async function emissione(d: DatiOggetto, foto: File[]): Promise<Intento> {
  const codice = keccak256(
    encodeAbiParameters(
      [{ type: "string" }, { type: "string" }, { type: "string" }],
      [d.marca, d.modello, d.numeroDiSerie],
    ),
  );
  const hashes = await Promise.all(foto.map(async (f) => keccak256(new Uint8Array(await f.arrayBuffer()))));
  return { tipo: "EmissioneCertificato", id: codice, hash: keccak256(concat(hashes)) };
}

export async function firma(
  p: Preparazione,
  azione: Intento,
  utente: Profilo,
  contratto: string,
  pin: string,
) {
  const sessione = await corrente();
  const wallet = utente.indirizzoWallet?.toLowerCase();
  if (
    !wallet ||
    sessione.idUtente !== utente.idUtente ||
    sessione.indirizzoWallet?.toLowerCase() !== wallet
  )
    throw new ErroreApi(401, "Sessione cambiata. Accedi di nuovo.");
  const t = p.typedData;
  const domain = t.domain;
  const scadenza = "scadenzaFirma" in p ? p.scadenzaFirma : p.scadenzaOfferta;
  const inatteso = new ErroreApi(
    422,
    "I dati da firmare non corrispondono alla richiesta o sono scaduti. Ripeti la preparazione.",
  );
  if (
    !isAddress(contratto) ||
    domain.verifyingContract.toLowerCase() !== contratto.toLowerCase() ||
    domain.name !== "SafeResale" ||
    domain.version !== "1" ||
    domain.chainId !== 31337 ||
    p.idCertificato !== azione.id ||
    t.message.idCertificato !== azione.id ||
    t.primaryType !== azione.tipo ||
    !Number.isSafeInteger(scadenza) ||
    scadenza <= Date.now() / 1000 ||
    t.message.scadenza !== String(scadenza) ||
    !/^\d+$/.test(t.message.nonce)
  )
    throw inatteso;
  const account = await sblocca(utente.idUtente, wallet, pin).catch(() => null);
  if (!account || account.address.toLowerCase() !== wallet)
    throw new ErroreApi(400, "PIN errato o wallet non leggibile.");
  const base = {
    idCertificato: BigInt(azione.id),
    scadenza: BigInt(scadenza),
    nonce: BigInt(t.message.nonce),
  };
  // Ricostruisce solo i tre messaggi autorizzati con lo schema del contratto locale.
  if (azione.tipo === "OffertaCessione" && t.primaryType === azione.tipo) {
    if (
      t.message.venditore.toLowerCase() !== wallet ||
      t.message.compratore.toLowerCase() !== azione.destinatario ||
      scadenza !== azione.fine
    )
      throw inatteso;
    return account.signTypedData({
      domain,
      types: { OffertaCessione: tipi.OffertaCessione },
      primaryType: t.primaryType,
      message: { ...base, venditore: account.address, compratore: t.message.compratore },
    });
  }
  if (azione.tipo === "EmissioneCertificato" && t.primaryType === azione.tipo) {
    if (t.message.emittente.toLowerCase() !== wallet || t.message.hashListaFoto !== azione.hash)
      throw inatteso;
    return account.signTypedData({
      domain,
      types: { EmissioneCertificato: tipi.EmissioneCertificato },
      primaryType: t.primaryType,
      message: { ...base, emittente: account.address, hashListaFoto: azione.hash },
    });
  }
  if (azione.tipo === "AccettazioneCessione" && t.primaryType === azione.tipo) {
    if (
      t.message.compratore.toLowerCase() !== wallet ||
      !("idRapporto" in p) ||
      p.idRapporto !== azione.rapporto ||
      t.message.conVerifica !== !!azione.rapporto
    )
      throw inatteso;
    return account.signTypedData({
      domain,
      types: { AccettazioneCessione: tipi.AccettazioneCessione },
      primaryType: t.primaryType,
      message: { ...base, compratore: account.address, conVerifica: !!azione.rapporto },
    });
  }
  throw inatteso;
}
