import { privateKeyToAccount } from 'viem/accounts';

const BASE = 'http://localhost:3000';

// Venditore = account Hardhat #2
const SELLER_EMAIL = '<email_utente_venditore_registrato>';
const SELLER_PASS = '<password_account_venditore>';
const SELLER_PK = '<chiave_privata_wallet_venditore_0x...>';

// Compratore = account Hardhat #4 (o #3 se non possiede già ID_CEDUTO)
const BUYER_EMAIL = '<email_utente_compratore_registrato>';
const BUYER_PASS = '<password_account_compratore>';
const BUYER_PK = '<chiave_privata_wallet_compratore_0x...>';

// ID stampati da seed.ts nei log di blockchain
const ID_ATTIVO = '<id_certificato_in_stato_attivo_0x...>';
const ID_CEDUTO_AD_3 = '<id_certificato_di_proprieta_di_altro_utente_0x...>'; // di proprietà di #3
const ID_RUBATO = '<id_certificato_in_stato_rubato_0x...>';

const seller = privateKeyToAccount(SELLER_PK);
const buyer = privateKeyToAccount(BUYER_PK);

async function api(path, { method = 'GET', body, cookie } = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data, setCookies: res.headers.getSetCookie() };
}

async function login(email, password) {
  const res = await api('/api/auth/login', {
    method: 'POST',
    body: { email, password },
  });
  if (res.status !== 200) throw new Error(`Login fallito per ${email}: ${JSON.stringify(res)}`);
  return res.setCookies.map((c) => c.split(';')[0]).join('; ');
}

async function firmaOfferta(account, payload) {
  const { domain, types, primaryType, message } = payload.typedData;
  return account.signTypedData({
    domain,
    types,
    primaryType,
    message: {
      idCertificato: BigInt(message.idCertificato),
      venditore: message.venditore,
      compratore: message.compratore,
      scadenza: BigInt(message.scadenza),
      nonce: BigInt(message.nonce),
    },
  });
}

const scadenzaFutura = Math.floor(Date.now() / 1000) + (60*60*24*6);

const sellerCookie = await login(SELLER_EMAIL, SELLER_PASS);
const buyerCookie = await login(BUYER_EMAIL, BUYER_PASS);
console.log('SELLER:', seller.address, '| BUYER:', buyer.address);

// 1. Compratore == venditore -> atteso 400
console.log(
  'AUTO-CESSIONE:',
  await api('/api/cessione/offerta/prepare', {
    method: 'POST',
    cookie: sellerCookie,
    body: { idCertificato: ID_ATTIVO, compratore: seller.address, scadenzaOfferta: scadenzaFutura },
  })
);

// 2. Compratore address(0) -> atteso 400
console.log(
  'COMPRATORE NULLO:',
  await api('/api/cessione/offerta/prepare', {
    method: 'POST',
    cookie: sellerCookie,
    body: {
      idCertificato: ID_ATTIVO,
      compratore: '0x0000000000000000000000000000000000000000',
      scadenzaOfferta: scadenzaFutura,
    },
  })
);

// 3. Scadenza passata -> atteso 422
console.log(
  'SCADENZA PASSATA:',
  await api('/api/cessione/offerta/prepare', {
    method: 'POST',
    cookie: sellerCookie,
    body: {
      idCertificato: ID_ATTIVO,
      compratore: buyer.address,
      scadenzaOfferta: Math.floor(Date.now() / 1000) - 60,
    },
  })
);

// 4. Non proprietario -> atteso 403
console.log(
  'NON PROPRIETARIO:',
  await api('/api/cessione/offerta/prepare', {
    method: 'POST',
    cookie: sellerCookie,
    body: { idCertificato: ID_CEDUTO_AD_3, compratore: buyer.address, scadenzaOfferta: scadenzaFutura },
  })
);

// 5. Certificato rubato -> atteso 409
console.log(
  'RUBATO:',
  await api('/api/cessione/offerta/prepare', {
    method: 'POST',
    cookie: sellerCookie,
    body: { idCertificato: ID_RUBATO, compratore: buyer.address, scadenzaOfferta: scadenzaFutura },
  })
);

// 6. Prepare valido
const prep = await api('/api/cessione/offerta/prepare', {
  method: 'POST',
  cookie: sellerCookie,
  body: { idCertificato: ID_ATTIVO, compratore: buyer.address, scadenzaOfferta: scadenzaFutura },
});
if (prep.status !== 200) throw new Error(`Prepare fallito: ${JSON.stringify(prep)}`);

// 7. Firma fatta dal wallet sbagliato -> atteso 403
const badSig = await firmaOfferta(buyer, prep.data);
console.log(
  'FIRMA ALTRUI:',
  await api('/api/cessione/offerta/invia', {
    method: 'POST',
    cookie: sellerCookie,
    body: {
      idCertificato: ID_ATTIVO,
      compratore: buyer.address,
      scadenzaOfferta: scadenzaFutura,
      firmaVenditore: badSig,
    },
  })
);

// 8. Invio valido -> atteso 200 (stato: InCessione)
const sig = await firmaOfferta(seller, prep.data);
console.log(
  'AVVIO CESSIONE:',
  await api('/api/cessione/offerta/invia', {
    method: 'POST',
    cookie: sellerCookie,
    body: {
      idCertificato: ID_ATTIVO,
      compratore: buyer.address,
      scadenzaOfferta: scadenzaFutura,
      firmaVenditore: sig,
    },
  })
);

// 9. Seconda offerta sullo stesso certificato -> atteso 409
console.log(
  'GIA IN CESSIONE:',
  await api('/api/cessione/offerta/prepare', {
    method: 'POST',
    cookie: sellerCookie,
    body: { idCertificato: ID_ATTIVO, compratore: buyer.address, scadenzaOfferta: scadenzaFutura },
  })
);

// 10. Offerte ricevute dal compratore (deve comparire ID_ATTIVO) e dal venditore (non deve comparire)
console.log('OFFERTE BUYER:', await api('/api/cessione/offerte', { cookie: buyerCookie }));
console.log('OFFERTE SELLER:', await api('/api/cessione/offerte', { cookie: sellerCookie }));

// 11. Verifica stato pubblico
console.log(
  'PUBBLICO:',
  (await api(`/api/certificati/pubblico/${ID_ATTIVO}`)).data?.certificato?.stato
);