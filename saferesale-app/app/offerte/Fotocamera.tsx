"use client";
import { useEffect, useRef, useState } from "react";

// Guida locale provvisoria da ai-verifier/app/angles.yaml, finché /angles non è collegato.
const sneaker = [
  ["Lato esterno", "Inquadra tutta la scarpa in orizzontale, con la suola in basso.", 40],
  ["Tallone", "Fotografa il tallone intero da dietro.", 30],
  ["Etichetta interna", "Metti a fuoco il seriale sulla linguetta. Tieni il testo dritto.", 10],
  ["Punta", "Riempi il riquadro con il materiale sopra l’alluce.", 8],
  ["Cuciture", "Inquadra le cuciture esterne vicino al tallone.", 8],
] as const;

export default function Fotocamera() {
  const [guidata, scegliGuida] = useState(false);
  const viste = guidata ? sneaker : [
    ["Inquadra il bene", "Fai entrare tutto il bene nel riquadro. Cerca una luce uniforme ed evita i riflessi.", null] as const,
  ];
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
    function sospendi() { if (document.hidden) ferma(); }
    async function avvia() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: {ideal:"environment"}, width:{ideal:1600} }, audio:false,
        });
        if (!attivo || !player) {
          stream.getTracks().forEach(t => t.stop());
          return;
        }
        flusso = stream;
        stream.getVideoTracks()[0]?.addEventListener("ended", ferma);
        player.srcObject = stream;
        await player.play();
      } catch (e) {
        if (!attivo) return;
        ferma();
        segnala(e instanceof DOMException && e.name === "NotAllowedError"
          ? "Accesso negato. Consenti la fotocamera nelle impostazioni del sito e riprova."
          : "Fotocamera non disponibile. Chiudi le altre app che la usano e riprova.");
      }
    }
    document.addEventListener("visibilitychange", sospendi);
    window.addEventListener("pagehide", ferma);
    void avvia();
    return () => {
      attivo = false;
      window.removeEventListener("pagehide", ferma);
      document.removeEventListener("visibilitychange", sospendi);
      flusso?.getTracks().forEach(t => t.stop());
      if (player) player.srcObject = null;
    };
  }, [accesa]);

  function apri() {
    segnala("");
    if (!window.isSecureContext)
      return segnala("Su questa pagina HTTP la fotocamera è bloccata. Apri SafeResale in HTTPS sul telefono oppure su localhost dal Mac.");
    if (!navigator.mediaDevices?.getUserMedia)
      return segnala("Fotocamera non supportata in questa finestra. Apri il link direttamente in Safari o Chrome.");
    abilita(false);
    accendi(true);
  }
  function scatta() {
    const v = video.current;
    const c = tela.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx || !v?.videoWidth) return segnala("Attendi l’immagine della fotocamera.");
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
  if (indice === viste.length) return <>
    <h2>Prova completata</h2>
    <p>Le immagini sono state eliminate. Nessun rapporto è stato generato.</p>
    <button className="sr-wallet-primaria" onClick={() => passo(0)}>Ricomincia</button>
  </>;
  const [titolo, guida, cm] = viste[indice];
  return <>
    <div className="sr-modalita" role="group" aria-label="Modalità di scatto">
      {[false, true].map(guida => <button key={String(guida)} type="button"
        aria-pressed={guidata === guida} disabled={accesa || anteprima}
        onClick={() => {
          if (guida === guidata) return;
          scegliGuida(guida);
          passo(0);
          segnala("");
        }}>{guida ? "Guida sneaker" : "Scatto libero"}</button>)}
    </div>
    {guidata && <div className="sr-scatti">
      <small>Sneaker · Scarpa destra</small><strong>{indice+1} / {viste.length}</strong>
      <progress value={indice+1} max={viste.length} aria-label="Inquadratura corrente" />
    </div>}
    <h2>{titolo}</h2>
    <p>{guida}{cm && <> Distanza indicativa {cm} cm.</>}</p>
    <div className="sr-mirino">
      <video hidden={!accesa} ref={video} muted playsInline autoPlay onCanPlay={() => abilita(true)} />
      <canvas hidden={!anteprima} ref={tela} aria-label="Anteprima dello scatto" />
      {!accesa && !anteprima && <svg width="66" height="66" viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden="true">
        <path d="M7 23Q7 19 11 19H20L25 12H39L44 19H53Q57 19 57 23V46Q57 51 52 51H12Q7 51 7 46Z"/>
        <circle cx="32" cy="34" r="11"/>
      </svg>}
    </div>
    {errore && <p role="alert">{errore}</p>}
    {anteprima ? <>
      <button className="sr-wallet-primaria" onClick={() => { cancella(); passo(indice+1); }}>
        {indice === viste.length-1 ? "Termina prova" : "Prossima inquadratura"}
      </button>
      <button className="sr-wallet-link" onClick={() => { cancella(); apri(); }}>Ripeti scatto</button>
    </> : accesa ? <>
      <button className="sr-wallet-primaria" disabled={!pronta} onClick={scatta}>{pronta ? "Scatta" : "Avvio fotocamera…"}</button>
      <button className="sr-wallet-link" onClick={() => accendi(false)}>Chiudi fotocamera</button>
    </> : <button className="sr-wallet-primaria" onClick={apri}>Apri fotocamera</button>}
    <aside>Prova locale senza verifica AI. Ogni foto resta in anteprima solo fino al passaggio successivo. Nessun invio al server.</aside>
  </>;
}
