"""Valutazione finale sulle sessioni V3-V4, mai usate per scegliere le soglie (SRS §3.7).

Le soglie sono quelle del servizio, tarate su V1-V2 con eval/calibrate.py. Ogni percentuale ha
l'intervallo di confidenza al 95% (Clopper-Pearson). Nelle ablazioni si cambia un pezzo alla
volta e si ritarano le soglie su V1-V2, così il confronto è alla pari.

Uso (da ai-verifier/), con i CSV di score_pairs per coppie_taratura e coppie_test, eval_global
ed eval_ocr:
    python -m eval.evaluate
"""

import argparse
import sys
from collections import Counter
from dataclasses import replace
from pathlib import Path

import numpy as np
from matplotlib.figure import Figure
from scipy.stats import beta

from app.pipeline.ocr import codice_letto
from app.pipeline.quality import leggi_grigio, misura, problema
from app.pipeline.verdict import Soglie, soglie_configurate
from app.schemas import Verdetto
from eval.calibrate import Verifica, carica, conta, stampa, tara, verdetto
from eval.common import leggi_csv, scrivi_csv
from eval.plot_scores import auc

METODI = {
    "SIFT": "sift",
    "SIFT senza sfondo": "sift_senza_sfondo",
    "SuperPoint": "superpoint",
    "SuperPoint senza sfondo": "superpoint_senza_sfondo",
}
SCELTO = "SuperPoint senza sfondo"
COLORI = {
    Verdetto.CONFORME: "#2A6FDB",
    Verdetto.INCERTO: "#C9CFD9",
    Verdetto.NON_CONFORME: "#D1457A",
}


def intervallo(successi: int, prove: int, livello: float = 0.95) -> tuple[float, float]:
    """Intervallo di confidenza esatto di Clopper-Pearson per una proporzione."""
    coda = (1 - livello) / 2
    basso = beta.ppf(coda, successi, prove - successi + 1) if successi else 0.0
    alto = beta.ppf(1 - coda, successi + 1, prove - successi) if successi < prove else 1.0
    return float(basso), float(alto)


def frazione(successi: int, prove: int) -> str:
    """Per esempio "28/32 = 88% (71-96%)"."""
    basso, alto = (round(100 * x) for x in intervallo(successi, prove))
    return f"{successi}/{prove} = {successi / prove:.0%} ({basso}-{alto}%)"


def auc_per_angolazione(verifiche: list[Verifica]) -> dict[str, float]:
    """AUC stessa scarpa contro gemella, per ogni angolazione."""
    stesse = [v for v in verifiche if v.tipo == "stessa"]
    gemelle = [v for v in verifiche if v.tipo == "gemella"]
    return {
        a: auc(
            np.array([v.punteggi[a] for v in stesse]), np.array([v.punteggi[a] for v in gemelle])
        )
        for a in stesse[0].punteggi
    }


def senza_modello(soglie: Soglie) -> Soglie:
    """Le stesse soglie, ma il controllo DINOv2 passa sempre."""
    return replace(soglie, globale_acc=-1, globale_rif=-1)


def foto_da_rifare(coppie: Path, data: Path) -> tuple[int, int]:
    """Quante foto del test il controllo di qualità farebbe rifare."""
    foto = {r["foto_query"] for r in leggi_csv(coppie)}
    difetti = [problema(misura(leggi_grigio((data / f).read_bytes()))) for f in foto]
    return sum(d is not None for d in difetti), len(foto)


def errori(verifiche: list[Verifica], soglie: Soglie) -> list[str]:
    """Le verifiche sbagliate: scarpe vere non CONFORMI e gemelle accettate con codice clonato."""
    righe = []
    for v in verifiche:
        esito = verdetto(v, soglie, codice_clonato=v.tipo == "gemella")
        atteso = v.tipo == "stessa"
        if v.tipo != "altro_modello" and (esito == Verdetto.CONFORME) != atteso:
            vista = min(v.punteggi, key=v.punteggi.get)
            codice = (
                "" if codice_letto(v.righe_ocr, v.codice) or not atteso else ", codice non letto"
            )
            righe.append(f"{v.nome}: {esito}, vista peggiore {vista} ({v.peggiore:.0f}){codice}")
    return righe


