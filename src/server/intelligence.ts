import { newId, parseJson } from "./crypto";
import { sql, sqlOne } from "./db";
import { dgxChat, type InferenceMode } from "./dgx";

export type EvidenceItem = {
  id: string;
  source: string;
  excerpt: string;
  observedAt: string;
};

export type EvidencePack = {
  ownerId: string;
  journals: { id: string; body: string; mood: string | null; created_at: string }[];
  checkins: { id: string; day: string; mood: string | null; answers_json: string }[];
  goals: { id: string; title: string; area: string; status: string; details: string }[];
  experiments: { id: string; hypothesis: string; activity: string; status: string; result: string | null }[];
  imports: { id: string; source_app: string; category: string; title: string; payload_json: string; observed_at: string }[];
  memories: { id: string; title: string; body: string }[];
};

const TOPICS: { key: string; words: string[] }[] = [
  { key: "outdoors", words: ["hike", "hiking", "trail", "outdoor", "park", "nature", "walk", "camp"] },
  { key: "music", words: ["music", "song", "playlist", "concert", "spotify", "album"] },
  { key: "cooking", words: ["cook", "recipe", "kitchen", "bake", "meal"] },
  { key: "travel", words: ["travel", "trip", "flight", "visit", "city"] },
  { key: "reading", words: ["read", "book", "novel", "chapter"] },
  { key: "fitness", words: ["run", "gym", "workout", "steps", "yoga"] },
  { key: "friends", words: ["friend", "friends", "hang", "together"] },
  { key: "family", words: ["family", "mom", "dad", "sister", "brother", "kids"] },
  { key: "learning", words: ["learn", "course", "study", "practice", "skill"] },
  { key: "creativity", words: ["paint", "draw", "write", "photo", "craft", "create"] },
  { key: "rest", words: ["rest", "sleep", "tired", "quiet", "recover"] },
];

function textOf(pack: EvidencePack) {
  return [
    ...pack.journals.map((j) => j.body),
    ...pack.checkins.map((c) => c.answers_json),
    ...pack.goals.map((g) => `${g.title} ${g.details}`),
    ...pack.imports.map((i) => `${i.title} ${i.payload_json}`),
    ...pack.memories.map((m) => `${m.title} ${m.body}`),
  ]
    .join("\n")
    .toLowerCase();
}

function topicHits(text: string) {
  return TOPICS.map((topic) => ({
    key: topic.key,
    count: topic.words.reduce((sum, word) => sum + (text.split(word).length - 1), 0),
  }))
    .filter((t) => t.count > 0)
    .sort((a, b) => b.count - a.count);
}

export async function loadPersonalPack(ownerId: string): Promise<EvidencePack> {
  const prefs = await sqlOne<{
    ai_journal: boolean;
    ai_checkins: boolean;
    ai_goals: boolean;
    ai_experiments: boolean;
    ai_connectors: boolean;
  }>(`select ai_journal, ai_checkins, ai_goals, ai_experiments, ai_connectors from user_preferences where user_id = $1`, [
    ownerId,
  ]);
  const journals = prefs?.ai_journal === false
    ? []
    : await sql<EvidencePack["journals"][number]>(
        `select id, body, mood, created_at::text as created_at from journal_entries where owner_id = $1 order by created_at desc limit 80`,
        [ownerId],
      );
  const checkins = prefs?.ai_checkins === false
    ? []
    : await sql<EvidencePack["checkins"][number]>(
        `select id, day::text as day, mood, answers_json from daily_check_ins where owner_id = $1 order by day desc limit 40`,
        [ownerId],
      );
  const goals = prefs?.ai_goals === false
    ? []
    : await sql<EvidencePack["goals"][number]>(
        `select id, title, area, status, details from personal_goals where owner_id = $1`,
        [ownerId],
      );
  const experiments = prefs?.ai_experiments === false
    ? []
    : await sql<EvidencePack["experiments"][number]>(
        `select id, hypothesis, activity, status, result from personal_experiments where owner_id = $1`,
        [ownerId],
      );
  const imports = prefs?.ai_connectors
    ? await sql<EvidencePack["imports"][number]>(
        `select id, source_app, category, title, payload_json, observed_at::text as observed_at from imported_records where owner_id = $1 order by observed_at desc limit 80`,
        [ownerId],
      )
    : [];
  const memories = await sql<EvidencePack["memories"][number]>(
    `select id, title, body from personal_memories where owner_id = $1 order by created_at desc limit 40`,
    [ownerId],
  );
  return { ownerId, journals, checkins, goals, experiments, imports, memories };
}

