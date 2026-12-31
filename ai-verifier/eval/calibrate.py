"""Taratura delle soglie del verdetto sulle sessioni V1-V2.

Regola fissata prima di guardare i risultati: nessuna gemella CONFORME e nessuna scarpa vera
NON_CONFORME, con un margine del 10%. Per ogni verifica conta l'angolazione peggiore.
Le sessioni V3-V4 non si usano: servono per la valutazione finale.

Il punteggio dipende da quale foto si passa per prima: si usano solo quelli calcolati come fa
il servizio (foto nuova, poi riferimento), cioè sulle coppie di verifica e non su quelle ROC.

Uso (da ai-verifier/), con i CSV già prodotti da score_pairs, eval_global ed eval_ocr:
    python -m eval.score_pairs --coppie data/coppie/coppie_taratura.csv --metodo superpoint \
        --senza-sfondo
    python -m eval.calibrate
"""

import argparse
import math
import sys
from collections import Counter
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np
from matplotlib.figure import Figure

from app.pipeline.ocr import codice_letto, contiene_codice
from app.pipeline.verdict import Soglie, decidi
from app.schemas import Verdetto
from eval.common import NOME_FILE, leggi_csv

MARGINE = 0.10
PASSO = 5  # le soglie sugli inlier si arrotondano a multipli di 5
ETICHETTA = "etichetta_seriale"
TIPI = {"stessa": "#2A6FDB", "gemella": "#D1457A", "altro_modello": "#9AA1AC"}


@dataclass
class Verifica:
    """Una verifica simulata: una scarpa fotografata contro un certificato."""

    tipo: str
    scarpa: str
    certificato: str
    punteggi: dict[str, float] = field(default_factory=dict)
    somiglianze: list[float] = field(default_factory=list)
    righe_ocr: list[str] = field(default_factory=list)
    codice: str = ""  # quello registrato nel certificato
    nome: str = ""

    @property
    def peggiore(self) -> float:
        """Il punteggio dell'angolazione peggiore, quello che decide il verdetto."""
        return min(self.punteggi.values())

    @property
    def modello(self) -> float:
        """La somiglianza media di DINOv2 tra le foto."""
        return float(np.mean(self.somiglianze))


def carica(coppie: Path, punteggi: Path, somiglianze: Path, ocr: Path) -> list[Verifica]:
    """Mette insieme, per ogni verifica, i risultati già calcolati delle sue foto."""
    inlier = {(r["foto_query"], r["foto_rif"]): float(r["punteggio"]) for r in leggi_csv(punteggi)}
    modello = {  # la somiglianza DINOv2 non dipende dall'ordine
        frozenset((r["foto_a"], r["foto_b"])): float(r["somiglianza"])
        for r in leggi_csv(somiglianze)
    }
    letture = {r["file"]: r for r in leggi_csv(ocr)}
    codici = {r["obj_id"]: r["codice"] for r in letture.values()}
    verifiche: dict[str, Verifica] = {}
    for r in leggi_csv(coppie):
        query, rif = r["foto_query"], r["foto_rif"]
        scarpa, certificato = (NOME_FILE.match(Path(f).name)["obj_id"] for f in (query, rif))
        v = verifiche.setdefault(r["verifica"], Verifica(r["tipo"], scarpa, certificato))
        v.nome = r["verifica"]
        if r["angolazione"] == ETICHETTA:
            v.righe_ocr = letture[query]["testo"].split(" | ")
            v.codice = codici[certificato]
        else:
            v.punteggi[r["angolazione"]] = inlier[query, rif]
            v.somiglianze.append(modello[frozenset((query, rif))])
    return list(verifiche.values())


def tara(verifiche: list[Verifica]) -> Soglie:
    """Sceglie le quattro soglie con la regola descritta in cima al file."""
    peggiori = {t: [v.peggiore for v in verifiche if v.tipo == t] for t in TIPI}
    modello = {t: [v.modello for v in verifiche if v.tipo == t] for t in TIPI}
    acc = math.ceil(max(peggiori["gemella"]) * (1 + MARGINE) / PASSO) * PASSO
    rif = math.floor(min(peggiori["stessa"]) * (1 - MARGINE) / PASSO) * PASSO
    altro = max(modello["altro_modello"])
    return Soglie(
        locale_acc=acc,
        locale_rif=min(rif, acc),
        globale_acc=round((altro + min(modello["stessa"])) / 2, 2),
        globale_rif=round((altro + min(modello["stessa"] + modello["gemella"])) / 2, 2),
    )


