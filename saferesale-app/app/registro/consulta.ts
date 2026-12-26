import type { CertificatoPubblico } from "../../lib/services/consultazionePubblica";
import { api, ErroreApi } from "../account/api";

type Risposta = { certificato: CertificatoPubblico };
const url = "certificati/pubblico";

export async function perCodice(id: string) {
  const risposta = await api<Risposta>(url + "/" + encodeURIComponent(id.trim()));
  return risposta.certificato;
}

export async function perDati(parametri: URLSearchParams) {
  try {
    return (await api<Risposta>(url + "?" + parametri)).certificato;
  } catch (errore) {
    if (!(errore instanceof ErroreApi) || errore.stato !== 404) throw errore;
    const marca = parametri.get("marca") ?? "";
    const modello = parametri.get("modello") ?? "";
    const seriale = parametri.get("numeroDiSerie") ?? "";
    const valori = [marca, modello, seriale] as const;
    // La ricerca testuale normalizza i dati. I token del seed conservano le maiuscole.
    if (valori.every(v => v === v.toLowerCase().replace(/\s+/g, " "))) throw errore;
    const { keccak256, encodeAbiParameters } = await import("viem");
    const id = keccak256(encodeAbiParameters(
      [{type:"string"}, {type:"string"}, {type:"string"}], valori
    ));
    try {
      const c = await perCodice(id);
      return { ...c, marca: c.marca ?? marca, modello: c.modello ?? modello,
        numeroDiSerie: c.numeroDiSerie ?? seriale };
    } catch (secondo) {
      if (secondo instanceof ErroreApi && secondo.stato === 404) throw errore;
      throw secondo;
    }
  }
}