def disegna(conteggi: dict[str, Counter], out: Path) -> None:
    """Barre con la quota di ogni verdetto, per tipo di verifica."""
    fig = Figure(figsize=(9, 3), layout="tight")
    asse = fig.subplots()
    nomi = list(conteggi)[::-1]
    inizio = np.zeros(len(nomi))
    for esito, colore in COLORI.items():
        numeri = [conteggi[n][esito] for n in nomi]
        quote = np.array([k / sum(conteggi[n].values()) for k, n in zip(numeri, nomi, strict=True)])
        asse.barh(nomi, quote, left=inizio, color=colore, label=esito.replace("_", " "))
        for y, (x, quota, numero) in enumerate(zip(inizio, quote, numeri, strict=True)):
            if numero:
                asse.text(x + quota / 2, y, numero, ha="center", va="center", fontsize=10)
        inizio += quote
    asse.set_yticks(range(len(nomi)), [n.replace("_", " ") for n in nomi])
    asse.set(xlim=(0, 1), xticks=[])
    asse.legend(ncols=3, loc="lower center", bbox_to_anchor=(0.5, 1), frameon=False)
    fig.savefig(out, dpi=150)


def main() -> None:
    """Misura i risultati finali su V3-V4 con le soglie configurate."""
    sys.stdout.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser(description="Valutazione finale su V3-V4")
    parser.add_argument("--data", type=Path, default=Path("data"), help="cartella del dataset")
    parser.add_argument("--out", type=Path, default=Path("eval/out"))
    args = parser.parse_args()
    taratura, test = (args.data / "coppie" / f"coppie_{n}.csv" for n in ("taratura", "test"))
    modello, ocr = args.out / "somiglianze_dinov2_coppie_roc.csv", args.out / "ocr_letture.csv"

    def verifiche(coppie: Path, metodo: str) -> list[Verifica]:
        punteggi = args.out / f"punteggi_{METODI[metodo]}_{coppie.stem}.csv"
        return carica(coppie, punteggi, modello, ocr)

    prove = verifiche(test, SCELTO)
    soglie = soglie_configurate()
    conteggi = conta(prove, soglie)
    print(f"Test su V3-V4: {len(prove)} verifiche, {soglie}")
    stampa("Verdetti", conteggi)

    def quanti(tipo: str, esito: Verdetto) -> str:
        return frazione(conteggi[tipo][esito], sum(conteggi[tipo].values()))

    clonato = "gemella, codice clonato"
    print("\nPercentuali con intervallo di confidenza al 95%")
    print(f"  gemella accettata (CONFORME), obiettivo 0:    {quanti('gemella', Verdetto.CONFORME)}")
    print(f"  gemella con codice clonato accettata:         {quanti(clonato, Verdetto.CONFORME)}")
    bocciate = quanti("stessa", Verdetto.NON_CONFORME)
    print(f"  scarpa vera bocciata, obiettivo al più 10%:   {bocciate}")
    print(f"  scarpa vera CONFORME:                         {quanti('stessa', Verdetto.CONFORME)}")
    letture = [r for r in leggi_csv(ocr) if r["sessione"] in ("V3", "V4")]
    lette = sum(r["letto"] == "True" for r in letture)
    print(f"  codice letto dall'OCR, obiettivo 90%:         {frazione(lette, len(letture))}")
    rifare = frazione(*foto_da_rifare(test, args.data))
    print(f"  foto da rifare (qualità):                     {rifare}")
    print("\nVerifiche sbagliate o incerte\n  " + "\n  ".join(errori(prove, soglie)))

    righe = []
    print("\nAblazioni: si cambia un pezzo, soglie ritarate su V1-V2")
    print(f"{'':>30}{'vera CONF.':>12}{'vera NON C.':>12}{'gem. CONF.':>12}{'clon. CONF.':>12}")
    varianti = [(m, m, False) for m in METODI] + [("senza DINOv2", SCELTO, True)]
    for nome, metodo, niente_modello in varianti:
        prove_metodo = verifiche(test, metodo)
        soglie_metodo = tara(verifiche(taratura, metodo))
        if niente_modello:
            soglie_metodo = senza_modello(soglie_metodo)
        c = conta(prove_metodo, soglie_metodo)
        numeri = {
            "vera_conforme": c["stessa"][Verdetto.CONFORME],
            "vera_non_conforme": c["stessa"][Verdetto.NON_CONFORME],
            "gemella_conforme": c["gemella"][Verdetto.CONFORME],
            "clonata_conforme": c[clonato][Verdetto.CONFORME],
        }
        print(f"{nome:>30}" + "".join(f"{n:>12}" for n in numeri.values()))
        valori_auc = {a: round(v, 3) for a, v in auc_per_angolazione(prove_metodo).items()}
        righe.append({"variante": nome, "acc": soglie_metodo.locale_acc} | numeri | valori_auc)

    print("\nAUC stessa scarpa contro gemella su V3-V4")
    for r in righe[: len(METODI)]:
        viste = "  ".join(f"{a} {r[a]:.3f}" for a in prove[0].punteggi)
        print(f"{r['variante']:>24}  {viste}")
    scrivi_csv(args.out / "valutazione_finale.csv", righe, list(righe[0]))
    disegna(conteggi, args.out / "valutazione_finale.png")


if __name__ == "__main__":
    main()