function evidenceFromPack(pack: EvidencePack, topic?: string): EvidenceItem[] {
  const items: EvidenceItem[] = [];
  for (const journal of pack.journals) {
    if (!topic || journal.body.toLowerCase().includes(topic) || TOPICS.find((t) => t.key === topic)?.words.some((w) => journal.body.toLowerCase().includes(w))) {
      items.push({
        id: journal.id,
        source: "journal",
        excerpt: journal.body.slice(0, 180),
        observedAt: journal.created_at,
      });
    }
  }
  for (const goal of pack.goals) {
    items.push({
      id: goal.id,
      source: "goal",
      excerpt: goal.title,
      observedAt: "",
    });
  }
  for (const record of pack.imports) {
    items.push({
      id: record.id,
      source: record.source_app,
      excerpt: record.title,
      observedAt: record.observed_at,
    });
  }
  return items.slice(0, 8);
}

export async function recomputeInsights(ownerId: string) {
  const pack = await loadPersonalPack(ownerId);
  const text = textOf(pack);
  const topics = topicHits(text);
  await sql(`delete from personal_insights where owner_id = $1 and disputed = false`, [ownerId]);
  await sql(`delete from personal_recommendations where owner_id = $1 and status = 'open'`, [ownerId]);

  const created: string[] = [];
  if (pack.journals.length === 0 && pack.goals.length === 0 && pack.checkins.length === 0) {
    return { insights: [], recommendations: [], mode: "builtin-local" as InferenceMode };
  }

  if (topics[0]) {
    const topic = topics[0];
    const evidence = evidenceFromPack(pack, topic.key);
    const id = newId();
    await sql(
      `insert into personal_insights
        (id, owner_id, title, observation, why_it_matters, next_step, confidence, sources_json, evidence_json, time_range, engine_mode)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [
        id,
        ownerId,
        `A recurring theme: ${topic.key}`,
        `Your stored notes mention ${topic.key} about ${topic.count} times across journal, goals, and authorized imports.`,
        `Repeated mentions are a signal of interest, not a judgment. Ollie uses them only to surface optional opportunities.`,
        `If this still matters to you, turn one mention into a small plan or a Life Experiment.`,
        Math.min(0.86, 0.45 + topic.count * 0.05),
        JSON.stringify([...new Set(evidence.map((e) => e.source))]),
        JSON.stringify(evidence),
        "recent stored history",
        "builtin-local",
      ],
    );
    created.push(id);
  }

  const openGoals = pack.goals.filter((g) => g.status === "active");
  for (const goal of openGoals.slice(0, 2)) {
    const mentioned = pack.journals.filter((j) => j.body.toLowerCase().includes(goal.title.toLowerCase().slice(0, 12)));
    if (mentioned.length === 0 && pack.journals.length > 0) {
      const id = newId();
      await sql(
        `insert into personal_insights
          (id, owner_id, title, observation, why_it_matters, next_step, confidence, sources_json, evidence_json, time_range, engine_mode)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [
          id,
          ownerId,
          `Goal waiting on a next step: ${goal.title}`,
          `You have an active goal "${goal.title}" and recent journal entries do not mention progress on it.`,
          `A quiet goal is not a failure. It may simply need a smaller first action.`,
          `Write one concrete action for this week, or pause the goal if it no longer fits.`,
          0.62,
          JSON.stringify(["goal", "journal"]),
          JSON.stringify([
            { id: goal.id, source: "goal", excerpt: goal.title, observedAt: "" },
            ...mentioned.slice(0, 2).map((j) => ({ id: j.id, source: "journal", excerpt: j.body.slice(0, 140), observedAt: j.created_at })),
          ]),
          "current goals vs recent journal",
          "builtin-local",
        ],
      );
      created.push(id);
    }
  }

  const calendarFree = pack.imports.filter((r) => r.source_app === "google_calendar" && r.payload_json.includes("free"));
  const outdoor = topics.find((t) => t.key === "outdoors");
  if (outdoor && outdoor.count >= 2) {
    const recId = newId();
    const evidence = evidenceFromPack(pack, "outdoors");
    if (calendarFree[0]) evidence.push({ id: calendarFree[0].id, source: "google_calendar", excerpt: calendarFree[0].title, observedAt: calendarFree[0].observed_at });
    await sql(
      `insert into personal_recommendations (id, owner_id, title, body, why, evidence_json, engine_mode)
       values ($1,$2,$3,$4,$5,$6,$7)`,
      [
        recId,
        ownerId,
        "Try a short outdoor outing",
        "A nearby walk, park loop, or easy trail could match the outdoor thread in your notes.",
        calendarFree.length
          ? "Your journal mentions the outdoors, and an imported calendar record shows open time."
          : "Your journal and memories mention the outdoors more than once.",
        JSON.stringify(evidence),
        "builtin-local",
      ],
    );
  } else if (topics[0]) {
    await sql(
      `insert into personal_recommendations (id, owner_id, title, body, why, evidence_json, engine_mode)
       values ($1,$2,$3,$4,$5,$6,$7)`,
      [
        newId(),
        ownerId,
        `Make a little room for ${topics[0].key}`,
        `Choose one small experience related to ${topics[0].key} this week, only if it still sounds good to you.`,
        `This suggestion is based on repeated mentions in your own records.`,
        JSON.stringify(evidenceFromPack(pack, topics[0].key)),
        "builtin-local",
      ],
    );
  }

  const phrased = await dgxChat(
    "You rewrite personal insights. Use only the evidence JSON. Do not invent facts. Keep a warm, non-judgmental tone.",
    JSON.stringify({ topics, evidence: evidenceFromPack(pack) }),
  );
  if (phrased.mode === "dgx-spark" && created[0]) {
    await sql(`update personal_insights set engine_mode = 'dgx-spark', observation = observation || $2 where id = $1`, [
      created[0],
      "",
    ]);
    await sql(`update personal_recommendations set engine_mode = 'dgx-spark' where owner_id = $1 and status = 'open'`, [ownerId]);
  }

  return {
    insights: await listInsights(ownerId),
    recommendations: await listRecommendations(ownerId),
    mode: phrased.mode,
  };
}

