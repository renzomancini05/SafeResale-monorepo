"use client";
import { useEffect, useRef, useState } from "react";

// Ordine e istruzioni di ai-verifier/app/angles.yaml per la categoria supportata.
const sneaker = [
  ["Lato esterno", "Inquadra tutta la scarpa in orizzontale, con la suola in basso.", 40],
  ["Tallone", "Fotografa il tallone intero da dietro.", 30],
  ["Etichetta interna", "Metti a fuoco il seriale sulla linguetta. Tieni il testo dritto.", 10],
  ["Punta", "Riempi il riquadro con il materiale sopra l’alluce.", 8],
  ["Cuciture", "Inquadra le cuciture esterne vicino al tallone.", 8],
] as const;

const campi = ["laterale_esterno", "tallone", "etichetta_seriale", "texture_punta", "cuciture_tallone"];

type Props = {
  invia: (modulo: FormData, immagini: File[]) => Promise<void>;
  pulsante: string;
};

export default function Fotocamera({ invia, pulsante }: Props) {
  const viste = sneaker;
  const [foto, aggiorna] = useState<(File | null)[]>(() => viste.map(() => null));
  const [attesa, attendi] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const tela = useRef<HTMLCanvasElement>(null);
  const [indice, passo] = useState(0);
  const [accesa, accendi] = useState(false);
  const [pronta, abilita] = useState(false);
  const [anteprima, rivedi] = useState(false);
  const [errore, segnala] = useState("");
  useEffect(() => {
    if (!accesa) return;
    let attivo = true;
    let flusso: MediaStream | undefined;
    const player = video.current;
    function ferma() {
      abilita(false);
      accendi(false);
    }
    function sospendi() {
      if (document.hidden) ferma();
    }
    async function avvia() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1600 } },
          audio: false,
        });
        if (!attivo || !player) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        flusso = stream;
        stream.getVideoTracks()[0]?.addEventListener("ended", ferma);
        player.srcObject = stream;
        await player.play();
      } catch (e) {
        if (!attivo) return;
        ferma();
        segnala(
          e instanceof DOMException && e.name === "NotAllowedError"
            ? "Accesso negato. Consenti la fotocamera nelle impostazioni del sito e riprova."
            : "Fotocamera non disponibile. Chiudi le altre app che la usano e riprova.",
        );
      }
    }
    document.addEventListener("visibilitychange", sospendi);
    window.addEventListener("pagehide", ferma);
    void avvia();
    return () => {
      attivo = false;
      window.removeEventListener("pagehide", ferma);
      document.removeEventListener("visibilitychange", sospendi);
      flusso?.getTracks().forEach((t) => t.stop());
      if (player) player.srcObject = null;
    };
  }, [accesa]);

  function apri() {
    segnala("");
    if (!window.isSecureContext)
      return segnala(
        "Per usare la fotocamera, apri SafeResale con una connessione sicura.",
      );
    if (!navigator.mediaDevices?.getUserMedia)
      return segnala(
        "Fotocamera non supportata in questa finestra. Apri il link direttamente in Safari o Chrome.",
      );
    abilita(false);
    accendi(true);
  }
  function scatta() {
    const v = video.current;
    const c = tela.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx || !v?.videoWidth || !v.videoHeight || v.readyState < 2) return segnala("Attendi l’immagine della fotocamera.");
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    ctx.drawImage(v, 0, 0);
    accendi(false);
    rivedi(true);
    segnala("");
  }
  function cancella() {
    if (tela.current) tela.current.width = 0;
    rivedi(false);
  }
  async function conferma() {
    const canvas = tela.current;
    if (!canvas || attesa) return;
    attendi(true);
    try {
      const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/jpeg", 0.92));
      if (!blob || blob.size > 8 * 1024 * 1024)
        return segnala("Foto non valida o superiore a 8 MB. Ripeti lo scatto.");
      const nuova = new File([blob], campi[indice] + ".jpg", { type: "image/jpeg" });
      const elenco = foto.map((f, i) => (i === indice ? nuova : f));
      aggiorna(elenco);
      cancella();
      segnala("");
      const manca = elenco.indexOf(null);
      passo(manca < 0 ? viste.length : manca);
    } catch {
      segnala("Impossibile salvare lo scatto. Ripeti la foto.");
    } finally {
      attendi(false);
    }
  }
  if (indice === viste.length)
    return (
      <>
        <h2>Controlla gli scatti</h2>
        <p>Puoi ripetere una singola foto prima di inviare le immagini.</p>
        {viste.map(([nome], i) => (
          <button
            key={nome}
            disabled={attesa}
            className="sr-rifai"
            onClick={() => {
              passo(i);
              segnala("");
            }}
          >
            {nome}
            <strong>Ripeti</strong>
          </button>
        ))}
        {errore && <p role="alert">{errore}</p>}
        <button
          className="sr-wallet-primaria"
          disabled={attesa}
          onClick={async () => {
            if (attesa || foto.some((f) => !f)) return;
            const modulo = new FormData();
            const immagini = foto.filter((f): f is File => !!f);
            immagini.forEach((f, i) => modulo.set(campi[i], f));
            attendi(true);
            segnala("");
            try {
              await invia(modulo, immagini);
            } catch (e) {
              segnala(
                e instanceof Error && e.name !== "TypeError"
                  ? e.message
                  : "Invio non riuscito. Controlla la rete e riprova.",
              );
            } finally {
              attendi(false);
            }
          }}
        >
          {attesa ? "Controllo delle foto…" : pulsante}
        </button>
        {attesa && (
          <p role="status">
            Attendi il risultato prima di lasciare la pagina. La verifica può richiedere alcuni minuti.
          </p>
        )}
      </>
    );
  const [titolo, guida, cm] = viste[indice];
  return (
    <>
      <div className="sr-scatti">
        <small>Sneaker · Scarpa destra</small>
        <strong>
          {indice + 1} / {viste.length}
        </strong>
        <progress value={indice + 1} max={viste.length} aria-label="Inquadratura corrente" />
      </div>
      <h2>{titolo}</h2>
      <p>
        {guida}
        {cm && <> Distanza indicativa {cm} cm.</>}
      </p>
      <div className="sr-mirino">
        <video hidden={!accesa} ref={video} muted playsInline autoPlay onCanPlay={() => abilita(true)} />
        <canvas hidden={!anteprima} ref={tela} aria-label="Anteprima dello scatto" />
        {!accesa && !anteprima && (
          <svg
            width="66"
            height="66"
            viewBox="0 0 64 64"
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
            aria-hidden="true"
          >
            <path d="M7 23Q7 19 11 19H20L25 12H39L44 19H53Q57 19 57 23V46Q57 51 52 51H12Q7 51 7 46Z" />
            <circle cx="32" cy="34" r="11" />
          </svg>
        )}
      </div>
      {errore && <p role="alert">{errore}</p>}
      {anteprima ? (
        <>
          <button className="sr-wallet-primaria" disabled={attesa} onClick={conferma}>
            Usa questa foto
          </button>
          <button
            className="sr-wallet-link"
            disabled={attesa}
            onClick={() => {
              cancella();
              apri();
            }}
          >
            Ripeti scatto
          </button>
        </>
      ) : accesa ? (
        <>
          <button className="sr-wallet-primaria" disabled={!pronta} onClick={scatta}>
            {pronta ? "Scatta" : "Avvio fotocamera…"}
          </button>
          <button className="sr-wallet-link" onClick={() => accendi(false)}>
            Chiudi fotocamera
          </button>
        </>
      ) : (
        <button className="sr-wallet-primaria" onClick={apri}>
          Apri fotocamera
        </button>
      )}
      {foto[indice] && (
        <button
          className="sr-wallet-link"
          disabled={attesa}
          onClick={() => {
            accendi(false);
            cancella();
            passo(viste.length);
          }}
        >
          Mantieni la foto precedente
        </button>
      )}
    </>
  );
}
