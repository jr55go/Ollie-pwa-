# Ollie — System Architecture

Ollie is a modular monolith: one Next.js App Router application that serves the installable PWA, HTTP APIs, authorization, persistence, and intelligence. Domain logic lives in service modules with explicit boundaries so the system can later split without rewriting product rules.

## Runtime

| Layer | Choice | Notes |
| --- | --- | --- |
| Web + API | Next.js 15, React 19, TypeScript | Single deployable unit for Vercel |
| Persistence | PostgreSQL via `DATABASE_URL` | Neon, Vercel Postgres, or Postgres on/near the DGX Spark |
| Local / test DB | PGlite (embedded Postgres) | Used only when `DATABASE_URL` is unset and the process is not a Vercel production runtime |
| Auth | Email/password + HTTP-only session cookie | Independent accounts; social features never required |
| Intelligence | Built-in evidence engine + optional DGX Spark gateway | DGX Spark is never a single point of failure |
| Live circle chat | Persistent messages + short-interval polling | Works on Vercel serverless without sticky WebSockets |

## Domain services

Logical modules under `src/server/services/`:

1. Identity — registration, sessions, usernames
2. User Profile — display name, interests, onboarding
3. Personal Data — unified records, provenance, visibility
4. Connector — provider catalog, connect/disconnect/sync, honest API status
5. Journal — text, voice transcripts, media, search
6. Personal Intelligence — profile, patterns, evidence-backed insights
7. Memory and Retrieval — questions over the owner's history
8. Recommendation — opportunities with accept/dismiss/modify
9. Life Experiment — hypothesis through result
10. Friendship — search, requests, invites, blocks
11. Circle and Membership — roles and configurable permissions
12. Messaging — circle conversations, reactions, replies, mentions
13. Polling and Voting
14. Public Discovery — communities, events, opt-in profiles
15. Notification — categories, quiet hours
16. Privacy and Permissions — grants, revocation, export, deletion, audit
17. Moderation and Reporting
18. Analytics and Observability — audit events, DGX diagnostics

API route handlers authenticate the caller, then call these services. Services enforce ownership and scope before reading or writing.

## Request path

```
Browser PWA
  → Next.js route / server component
    → session lookup
      → service authorization (owner / circle / public publish)
        → SQL (parameterized)
        → optional DGX Spark call with already-filtered context
        → audit log
```

Permission checks happen before retrieval and before any model request. Prompts are never the privacy boundary.

## Three environments

- **My Ollie** — private personal intelligence. Works with zero friends.
- **My Circles** — private social spaces. Membership does not grant personal-record access.
- **Explore** — public discovery. Content appears only after an explicit publish action.

## Intelligence modes

1. **Built-in Local Engine** (default): deterministic analysis of stored records. Every insight lists supporting record IDs, dates, sources, confidence, and a next step.
2. **DGX Spark**: when `DGX_SPARK_BASE_URL` is set and reachable, the gateway may ask an OpenAI-compatible endpoint (vLLM, Ollama, NIM, or a custom Ollie host API) to phrase answers. The gateway receives only the already-authorized evidence pack. If the host is unset, times out, or errors, Ollie falls back to the built-in engine.

## Deployment topology

```
Users → Vercel (Next.js PWA + API)
          → PostgreSQL (DATABASE_URL)
          → optional HTTPS tunnel → NVIDIA DGX Spark inference host
```

Production authentication, data, and the PWA stay on Vercel + Postgres. The DGX Spark is an optional private inference environment, matching Section 15.
