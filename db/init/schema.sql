-- Estensione per generare UUID lato database
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Enum dei verdetti AI
CREATE TYPE verdetto_verifica AS ENUM ('Conforme', 'Incerto', 'NonConforme');

-- 1. Utenti (account off-chain + indirizzo wallet pubblico)
CREATE TABLE utenti (
    id_utente UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(255) NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    indirizzo_wallet CHAR(42) UNIQUE, -- formato 0x... (NULL finche' non crea il wallet al primo login)
    CONSTRAINT chk_wallet_hex CHECK (
        indirizzo_wallet IS NULL OR indirizzo_wallet ~ '^0x[0-9a-fA-F]{40}$'
    )
);

-- 2. Emittenti (specializzazione 1:1 di utenti)
CREATE TABLE emittenti (
    id_utente UUID PRIMARY KEY REFERENCES utenti(id_utente) ON DELETE CASCADE,
    ragione_sociale VARCHAR(255) NOT NULL,
    partita_iva VARCHAR(32) NOT NULL UNIQUE,
    approvato BOOLEAN NOT NULL DEFAULT FALSE
);

-- 3. Oggetti fisici (dati descrittivi collegati all'idCertificato on-chain)
-- id_certificato e' un uint256: salvato come stringa decimale (max 78 cifre) o hex 0x... (66 caratteri)
CREATE TABLE oggetti (
    id_certificato VARCHAR(78) PRIMARY KEY,
    marca VARCHAR(120) NOT NULL,
    modello VARCHAR(120) NOT NULL,
    categoria VARCHAR(80) NOT NULL,
    numero_di_serie VARCHAR(120) NOT NULL
);

-- 4. Dati foto di riferimento acquisite all'emissione (le imaggini sono salvate nello storage privato)
CREATE TABLE foto_riferimento (
    id_foto UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    id_certificato VARCHAR(78) NOT NULL REFERENCES oggetti(id_certificato) ON DELETE CASCADE,
    angolazione VARCHAR(80) NOT NULL,
    hash_immagine CHAR(66) NOT NULL, -- bytes32 in formato 0x...
    percorso_storage TEXT NOT NULL,
    data_scatto DATE NOT NULL DEFAULT CURRENT_DATE,
    CONSTRAINT uq_foto_angolazione UNIQUE (id_certificato, angolazione),
    CONSTRAINT chk_hash_immagine CHECK (hash_immagine ~ '^0x[0-9a-fA-F]{64}$')
);

-- 5. Rapporti di verifica visiva prodotti dal servizio AI
CREATE TABLE rapporti_verifica (
    id_rapporto UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    id_certificato VARCHAR(78) NOT NULL REFERENCES oggetti(id_certificato) ON DELETE CASCADE,
    verdetto verdetto_verifica NOT NULL,
    punteggi JSONB NOT NULL, -- inlier, es. {"tallone": 220, "texture_punta": 180}
    numero_di_serie_letto VARCHAR(120),
    versione_pipeline VARCHAR(64) NOT NULL,
    hash_rapporto CHAR(66) NOT NULL, -- bytes32 in formato 0x...
    rapporto_json TEXT NOT NULL, -- reportJson di /verify, salvato senza riscriverlo: serve a ricalcolare l'hash
    scadenza_firma TIMESTAMPTZ NOT NULL,
    firma_verificatore TEXT NOT NULL,
    CONSTRAINT chk_hash_rapporto CHECK (hash_rapporto ~ '^0x[0-9a-fA-F]{64}$')
);