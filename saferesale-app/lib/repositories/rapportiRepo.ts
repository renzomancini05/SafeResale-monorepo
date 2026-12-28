import 'server-only';
import type { verdetto_verifica } from '@prisma/client';
import { prisma } from '@/lib/prisma';

export interface NuovoRapporto {
  idCertificato: string;
  verdetto: verdetto_verifica;
  punteggi: Record<string, number>;
  numeroDiSerieLetto: string | null;
  versionePipeline: string;
  hashRapporto: string;
  rapportoJson: string;
  scadenzaFirma: Date;
  firmaVerificatore: string;
}

export interface RapportoVerifica extends NuovoRapporto {
  idRapporto: string;
}

/**
 * Salva il rapporto firmato da ai-verifier (rapporto_json resta identico: serve a ricalcolare l'hash).
 */
export async function salvaRapporto(rapporto: NuovoRapporto): Promise<string> {
  const salvato = await prisma.rapporti_verifica.create({
    data: {
      id_certificato: rapporto.idCertificato,
      verdetto: rapporto.verdetto,
      punteggi: rapporto.punteggi,
      numero_di_serie_letto: rapporto.numeroDiSerieLetto,
      versione_pipeline: rapporto.versionePipeline,
      hash_rapporto: rapporto.hashRapporto,
      rapporto_json: rapporto.rapportoJson,
      scadenza_firma: rapporto.scadenzaFirma,
      firma_verificatore: rapporto.firmaVerificatore,
    },
    select: { id_rapporto: true },
  });
  return salvato.id_rapporto;
}

export async function trovaRapportiPerCertificato(
  idCertificatoHex: string
): Promise<RapportoVerifica[]> {
  const rapporti = await prisma.rapporti_verifica.findMany({
    where: { id_certificato: idCertificatoHex },
  });
  return rapporti.map((r) => ({
    idRapporto: r.id_rapporto,
    idCertificato: r.id_certificato,
    verdetto: r.verdetto,
    punteggi: r.punteggi as Record<string, number>,
    numeroDiSerieLetto: r.numero_di_serie_letto,
    versionePipeline: r.versione_pipeline,
    hashRapporto: r.hash_rapporto,
    rapportoJson: r.rapporto_json,
    scadenzaFirma: r.scadenza_firma,
    firmaVerificatore: r.firma_verificatore,
  }));
}
