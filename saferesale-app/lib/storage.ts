import 'server-only';
import { Client } from 'minio';

const BUCKET = 'foto-riferimento';

let cachedClient: Client | null = null;

function getStorageClient(): Client {
  if (cachedClient) return cachedClient;

  const endpoint = process.env.STORAGE_ENDPOINT;
  const accessKey = process.env.STORAGE_BACKEND_KEY;
  const secretKey = process.env.STORAGE_BACKEND_SECRET;
  if (!endpoint || !accessKey || !secretKey) {
    throw new Error("Variabili d'ambiente dello storage mancanti.");
  }

  const [endPoint, port] = endpoint.split(':');
  cachedClient = new Client({
    endPoint,
    port: Number(port ?? 9000),
    useSSL: false, // rete interna di Docker
    accessKey,
    secretKey,
    region: 'us-east-1',
  });
  return cachedClient;
}

// Stesso percorso letto da ai-verifier: {idCertificato}/{angolazione}.jpg
export function percorsoFoto(idCertificatoHex: string, angolazione: string): string {
  return `${idCertificatoHex}/${angolazione}.jpg`;
}

export async function salvaFoto(percorso: string, dati: Buffer): Promise<void> {
  await getStorageClient().putObject(BUCKET, percorso, dati, dati.length, {
    'Content-Type': 'image/jpeg',
  });
}

export async function eliminaFoto(percorsi: string[]): Promise<void> {
  await Promise.all(percorsi.map((p) => getStorageClient().removeObject(BUCKET, p)));
}
