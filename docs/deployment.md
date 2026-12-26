# Deployment Guide

Ollie deploys as a Next.js app on **Vercel** with **PostgreSQL** for persistence. An optional **NVIDIA DGX Spark** host provides private inference. The DGX Spark is never required for the app to boot or answer.

Do not use ephemeral SQLite or local disk for production data on Vercel. The serverless filesystem is discarded between invocations.

## Prerequisites

- A Vercel account
- A PostgreSQL database reachable from Vercel (Neon, Vercel Postgres, Supabase, or Postgres on a host you control)
- Optional: DGX Spark with an OpenAI-compatible server (vLLM, Ollama, or NVIDIA NIM) exposed over HTTPS

## Environment variables

Copy `.env.example`. Set these in the Vercel project (Production and Preview):

| Name | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | Yes on Vercel | Postgres connection string. Prefer the pooled URL for the app. |
| `DATABASE_URL_UNPOOLED` | Recommended | Direct URL for migrations (`scripts/migrate.mjs`) |
| `DGX_SPARK_BASE_URL` | No | OpenAI-compatible base, e.g. `https://spark.example.com/v1` |
| `DGX_SPARK_API_KEY` | No | Bearer token for the DGX Spark gateway |
| `DGX_SPARK_MODEL` | No | Model id, default `ollie-local` |
| `DGX_SPARK_BACKEND_URL` | No | Optional custom embeddings / batch host API |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | No | Enables real Google Calendar OAuth when you add it |
| `SPOTIFY_CLIENT_ID` / `SPOTIFY_CLIENT_SECRET` | No | Enables real Spotify OAuth when you add it |

Session signing material is created at runtime and stored in Postgres (`app_kv`). Do not put it in the repo.

Local development and tests omit `DATABASE_URL` and use PGlite. On Vercel, missing `DATABASE_URL` is a hard error so the app never writes personal data to a throwaway disk.

## Vercel project settings

1. Import the Git repository.
2. Framework preset: Next.js.
3. Build command: `npm run build` (runs `next build` then migrations when `DATABASE_URL` is present).
4. Output: default Next.js.
5. Node.js 20 or 22.
6. Add the environment variables above.
7. Deploy.

`vercel.json` sets service-worker and manifest headers so the PWA can install and update.

After the first deploy, open `/api/system/health` and confirm `database: "postgres"`. Register a new account or use a seed demo login from the landing page.

## Postgres on or beside the DGX Spark

If you host Postgres yourself:

1. Create database `ollie` and a least-privilege role.
2. Allow TLS connections from Vercel (public hostname or a tunnel). Vercel cannot reach a LAN-only address.
3. Set `DATABASE_URL` to the TLS URL.
4. Run `npm run build` once with that URL so migrations apply, or let the first production request apply them.

Keep daily backups. Account deletion removes live rows; backup retention should match your privacy policy.

## Wiring the DGX Spark

The Next.js server on Vercel calls the DGX Spark; browsers never see `DGX_SPARK_API_KEY`.

1. On the DGX Spark, run an OpenAI-compatible server, for example:
   - vLLM: `.../v1/chat/completions`
   - Ollama: enable the OpenAI-compatible listener
   - NVIDIA NIM: use the NIM OpenAI-compatible port
2. Put the server behind HTTPS. Practical options:
   - **Cloudflare Tunnel** (`cloudflared`) to a public hostname
   - **Tailscale Funnel** if your tailnet policy allows it
   - A reverse proxy (Caddy or nginx) with a real certificate
3. Require a bearer token on the tunnel or the inference server.
4. In Vercel, set:
   - `DGX_SPARK_BASE_URL=https://<your-host>/v1`
   - `DGX_SPARK_API_KEY=<token>`
   - `DGX_SPARK_MODEL=<served model name>`
   - optionally `DGX_SPARK_BACKEND_URL=https://<your-host>/ollie` for custom embedding or batch jobs
5. Redeploy or wait for the new environment to apply.
6. Open **Connections → DGX Spark Host** or `GET /api/system/dgx-status`. Expect `mode: "dgx-spark"` and a latency number when the host answers.

If the tunnel drops, status shows unreachable and Ollie switches to **Built-in Local Engine** automatically.

The gateway sends only permission-filtered evidence. Do not point `DGX_SPARK_BASE_URL` at a host you do not trust with that filtered pack.

## Local run

```bash
npm install
npm run icons
npm run dev
```

Open `http://localhost:3000`. Seed users (password `ollie-demo`):

- `maya` — personal history, family circle, hiking circle
- `jordan`, `sam`, `riley`

Or register a fresh solo account. No friends are required.

## Tests

```bash
npm test
```

Tests use in-memory PGlite and cover auth, journals, circles, invitations, AI retrieval boundaries, export, and deletion.

## Production checklist

- `DATABASE_URL` set; health check reports Postgres
- HTTPS only (Vercel default)
- DGX Spark optional; fallback verified by unsetting the base URL
- Seed demo accounts acceptable for a preview; disable demo login in a locked-down production by setting `OLLIE_DISABLE_DEMO=1`
- Review Privacy Center export and deletion on a throwaway account
