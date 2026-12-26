import { newId } from "../crypto";
import { sql, sqlOne } from "../db";
import { HttpError } from "../http";
import { audit } from "../audit";
import { probeDgx } from "../dgx";

export const PROVIDERS = [
  {
    id: "apple_healthkit",
    name: "Apple HealthKit",
    category: "health",
    platformStatus: "native_sdk_required",
    summary: "HealthKit is available only inside a native iOS app. This web PWA cannot read Apple Health directly.",
    scopes: ["steps", "workouts", "sleep"],
  },
  {
    id: "android_health_connect",
    name: "Android Health Connect",
    category: "health",
    platformStatus: "native_sdk_required",
    summary: "Health Connect requires a native Android app. This web PWA cannot read it directly.",
    scopes: ["steps", "exercise", "sleep"],
  },
  {
    id: "google_calendar",
    name: "Google Calendar",
    category: "time",
    platformStatus: process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET ? "oauth_ready" : "oauth_credentials_required",
    summary:
      process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
        ? "OAuth credentials are configured. Connect still uses a consent step; sample import remains available."
        : "Google OAuth client ID and secret are not configured. You can still import a sample week or add events manually.",
    scopes: ["calendar.readonly"],
  },
  {
    id: "spotify",
    name: "Spotify",
    category: "entertainment",
    platformStatus: process.env.SPOTIFY_CLIENT_ID && process.env.SPOTIFY_CLIENT_SECRET ? "oauth_ready" : "oauth_credentials_required",
    summary:
      process.env.SPOTIFY_CLIENT_ID && process.env.SPOTIFY_CLIENT_SECRET
        ? "Spotify app credentials are present. Sample or manual import still works."
        : "Spotify developer credentials are not configured. Sample listening history or manual import is available.",
    scopes: ["user-read-recently-played"],
  },
  {
    id: "photos",
    name: "Photo and memory import",
    category: "memories",
    platformStatus: "user_selected_files",
    summary: "Ollie can import photos you pick. It never scans a photo library in the background.",
    scopes: ["user_selected_media"],
  },
] as const;

const SYNTHETIC: Record<string, { category: string; recordType: string; title: string; payload: Record<string, unknown> }[]> = {
  apple_healthkit: [
    { category: "health", recordType: "steps", title: "Synthetic daily steps", payload: { steps: 4200, mode: "synthetic" } },
    { category: "health", recordType: "workout", title: "Synthetic walk", payload: { minutes: 22, kind: "walk", mode: "synthetic" } },
  ],
  android_health_connect: [
    { category: "health", recordType: "steps", title: "Synthetic daily steps", payload: { steps: 5100, mode: "synthetic" } },
  ],
  google_calendar: [
    { category: "time", recordType: "free_block", title: "Saturday afternoon free", payload: { free: true, day: "saturday", mode: "synthetic" } },
    { category: "time", recordType: "event", title: "Weekday standup", payload: { free: false, mode: "synthetic" } },
  ],
  spotify: [
    { category: "entertainment", recordType: "listen", title: "Recent listening: acoustic folk", payload: { genre: "folk", mode: "synthetic" } },
  ],
  photos: [
    { category: "memories", recordType: "photo", title: "Trail overlook photo", payload: { tags: ["hike", "outdoor"], mode: "synthetic" } },
  ],
};

export async function listConnections(ownerId: string) {
  const accounts = await sql(`select * from integration_accounts where owner_id = $1`, [ownerId]);
  const imports = await sql(
    `select source_app, count(*)::int as count from imported_records where owner_id = $1 group by source_app`,
    [ownerId],
  );
  const dgx = await probeDgx();
  return {
    providers: PROVIDERS.map((provider) => ({
      ...provider,
      account: accounts.find((a) => a.provider === provider.id) ?? null,
      importedCount: Number(imports.find((row) => row.source_app === provider.id)?.count ?? 0),
    })),
    dgx,
  };
}

