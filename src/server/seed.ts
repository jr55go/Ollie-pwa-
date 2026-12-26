import { hashPassword, newId } from "./crypto";
import { sqlRaw } from "./db";
import { ensureAppSecret } from "./services/identity";

const DEMO_PASSWORD = "ollie-demo";

async function insertUser(username: string, displayName: string, email: string, interests: string[], bio: string) {
  const existing = await sqlRaw<{ id: string }>(`select id from users where username = $1`, [username]);
  if (existing[0]) return existing[0].id;
  const id = newId();
  await sqlRaw(
    `insert into users (id, email, password_hash, username, display_name, onboarding_complete, is_demo)
     values ($1,$2,$3,$4,$5,true,true)`,
    [id, email, await hashPassword(DEMO_PASSWORD), username, displayName],
  );
  await sqlRaw(`insert into user_profiles (user_id, bio, interests_json, discoverable) values ($1,$2,$3,$4)`, [
    id,
    bio,
    JSON.stringify(interests),
    username === "riley",
  ]);
  await sqlRaw(`insert into user_preferences (user_id, ai_connectors) values ($1, true)`, [id]);
  await sqlRaw(`insert into public_profiles (user_id) values ($1)`, [id]);
  return id;
}

export async function ensureSeed() {
  await ensureAppSecret();
  const seeded = await sqlRaw<{ value: string }>(`select value from app_kv where key = 'seeded'`);
  if (seeded[0]?.value === "1") return;

  const maya = await insertUser("maya", "Maya Chen", "maya@ollie.demo", ["hiking", "cooking", "reading"], "Collecting small outdoor weekends.");
  const jordan = await insertUser("jordan", "Jordan Hale", "jordan@ollie.demo", ["hiking", "music"], "Always up for a trail or a playlist.");
  const sam = await insertUser("sam", "Sam Rivera", "sam@ollie.demo", ["family", "cooking"], "Keeping Sunday dinners easy.");
  const riley = await insertUser("riley", "Riley Okonkwo", "riley@ollie.demo", ["travel", "photography"], "Looking for public photo walks.");
  await insertUser("alex", "Alex Kim", "alex@ollie.demo", ["learning"], "Trying one new skill a month.");

  const journals = [
    [maya, "Want more outdoor time", "I keep saying I want to spend more time outdoors. A short hike would be enough.", "good"],
    [maya, "Saturday kitchen", "Cooked with Sam. Felt unhurried and happy.", "great"],
    [maya, "Putting the trail off", "Weekend was open and I stayed in. I still want that outdoor hour.", "ok"],
    [jordan, "Playlist walk", "Walked while listening to a new folk playlist. Enjoyed it.", "good"],
  ] as const;
  for (const [owner, title, body, mood] of journals) {
    await sqlRaw(`insert into journal_entries (id, owner_id, title, body, mood) values ($1,$2,$3,$4,$5)`, [
      newId(),
      owner,
      title,
      body,
      mood,
    ]);
  }

  await sqlRaw(`insert into personal_goals (id, owner_id, title, area, details) values ($1,$2,$3,$4,$5)`, [
    newId(),
    maya,
    "Spend more time outdoors",
    "experiences",
    "One outdoor outing most weeks.",
  ]);
  await sqlRaw(`insert into daily_check_ins (id, owner_id, day, mood, answers_json) values ($1,$2,current_date,$3,$4)`, [
    newId(),
    maya,
    "good",
    JSON.stringify({ best: "Dinner with family", more: "time outside" }),
  ]);
  await sqlRaw(
    `insert into personal_experiments (id, owner_id, hypothesis, activity, duration_days, success_criteria, supporting_data)
     values ($1,$2,$3,$4,28,$5,$6)`,
    [
      newId(),
      maya,
      "One evening out of the house each week will make the week feel more alive.",
      "Plan one new experience each week.",
      "I still want to continue after four weeks.",
      "Journal notes about wanting more outdoor time.",
    ],
  );
  await sqlRaw(
    `insert into imported_records (id, owner_id, source_app, category, record_type, title, payload_json, observed_at, provenance_json)
     values ($1,$2,'google_calendar','time','free_block','Saturday afternoon free',$3, now(), $4)`,
    [newId(), maya, JSON.stringify({ free: true, mode: "synthetic" }), JSON.stringify({ mode: "synthetic" })],
  );
  await sqlRaw(
    `insert into imported_records (id, owner_id, source_app, category, record_type, title, payload_json, observed_at, provenance_json)
     values ($1,$2,'photos','memories','photo','Trail overlook photo',$3, now(), $4)`,
    [newId(), maya, JSON.stringify({ tags: ["hike"], mode: "synthetic" }), JSON.stringify({ mode: "synthetic" })],
  );
  await sqlRaw(`insert into personal_memories (id, owner_id, title, body) values ($1,$2,$3,$4)`, [
    newId(),
    maya,
    "Ridge trail last fall",
    "The overlook was quiet and I felt restored.",
  ]);

  const [a, b] = maya < jordan ? [maya, jordan] : [jordan, maya];
  await sqlRaw(`insert into friendships (id, user_a, user_b) values ($1,$2,$3) on conflict do nothing`, [newId(), a, b]);
  const [c, d] = maya < sam ? [maya, sam] : [sam, maya];
  await sqlRaw(`insert into friendships (id, user_a, user_b) values ($1,$2,$3) on conflict do nothing`, [newId(), c, d]);
  await sqlRaw(`insert into friend_requests (id, from_user_id, to_user_id, status) values ($1,$2,$3,'pending')`, [
    newId(),
    (await sqlRaw<{ id: string }>(`select id from users where username = 'alex'`))[0].id,
    maya,
  ]);

  const family = newId();
  const hikers = newId();
  await sqlRaw(`insert into circles (id, owner_id, name, description) values ($1,$2,'Hale Family','Sunday plans and small celebrations.')`, [
    family,
    maya,
  ]);
  await sqlRaw(`insert into circles (id, owner_id, name, description) values ($1,$2,'Weekend Hikers','Easy trails and honest weather reports.')`, [
    hikers,
    jordan,
  ]);
  for (const [circle, user, role] of [
    [family, maya, "owner"],
    [family, sam, "admin"],
    [family, jordan, "member"],
    [hikers, jordan, "owner"],
    [hikers, maya, "member"],
  ] as const) {
    await sqlRaw(`insert into circle_members (circle_id, user_id, role) values ($1,$2,$3)`, [circle, user, role]);
  }
  for (const circle of [family, hikers]) {
    for (const role of ["owner", "admin", "member", "guest"]) {
      await sqlRaw(
        `insert into circle_permissions (circle_id, role, can_post, can_invite, can_use_ai) values ($1,$2,$3,$4,$5)`,
        [circle, role, role !== "guest", role === "owner" || role === "admin", role !== "guest"],
      );
    }
  }
  await sqlRaw(`insert into circle_messages (id, circle_id, author_id, body) values ($1,$2,$3,$4)`, [
    newId(),
    family,
    sam,
    "Sunday dinner at 6 if that still works.",
  ]);
  await sqlRaw(`insert into circle_messages (id, circle_id, author_id, body) values ($1,$2,$3,$4)`, [
    newId(),
    hikers,
    jordan,
    "Weather looks kind on Saturday morning. Easy loop?",
  ]);
  const poll = newId();
  await sqlRaw(`insert into circle_polls (id, circle_id, author_id, question) values ($1,$2,$3,$4)`, [
    poll,
    hikers,
    jordan,
    "Which outing this weekend?",
  ]);
  const optA = newId();
  const optB = newId();
  await sqlRaw(`insert into circle_poll_options (id, poll_id, label) values ($1,$2,'River path')`, [optA, poll]);
  await sqlRaw(`insert into circle_poll_options (id, poll_id, label) values ($1,$2,'Neighborhood park')`, [optB, poll]);
  await sqlRaw(`insert into circle_votes (poll_id, option_id, user_id) values ($1,$2,$3)`, [poll, optA, jordan]);
  await sqlRaw(
    `insert into circle_activities (id, circle_id, author_id, title, description, location, status) values ($1,$2,$3,$4,$5,$6,'suggested')`,
    [newId(), hikers, jordan, "Saturday river path", "Two hours, easy pace.", "River path"],
  );
  await sqlRaw(`insert into circle_goals (id, circle_id, author_id, title, details) values ($1,$2,$3,$4,$5)`, [
    newId(),
    family,
    maya,
    "One shared meal a week",
    "Keep it simple.",
  ]);

  const hiking = newId();
  const cooking = newId();
  await sqlRaw(`insert into public_communities (id, creator_id, name, topic, description) values ($1,$2,'City Hiking','hiking','Public trail notes and weekend walks.')`, [
    hiking,
    riley,
  ]);
  await sqlRaw(`insert into public_communities (id, creator_id, name, topic, description) values ($1,$2,'Weeknight Cooking','cooking','Simple recipes and shared tables.')`, [
    cooking,
    sam,
  ]);
  await sqlRaw(`insert into community_members (community_id, user_id, role) values ($1,$2,'admin')`, [hiking, riley]);
  await sqlRaw(`insert into community_members (community_id, user_id, role) values ($1,$2,'admin')`, [cooking, sam]);
  await sqlRaw(`insert into community_posts (id, community_id, author_id, body) values ($1,$2,$3,$4)`, [
    newId(),
    hiking,
    riley,
    "Anyone free for a public photo walk downtown on Sunday?",
  ]);
  await sqlRaw(
    `insert into public_events (id, creator_id, community_id, title, description, location, published) values ($1,$2,$3,$4,$5,$6,true)`,
    [newId(), riley, hiking, "Sunday photo walk", "Meet at the fountain. All paces welcome.", "Downtown fountain"],
  );
  await sqlRaw(`insert into public_activities (id, creator_id, title, description, topic, published) values ($1,$2,$3,$4,$5,true)`, [
    newId(),
    riley,
    "Beginner night market stroll",
    "A public, low-pressure way to try a new neighborhood.",
    "travel",
  ]);
  await sqlRaw(
    `update public_profiles set published_at = now(), snapshot_json = $2 where user_id = $1`,
    [riley, JSON.stringify({ username: "riley", displayName: "Riley Okonkwo", bio: "Looking for public photo walks.", interests: ["travel", "photography"] })],
  );
  await sqlRaw(`update user_profiles set public_published = true, circle_interest_share = true where user_id = $1`, [maya]);
  await sqlRaw(`update user_profiles set circle_interest_share = true where user_id in ($1,$2)`, [jordan, sam]);

  await sqlRaw(`insert into app_kv (key, value) values ('seeded', '1') on conflict (key) do update set value = '1'`);
}
