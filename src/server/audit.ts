import { newId } from "./crypto";
import { sql } from "./db";

export async function audit(
  actorId: string | null,
  action: string,
  resourceType?: string,
  resourceId?: string,
  detail: Record<string, unknown> = {},
) {
  await sql(
    `insert into audit_logs (id, actor_id, action, resource_type, resource_id, detail_json)
     values ($1,$2,$3,$4,$5,$6)`,
    [newId(), actorId, action, resourceType ?? null, resourceId ?? null, JSON.stringify(detail)],
  );
}