export async function connectProvider(ownerId: string, provider: string) {
  const meta = PROVIDERS.find((p) => p.id === provider);
  if (!meta) throw new HttpError(404, "Unknown provider.");
  await sql(
    `insert into integration_accounts (id, owner_id, provider, status, scopes_json, connected_at)
     values ($1,$2,$3,'connected',$4, now())
     on conflict (owner_id, provider) do update set status = 'connected', connected_at = now(), last_error = null, scopes_json = excluded.scopes_json`,
    [newId(), ownerId, provider, JSON.stringify(meta.scopes)],
  );
  await sql(`insert into consent_records (id, owner_id, kind, detail) values ($1,$2,$3,$4)`, [
    newId(),
    ownerId,
    "connector.connect",
    `${provider}:${meta.platformStatus}`,
  ]);
  await audit(ownerId, "connector.connect", "integration", provider, { platformStatus: meta.platformStatus });
  return listConnections(ownerId);
}

export async function syncProvider(ownerId: string, provider: string) {
  const account = await sqlOne<{ status: string }>(`select status from integration_accounts where owner_id = $1 and provider = $2`, [
    ownerId,
    provider,
  ]);
  if (!account || account.status !== "connected") throw new HttpError(400, "Connect this source first.");
  const samples = SYNTHETIC[provider] ?? [];
  for (const sample of samples) {
    await sql(
      `insert into imported_records
        (id, owner_id, source_app, category, record_type, title, payload_json, observed_at, source_timestamp, provenance_json)
       values ($1,$2,$3,$4,$5,$6,$7, now(), now(), $8)`,
      [
        newId(),
        ownerId,
        provider,
        sample.category,
        sample.recordType,
        sample.title,
        JSON.stringify(sample.payload),
        JSON.stringify({ mode: "synthetic", note: "Labeled sample data, not a live device observation." }),
      ],
    );
  }
  await sql(`update integration_accounts set last_sync_at = now(), last_error = null where owner_id = $1 and provider = $2`, [
    ownerId,
    provider,
  ]);
  await sql(`insert into synchronization_jobs (id, owner_id, provider, status, detail) values ($1,$2,$3,'completed',$4)`, [
    newId(),
    ownerId,
    provider,
    `Imported ${samples.length} labeled synthetic records.`,
  ]);
  await audit(ownerId, "connector.sync", "integration", provider, { count: samples.length, mode: "synthetic" });
  return listConnections(ownerId);
}

export async function importManual(
  ownerId: string,
  provider: string,
  records: { title: string; category?: string; recordType?: string; payload?: Record<string, unknown> }[],
) {
  const account = await sqlOne(`select status from integration_accounts where owner_id = $1 and provider = $2`, [ownerId, provider]);
  if (!account) throw new HttpError(400, "Connect this source first.");
  for (const record of records) {
    if (!record.title?.trim()) continue;
    await sql(
      `insert into imported_records
        (id, owner_id, source_app, category, record_type, title, payload_json, observed_at, provenance_json)
       values ($1,$2,$3,$4,$5,$6,$7, now(), $8)`,
      [
        newId(),
        ownerId,
        provider,
        record.category || "manual",
        record.recordType || "manual",
        record.title.trim(),
        JSON.stringify(record.payload ?? { mode: "manual" }),
        JSON.stringify({ mode: "manual" }),
      ],
    );
  }
  await audit(ownerId, "connector.import", "integration", provider, { count: records.length });
  return listConnections(ownerId);
}

export async function disconnectProvider(ownerId: string, provider: string, deleteImports: boolean) {
  await sql(`update integration_accounts set status = 'disconnected', last_error = null where owner_id = $1 and provider = $2`, [
    ownerId,
    provider,
  ]);
  if (deleteImports) {
    await sql(`delete from imported_records where owner_id = $1 and source_app = $2`, [ownerId, provider]);
  }
  await sql(`insert into consent_records (id, owner_id, kind, detail) values ($1,$2,'connector.disconnect',$3)`, [
    newId(),
    ownerId,
    provider,
  ]);
  await audit(ownerId, "connector.disconnect", "integration", provider, { deleteImports });
  return listConnections(ownerId);
}