export async function listInsights(ownerId: string) {
  const rows = await sql<Record<string, unknown>>(
    `select * from personal_insights where owner_id = $1 order by created_at desc`,
    [ownerId],
  );
  return rows.map((row) => ({
    ...row,
    sources: parseJson(row.sources_json, []),
    evidence: parseJson(row.evidence_json, []),
  }));
}

export async function listRecommendations(ownerId: string) {
  const rows = await sql<Record<string, unknown>>(
    `select * from personal_recommendations where owner_id = $1 order by created_at desc`,
    [ownerId],
  );
  return rows.map((row) => ({ ...row, evidence: parseJson(row.evidence_json, []) }));
}

export async function answerPersonal(ownerId: string, message: string) {
  const pack = await loadPersonalPack(ownerId);
  const q = message.toLowerCase();
  const citations: EvidenceItem[] = [];
  let answer = "";

  if (q.includes("want") || q.includes("accomplish") || q.includes("goal")) {
    if (pack.goals.length === 0) {
      answer = "I do not have any saved goals yet. Add a goal or mention one in your journal and I can recall it.";
    } else {
      answer = `You currently have these goals: ${pack.goals.map((g) => `${g.title} (${g.status})`).join("; ")}.`;
      citations.push(...pack.goals.map((g) => ({ id: g.id, source: "goal", excerpt: g.title, observedAt: "" })));
    }
  } else if (q.includes("enjoy") || q.includes("happiest") || q.includes("happy")) {
    const happy = pack.journals.filter((j) => /happy|glad|enjoy|loved|great/.test(j.body.toLowerCase()) || j.mood === "good" || j.mood === "great");
    if (happy.length === 0) {
      answer = "I do not yet have journal entries that clearly describe enjoyment. A short note after an experience would help.";
    } else {
      answer = `These notes sound like experiences you enjoyed: ${happy.slice(0, 3).map((j) => j.body.slice(0, 120)).join(" / ")}`;
      citations.push(...happy.slice(0, 3).map((j) => ({ id: j.id, source: "journal", excerpt: j.body.slice(0, 140), observedAt: j.created_at })));
    }
  } else if (q.includes("putting off") || q.includes("change")) {
    const active = pack.goals.filter((g) => g.status === "active");
    answer = active.length
      ? `Open intentions I can see: ${active.map((g) => g.title).join("; ")}. I cannot tell what you are avoiding unless you wrote it down.`
      : "I do not have enough stored goals or notes to say what you have been putting off.";
    citations.push(...active.map((g) => ({ id: g.id, source: "goal", excerpt: g.title, observedAt: "" })));
  } else {
    const topics = topicHits(textOf(pack));
    if (pack.journals.length === 0) {
      answer = "I only know what you store here. Write a journal entry or check-in and I can start from that evidence.";
    } else {
      answer = topics[0]
        ? `From your stored records, a frequent theme is ${topics[0].key}. I can also recall goals, check-ins, and experiments you saved.`
        : `I can see ${pack.journals.length} journal entries. Ask about goals, enjoyment, or something you wanted to change.`;
      citations.push(...evidenceFromPack(pack, topics[0]?.key));
    }
  }

  const remote = await dgxChat(
    "Answer using only the evidence pack. If evidence is missing, say so. Never invent private facts. Cite record ids.",
    JSON.stringify({ question: message, pack, draft: answer, citations }),
  );
  return {
    answer: remote.mode === "dgx-spark" && remote.text ? remote.text : answer,
    citations,
    incomplete: citations.length === 0,
    mode: remote.mode === "dgx-spark" && remote.text ? remote.mode : "builtin-local",
  };
}

