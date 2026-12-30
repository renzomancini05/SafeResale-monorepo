# Progetto SafeResale
## Gruppo 65 - Corso di Ingegneria del Software A.A. 2026/2027

### Prima di iniziare

Copiare `.env.example` in `.env` e impostare password, segreti e variabili della blockchain. Il file `.env` non va caricato su GitHub.

### Avvio da PC (senza HTTPS)

```bash
docker compose up
```

L'app sarà raggiungibile su `http://localhost:3000`.

### Avvio con HTTPS (per smartphone in rete locale)

Fuori da `localhost`, i browser richiedono HTTPS per usare la fotocamera e le API crittografiche del wallet. Il profilo `https` avvia Caddy come reverse proxy davanti all'app (con redirect automatico da HTTP porta `80` a HTTPS porta `443`).

1. Impostare `DEV_HOST` nel file `.env` con l'indirizzo IPv4 in LAN del PC (es. `DEV_HOST=192.168.1.10`).
2. Avviare i servizi con il profilo `https`:

```bash
docker compose --profile https up
```

3. *(Solo la prima volta)* Estrarre il certificato root pubblico generato da Caddy (**non** committarlo nel repository):

```bash
docker compose cp caddy:/data/caddy/pki/authorities/local/root.crt ./caddy-root.crt
```

4. Trasferire `caddy-root.crt` sullo smartphone e renderlo attendibile:
   - **iPhone (iOS):** aprire il file → *Impostazioni → Profilo scaricato → Installa*, poi attivare **Caddy Local Authority** in *Impostazioni → Generali → Info → Impostazioni attendibilità certificati*.
   - **Android:** *Impostazioni → Sicurezza* (o *Crittografia e credenziali*) → *Installa un certificato → Certificato CA* e selezionare `caddy-root.crt` *(il percorso esatto può variare in base al produttore)*.
5. Aprire dal telefono **`https://<DEV_HOST>`** (senza `:3000`). Anche `http://<DEV_HOST>` reindirizza automaticamente a HTTPS.

Finché non si elimina il volume `caddy_data`, non serve reinstallare il certificato sul telefono nemmeno se cambia l'IP in `DEV_HOST` (basta aggiornare `.env` e riavviare Caddy).

Per installare SafeResale nella schermata Home:
- **iPhone (Safari):** *Condividi → Aggiungi alla schermata Home*.
- **Android (Chrome):** menu `⋮` → *Installa app* / *Aggiungi a schermata Home*.

### Arresto

- Fermare i container mantenendo database, foto e certificati di Caddy:

```bash
docker compose down
```

*(Non usare `down -v` se non si vogliono cancellare anche i volumi con i dati e la CA locale.)*
