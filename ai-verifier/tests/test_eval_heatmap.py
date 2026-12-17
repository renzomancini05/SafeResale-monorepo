"""Test della scelta del campione di coppie (eval/eval_heatmap.py)."""

from eval.eval_heatmap import campione


def _coppie():
    righe = []
    for angolazione in ("tallone", "punta"):
        for tipo in ("stessa", "gemella", "altro_modello"):
            for n in range(5):
                righe.append({"angolazione": angolazione, "tipo": tipo, "foto_a": f"{tipo}{n}"})
    return righe


def test_campione_per_angolazione_e_tipo():
    scelte = campione(_coppie(), per_tipo=2)

    assert len(scelte) == 2 * 2 * 2  # 2 angolazioni x 2 tipi x 2 coppie
    assert {r["tipo"] for r in scelte} == {"stessa", "gemella"}  # niente altro modello


def test_campione_sempre_uguale():
    assert campione(_coppie(), per_tipo=2) == campione(_coppie(), per_tipo=2)
