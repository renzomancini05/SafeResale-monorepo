import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { network } from "hardhat";
import {
  concat,
  getAddress,
  keccak256,
  toHex,
  zeroHash,
  type Address,
  type Hex,
} from "viem";

const STATO = { Attivo: 0, InCessione: 1, Rubato: 2 } as const;
const VERDETTO = { Conforme: 0, Incerto: 1, NonConforme: 2 } as const;
const ANOMALIA = { FurtoDuranteCessione: 0, VerdettoNonConforme: 1 } as const;

type DomainEIP712 = {
  name: string;
  version: string;
  chainId: number;
  verifyingContract: Address;
};

describe("SafeResale - Tests", async function () {
  const { viem } = await network.getOrCreate();
  const publicClient = await viem.getPublicClient();
  const testClient = await viem.getTestClient();

  const wallets = await viem.getWalletClients();
  const [admin, verificatoreAI, produttore, compratore, intruso, relayer] = wallets;

  type TestWallet = (typeof wallets)[number];

  async function deploySafeResale() {
    return viem.deployContract("SafeResale", [
      admin.account.address,
      verificatoreAI.account.address,
    ]);
  }

  type SafeResaleContract = Awaited<ReturnType<typeof deploySafeResale>>;

  async function fraSecondi(secondi: number): Promise<bigint> {
    const blocco = await publicClient.getBlock();
    return blocco.timestamp + BigInt(secondi);
  }

  async function creaAmbiente(): Promise<{
    contratto: SafeResaleContract;
    domain: DomainEIP712;
  }> {
    const contratto = await deploySafeResale();

    const RUOLO_EMITTENTE = await contratto.read.RUOLO_EMITTENTE();
    await contratto.write.grantRole(
      [RUOLO_EMITTENTE, produttore.account.address],
      { account: admin.account }
    );

    const chainId = await publicClient.getChainId();
    const domain: DomainEIP712 = {
      name: "SafeResale",
      version: "1",
      chainId,
      verifyingContract: contratto.address,
    };

    return { contratto, domain };
  }

  // Helper per le firme EIP-712
  async function firmaEmissione(
    wallet: TestWallet,
    domain: DomainEIP712,
    contratto: SafeResaleContract,
    id: bigint,
    hashFoto: Hex[],
    scadenza: bigint
  ): Promise<Hex> {
    const nonce = await contratto.read.nonceUtente([wallet.account.address]);
    const hashListaFoto = keccak256(concat(hashFoto));
    return wallet.signTypedData({
      domain,
      types: {
        EmissioneCertificato: [
          { name: "idCertificato", type: "uint256" },
          { name: "emittente", type: "address" },
          { name: "hashListaFoto", type: "bytes32" },
          { name: "scadenza", type: "uint256" },
          { name: "nonce", type: "uint256" },
        ],
      } as const,
      primaryType: "EmissioneCertificato",
      message: {
        idCertificato: id,
        emittente: wallet.account.address,
        hashListaFoto,
        scadenza,
        nonce,
      },
    });
  }

  async function firmaOfferta(
    wallet: TestWallet,
    domain: DomainEIP712,
    contratto: SafeResaleContract,
    id: bigint,
    addrCompratore: Address,
    scadenza: bigint
  ): Promise<Hex> {
    const nonce = await contratto.read.nonceUtente([wallet.account.address]);
    return wallet.signTypedData({
      domain,
      types: {
        OffertaCessione: [
          { name: "idCertificato", type: "uint256" },
          { name: "venditore", type: "address" },
          { name: "compratore", type: "address" },
          { name: "scadenza", type: "uint256" },
          { name: "nonce", type: "uint256" },
        ],
      } as const,
      primaryType: "OffertaCessione",
      message: {
        idCertificato: id,
        venditore: wallet.account.address,
        compratore: addrCompratore,
        scadenza,
        nonce,
      },
    });
  }

  async function firmaAccettazione(
    wallet: TestWallet,
    domain: DomainEIP712,
    contratto: SafeResaleContract,
    id: bigint,
    conVerifica: boolean,
    scadenza: bigint
  ): Promise<Hex> {
    const nonce = await contratto.read.nonceUtente([wallet.account.address]);
    return wallet.signTypedData({
      domain,
      types: {
        AccettazioneCessione: [
          { name: "idCertificato", type: "uint256" },
          { name: "compratore", type: "address" },
          { name: "conVerifica", type: "bool" },
          { name: "scadenza", type: "uint256" },
          { name: "nonce", type: "uint256" },
        ],
      } as const,
      primaryType: "AccettazioneCessione",
      message: {
        idCertificato: id,
        compratore: wallet.account.address,
        conVerifica,
        scadenza,
        nonce,
      },
    });
  }

  async function firmaVerdettoAI(
    wallet: TestWallet,
    domain: DomainEIP712,
    id: bigint,
    verdetto: number,
    hashRapporto: Hex,
    scadenza: bigint
  ): Promise<Hex> {
    return wallet.signTypedData({
      domain,
      types: {
        RapportoVerifica: [
          { name: "idCertificato", type: "uint256" },
          { name: "verdetto", type: "uint8" },
          { name: "hashRapporto", type: "bytes32" },
          { name: "scadenza", type: "uint256" },
        ],
      } as const,
      primaryType: "RapportoVerifica",
      message: {
        idCertificato: id,
        verdetto,
        hashRapporto,
        scadenza,
      },
    });
  }

  async function firmaFurto(
    wallet: TestWallet,
    domain: DomainEIP712,
    contratto: SafeResaleContract,
    id: bigint,
    segnala: boolean,
    scadenza: bigint
  ): Promise<Hex> {
    const nonce = await contratto.read.nonceUtente([wallet.account.address]);
    return wallet.signTypedData({
      domain,
      types: {
        AzioneFurto: [
          { name: "idCertificato", type: "uint256" },
          { name: "proprietario", type: "address" },
          { name: "segnala", type: "bool" },
          { name: "scadenza", type: "uint256" },
          { name: "nonce", type: "uint256" },
        ],
      } as const,
      primaryType: "AzioneFurto",
      message: {
        idCertificato: id,
        proprietario: wallet.account.address,
        segnala,
        scadenza,
        nonce,
      },
    });
  }

  async function emettiStandard(
    contratto: SafeResaleContract,
    domain: DomainEIP712,
    seriale = "SN-001"
  ): Promise<bigint> {
    const id = await contratto.read.calcolaIdCertificato(["Rolex", "Submariner", seriale]);
    const hashFoto: Hex[] = [
      keccak256(toHex("foto_fronte")),
      keccak256(toHex("foto_retro")),
    ];
    const scadenza = await fraSecondi(600);
    const firma = await firmaEmissione(produttore, domain, contratto, id, hashFoto, scadenza);

    await contratto.write.emettiCertificato(
      [id, produttore.account.address, hashFoto, scadenza, firma],
      { account: relayer.account }
    );
    return id;
  }

  // 1. EMISSIONE E PERMESSI

  it("1. Emette un certificato, salva correttamente i dati e blocca duplicati", async function () {
    const { contratto, domain } = await creaAmbiente();
    const id = await emettiStandard(contratto, domain, "SN-100");

    const [emittente, proprietario, , stato, passaggi, foto] =
      await contratto.read.getCertificato([id]);

    assert.equal(emittente, getAddress(produttore.account.address));
    assert.equal(proprietario, getAddress(produttore.account.address));
    assert.equal(stato, STATO.Attivo);
    assert.equal(passaggi, 0n);
    assert.equal(foto.length, 2);

    const hashFoto: Hex[] = [keccak256(toHex("altra_foto"))];
    const scadenza = await fraSecondi(600);
    const firma2 = await firmaEmissione(produttore, domain, contratto, id, hashFoto, scadenza);

    await viem.assertions.revertWithCustomError(
      contratto.write.emettiCertificato(
        [id, produttore.account.address, hashFoto, scadenza, firma2],
        { account: relayer.account }
      ),
      contratto,
      "CertificatoGiaEsistente"
    );
  });

  it("2. Rifiuta emissione da non autorizzato, senza foto o con firma scaduta", async function () {
    const { contratto, domain } = await creaAmbiente();
    const id = await contratto.read.calcolaIdCertificato(["Nike", "Jordan1", "SN-200"]);
    const hashFoto: Hex[] = [keccak256(toHex("foto"))];
    const scadenzaValida = await fraSecondi(600);

    const firmaIntruso = await firmaEmissione(intruso, domain, contratto, id, hashFoto, scadenzaValida);
    await viem.assertions.revertWithCustomError(
      contratto.write.emettiCertificato(
        [id, intruso.account.address, hashFoto, scadenzaValida, firmaIntruso],
        { account: relayer.account }
      ),
      contratto,
      "EmittenteNonAutorizzato"
    );

    const firmaVuota = await firmaEmissione(produttore, domain, contratto, id, [], scadenzaValida);
    await viem.assertions.revertWithCustomError(
      contratto.write.emettiCertificato(
        [id, produttore.account.address, [], scadenzaValida, firmaVuota],
        { account: relayer.account }
      ),
      contratto,
      "HashFotoObbligatori"
    );

    const scadenzaPassata = await fraSecondi(-10);
    const firmaScaduta = await firmaEmissione(produttore, domain, contratto, id, hashFoto, scadenzaPassata);
    await viem.assertions.revertWithCustomError(
      contratto.write.emettiCertificato(
        [id, produttore.account.address, hashFoto, scadenzaPassata, firmaScaduta],
        { account: relayer.account }
      ),
      contratto,
      "FirmaScaduta"
    );
  });

  // 2. BLOCCO TRASFERIMENTI DIRETTI

  it("3. Blocca transferFrom diretto fuori dalla procedura di cessione", async function () {
    const { contratto, domain } = await creaAmbiente();
    const id = await emettiStandard(contratto, domain, "SN-300");

    await viem.assertions.revertWithCustomError(
      contratto.write.transferFrom(
        [produttore.account.address, compratore.account.address, id],
        { account: produttore.account }
      ),
      contratto,
      "TrasferimentoDirettoNonConsentito"
    );
  });

  // 3. CESSIONE: SENZA VERIFICA, CONFORME, INCERTO, NON CONFORME

  it("4. Cessione SENZA verifica AI: trasferisce e marca verificata = false", async function () {
    const { contratto, domain } = await creaAmbiente();
    const id = await emettiStandard(contratto, domain, "SN-400");

    const scadOfferta = await fraSecondi(600);
    const fVenditore = await firmaOfferta(
      produttore, domain, contratto, id, compratore.account.address, scadOfferta
    );
    await contratto.write.avviaCessione(
      [id, compratore.account.address, scadOfferta, fVenditore],
      { account: relayer.account }
    );

    const scadCompratore = await fraSecondi(600);
    const fCompratore = await firmaAccettazione(
      compratore, domain, contratto, id, false, scadCompratore
    );
    await contratto.write.completaCessione(
      [id, false, VERDETTO.Conforme, zeroHash, 0n, scadCompratore, fCompratore, "0x"],
      { account: relayer.account }
    );

    const [, nuovoProprietario, , stato, passaggi] =
      await contratto.read.getCertificato([id]);
    assert.equal(nuovoProprietario, getAddress(compratore.account.address));
    assert.equal(stato, STATO.Attivo);
    assert.equal(passaggi, 1n);

    const eventi = await contratto.getEvents.CertificatoCeduto();
    assert.equal(eventi.length, 1);
    assert.equal(eventi[0].args.verificata, false);
  });

  it("5. Cessione CON verifica AI Conforme: trasferisce e marca verificata = true", async function () {
    const { contratto, domain } = await creaAmbiente();
    const id = await emettiStandard(contratto, domain, "SN-500");

    const scad = await fraSecondi(600);
    const fVenditore = await firmaOfferta(
      produttore, domain, contratto, id, compratore.account.address, scad
    );
    await contratto.write.avviaCessione(
      [id, compratore.account.address, scad, fVenditore],
      { account: relayer.account }
    );

    const hashRapporto = keccak256(toHex("rapporto_ok"));
    const fCompratore = await firmaAccettazione(compratore, domain, contratto, id, true, scad);
    const fAI = await firmaVerdettoAI(
      verificatoreAI, domain, id, VERDETTO.Conforme, hashRapporto, scad
    );

    await contratto.write.completaCessione(
      [id, true, VERDETTO.Conforme, hashRapporto, scad, scad, fCompratore, fAI],
      { account: relayer.account }
    );

    const eventi = await contratto.getEvents.CertificatoCeduto();
    assert.equal(eventi[0].args.verificata, true);
  });

  it("6. Cessione CON verifica AI Incerto: trasferisce ma marca verificata = false", async function () {
    const { contratto, domain } = await creaAmbiente();
    const id = await emettiStandard(contratto, domain, "SN-600");

    const scad = await fraSecondi(600);
    const fVenditore = await firmaOfferta(
      produttore, domain, contratto, id, compratore.account.address, scad
    );
    await contratto.write.avviaCessione(
      [id, compratore.account.address, scad, fVenditore],
      { account: relayer.account }
    );

    const hashRapporto = keccak256(toHex("rapporto_incerto"));
    const fCompratore = await firmaAccettazione(compratore, domain, contratto, id, true, scad);
    const fAI = await firmaVerdettoAI(
      verificatoreAI, domain, id, VERDETTO.Incerto, hashRapporto, scad
    );

    await contratto.write.completaCessione(
      [id, true, VERDETTO.Incerto, hashRapporto, scad, scad, fCompratore, fAI],
      { account: relayer.account }
    );

    const eventi = await contratto.getEvents.CertificatoCeduto();
    assert.equal(eventi[0].args.verificata, false);
  });

  it("7. Verdetto NonConforme: registra anomalia e blocca la cessione (anche senza verifica)", async function () {
    const { contratto, domain } = await creaAmbiente();
    const id = await emettiStandard(contratto, domain, "SN-700");

    const scad = await fraSecondi(600);
    const fVenditore = await firmaOfferta(
      produttore, domain, contratto, id, compratore.account.address, scad
    );
    await contratto.write.avviaCessione(
      [id, compratore.account.address, scad, fVenditore],
      { account: relayer.account }
    );

    const hashRapporto = keccak256(toHex("rapporto_falso"));
    const fAI = await firmaVerdettoAI(
      verificatoreAI, domain, id, VERDETTO.NonConforme, hashRapporto, scad
    );
    await contratto.write.registraVerdettoNonConforme(
      [id, hashRapporto, scad, fAI],
      { account: relayer.account }
    );

    const anomalie = await contratto.getEvents.AnomaliaRegistrata();
    assert.equal(anomalie.length, 1);
    assert.equal(anomalie[0].args.tipoAnomalia, ANOMALIA.VerdettoNonConforme);

    const fCompratore = await firmaAccettazione(compratore, domain, contratto, id, false, scad);
    await viem.assertions.revertWithCustomError(
      contratto.write.completaCessione(
        [id, false, VERDETTO.Conforme, zeroHash, 0n, scad, fCompratore, "0x"],
        { account: relayer.account }
      ),
      contratto,
      "CessioneBloccataPerNonConformita"
    );
  });

  // 4. SCADENZA DELL'OFFERTA

  it("8. Alla scadenza dell'offerta il certificato torna automaticamente Attivo", async function () {
    const { contratto, domain } = await creaAmbiente();
    const id = await emettiStandard(contratto, domain, "SN-800");

    const scad = await fraSecondi(600);
    const fVenditore = await firmaOfferta(
      produttore, domain, contratto, id, compratore.account.address, scad
    );
    await contratto.write.avviaCessione(
      [id, compratore.account.address, scad, fVenditore],
      { account: relayer.account }
    );

    let [, , , stato] = await contratto.read.getCertificato([id]);
    assert.equal(stato, STATO.InCessione);

    await testClient.increaseTime({ seconds: 700 });
    await testClient.mine({ blocks: 1 });

    [, , , stato] = await contratto.read.getCertificato([id]);
    assert.equal(stato, STATO.Attivo);

    await contratto.write.finalizzaScadenzaCessione([id], { account: relayer.account });
    const offerta = await contratto.read.offerteAttive([id]);
    assert.equal(offerta[1], 0n);
  });

  // 5. SEGNALAZIONE E REVOCA FURTO + ANOMALIA IN CESSIONE

  it("9. Furto su Attivo blocca la cessione; la revoca ripristina Attivo; blocca non proprietari", async function () {
    const { contratto, domain } = await creaAmbiente();
    const id = await emettiStandard(contratto, domain, "SN-900");
    const scad = await fraSecondi(600);

    const fIntruso = await firmaFurto(intruso, domain, contratto, id, true, scad);
    await viem.assertions.revertWithCustomError(
      contratto.write.impostaStatoFurto([id, true, scad, fIntruso], { account: relayer.account }),
      contratto,
      "FirmaNonValida"
    );

    const fFurto = await firmaFurto(produttore, domain, contratto, id, true, scad);
    await contratto.write.impostaStatoFurto([id, true, scad, fFurto], { account: relayer.account });

    let [, , , stato] = await contratto.read.getCertificato([id]);
    assert.equal(stato, STATO.Rubato);

    const fOfferta = await firmaOfferta(
      produttore, domain, contratto, id, compratore.account.address, scad
    );
    await viem.assertions.revertWithCustomError(
      contratto.write.avviaCessione(
        [id, compratore.account.address, scad, fOfferta],
        { account: relayer.account }
      ),
      contratto,
      "StatoNonValido"
    );

    const fRevoca = await firmaFurto(produttore, domain, contratto, id, false, scad);
    await contratto.write.impostaStatoFurto([id, false, scad, fRevoca], { account: relayer.account });

    [, , , stato] = await contratto.read.getCertificato([id]);
    assert.equal(stato, STATO.Attivo);
  });

  it("10. Furto segnalato durante InCessione lascia lo stato invariato e registra anomalia", async function () {
    const { contratto, domain } = await creaAmbiente();
    const id = await emettiStandard(contratto, domain, "SN-1000");
    const scad = await fraSecondi(600);

    const fOfferta = await firmaOfferta(
      produttore, domain, contratto, id, compratore.account.address, scad
    );
    await contratto.write.avviaCessione(
      [id, compratore.account.address, scad, fOfferta],
      { account: relayer.account }
    );

    const fFurto = await firmaFurto(produttore, domain, contratto, id, true, scad);
    await contratto.write.impostaStatoFurto([id, true, scad, fFurto], { account: relayer.account });

    const [, , , stato] = await contratto.read.getCertificato([id]);
    assert.equal(stato, STATO.InCessione);

    const anomalie = await contratto.getEvents.AnomaliaRegistrata();
    assert.equal(anomalie.length, 1);
    assert.equal(anomalie[0].args.tipoAnomalia, ANOMALIA.FurtoDuranteCessione);
  });

  // 6. ENUMERAZIONE CERTIFICATI POSSEDUTI (ERC721Enumerable + tokensOfOwner)

  it("11. Espone IERC721Enumerable e aggiorna tokensOfOwner dopo emissioni e cessioni (incluso ciclo A -> B -> A)", async function () {
    const { contratto, domain } = await creaAmbiente();

    // interfaceId standard di IERC721Enumerable = 0x780e9d63
    const supportaEnumerable = await contratto.read.supportsInterface(["0x780e9d63"]);
    assert.equal(supportaEnumerable, true);

    const id1 = await emettiStandard(contratto, domain, "SN-1101");
    const id2 = await emettiStandard(contratto, domain, "SN-1102");

    const ordina = (ids: readonly bigint[]) => [...ids].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

    assert.equal(await contratto.read.balanceOf([produttore.account.address]), 2n);
    assert.deepEqual(
      ordina(await contratto.read.tokensOfOwner([produttore.account.address])),
      ordina([id1, id2])
    );
    assert.deepEqual(await contratto.read.tokensOfOwner([compratore.account.address]), []);

    // Verifica coerenza anche con tokenOfOwnerByIndex
    const byIndex0 = await contratto.read.tokenOfOwnerByIndex([produttore.account.address, 0n]);
    const byIndex1 = await contratto.read.tokenOfOwnerByIndex([produttore.account.address, 1n]);
    assert.deepEqual(ordina([byIndex0, byIndex1]), ordina([id1, id2]));

    // Cessione id1: produttore -> compratore
    const scad1 = await fraSecondi(600);
    const fOff1 = await firmaOfferta(produttore, domain, contratto, id1, compratore.account.address, scad1);
    await contratto.write.avviaCessione(
      [id1, compratore.account.address, scad1, fOff1],
      { account: relayer.account }
    );
    const fAcc1 = await firmaAccettazione(compratore, domain, contratto, id1, false, scad1);
    await contratto.write.completaCessione(
      [id1, false, VERDETTO.Conforme, zeroHash, 0n, scad1, fAcc1, "0x"],
      { account: relayer.account }
    );

    assert.deepEqual(await contratto.read.tokensOfOwner([produttore.account.address]), [id2]);
    assert.deepEqual(await contratto.read.tokensOfOwner([compratore.account.address]), [id1]);

    // Cessione id1: compratore -> produttore (ciclo A -> B -> A)
    const scad2 = await fraSecondi(600);
    const fOff2 = await firmaOfferta(compratore, domain, contratto, id1, produttore.account.address, scad2);
    await contratto.write.avviaCessione(
      [id1, produttore.account.address, scad2, fOff2],
      { account: relayer.account }
    );
    const fAcc2 = await firmaAccettazione(produttore, domain, contratto, id1, false, scad2);
    await contratto.write.completaCessione(
      [id1, false, VERDETTO.Conforme, zeroHash, 0n, scad2, fAcc2, "0x"],
      { account: relayer.account }
    );

    assert.deepEqual(
      ordina(await contratto.read.tokensOfOwner([produttore.account.address])),
      ordina([id1, id2])
    );
    assert.deepEqual(await contratto.read.tokensOfOwner([compratore.account.address]), []);
  });

  it("12. Rifiuta avviaCessione con scadenza oltre 7 giorni (ScadenzaNonValida)", async function () {
    const { contratto, domain } = await creaAmbiente();
    const id = await emettiStandard(contratto, domain, "SN-1200");

    const scadTroppoLunga = await fraSecondi(7 * 24 * 60 * 60 + 60);
    const fVenditore = await firmaOfferta(
      produttore, domain, contratto, id, compratore.account.address, scadTroppoLunga
    );

    await viem.assertions.revertWithCustomError(
      contratto.write.avviaCessione(
        [id, compratore.account.address, scadTroppoLunga, fVenditore],
        { account: relayer.account }
      ),
      contratto,
      "ScadenzaNonValida"
    );
  });
});