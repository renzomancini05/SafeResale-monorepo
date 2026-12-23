"""Test della lettura del codice sull'etichetta (app/pipeline/ocr.py)."""

import cv2
import numpy as np
import pytest

from app.pipeline.ocr import codice_letto, contiene_codice, leggi, normalizza


def test_normalizza_toglie_spazi_e_corregge_o_e_i():
    assert normalizza("cw2288-111") == "CW2288111"
    assert normalizza("1OO6I 94") == "1006194"


def test_codice_trovato_anche_dentro_altro_testo():
    righe = ["US 7", "7M1006194", "MADE IN INDONESIA"]

    assert contiene_codice(righe, "10061 94")
    assert not contiene_codice(righe, "10061 23 34")  # il codice della gemella


def test_legge_un_codice_stampato():
    foto = np.full((600, 1000, 3), 245, np.uint8)
    cv2.putText(foto, "CW2288-111", (60, 330), cv2.FONT_HERSHEY_SIMPLEX, 3, (20, 20, 20), 8)

    assert contiene_codice(leggi(foto), "CW2288-111")


@pytest.mark.parametrize(
    ("riga", "atteso", "letto"),
    [
        ("CW2288-111", "CW2288-111", "CW2288-111"),
        ("CW2288-111", "315122-111", "CW2288-111"),  # il codice della gemella
        ("7M694", "10061 94", None),  # letto a pezzi
        ("CW2288-117", "CW2288-111", None),  # un solo carattere: può essere un errore
        ("SHOES IN", "10061 94", None),  # stessa forma, ma sono parole
        ("ALTRO123", "AB1234", None),  # codice senza separatori
    ],
)
def test_codice_uguale_diverso_o_illeggibile(riga, atteso, letto):
    assert codice_letto(["US 7", riga, "EUR 40"], atteso) == letto
