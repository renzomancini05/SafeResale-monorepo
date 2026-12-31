import { privateKeyToAccount } from 'viem/accounts';

const BASE = 'http://localhost:3000';
const EMAIL = '<email_utente_proprietario_registrato>';
const PASSWORD = '<password_account_proprietario>';
const OWNER_PK = '<chiave_privata_wallet_proprietario_0x...>';
const OTHER_PK = '<chiave_privata_altro_wallet_per_test_firma_errata_403_0x...>';
const ID_ATTIVO = '<id_certificato_in_stato_attivo_0x...>';
const ID_IN_CESSIONE = '<id_certificato_in_stato_in_cessione_0x...>';
const ID_CEDUTO_AD_ALTRI = '<id_certificato_di_proprieta_di_altro_utente_0x...>';

const owner = privateKeyToAccount(OWNER_PK);
const other = privateKeyToAccount(OTHER_PK);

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

async function firma(account, payload) {
  const { domain, types, primaryType, message } = payload.typedData;
  return account.signTypedData({
    domain,
    types,
    primaryType,
    message: {
      idCertificato: BigInt(message.idCertificato),
      proprietario: message.proprietario,
      segnala: message.segnala,
      scadenza: BigInt(message.scadenza),
      nonce: BigInt(message.nonce),
    },
  });
}

// 1. Login
const login = await api('/api/auth/login', {
  method: 'POST',
  body: { email: EMAIL, password: PASSWORD },
});
const cookie = login.setCookies.map((c) => c.split(';')[0]).join('; ');
console.log('LOGIN:', login.status, login.data);

// 2. Non proprietario -> atteso 403
console.log(
  'NON PROPRIETARIO:',
  await api('/api/certificati/furto/prepare', {
    method: 'POST',
    cookie,
    body: { idCertificato: ID_CEDUTO_AD_ALTRI, segnala: true },
  })
);

// 3. Firma fatta da wallet diverso -> atteso 403
const prepBad = await api('/api/certificati/furto/prepare', {
  method: 'POST',
  cookie,
  body: { idCertificato: ID_ATTIVO, segnala: true },
});
const badSig = await firma(other, prepBad.data);
console.log(
  'FIRMA ALTRUI:',
  await api('/api/certificati/furto/segnala', {
    method: 'POST',
    cookie,
    body: {
      idCertificato: ID_ATTIVO,
      scadenzaFirma: prepBad.data.scadenzaFirma,
      firmaProprietario: badSig,
    },
  })
);

// 4. Segnalazione valida su ATTIVO -> atteso 200 (esito: RUBATO)
const sigSegnala = await firma(owner, prepBad.data);
console.log(
  'SEGNALA ATTIVO:',
  await api('/api/certificati/furto/segnala', {
    method: 'POST',
    cookie,
    body: {
      idCertificato: ID_ATTIVO,
      scadenzaFirma: prepBad.data.scadenzaFirma,
      firmaProprietario: sigSegnala,
    },
  })
);

// 5. Doppia segnalazione sullo stesso certificato -> atteso 409
console.log(
  'SEGNALA GIA RUBATO:',
  await api('/api/certificati/furto/prepare', {
    method: 'POST',
    cookie,
    body: { idCertificato: ID_ATTIVO, segnala: true },
  })
);

// 6. Revoca valida -> atteso 200 (esito: REVOCATO)
const prepRevoca = await api('/api/certificati/furto/prepare', {
  method: 'POST',
  cookie,
  body: { idCertificato: ID_ATTIVO, segnala: false },
});
const sigRevoca = await firma(owner, prepRevoca.data);
console.log(
  'REVOCA:',
  await api('/api/certificati/furto/revoca', {
    method: 'POST',
    cookie,
    body: {
      idCertificato: ID_ATTIVO,
      scadenzaFirma: prepRevoca.data.scadenzaFirma,
      firmaProprietario: sigRevoca,
    },
  })
);

// 7. Segnalazione durante IN CESSIONE -> atteso 200 (esito: ANOMALIA_REGISTRATA, stato: InCessione)
const prepInc = await api('/api/certificati/furto/prepare', {
  method: 'POST',
  cookie,
  body: { idCertificato: ID_IN_CESSIONE, segnala: true },
});
const sigInc = await firma(owner, prepInc.data);
console.log(
  'SEGNALA IN CESSIONE:',
  await api('/api/certificati/furto/segnala', {
    method: 'POST',
    cookie,
    body: {
      idCertificato: ID_IN_CESSIONE,
      scadenzaFirma: prepInc.data.scadenzaFirma,
      firmaProprietario: sigInc,
    },
  })
);

// 8. Verifica cronologia pubblica aggiornata
console.log('PUBBLICO ATTIVO:', (await api(`/api/certificati/pubblico/${ID_ATTIVO}`)).data.certificato.cronologia);
console.log('PUBBLICO IN CESSIONE:', (await api(`/api/certificati/pubblico/${ID_IN_CESSIONE}`)).data.certificato.cronologia);