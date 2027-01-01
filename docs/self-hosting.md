# Host JotTrade yourself

This guide runs JotTrade and its database on your own computer or server, with Docker. The files are in [`self-host/`](../self-host).

- **To run it**: Docker with Docker Compose 2.24 or later, 1 GB of free memory and 2 GB of free disk space.
- **To build the image**: 4 GB of memory and 8 GB of free disk space.
- **Processors**: amd64 (Intel, AMD) and arm64 (Apple, Raspberry Pi 4 and later with a 64-bit system).

## First start

1. Get the files:

   ```sh
   git clone --branch main https://github.com/pointmekin/jottrade.git
   cd jottrade
   ```

2. Get the image. The [releases page](https://github.com/pointmekin/jottrade/releases) shows if a released image exists.
   - **No release yet**: build the image from the files. This takes some minutes.

     ```sh
     docker build -t jottrade:local .
     ```

   - **With a release**: you do not build. In step 4, set `JOTTRADE_IMAGE` to the version, for example `ghcr.io/pointmekin/jottrade:1.2.3`. Always use a version, so that an update occurs only when you choose it.

3. Make your settings file. All the commands after this one run in the folder `self-host`.

   ```sh
   cd self-host
   cp example.env .env
   chmod 600 .env
   ```

4. Open `.env` in a text editor and set the values of the part "Required". Run this command two times, for `BETTER_AUTH_SECRET` and for `POSTGRES_PASSWORD`:

   ```sh
   openssl rand -hex 32
   ```

5. Start the server:

   ```sh
   docker compose up --detach --wait
   ```

   The command ends without an error when the server and the database work. If it fails, read [When the server does not start](#when-the-server-does-not-start).

6. Open <http://localhost:3000>, select **Create account**, and log a trade.

**Make your account before you open the server to other people.** With `SIGN_UP_MODE=first`, the first visitor who signs up gets the only account.

## Settings

Set the values in `self-host/.env`. After a change, run `docker compose up --detach --wait` again. The server reads the values when it starts.

### Required

| Name | Value |
| --- | --- |
| `JOTTRADE_IMAGE` | The image and its version |
| `BETTER_AUTH_SECRET` | Signs the sessions and encrypts the saved broker keys. The server does not start without it, with the example value, or with less than 32 characters. Do not change it later: each person must sign in again, and each broker connection asks for its key again. |
| `POSTGRES_PASSWORD` | The password of the database: letters and numbers only. The database takes it at the first start. A later change in `.env` does not change the password in the database. |
| `BETTER_AUTH_URL` | The address that you open in the browser, for example `http://localhost:3000` |

### Who can make an account

| `SIGN_UP_MODE` | Who can sign up |
| --- | --- |
| `first` | Only the first person. **Use this for one person.** |
| `open` | Anyone who can open the address. This is also the value when the line is not there. |
| `closed` | Nobody |

- People who have an account can sign in with each value.
- With another value, the server does not start.
- For more than one person, set `open`, let each person make an account, then set `closed` and start the server again.
- With `first`, sign-up opens again when the last account is deleted. To prevent this, set `closed` and start the server again before you delete the last account.
- If the server stopped during the first sign-up, sign-up can be closed although you have no account that works. Your journal is empty at this time, so start again with an empty database. The first command deletes all the data of this server:

  ```sh
  docker compose down --volumes
  docker compose up --detach --wait
  ```

### AI tools

`AI_CONNECTIONS` decides if a person can connect an AI tool, such as Claude or Codex, to their journal. [AI tools](ai-tools.md) says how to connect one, and what it can read.

| `AI_CONNECTIONS` | What happens |
| --- | --- |
| `off` | Nobody can connect an AI tool, and Settings does not show it. The server has no address for AI tools, and gets nothing from their sites. This is also the value when the line is not there. |
| `on` | A person can connect an AI tool in Settings, Your data. |

- With another value, the server does not start.
- After a change to `off`, no connection works. A change back to `on` lets the connections that nobody ended work again.
- For `on`, `BETTER_AUTH_URL` must start with `https://`, or be an address of the same computer, such as `http://localhost:3000`. With another address, AI connections are off. The standard for this sign-in refuses plain HTTP, because it sends a secret for the journal.
- Each person can read `/ai-tools` on your server without an account. It says how to connect, and that your server has no connection when this is off.
- An AI tool on the internet, such as Claude.ai or ChatGPT, must be able to open your address. A server in your home network works only with a tool on a computer in that network.

### Search engines and automatic tools

Your server gives `/robots.txt`, `/sitemap.xml` and `/llms.txt`. They name `BETTER_AUTH_URL` as the address, and they have no data from a journal. `/llms.txt` says what JotTrade is, and if your server has a connection for AI tools. The landing page is the same for each server: it names the public JotTrade site as its main address, so a search engine shows one page and not many copies.

### Optional

A service without its values is off, and the app does not show it. If a service has only some of its values, the log names the missing one.

| Names | What they add |
| --- | --- |
| `RESEND_API_KEY`, `EMAIL_FROM` | Email for "Forgot password?", through Resend. Without them, a person cannot reset a forgotten password. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google sign-in. Add `<your address>/api/auth/callback/google` as a redirect address in the Google Cloud console. |
| `GCP_BUCKET_NAME`, `GCP_SERVICE_ACCOUNT_KEY` | Trade screenshots, in a Google Cloud Storage bucket. The key is the service account JSON in base64. JotTrade cannot keep screenshots in a local folder today. |
| `GEMINI_API_KEY` | "Interpret with Gemini" in Find or ask |
| `CRON_SECRET` | A fixed secret for the [daily job](#daily-broker-sync). Without it, the server makes one at each start. |

## Your home network, without HTTPS

To open JotTrade on a phone in the same network, use the address of the server. This example uses `192.168.1.20`. Set these values and start the server again:

```sh
JOTTRADE_BIND=0.0.0.0
BETTER_AUTH_URL=http://192.168.1.20:3000
```

You can sign in, log trades, import files and copy text at this address. These things are different without HTTPS:

- The browser sends everything, also your password, without encryption. Do this only in a network that you trust. Do not open this port to the internet.
- Google sign-in does not work, because Google accepts only HTTPS addresses and `localhost`.
- AI tools cannot connect. See [AI tools](#ai-tools).

### A second address

`BETTER_AUTH_URL` is the main address. At another address, sign-in shows "Invalid origin". Add each other address, with a comma between them:

```sh
BETTER_AUTH_TRUSTED_ORIGINS=http://localhost:3000,http://journal.home.example.com:3000
```

If the main address starts with `https://`, each other address must also start with `https://`. The browser keeps the session of an HTTPS server only on HTTPS.

## HTTPS with a domain

Use HTTPS when you open JotTrade from outside your home. The compose file has a proxy, Caddy, which gets the certificate by itself.

1. Point the domain, for example `journal.example.com`, to your server. Open the ports 80 and 443.
2. Set these values. `JOTTRADE_BIND` stays `127.0.0.1`, so that people reach the app only through the proxy.

   ```sh
   COMPOSE_PROFILES=https
   JOTTRADE_DOMAIN=journal.example.com
   BETTER_AUTH_URL=https://journal.example.com
   JOTTRADE_BIND=127.0.0.1
   ```

3. Start the server again with `docker compose up --detach --wait`.

If you use your own proxy, it must do these things:

- It sends the requests to `http://127.0.0.1:3000` and keeps the `Host` header.
- It sets `X-Forwarded-For` to the address of the visitor, and does not keep a value that the visitor sent. JotTrade limits sign-in attempts for each address, so two people can sign in at the same time.

For nginx, that is:

```nginx
location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

## Daily broker sync

Brokers delete old history, so JotTrade must sync also when nobody opens it. The server syncs the connected accounts one minute after each start, and then each 24 hours. You do not need a cron job. The log shows the result:

```sh
docker compose logs app | grep "Daily broker sync"
```

The same job removes the deleted trades that are older than 30 days, with their screenshots. `trades` in the log line says how many. If the storage does not delete a file, the trade stays hidden and the job tries again the next day. If you turn off the screenshot storage, deleted trades with screenshots stay in the database until it is on again.

Before you go back to a version without "Deleted trades", empty that list in **Settings → Your data**. An older version does not know the list, so it shows and counts these trades again.

## Backup

A backup is one file with the database and your `.env`:

```sh
sh backup.sh
```

The script writes `backups/jottrade-<date>.tar`. Copy the file to another computer, and keep it private, because it holds your secrets. The app can run during the backup.

- **Broker connections need the same `BETTER_AUTH_SECRET` after a restore.** With another secret, the trades are there, but each connection asks for its key again.
- Screenshots are in your Google Cloud Storage bucket, not in this file. The same bucket name and key in `.env` show them again.

## Restore

The restore replaces the present database with the one in the backup.

1. On a new computer, do the steps 1 to 3 of [First start](#first-start). Then take the settings from the backup, in place of step 4:

   ```sh
   tar -xOf jottrade-20260901-080000.tar env > .env
   ```

2. Restore the data, and start the server:

   ```sh
   sh restore.sh jottrade-20260901-080000.tar
   ```

The script stops when the secret in `.env` is not the one of the backup. If the file is damaged, the present data stays: start the app again with `docker compose up --detach --wait`.

## Update and go back

1. Read the notes of the new version.
2. Make a backup: `sh backup.sh`.
3. Set the new version in `JOTTRADE_IMAGE`. If you build the image, give each build its own name, so that the earlier one stays. In the folder `jottrade`, run `git pull` and then `docker build -t jottrade:2026-09-01 .`, and set `JOTTRADE_IMAGE=jottrade:2026-09-01`.
4. Start it: `docker compose up --detach --wait`.

The server changes the database tables before it starts. All the changes of one update are in one transaction. If one fails, the server does not start, and your data is as it was.

To go back, set the earlier version in `JOTTRADE_IMAGE` and start the server again. An update only adds to the tables, so the version before it works with them. If the notes of a version say that this is not possible, restore the backup from step 2 with the earlier version.

## Is it working?

`docker compose ps` shows the state of each part. The app is `healthy` only when the server answers and the database accepts its password. Docker asks `/api/health` each 10 seconds. The address answers 200, or 503 when the database does not work.

- When the database restarts, the app connects again by itself.
- When the server stops, or when the computer starts again, Docker starts the server again.

### When the server does not start

Read the reason:

```sh
docker compose logs app
```

| The log says | What to do |
| --- | --- |
| `BETTER_AUTH_SECRET is not set` or `is an example` | Make a secret with `openssl rand -hex 32`, and set it in `.env`. |
| `no connection to the database: password authentication failed` | `POSTGRES_PASSWORD` is not the password of the first start. Set the first one again. |
| `a database migration failed` | Your data is as before. Set the earlier version in `JOTTRADE_IMAGE`, start the server, and report the message in an [issue](https://github.com/pointmekin/jottrade/issues). |
| `SIGN_UP_MODE must be one of`, `AI_CONNECTIONS must be one of` | Correct the value in `.env`. |

Docker tries the start again until you correct the problem. To stop it, run `docker compose stop`.

## Which requests leave your server

JotTrade sends no data about its use, to nobody. It has no analytics and no update check, and the fonts come from your server. A request leaves only for a service that you set up:

| Service | When | To |
| --- | --- | --- |
| Exness | A person connected an Exness account: sync and price charts | `api.exness.com` |
| Binance | A person connected a Binance account: sync and price charts | `fapi.binance.com` |
| Resend | Somebody asks for a password reset | `api.resend.com` |
| Google sign-in | Somebody signs in with Google. The browser also loads the profile picture from Google. | `accounts.google.com`, `oauth2.googleapis.com`, `www.googleapis.com`, `googleusercontent.com` |
| Google Cloud Storage | Somebody adds, opens or deletes a screenshot, or a deleted trade with screenshots goes away for good | `storage.googleapis.com`, `oauth2.googleapis.com` |
| Gemini | Somebody selects "Interpret with Gemini". The request has the text that the person typed. | `generativelanguage.googleapis.com` |
| AI tools | Only with `AI_CONNECTIONS=on`: somebody connects an AI tool, or a connected tool renews its access. The server reads the public description of the tool. | The site of the tool, for example `claude.ai`, `chatgpt.com` or `opencode.ai` |

A connected AI tool asks this server, so the journal data that the trader chose goes to that tool. The page where the trader agrees says what it gets.

Two parts of the setup also use the internet: Docker, when it gets an image, and Caddy, when it gets the certificate for your domain.
