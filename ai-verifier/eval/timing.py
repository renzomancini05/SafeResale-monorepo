"""Tempo di una verifica completa: requisito sotto i 2 minuti in almeno 9 casi su 10 (SRS).

Chiama POST /verify una verifica alla volta, come farebbe l'app, con foto V3-V4 in ordine
casuale ma ripetibile. Il tempo va dall'invio delle foto alla risposta. Conta anche la prima
verifica, più lenta perché carica le reti; le foto da rifare si saltano e si sostituiscono.

Uso (da ai-verifier/), con il servizio acceso:
    python -m eval.timing --prepara      copia le foto R in data/riferimenti (solo la prima volta)
    python -m eval.timing
"""

import argparse
import random
import shutil
import sys
import time
from pathlib import Path

import httpx
import numpy as np
from matplotlib.figure import Figure

from app.storage import nome_cartella
from eval.common import NOME_FILE, leggi_csv, scrivi_csv

LIMITE = 120  # secondi
COLONNE = ["verifica", "tipo", "secondi", "verdetto", "punteggi"]


def token_id(obj_id: str) -> str:
    """Certificato di prova di una scarpa: obj03 -> 0x00...03."""
    return nome_cartella(hex(int(obj_id.removeprefix("obj"))))


def prepara(data: Path) -> None:
    """Copia le foto R di ogni scarpa dove il servizio cerca quelle del certificato."""
    for foto in sorted((data / "foto").glob("obj*/obj*_R_*.jpg")):
        nome = NOME_FILE.match(foto.name)
        cartella = data / "riferimenti" / token_id(nome["obj_id"])
        cartella.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(foto, cartella / f"{nome['angolazione']}.jpg")


def raggruppa(coppie: list[dict[str, str]]) -> list[dict]:
    """Una voce per verifica: scarpa del certificato e foto nuova di ogni angolazione."""
    verifiche: dict[str, dict] = {}
    for r in coppie:
        certificato = NOME_FILE.match(Path(r["foto_rif"]).name)["obj_id"]
        voce = {"verifica": r["verifica"], "tipo": r["tipo"], "certificato": certificato}
        verifiche.setdefault(r["verifica"], voce | {"foto": {}})
        verifiche[r["verifica"]]["foto"][r["angolazione"]] = r["foto_query"]
    return list(verifiche.values())


def cronometra(client: httpx.Client, voce: dict, codice: str, data: Path) -> dict | None:
    """Una verifica completa; None se il servizio chiede di rifare una foto."""
    file = {a: (f"{a}.jpg", (data / f).read_bytes()) for a, f in voce["foto"].items()}
    campi = {
        "tokenId": token_id(voce["certificato"]),
        "offerNonce": "1",
        "buyer": "0x" + "1" * 40,
        "category": "sneaker",
        "expectedSerial": codice,
    }
    inizio = time.perf_counter()
    risposta = client.post("/verify", data=campi, files=file)
    secondi = time.perf_counter() - inizio
    if risposta.status_code == 422 and isinstance(risposta.json()["detail"], dict):
        return None
    risposta.raise_for_status()
    rapporto = risposta.json()["report"]
    return {
        "verifica": voce["verifica"],
        "tipo": voce["tipo"],
        "secondi": round(secondi, 2),
        "verdetto": rapporto["verdict"],
        "punteggi": " ".join(f"{a}={p}" for a, p in sorted(rapporto["scores"].items())),
    }


def riassunto(secondi: list[float]) -> dict[str, float]:
    """Mediana, 90° percentile, massimo e quota di verifiche entro il limite."""
    return {
        "mediana": float(np.median(secondi)),
        "p90": float(np.percentile(secondi, 90)),
        "massimo": max(secondi),
        "entro il limite": sum(s < LIMITE for s in secondi) / len(secondi),
    }


def disegna(secondi: list[float], path: Path) -> None:
    """Una barra per verifica, con il limite dei 2 minuti."""
    figura = Figure(figsize=(11, 4.5), layout="constrained")
    assi = figura.subplots()
    assi.bar(range(1, len(secondi) + 1), secondi, color="#2A6FDB")
    assi.axhline(LIMITE, color="#D1457A", linestyle="--", label="limite: 2 minuti")
    p90 = riassunto(secondi)["p90"]
    assi.axhline(p90, color="#131A2A", linestyle=":", label=f"9 su 10 entro {p90:.0f} s")
    assi.set(xlabel="verifica", ylabel="secondi", ylim=(0, LIMITE * 1.1))
    assi.legend(loc="center right")
    figura.savefig(path, dpi=150)


def main() -> None:
    """Cronometra le verifiche sul servizio acceso."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default="http://127.0.0.1:8000")
    parser.add_argument("--data", type=Path, default=Path("data"))
    parser.add_argument("--out", type=Path, default=Path("eval/out"))
    parser.add_argument("--prove", type=int, default=50)
    parser.add_argument("--prepara", action="store_true")
    args = parser.parse_args()
    if args.prepara:
        prepara(args.data)
        return
    scarpe = leggi_csv(args.data / "manifest_oggetti.csv")
    codici = {r["obj_id"]: r["codice_etichetta"] for r in scarpe}
    verifiche = raggruppa(leggi_csv(args.data / "coppie" / "coppie_test.csv"))
    random.Random(65).shuffle(verifiche)

    righe, saltate = [], 0
    with httpx.Client(base_url=args.url, timeout=600) as client:
        for voce in verifiche:
            riga = cronometra(client, voce, codici[voce["certificato"]], args.data)
            if riga is None:
                saltate += 1
                continue
            righe.append(riga)
            print(f"{len(righe):3} {riga['secondi']:6.1f} s  {riga['verifica']} {riga['verdetto']}")
            if len(righe) == args.prove:
                break
    if not righe:
        sys.exit("Nessuna verifica completata")
    scrivi_csv(args.out / "tempi.csv", righe, COLONNE)
    secondi = [r["secondi"] for r in righe]
    disegna(secondi, args.out / "tempi.png")
    r = riassunto(secondi)
    print(f"\n{len(righe)} verifiche, {saltate} saltate per una foto da rifare")
    print(f"mediana {r['mediana']:.1f} s, p90 {r['p90']:.1f} s, massimo {r['massimo']:.1f} s")
    print(f"entro {LIMITE} s: {r['entro il limite']:.0%} (requisito: almeno 90%)")


if __name__ == "__main__":
    main()