def verdetto(v: Verifica, soglie: Soglie, codice_clonato: bool = False) -> Verdetto:
    """Il verdetto che darebbe il servizio; con il codice clonato l'etichetta coincide."""
    letto = v.codice if codice_clonato else codice_letto(v.righe_ocr, v.codice)
    uguale = codice_clonato or contiene_codice(v.righe_ocr, v.codice)
    return decidi(letto, uguale, v.modello, v.punteggi, soglie).verdetto


def conta(verifiche: list[Verifica], soglie: Soglie) -> dict[str, Counter]:
    """Verdetti per tipo di verifica, più il caso della gemella con il codice clonato."""
    conteggi = {t: Counter(verdetto(v, soglie) for v in verifiche if v.tipo == t) for t in TIPI}
    gemelle = [v for v in verifiche if v.tipo == "gemella"]
    conteggi["gemella, codice clonato"] = Counter(verdetto(v, soglie, True) for v in gemelle)
    return conteggi


def convalida(verifiche: list[Verifica]) -> dict[str, Counter]:
    """Toglie una scarpa alla volta, tara sulle altre e prova su quella esclusa."""
    totale: dict[str, Counter] = {}
    for esclusa in sorted({v.scarpa for v in verifiche}):
        altre = [v for v in verifiche if esclusa not in (v.scarpa, v.certificato)]
        provate = [v for v in verifiche if v.scarpa == esclusa]
        for tipo, conteggio in conta(provate, tara(altre)).items():
            totale.setdefault(tipo, Counter()).update(conteggio)
    return totale


def disegna(verifiche: list[Verifica], soglie: Soglie, out: Path) -> None:
    """Ogni punto è una verifica: il punteggio della sua angolazione peggiore."""
    fig = Figure(figsize=(9, 3.4), layout="tight")
    asse = fig.subplots()
    for riga, (tipo, colore) in enumerate(reversed(TIPI.items())):
        valori = sorted(v.peggiore for v in verifiche if v.tipo == tipo)
        altezze = riga + np.linspace(-0.3, 0.3, len(valori))
        asse.scatter(valori, altezze, s=18, color=colore, alpha=0.8)
    for soglia, nome in ((soglie.locale_rif, "NON CONFORME"), (soglie.locale_acc, "CONFORME")):
        asse.axvline(soglia, color="black", linestyle="--", linewidth=1)
        lato = "right" if nome.startswith("NON") else "left"
        asse.text(soglia, 2.55, f" {nome} ", ha=lato, fontsize=8)
    asse.set_yticks(range(3), [t.replace("_", " ") for t in reversed(TIPI)])
    asse.set(xlabel="inlier dell'angolazione peggiore", ylim=(-0.6, 2.8))
    fig.savefig(out, dpi=150)


def stampa(titolo: str, conteggi: dict[str, Counter]) -> None:
    """Tabella dei verdetti per tipo di verifica."""
    print(f"\n{titolo}\n{'':>24}" + "".join(f"{v:>14}" for v in Verdetto))
    for tipo, conteggio in conteggi.items():
        print(f"{tipo:>24}" + "".join(f"{conteggio[v]:>14}" for v in Verdetto))


def main() -> None:
    """Sceglie le soglie su V1-V2 e ne salva il grafico."""
    sys.stdout.reconfigure(encoding="utf-8")
    out = Path("eval/out")
    parser = argparse.ArgumentParser(description="Taratura delle soglie del verdetto")
    parser.add_argument("--coppie", type=Path, default=Path("data/coppie/coppie_taratura.csv"))
    parser.add_argument(
        "--punteggi",
        type=Path,
        default=out / "punteggi_superpoint_senza_sfondo_coppie_taratura.csv",
    )
    parser.add_argument(
        "--somiglianze", type=Path, default=out / "somiglianze_dinov2_coppie_roc.csv"
    )
    parser.add_argument("--ocr", type=Path, default=out / "ocr_letture.csv")
    parser.add_argument("--out", type=Path, default=out)
    args = parser.parse_args()

    verifiche = carica(args.coppie, args.punteggi, args.somiglianze, args.ocr)
    soglie = tara(verifiche)
    print(f"Soglie scelte su {len(verifiche)} verifiche (da copiare nel file .env):")
    print(f"VERDETTO_LOCALE_ACC={soglie.locale_acc}\nVERDETTO_LOCALE_RIF={soglie.locale_rif}")
    print(f"VERDETTO_GLOBALE_ACC={soglie.globale_acc}\nVERDETTO_GLOBALE_RIF={soglie.globale_rif}")
    stampa("Verdetti sulle stesse foto della taratura", conta(verifiche, soglie))
    stampa("Verdetti su una scarpa mai vista (una esclusa alla volta)", convalida(verifiche))
    disegna(verifiche, soglie, args.out / "taratura_verdetto.png")


if __name__ == "__main__":
    main()