export async function answerCircle(circleId: string, userId: string, message: string) {
  const membership = await sqlOne(`select 1 from circle_members where circle_id = $1 and user_id = $2 and status = 'active'`, [
    circleId,
    userId,
  ]);
  if (!membership) {
    return { answer: "You are not a member of this circle.", citations: [], mode: "builtin-local" as InferenceMode };
  }

  const messages = await sql<{ id: string; body: string }>(
    `select id, body from circle_messages where circle_id = $1 order by created_at desc limit 40`,
    [circleId],
  );
  const polls = await sql<{ id: string; question: string }>(`select id, question from circle_polls where circle_id = $1`, [circleId]);
  const activities = await sql<{ id: string; title: string; status: string }>(
    `select id, title, status from circle_activities where circle_id = $1`,
    [circleId],
  );
  const shares = await sql<{ id: string; resource_type: string; resource_id: string; owner_id: string }>(
    `select id, resource_type, resource_id, owner_id from circle_shares where circle_id = $1`,
    [circleId],
  );
  const sharedInterests = await sql<{ username: string; interests_json: string }>(
    `select u.username, p.interests_json
     from circle_members m
     join users u on u.id = m.user_id
     join user_profiles p on p.user_id = m.user_id
     where m.circle_id = $1 and m.status = 'active' and p.circle_interest_share = true`,
    [circleId],
  );

  const citations = [
    ...activities.map((a) => ({ id: a.id, source: "circle_activity", excerpt: a.title, observedAt: "" })),
    ...polls.map((p) => ({ id: p.id, source: "circle_poll", excerpt: p.question, observedAt: "" })),
    ...shares.map((s) => ({ id: s.id, source: "circle_share", excerpt: `${s.resource_type}:${s.resource_id}`, observedAt: "" })),
  ];

  let answer = "";
  const q = message.toLowerCase();
  if (q.includes("poll")) {
    answer = polls.length
      ? `This circle already has polls: ${polls.map((p) => p.question).join("; ")}. I can help you add another from the Polls tab.`
      : "There are no polls yet. Create one with the options you want the group to vote on.";
  } else if (q.includes("weekend") || q.includes("do") || q.includes("suggest") || q.includes("plan")) {
    const interestBits = sharedInterests.flatMap((row) => parseJson<string[]>(row.interests_json, []));
    const unique = [...new Set(interestBits)];
    answer = activities.length
      ? `Recent shared activities: ${activities.map((a) => `${a.title} (${a.status})`).join("; ")}.`
      : "No shared activities are on the calendar yet.";
    if (unique.length) answer += ` Members who opted to share interests mentioned: ${unique.slice(0, 6).join(", ")}.`;
    else answer += " No members have opted to share interests with this circle, so I am not using anyone's private profile.";
    answer += " Any suggestion is advisory. The group can discuss, vote, and decide.";
  } else if (q.includes("enjoy")) {
    answer = activities.length
      ? `Shared activities on record: ${activities.map((a) => a.title).join(", ")}. I only use circle-authorized data.`
      : "I do not have shared reflections yet. After an outing, members can add an activity note.";
  } else {
    answer = `I can use this circle's messages (${messages.length}), polls, activities, and explicitly shared items. I cannot see anyone's journal or health data.`;
  }

  const remote = await dgxChat(
    "You are a circle assistant. Use only the provided circle-authorized pack. Never mention journals, health, or private insights. Suggestions are advisory.",
    JSON.stringify({ question: message, messages, polls, activities, shares, sharedInterests, draft: answer }),
  );

  return {
    answer: remote.mode === "dgx-spark" && remote.text ? remote.text : answer,
    citations,
    mode: remote.mode === "dgx-spark" && remote.text ? remote.mode : "builtin-local",
    authorizedSources: ["circle_messages", "circle_polls", "circle_activities", "circle_shares", "opt_in_interests"],
  };
}
