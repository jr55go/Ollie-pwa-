import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";

const databaseUrl = () => process.env.DATABASE_URL?.trim() ?? "";

function isVercelProduction() {
  return Boolean(process.env.VERCEL) && process.env.NODE_ENV === "production";
}

function isTest() {
  return process.env.OLLIE_TEST === "1" || process.env.OLMEC_TEST === "1" || process.env.VITEST === "true";
}

type QueryResult<T> = { rows: T[] };

type DbClient = {
  query: <T>(text: string, params?: unknown[]) => Promise<QueryResult<T>>;
  exec: (text: string) => Promise<void>;
};

const cache = globalThis as unknown as {
  olmecPool?: pg.Pool;
  olmecLocal?: Promise<PGlite>;
  olmecReady?: Promise<void>;
  olmecTestDb?: PGlite;
};

function migrationsDir() {
  return path.join(process.cwd(), "migrations");
}

async function applyMigrations(client: DbClient) {
  await client.exec(
    "create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())",
  );
  const done = new Set(
    (await client.query<{ name: string }>("select name from schema_migrations")).rows.map((r) => r.name),
  );
  const files = (await readdir(migrationsDir()).catch(() => [])).filter((f) => f.endsWith(".sql")).sort();
  for (const file of files.filter((f) => !done.has(f))) {
    const sqlText = await readFile(path.join(migrationsDir(), file), "utf8");
    await client.exec(sqlText);
    await client.query("insert into schema_migrations (name) values ($1) on conflict do nothing", [file]);
  }
}

async function startLocal(): Promise<PGlite> {
  const dir = isTest() || process.env.VERCEL ? undefined : ".pglite";
  const db = new PGlite(dir);
  const client: DbClient = {
    query: async (text, params = []) => {
      const result = await db.query(text, params);
      return { rows: result.rows as never[] };
    },
    exec: async (text) => {
      await db.exec(text);
    },
  };
  await applyMigrations(client);
  return db;
}

async function getClient(): Promise<DbClient> {
  const url = databaseUrl();
  if (url !== "") {
    cache.olmecPool ??= new pg.Pool({ connectionString: url, max: 5 });
    return {
      query: async (text, params = []) => {
        const result = await cache.olmecPool!.query(text, params);
        return { rows: result.rows as never[] };
      },
      exec: async (text) => {
        await cache.olmecPool!.query(text);
      },
    };
  }

  const building =
    process.env.npm_lifecycle_event === "build" || process.env.NEXT_PHASE === "phase-production-build";
  if (isVercelProduction() && !building) {
    throw new Error("DATABASE_URL is required on Vercel. Set a Postgres connection string.");
  }

  if (isTest()) {
    cache.olmecTestDb ??= await startLocal();
    const db = cache.olmecTestDb;
    return {
      query: async (text, params = []) => {
        const result = await db.query(text, params);
        return { rows: result.rows as never[] };
      },
      exec: async (text) => {
        await db.exec(text);
      },
    };
  }

  cache.olmecLocal ??= startLocal().catch((error: unknown) => {
    cache.olmecLocal = undefined;
    throw error;
  });
  const db = await cache.olmecLocal;
  return {
    query: async (text, params = []) => {
      const result = await db.query(text, params);
      return { rows: result.rows as never[] };
    },
    exec: async (text) => {
      await db.exec(text);
    },
  };
}

export async function sqlRaw<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
  const client = await getClient();
  return (await client.query<T>(text, params)).rows;
}

export async function sql<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
  await ready();
  return sqlRaw<T>(text, params);
}

export async function sqlOne<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T | null> {
  const rows = await sql<T>(text, params);
  return rows[0] ?? null;
}

export function databaseKind(): "postgres" | "pglite" {
  return databaseUrl() !== "" ? "postgres" : "pglite";
}

export async function ready() {
  cache.olmecReady ??= (async () => {
    const client = await getClient();
    if (databaseUrl() !== "") {
      await applyMigrations(client);
    }
    const { ensureSeed } = await import("./seed");
    await ensureSeed();
  })().catch((error: unknown) => {
    cache.olmecReady = undefined;
    throw error;
  });
  await cache.olmecReady;
}

export async function resetTestDb() {
  if (!isTest()) throw new Error("resetTestDb is only for tests");
  if (cache.olmecTestDb) {
    await cache.olmecTestDb.close().catch(() => undefined);
  }
  cache.olmecTestDb = undefined;
  cache.olmecReady = undefined;
}
