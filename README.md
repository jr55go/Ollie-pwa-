# Ollie

Installable Progressive Web App for private personal intelligence, trusted circles, and public discovery.

Ollie helps people understand their own lives, invite trusted people into selected shared spaces, and explore public communities without leaking journals, connector data, or personal insights.

## Run locally

```bash
npm install
npm run icons
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

- Register a fresh solo account, or
- Enter a seed account: `maya`, `jordan`, `sam`, `riley`, `alex`

Local development uses embedded PGlite when `DATABASE_URL` is unset.

## Test

```bash
npm test
```

## Deploy

Production target is Vercel + PostgreSQL. Optional NVIDIA DGX Spark inference is configured with `DGX_SPARK_*` variables. See [docs/deployment.md](docs/deployment.md).

## Docs

- [Architecture](docs/architecture.md)
- [ERD](docs/erd.md)
- [API contracts](docs/api-contracts.md)
- [Permission model](docs/permission-model.md)
- [AI data-access boundaries](docs/ai-boundaries.md)
- [Provider limitations](docs/provider-limitations.md)
- [Deployment](docs/deployment.md)
