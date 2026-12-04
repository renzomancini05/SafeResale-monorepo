"""Test della generazione delle coppie (eval/build_pairs.py)."""

from collections import Counter

from eval.build_pairs import coppie_roc, coppie_verifica, tipo_coppia

ANGOLAZIONI = ["laterale_esterno", "tallone"]


def _oggetto(obj_id, lato, modello, gemella=""):
    return {"obj_id": obj_id, "lato": lato, "modello": modello, "gemella_obj_id": gemella}


OGGETTI = {
    "obj01": _oggetto("obj01", "sx", "Air Force 1", gemella="obj02"),
    "obj02": _oggetto("obj02", "sx", "Air Force 1", gemella="obj01"),
    "obj03": _oggetto("obj03", "sx", "Timberland"),
    "obj04": _oggetto("obj04", "dx", "Air Force 1"),
}


def _foto(obj_ids=OGGETTI, sessioni=(("R", 1), ("V1", 2), ("V3", 2))):
    """Una foto per scatto: R con 1 scatto, V1 e V3 con 2 scatti per angolazione."""
    return [
        {
            "file": f"foto/{obj}/{obj}_{sessione}_{angolazione}_{scatto}.jpg",
            "obj_id": obj,
            "scarpa": obj,
            "sessione": sessione,
            "angolazione": angolazione,
            "scatto": str(scatto),
        }
        for obj in obj_ids
        for sessione, scatti in sessioni
        for angolazione in ANGOLAZIONI
        for scatto in range(1, scatti + 1)
    ]


def test_tipo_di_coppia():
    assert tipo_coppia(OGGETTI["obj01"], OGGETTI["obj01"]) == "stessa"
    assert tipo_coppia(OGGETTI["obj01"], OGGETTI["obj02"]) == "gemella"
    assert tipo_coppia(OGGETTI["obj01"], OGGETTI["obj03"]) == "altro_modello"
    assert tipo_coppia(OGGETTI["obj01"], OGGETTI["obj04"]) is None


def test_stesso_modello_ma_non_gemella_viene_saltata():
    terza_af1 = _oggetto("obj05", "sx", "Air Force 1")

    assert tipo_coppia(OGGETTI["obj01"], terza_af1) is None


def test_coppie_roc():
    righe = coppie_roc(_foto(), OGGETTI)

    # Per scarpa e angolazione: 5 scatti -> 10 coppie, meno le 2 della stessa sessione
    stessa_obj01 = [r for r in righe if r["tipo"] == "stessa" and r["scarpa_a"] == "obj01"]
    assert len(stessa_obj01) == 8 * len(ANGOLAZIONI)
    # Gemelle: 5 scatti x 5 scatti per angolazione
    assert Counter(r["tipo"] for r in righe)["gemella"] == 25 * len(ANGOLAZIONI)
    # La destra (obj04) si confronta solo con sé stessa
    assert {r["tipo"] for r in righe if "obj04" in (r["scarpa_a"], r["scarpa_b"])} == {"stessa"}


def test_coppie_di_taratura_contro_la_r():
    righe = coppie_verifica(_foto(), OGGETTI, ["V1"])

    verifiche_obj01 = {r["verifica"]: r["tipo"] for r in righe if r["scarpa_query"] == "obj01"}
    assert verifiche_obj01 == {
        "obj01_V1_1_vs_obj01": "stessa",
        "obj01_V1_1_vs_obj02": "gemella",
        "obj01_V1_1_vs_obj03": "altro_modello",
        "obj01_V1_2_vs_obj01": "stessa",
        "obj01_V1_2_vs_obj02": "gemella",
        "obj01_V1_2_vs_obj03": "altro_modello",
    }
    assert all("_R_" in r["foto_rif"] and "_V1_" in r["foto_query"] for r in righe)
    assert len([r for r in righe if r["verifica"] == "obj01_V1_1_vs_obj02"]) == len(ANGOLAZIONI)


def test_nessuna_verifica_di_test_nelle_sessioni_di_taratura():
    righe = coppie_verifica(_foto(), OGGETTI, ["V3", "V4"])

    assert righe
    assert not any("_V1_" in r["foto_query"] for r in righe)

