"""Lettura delle foto di riferimento, una per angolazione: {tokenId}/{angolazione}.jpg.

Per ora da una cartella locale (RIFERIMENTI_DIR); lo storage privato arriva con MinIO.
"""

from pathlib import Path

from app.config import get_settings


def nome_cartella(token_id: str) -> str:
    """Il tokenId in forma unica: 0x e 64 cifre esadecimali minuscole."""
    return f"0x{int(token_id, 16):064x}"


def foto_riferimento(token_id: str, angolazioni: list[str]) -> dict[str, bytes]:
    """Le foto scattate all'emissione del certificato.

    Raises:
        FileNotFoundError: se manca la cartella o anche una sola foto.
    """
    cartella = Path(get_settings().riferimenti_dir) / nome_cartella(token_id)
    return {a: (cartella / f"{a}.jpg").read_bytes() for a in angolazioni}
