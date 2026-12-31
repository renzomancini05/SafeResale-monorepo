// SPDX-License-Identifier: MIT
pragma solidity ^0.8.34;

import "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import "@openzeppelin/contracts/token/ERC721/extensions/ERC721Enumerable.sol";
import "@openzeppelin/contracts/access/AccessControl.sol";
import "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";

/// @title Registro Certificati SafeResale
/// @notice Gestisce certificati ERC-721 non trasferibili liberamente per beni usati di valore
contract SafeResale is ERC721, ERC721Enumerable, AccessControl, EIP712 {
    using ECDSA for bytes32;

    /// @notice Ruolo assegnato agli emittenti autorizzati (produttori)
    bytes32 public constant RUOLO_EMITTENTE = keccak256("RUOLO_EMITTENTE");

    /// @notice Ruolo assegnato all'indirizzo di firma del servizio di verifica AI
    bytes32 public constant RUOLO_VERIFICATORE = keccak256("RUOLO_VERIFICATORE");

    /// @notice Durata massima consentita per un'offerta di cessione
    uint256 public constant MAX_DURATA_OFFERTA = 7 days;

    enum StatoCertificato {
        Attivo,
        InCessione,
        Rubato
    }

    enum Verdetto {
        Conforme,
        Incerto,
        NonConforme
    }

    enum TipoAnomalia {
        FurtoDuranteCessione,
        VerdettoNonConforme
    }

    struct DatiCertificato {
        address emittente;
        uint256 dataEmissione;
        StatoCertificato stato;
        uint256 numeroPassaggi;
        bytes32[] hashFotoRiferimento;
    }

    struct OffertaCessione {
        address compratore;
        uint256 scadenza;
        bool bloccataPerNonConformita;
    }

    // Typehash EIP-712 per firme strutturate (RNF-ISW-02, RNF-SIC-01)
    bytes32 private constant TIPO_EMISSIONE = keccak256(
        "EmissioneCertificato(uint256 idCertificato,address emittente,bytes32 hashListaFoto,uint256 scadenza,uint256 nonce)"
    );
    bytes32 private constant TIPO_OFFERTA = keccak256(
        "OffertaCessione(uint256 idCertificato,address venditore,address compratore,uint256 scadenza,uint256 nonce)"
    );
    bytes32 private constant TIPO_ACCETTAZIONE = keccak256(
        "AccettazioneCessione(uint256 idCertificato,address compratore,bool conVerifica,uint256 scadenza,uint256 nonce)"
    );
    bytes32 private constant TIPO_VERDETTO = keccak256(
        "RapportoVerifica(uint256 idCertificato,uint8 verdetto,bytes32 hashRapporto,uint256 scadenza)"
    );
    bytes32 private constant TIPO_FURTO = keccak256(
        "AzioneFurto(uint256 idCertificato,address proprietario,bool segnala,uint256 scadenza,uint256 nonce)"
    );

    mapping(uint256 => DatiCertificato) private _certificati;
    mapping(uint256 => OffertaCessione) public offerteAttive;
    mapping(address => uint256) public nonceUtente;

    bool private _trasferimentoInternoAutorizzato;

    // Eventi per la ricostruzione dello storico (RS-7.1, RS-7.2, RNF-ISW-03)
    event CertificatoEmesso(
        uint256 indexed idCertificato,
        address indexed emittente,
        uint256 dataEmissione
    );
    event CessioneAvviata(
        uint256 indexed idCertificato,
        address indexed venditore,
        address indexed compratore,
        uint256 scadenza
    );
    event CertificatoCeduto(
        uint256 indexed idCertificato,
        address indexed venditore,
        address indexed compratore,
        bool verificata,
        uint256 dataCessione
    );
    event FurtoSegnalato(
        uint256 indexed idCertificato,
        address indexed proprietario,
        uint256 dataSegnalazione
    );
    event FurtoRevocato(
        uint256 indexed idCertificato,
        address indexed proprietario,
        uint256 dataRevoca
    );
    event AnomaliaRegistrata(
        uint256 indexed idCertificato,
        TipoAnomalia tipoAnomalia,
        bytes32 hashDettagli,
        uint256 dataRegistrazione
    );

    // Errori custom (più efficienti in gas rispetto alle stringhe nei require)
    error CertificatoGiaEsistente();
    error HashFotoObbligatori();
    error EmittenteNonAutorizzato();
    error FirmaNonValida();
    error FirmaScaduta();
    error CompratoreNonValido();
    error ScadenzaNonValida();
    error StatoNonValido();
    error CessioneBloccataPerNonConformita();
    error VerdettoNonConforme();
    error TrasferimentoDirettoNonConsentito();

    /// @notice Inizializza il contratto assegnando i ruoli di amministratore e verificatore AI
    /// @param amministratore Indirizzo dell'amministratore di sistema
    /// @param verificatoreAI Indirizzo pubblico del servizio di verifica visiva
    constructor(address amministratore, address verificatoreAI)
        ERC721("Certificato SafeResale", "SRSC")
        EIP712("SafeResale", "1")
    {
        _grantRole(DEFAULT_ADMIN_ROLE, amministratore);
        _grantRole(RUOLO_VERIFICATORE, verificatoreAI);
    }

    /// @notice Calcola l'identificativo univoco dell'oggetto da marca, modello e seriale (RS-2.2)
    /// @param marca Marca dell'oggetto
    /// @param modello Modello dell'oggetto
    /// @param numeroDiSerie Numero di serie fisico dell'oggetto
    /// @return Identificativo numerico univoco (tokenId)
    function calcolaIdCertificato(
        string calldata marca,
        string calldata modello,
        string calldata numeroDiSerie
    ) public pure returns (uint256) {
        return uint256(keccak256(abi.encode(marca, modello, numeroDiSerie)));
    }

    /// @notice Emette un nuovo certificato tramite firma EIP-712 di un emittente autorizzato (RS-2.3, RS-2.7, RS-2.8)
    /// @param idCertificato Identificativo univoco dell'oggetto
    /// @param emittente Indirizzo dell'emittente autorizzato
    /// @param hashFotoRiferimento Elenco degli hash delle foto di riferimento
    /// @param scadenzaFirma Timestamp di scadenza della firma
    /// @param firmaEmittente Firma EIP-712 dell'emittente
    function emettiCertificato(
        uint256 idCertificato,
        address emittente,
        bytes32[] calldata hashFotoRiferimento,
        uint256 scadenzaFirma,
        bytes calldata firmaEmittente
    ) external {
        if (!hasRole(RUOLO_EMITTENTE, emittente)) revert EmittenteNonAutorizzato();
        if (block.timestamp > scadenzaFirma) revert FirmaScaduta();
        if (_ownerOf(idCertificato) != address(0)) revert CertificatoGiaEsistente();
        if (hashFotoRiferimento.length == 0) revert HashFotoObbligatori();

        bytes32 hashListaFoto = keccak256(abi.encodePacked(hashFotoRiferimento));
        uint256 nonceCorrente = nonceUtente[emittente]++;

        bytes32 digest = _hashTypedDataV4(
            keccak256(
                abi.encode(
                    TIPO_EMISSIONE,
                    idCertificato,
                    emittente,
                    hashListaFoto,
                    scadenzaFirma,
                    nonceCorrente
                )
            )
        );
        if (digest.recover(firmaEmittente) != emittente) revert FirmaNonValida();

        _certificati[idCertificato] = DatiCertificato({
            emittente: emittente,
            dataEmissione: block.timestamp,
            stato: StatoCertificato.Attivo,
            numeroPassaggi: 0,
            hashFotoRiferimento: hashFotoRiferimento
        });

        _trasferimentoInternoAutorizzato = true;
        _safeMint(emittente, idCertificato);
        _trasferimentoInternoAutorizzato = false;

        emit CertificatoEmesso(idCertificato, emittente, block.timestamp);
    }

    /// @notice Avvia la procedura di cessione con firma EIP-712 del proprietario (RS-4.1, RS-4.2, RS-4.3)
    /// @param idCertificato Identificativo del certificato
    /// @param compratore Indirizzo del compratore designato
    /// @param scadenzaOfferta Timestamp di scadenza dell'offerta
    /// @param firmaVenditore Firma EIP-712 del proprietario attuale
    function avviaCessione(
        uint256 idCertificato,
        address compratore,
        uint256 scadenzaOfferta,
        bytes calldata firmaVenditore
    ) external {
        if (compratore == address(0)) revert CompratoreNonValido();
        if (
            scadenzaOfferta <= block.timestamp ||
            scadenzaOfferta > block.timestamp + MAX_DURATA_OFFERTA
        ) revert ScadenzaNonValida();

        address proprietario = ownerOf(idCertificato);
        if (compratore == proprietario) revert CompratoreNonValido();

        _sincronizzaScadenza(idCertificato);
        if (_certificati[idCertificato].stato != StatoCertificato.Attivo) revert StatoNonValido();

        uint256 nonceCorrente = nonceUtente[proprietario]++;
        bytes32 digest = _hashTypedDataV4(
            keccak256(
                abi.encode(
                    TIPO_OFFERTA,
                    idCertificato,
                    proprietario,
                    compratore,
                    scadenzaOfferta,
                    nonceCorrente
                )
            )
        );
        if (digest.recover(firmaVenditore) != proprietario) revert FirmaNonValida();

        _certificati[idCertificato].stato = StatoCertificato.InCessione;
        offerteAttive[idCertificato] = OffertaCessione({
            compratore: compratore,
            scadenza: scadenzaOfferta,
            bloccataPerNonConformita: false
        });

        emit CessioneAvviata(idCertificato, proprietario, compratore, scadenzaOfferta);
    }

    /// @notice Registra un verdetto Non Conforme dal servizio AI bloccando la cessione (RS-4.9, RS-8.2)
    /// @param idCertificato Identificativo del certificato
    /// @param hashRapporto Hash del rapporto di verifica off-chain
    /// @param scadenzaRapporto Timestamp di validità del rapporto firmato
    /// @param firmaVerificatore Firma EIP-712 del servizio AI
    function registraVerdettoNonConforme(
        uint256 idCertificato,
        bytes32 hashRapporto,
        uint256 scadenzaRapporto,
        bytes calldata firmaVerificatore
    ) external {
        if (block.timestamp > scadenzaRapporto) revert FirmaScaduta();

        _sincronizzaScadenza(idCertificato);
        if (_certificati[idCertificato].stato != StatoCertificato.InCessione) revert StatoNonValido();

        bytes32 digest = _hashTypedDataV4(
            keccak256(
                abi.encode(
                    TIPO_VERDETTO,
                    idCertificato,
                    uint8(Verdetto.NonConforme),
                    hashRapporto,
                    scadenzaRapporto
                )
            )
        );
        if (!hasRole(RUOLO_VERIFICATORE, digest.recover(firmaVerificatore))) revert FirmaNonValida();

        offerteAttive[idCertificato].bloccataPerNonConformita = true;
        emit AnomaliaRegistrata(
            idCertificato,
            TipoAnomalia.VerdettoNonConforme,
            hashRapporto,
            block.timestamp
        );
    }

    /// @notice Completa la cessione con firma del compratore e opzionale verdetto AI (RS-4.5..4.12)
    /// @param idCertificato Identificativo del certificato
    /// @param conVerifica True se si allega un rapporto di verifica visiva
    /// @param verdetto Esito della verifica (ignorato se conVerifica e' false)
    /// @param hashRapporto Hash del rapporto di verifica AI
    /// @param scadenzaRapporto Scadenza della firma del rapporto AI
    /// @param scadenzaFirmaCompratore Scadenza della firma del compratore
    /// @param firmaCompratore Firma EIP-712 del compratore
    /// @param firmaVerificatore Firma EIP-712 del servizio AI (vuota se conVerifica e' false)
    function completaCessione(
        uint256 idCertificato,
        bool conVerifica,
        Verdetto verdetto,
        bytes32 hashRapporto,
        uint256 scadenzaRapporto,
        uint256 scadenzaFirmaCompratore,
        bytes calldata firmaCompratore,
        bytes calldata firmaVerificatore
    ) external {
        if (block.timestamp > scadenzaFirmaCompratore) revert FirmaScaduta();

        _sincronizzaScadenza(idCertificato);
        if (_certificati[idCertificato].stato != StatoCertificato.InCessione) revert StatoNonValido();

        OffertaCessione memory offerta = offerteAttive[idCertificato];
        if (offerta.bloccataPerNonConformita) revert CessioneBloccataPerNonConformita();

        uint256 nonceCorrente = nonceUtente[offerta.compratore]++;
        bytes32 digestCompratore = _hashTypedDataV4(
            keccak256(
                abi.encode(
                    TIPO_ACCETTAZIONE,
                    idCertificato,
                    offerta.compratore,
                    conVerifica,
                    scadenzaFirmaCompratore,
                    nonceCorrente
                )
            )
        );
        if (digestCompratore.recover(firmaCompratore) != offerta.compratore) revert FirmaNonValida();

        bool marcataComeVerificata = false;
        if (conVerifica) {
            if (block.timestamp > scadenzaRapporto) revert FirmaScaduta();
            if (verdetto == Verdetto.NonConforme) revert VerdettoNonConforme();

            bytes32 digestAI = _hashTypedDataV4(
                keccak256(
                    abi.encode(
                        TIPO_VERDETTO,
                        idCertificato,
                        uint8(verdetto),
                        hashRapporto,
                        scadenzaRapporto
                    )
                )
            );
            if (!hasRole(RUOLO_VERIFICATORE, digestAI.recover(firmaVerificatore))) {
                revert FirmaNonValida();
            }

            // RS-4.8 e RS-4.10: solo Conforme e' marcata verificata; Incerto -> non verificata
            marcataComeVerificata = (verdetto == Verdetto.Conforme);
        }

        address venditore = ownerOf(idCertificato);
        delete offerteAttive[idCertificato];
        _certificati[idCertificato].stato = StatoCertificato.Attivo;
        _certificati[idCertificato].numeroPassaggi += 1;

        _trasferimentoInternoAutorizzato = true;
        _transfer(venditore, offerta.compratore, idCertificato);
        _trasferimentoInternoAutorizzato = false;

        emit CertificatoCeduto(
            idCertificato,
            venditore,
            offerta.compratore,
            marcataComeVerificata,
            block.timestamp
        );
    }

    /// @notice Segnala o revoca un furto con firma EIP-712 del proprietario (RS-6.1..6.7, RS-8.1)
    /// @param idCertificato Identificativo del certificato
    /// @param segnala True per segnalare il furto, false per revocarlo
    /// @param scadenzaFirma Scadenza della firma del proprietario
    /// @param firmaProprietario Firma EIP-712 del proprietario attuale
    function impostaStatoFurto(
        uint256 idCertificato,
        bool segnala,
        uint256 scadenzaFirma,
        bytes calldata firmaProprietario
    ) external {
        if (block.timestamp > scadenzaFirma) revert FirmaScaduta();

        address proprietario = ownerOf(idCertificato);
        uint256 nonceCorrente = nonceUtente[proprietario]++;
        bytes32 digest = _hashTypedDataV4(
            keccak256(
                abi.encode(
                    TIPO_FURTO,
                    idCertificato,
                    proprietario,
                    segnala,
                    scadenzaFirma,
                    nonceCorrente
                )
            )
        );
        if (digest.recover(firmaProprietario) != proprietario) revert FirmaNonValida();

        _sincronizzaScadenza(idCertificato);
        StatoCertificato statoCorrente = _certificati[idCertificato].stato;

        if (segnala) {
            if (statoCorrente == StatoCertificato.InCessione) {
                // RS-6.7 e RS-8.1: lascia invariato lo stato e registra anomalia
                emit AnomaliaRegistrata(
                    idCertificato,
                    TipoAnomalia.FurtoDuranteCessione,
                    bytes32(0),
                    block.timestamp
                );
            } else {
                if (statoCorrente != StatoCertificato.Attivo) revert StatoNonValido();
                _certificati[idCertificato].stato = StatoCertificato.Rubato;
                emit FurtoSegnalato(idCertificato, proprietario, block.timestamp);
            }
        } else {
            if (statoCorrente != StatoCertificato.Rubato) revert StatoNonValido();
            _certificati[idCertificato].stato = StatoCertificato.Attivo;
            emit FurtoRevocato(idCertificato, proprietario, block.timestamp);
        }
    }

    /// @notice Ripristina esplicitamente lo stato Attivo se l'offerta di cessione e' scaduta (RS-4.11)
    /// @param idCertificato Identificativo del certificato
    function finalizzaScadenzaCessione(uint256 idCertificato) external {
        _requireOwned(idCertificato);
        _sincronizzaScadenza(idCertificato);
    }

    /// @notice Restituisce i dati pubblici del certificato con stato aggiornato alla scadenza (RS-3.2, RNF-AFF-01)
    /// @param idCertificato Identificativo del certificato
    /// @return emittente Indirizzo dell'emittente
    /// @return proprietarioAttuale Indirizzo del titolare attuale
    /// @return dataEmissione Timestamp di emissione
    /// @return statoEffettivo Stato corrente tenendo conto di eventuali scadenze
    /// @return numeroPassaggi Numero totale di cessioni completate
    /// @return hashFotoRiferimento Elenco degli hash delle foto di riferimento
    function getCertificato(uint256 idCertificato)
        external
        view
        returns (
            address emittente,
            address proprietarioAttuale,
            uint256 dataEmissione,
            StatoCertificato statoEffettivo,
            uint256 numeroPassaggi,
            bytes32[] memory hashFotoRiferimento
        )
    {
        proprietarioAttuale = ownerOf(idCertificato);
        DatiCertificato storage dati = _certificati[idCertificato];

        statoEffettivo = dati.stato;
        if (
            statoEffettivo == StatoCertificato.InCessione &&
            block.timestamp > offerteAttive[idCertificato].scadenza
        ) {
            statoEffettivo = StatoCertificato.Attivo;
        }

        return (
            dati.emittente,
            proprietarioAttuale,
            dati.dataEmissione,
            statoEffettivo,
            dati.numeroPassaggi,
            dati.hashFotoRiferimento
        );
    }

    /// @notice Restituisce gli identificativi dei certificati attualmente posseduti da un indirizzo (RS-7.3)
    /// @param proprietario Indirizzo pubblico del wallet
    /// @return Elenco degli idCertificato posseduti
    function tokensOfOwner(address proprietario) external view returns (uint256[] memory) {
        uint256 totale = balanceOf(proprietario);
        uint256[] memory ids = new uint256[](totale);
        for (uint256 i = 0; i < totale; i++) {
            ids[i] = tokenOfOwnerByIndex(proprietario, i);
        }
        return ids;
    }

    function _sincronizzaScadenza(uint256 idCertificato) internal {
        if (
            _certificati[idCertificato].stato == StatoCertificato.InCessione &&
            block.timestamp > offerteAttive[idCertificato].scadenza
        ) {
            delete offerteAttive[idCertificato];
            _certificati[idCertificato].stato = StatoCertificato.Attivo;
        }
    }

    /// @dev Blocca qualsiasi transferFrom / safeTransferFrom al di fuori della cessione (RNF-ISW-01)
    function _update(address to, uint256 tokenId, address auth)
        internal
        override(ERC721, ERC721Enumerable)
        returns (address)
    {
        if (!_trasferimentoInternoAutorizzato) revert TrasferimentoDirettoNonConsentito();
        return super._update(to, tokenId, auth);
    }

    function _increaseBalance(address account, uint128 value)
        internal
        override(ERC721, ERC721Enumerable)
    {
        super._increaseBalance(account, value);
    }

    /// @notice Verifica il supporto delle interfacce ERC-721, ERC-721 Enumerable e AccessControl
    /// @param interfaceId Identificativo dell'interfaccia ERC-165
    /// @return True se l'interfaccia e' supportata
    function supportsInterface(bytes4 interfaceId)
        public
        view
        override(ERC721, ERC721Enumerable, AccessControl)
        returns (bool)
    {
        return super.supportsInterface(interfaceId);
    }
}