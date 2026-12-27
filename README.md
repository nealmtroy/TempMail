# TempMail — Self-Hosted VPS (HTTP + SMTP + SQLite)

Lightweight disposable email web app with a Private API, Public BFF, built-in SMTP receiver, and SQLite storage — designed to run on a single VPS.

## Features
- **Single-process Node.js**: HTTP server (`@hono/node-server`), built-in SMTP receiver (`smtp-server` on port `25`), and `node:sqlite` storage.
- **Private API (`/api/v1/*`)**: Protected by `Authorization: Bearer <PRIVATE_API_KEY>`.
- **Public Web UI (`/bff/*` + SPA)**: Uses short-lived `HttpOnly` HMAC session cookies (`BFF_SESSION_SECRET`) so `PRIVATE_API_KEY` is never exposed to browsers.
- **Direct Inbox URLs**: Open `https://domain.com/nama@domain.com` directly.
- **Auto Domain Discovery**: Domains routed to your MX (`MX_HOST`) are automatically detected via DNS MX lookup and persisted in SQLite.
- **7-Day Auto-Cleanup**: Hourly cleanup deletes expired emails (`RETENTION_HOURS=168`).

## Receiving through Cloudflare (optional)
A domain can receive through Cloudflare Email Routing instead of the built-in SMTP server: a catch-all rule sends its mail to `worker/email-worker.js`, which posts it to `/inbound/cloudflare`.
- Set `CF_INBOUND_SECRET` in `.env`, and the same value as the Worker secret `INGEST_SECRET`. The endpoint does not exist while it is empty.
- The domain must already be known to the app (listed in `/bff/domains`) before its MX moves to Cloudflare.
- If the server is down, the sender gets a temporary error and retries, as with direct SMTP.
- Every stored mail logs a `[Mail] path=smtp|cloudflare ... delay=..s` line, so both paths can be compared.

## Local Development
1. Copy `.env.example` to `.env` and adjust `PRIVATE_API_KEY` and `BFF_SESSION_SECRET`.
2. Build frontend & run server:
   ```bash
   npm install
   npm run build
   npm run dev
   ```
   *(In local dev on Windows, you can set `SMTP_PORT=2525` in `.env` if port `25` requires admin privileges).*

## Deploy on VPS (Docker)
1. Point an `A` record `mx.domainkamu.com` -> `<IP_VPS_KAMU>`.
2. On your email domains/subdomains, add an `MX` record pointing to `mx.domainkamu.com` (Priority `10`).
3. Clone this repo on your VPS, copy `.env.example` to `.env` with strong secrets, and run:
   ```bash
   docker compose up -d --build
   ```
4. Put **Nginx** or **Caddy** in front of `127.0.0.1:3000` for HTTPS (`443`). Make sure port `25` is open in your VPS firewall for incoming SMTP.
