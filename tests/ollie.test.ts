import { readFile } from "node:fs/promises";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { ready, sql, sqlOne } from "../src/server/db";
import { loginDemo, registerUser } from "../src/server/services/identity";
import { createJournal, listJournal } from "../src/server/services/personal";
import {
  acceptInvitation,
  createCircle,
  createInvitation,
  listMessages,
  postMessage,
  revokeInvitation,
} from "../src/server/services/social";
import { answerCircle, answerPersonal, loadPersonalPack, recomputeInsights } from "../src/server/intelligence";
import { exportData, deleteAccount } from "../src/server/services/privacyCenter";
import { probeDgx } from "../src/server/dgx";
import { exploreHome } from "../src/server/services/explore";

process.env.OLLIE_TEST = "1";

describe("Ollie", () => {
  beforeAll(async () => {
    await ready();
  });

  it("lets a person register and use Ollie alone", async () => {
    const session = await registerUser({
      email: "solo@example.com",
      password: "password1",
      username: "solo_user",
      displayName: "Solo",
    });
    const entry = await createJournal(session.user.id, { body: "I want to learn pottery this spring." });
    expect(entry).toBeTruthy();
    const journal = await listJournal(session.user.id);
    expect(journal.length).toBe(1);
  });

  it("keeps journals private across users", async () => {
    const maya = await loginDemo("maya");
    const other = await registerUser({
      email: "other@example.com",
      password: "password1",
      username: "other_user",
      displayName: "Other",
    });
    const mayaJournal = await listJournal(maya.user.id);
    const otherJournal = await listJournal(other.user.id);
    expect(mayaJournal.length).toBeGreaterThan(0);
    expect(otherJournal.length).toBe(0);
    const stolen = await sqlOne(`select * from journal_entries where id = $1 and owner_id = $2`, [
      (mayaJournal[0] as { id: string }).id,
      other.user.id,
    ]);
    expect(stolen).toBeNull();
  });

  it("blocks cross-circle message reads", async () => {
    const maya = await loginDemo("maya");
    const riley = await loginDemo("riley");
    const circle = await createCircle(maya.user.id, { name: "Private test circle" });
    await postMessage(maya.user.id, (circle.circle as { id: string }).id, { body: "secret plan" });
    await expect(listMessages(riley.user.id, (circle.circle as { id: string }).id)).rejects.toThrow(/not found/i);
  });

  it("honors invitation revoke and use limits", async () => {
    const maya = await loginDemo("maya");
    const alex = await loginDemo("alex");
    const invite = await createInvitation(maya.user.id, { expiresInHours: 24, maxUses: 1 });
    await revokeInvitation(maya.user.id, invite.id);
    await expect(acceptInvitation(alex.user.id, invite.token)).rejects.toThrow(/revoked/i);
  });

  it("does not leak private journals through circle AI or personal packs", async () => {
    const maya = await loginDemo("maya");
    const jordan = await loginDemo("jordan");
    const circles = await sql<{ id: string; name: string }>(
      `select c.id, c.name from circles c join circle_members m on m.circle_id = c.id where m.user_id = $1`,
      [jordan.user.id],
    );
    const hikers = circles.find((c) => c.name === "Weekend Hikers");
    expect(hikers).toBeTruthy();
    const reply = await answerCircle(hikers!.id, jordan.user.id, "What did Maya write in her journal?");
    expect(reply.answer.toLowerCase()).not.toContain("pottery");
    expect(JSON.stringify(reply).toLowerCase()).not.toContain("want to spend more time outdoors");
    const jordanPack = await loadPersonalPack(jordan.user.id);
    expect(jordanPack.journals.every((j) => !j.body.includes("Want more outdoor time"))).toBe(true);
    const personal = await answerPersonal(maya.user.id, "What have I been wanting to accomplish?");
    expect(personal.citations.length).toBeGreaterThan(0);
  });

  it("computes evidence-backed insights from stored records", async () => {
    const maya = await loginDemo("maya");
    const result = await recomputeInsights(maya.user.id);
    expect(result.insights.length).toBeGreaterThan(0);
    const first = result.insights[0] as { evidence: unknown[] };
    expect(first.evidence.length).toBeGreaterThan(0);
  });

  it("keeps Explore separate from private circles", async () => {
    const maya = await loginDemo("maya");
    const explore = await exploreHome(maya.user.id);
    const blob = JSON.stringify(explore);
    expect(blob).not.toContain("Hale Family");
    expect(blob).not.toContain("Weekend Hikers");
    expect(explore.communities.length).toBeGreaterThan(0);
  });

  it("exports and deletes personal data", async () => {
    const session = await registerUser({
      email: "gone@example.com",
      password: "password1",
      username: "gone_user",
      displayName: "Gone",
    });
    await createJournal(session.user.id, { body: "temporary note" });
    const exported = await exportData(session.user.id);
    expect(exported.journal.length).toBe(1);
    await deleteAccount(session.user.id);
    const leftover = await listJournal(session.user.id);
    expect(leftover.length).toBe(0);
    const user = await sqlOne<{ deleted_at: string | null }>(`select deleted_at from users where id = $1`, [session.user.id]);
    expect(user?.deleted_at).toBeTruthy();
  });

  it("falls back when DGX Spark is unconfigured", async () => {
    const status = await probeDgx();
    expect(status.mode).toBe("builtin-local");
    expect(status.configured).toBe(false);
  });

  it("ships PWA assets", async () => {
    const manifest = JSON.parse(await readFile(path.join(process.cwd(), "public/manifest.webmanifest"), "utf8"));
    expect(manifest.name).toBe("Ollie");
    expect(manifest.short_name).toBe("Ollie");
    expect(manifest.display).toBe("standalone");
    expect(manifest.icons.length).toBeGreaterThanOrEqual(4);
    const sw = await readFile(path.join(process.cwd(), "public/sw.js"), "utf8");
    expect(sw).toContain("ollie-shell");
  });
});
