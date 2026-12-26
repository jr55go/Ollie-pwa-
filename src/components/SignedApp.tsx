"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";
import { api, del, patch, post } from "@/lib/api";

type User = { id: string; username: string; displayName: string; email: string; onboardingComplete: boolean };

const NAV = [
  { href: "/home", label: "Ollie" },
  { href: "/journal", label: "Journal" },
  { href: "/circles", label: "Circles" },
  { href: "/explore", label: "Explore" },
  { href: "/more", label: "More" },
];

const MORE = [
  ["/insights", "Insights"],
  ["/experiments", "Experiments"],
  ["/goals", "Goals"],
  ["/friends", "Friends"],
  ["/connections", "Connections"],
  ["/privacy", "Privacy Center"],
  ["/notifications", "Notifications"],
];

export function SignedApp() {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api<{ user: User }>("/api/auth/me")
      .then((data) => setUser(data.user))
      .catch(() => router.push("/"));
  }, [router]);

  if (!user) return <main className="p-8 muted">Loading your Ollie…</main>;

  return (
    <div className="app-shell">
      <aside className="side-nav">
        <p className="display px-2 text-2xl">Ollie</p>
        <p className="muted px-2 text-sm">@{user.username}</p>
        {[...NAV.filter((n) => n.href !== "/more"), ...MORE.map(([href, label]) => ({ href, label }))].map((item) => (
          <Link key={item.href} href={item.href} className={`nav-link ${pathname.startsWith(item.href) ? "active" : ""}`} style={{ justifyContent: "flex-start", padding: "0 12px" }}>
            {item.label}
          </Link>
        ))}
        <button className="btn secondary mt-auto" onClick={async () => { await post("/api/auth/logout"); router.push("/"); }}>Sign out</button>
      </aside>
      <div>
        <header className="flex items-center justify-between px-4 pt-4 md:hidden">
          <div>
            <p className="display text-2xl">Ollie</p>
            <p className="muted text-sm">@{user.username}</p>
          </div>
          <Link href="/notifications" className="chip">Alerts</Link>
        </header>
        <main className="main-pane">
          {error && <p className="mb-3" style={{ color: "var(--clay)" }}>{error}</p>}
          <Screen pathname={pathname} user={user} onError={setError} />
        </main>
      </div>
      <nav className="bottom-nav">
        {NAV.map((item) => (
          <Link key={item.href} href={item.href} className={`nav-link ${pathname === item.href || (item.href !== "/home" && pathname.startsWith(item.href)) ? "active" : ""}`}>
            {item.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}

function Screen({ pathname, user, onError }: { pathname: string; user: User; onError: (v: string) => void }) {
  if (pathname.startsWith("/journal")) return <JournalView onError={onError} />;
  if (pathname.startsWith("/insights")) return <InsightsView onError={onError} />;
  if (pathname.startsWith("/experiments")) return <ExperimentsView onError={onError} />;
  if (pathname.startsWith("/goals")) return <GoalsView onError={onError} />;
  if (pathname.startsWith("/circles/")) return <CircleDetail id={pathname.split("/")[2]} onError={onError} />;
  if (pathname.startsWith("/circles")) return <CirclesView onError={onError} />;
  if (pathname.startsWith("/friends")) return <FriendsView onError={onError} />;
  if (pathname.startsWith("/explore")) return <ExploreView onError={onError} />;
  if (pathname.startsWith("/connections")) return <ConnectionsView onError={onError} />;
  if (pathname.startsWith("/privacy")) return <PrivacyView onError={onError} />;
  if (pathname.startsWith("/notifications")) return <NotificationsView onError={onError} />;
  if (pathname.startsWith("/more")) return <MoreView />;
  return <HomeView user={user} onError={onError} />;
}

function MoreView() {
  return (
    <section className="flex flex-col gap-3">
      <h1 className="display text-3xl">More</h1>
      {MORE.map(([href, label]) => (
        <Link key={href} href={href} className="card">{label}</Link>
      ))}
    </section>
  );
}

function HomeView({ user, onError }: { user: User; onError: (v: string) => void }) {
  const [data, setData] = useState<any>(null);
  const [answer, setAnswer] = useState<any>(null);
  const [message, setMessage] = useState("What have I been wanting to accomplish?");

  async function load() {
    try {
      setData(await api("/api/home"));
    } catch (err) {
      onError(err instanceof Error ? err.message : "Could not load home.");
    }
  }
  useEffect(() => { load(); }, []);

  async function ask(event: FormEvent) {
    event.preventDefault();
    try {
      setAnswer(await post("/api/assistant", { message }));
    } catch (err) {
      onError(err instanceof Error ? err.message : "Assistant failed.");
    }
  }

  if (!data) return <p className="muted">Gathering your private dashboard…</p>;
  return (
    <section className="flex flex-col gap-4">
      <div>
        <p className="gold text-sm uppercase tracking-[0.18em]">My Ollie</p>
        <h1 className="display text-4xl">Hello, {user.displayName}.</h1>
        <p className="muted mt-2">This space works even if you never invite anyone.</p>
      </div>
      <form className="card flex flex-col gap-3" onSubmit={ask}>
        <h2 className="display text-2xl">Personal assistant</h2>
        <textarea className="field" value={message} onChange={(e) => setMessage(e.target.value)} rows={2} />
        <button className="btn">Ask from my records</button>
        {answer && (
          <div>
            <p>{answer.answer}</p>
            <p className="muted mt-2 text-sm">Mode: {answer.mode}. {answer.incomplete ? "Some information is incomplete." : "Citations come from your stored records."}</p>
          </div>
        )}
      </form>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="card">
          <h3 className="display text-xl">Recent journal</h3>
          {data.journal.length === 0 && <p className="muted">No entries yet.</p>}
          {data.journal.map((entry: any) => <p key={entry.id} className="mt-2">{entry.body}</p>)}
        </div>
        <div className="card">
          <h3 className="display text-xl">Insights</h3>
          {data.insights.length === 0 && <p className="muted">Refresh insights after you write a few notes.</p>}
          {data.insights.map((insight: any) => <p key={insight.id} className="mt-2">{insight.title}</p>)}
          <Link href="/insights" className="jade mt-3 inline-block">Open insights</Link>
        </div>
        <div className="card">
          <h3 className="display text-xl">Goals</h3>
          {data.goals.map((goal: any) => <p key={goal.id} className="mt-2">{goal.title}</p>)}
          <Link href="/goals" className="jade mt-3 inline-block">Manage goals</Link>
        </div>
        <div className="card">
          <h3 className="display text-xl">Experiments</h3>
          {data.experiments.map((item: any) => <p key={item.id} className="mt-2">{item.hypothesis}</p>)}
          <Link href="/experiments" className="jade mt-3 inline-block">Life experiments</Link>
        </div>
      </div>
      {data.recommendations?.length > 0 && (
        <div className="card">
          <h3 className="display text-xl">Suggested experiences</h3>
          {data.recommendations.map((rec: any) => <p key={rec.id} className="mt-2">{rec.title}: {rec.body}</p>)}
        </div>
      )}
    </section>
  );
}

function JournalView({ onError }: { onError: (v: string) => void }) {
  const [entries, setEntries] = useState<any[]>([]);
  const [q, setQ] = useState("");
  const [listening, setListening] = useState(false);
  const [voiceNote, setVoiceNote] = useState("");

  async function load(query = q) {
    try {
      setEntries(await api(`/api/journal${query ? `?q=${encodeURIComponent(query)}` : ""}`));
    } catch (err) {
      onError(err instanceof Error ? err.message : "Could not load journal.");
    }
  }
  useEffect(() => { load(""); }, []);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const file = form.get("photo") as File | null;
    const media = [];
    if (file && file.size) {
      const dataUrl = await fileToDataUrl(file);
      media.push({ kind: "photo", mime: file.type, dataUrl });
    }
    try {
      await post("/api/journal", {
        title: form.get("title"),
        body: form.get("body"),
        mood: form.get("mood"),
        entryKind: voiceNote ? "voice" : "text",
        transcript: voiceNote || undefined,
        media,
      });
      event.currentTarget.reset();
      setVoiceNote("");
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Could not save entry.");
    }
  }

  async function checkin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      await post("/api/checkins", {
        mood: form.get("mood"),
        answers: { best: form.get("best"), more: form.get("more"), looking: form.get("looking") },
      });
      event.currentTarget.reset();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Could not save check-in.");
    }
  }

  function startVoice() {
    const Speech = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (Speech) {
      const rec = new Speech();
      rec.onresult = (event: any) => setVoiceNote(event.results[0][0].transcript);
      rec.onend = () => setListening(false);
      rec.start();
      setListening(true);
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      onError("Voice capture is not available in this browser. Type the note instead.");
      return;
    }
    navigator.mediaDevices.getUserMedia({ audio: true }).then((stream) => {
      const recorder = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      recorder.ondataavailable = (e) => chunks.push(e.data);
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        setListening(false);
        setVoiceNote("Voice clip captured. Add a short transcript so Ollie can use it as evidence.");
      };
      recorder.start();
      setListening(true);
      setTimeout(() => recorder.state === "recording" && recorder.stop(), 4000);
    }).catch(() => onError("Microphone permission was denied."));
  }

  return (
    <section className="flex flex-col gap-4">
      <h1 className="display text-4xl">Journal</h1>
      <form className="card flex flex-col gap-3" onSubmit={save}>
        <input className="field" name="title" placeholder="Optional title" />
        <textarea className="field" name="body" placeholder="What happened, or what are you noticing?" rows={4} defaultValue={voiceNote} />
        <select className="field" name="mood" defaultValue="">
          <option value="">Mood (optional)</option>
          <option value="great">Great</option>
          <option value="good">Good</option>
          <option value="ok">Okay</option>
          <option value="low">Low</option>
        </select>
        <input className="field" name="photo" type="file" accept="image/*" />
        <div className="flex gap-2">
          <button className="btn">Save entry</button>
          <button type="button" className="btn secondary" onClick={startVoice}>{listening ? "Listening…" : "Voice note"}</button>
        </div>
        {voiceNote && <p className="muted text-sm">Transcript: {voiceNote}</p>}
      </form>
      <form className="card flex flex-col gap-3" onSubmit={checkin}>
        <h2 className="display text-2xl">Optional check-in</h2>
        <input className="field" name="mood" placeholder="How was your day?" />
        <input className="field" name="best" placeholder="Best part?" />
        <input className="field" name="more" placeholder="What would you like more of?" />
        <input className="field" name="looking" placeholder="Looking forward to?" />
        <button className="btn secondary">Save check-in</button>
      </form>
      <div className="flex gap-2">
        <input className="field" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search journal" />
        <button className="btn secondary" onClick={() => load()}>Search</button>
      </div>
      {entries.map((entry) => (
        <article key={entry.id} className="card">
          <p className="muted text-sm">{new Date(entry.created_at).toLocaleString()} · private</p>
          <h3 className="display text-xl">{entry.title || "Untitled"}</h3>
          <p className="mt-2">{entry.body}</p>
        </article>
      ))}
    </section>
  );
}

function InsightsView({ onError }: { onError: (v: string) => void }) {
  const [insights, setInsights] = useState<any[]>([]);
  const [recs, setRecs] = useState<any[]>([]);

  async function load() {
    try {
      setInsights(await api("/api/insights"));
      setRecs(await api("/api/recommendations"));
    } catch (err) {
      onError(err instanceof Error ? err.message : "Could not load insights.");
    }
  }
  useEffect(() => { load(); }, []);

  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="display text-4xl">Insights</h1>
        <button className="btn" onClick={async () => { await post("/api/insights/refresh"); await load(); }}>Recompute from my records</button>
      </div>
      {insights.length === 0 && <p className="muted">No insights yet. Write a few journal notes, then recompute.</p>}
      {insights.map((insight) => (
        <article key={insight.id} className="card">
          <p className="chip">{insight.engine_mode} · confidence {Math.round((insight.confidence || 0) * 100)}%</p>
          <h2 className="display mt-2 text-2xl">{insight.title}</h2>
          <p className="mt-2">{insight.observation}</p>
          <p className="muted mt-2">{insight.why_it_matters}</p>
          <p className="mt-2">Next step: {insight.next_step}</p>
          <p className="muted mt-2 text-sm">Sources: {(insight.sources || []).join(", ")} · {insight.time_range}</p>
          <ul className="muted mt-2 text-sm">
            {(insight.evidence || []).map((item: any) => <li key={item.id}>{item.source}: {item.excerpt}</li>)}
          </ul>
          <form className="mt-3 flex gap-2" onSubmit={async (e) => {
            e.preventDefault();
            const correction = new FormData(e.currentTarget).get("correction");
            await post(`/api/insights/${insight.id}/correct`, { correction });
            await load();
          }}>
            <input className="field" name="correction" placeholder="Correct this interpretation" />
            <button className="btn secondary">Save correction</button>
          </form>
        </article>
      ))}
      <h2 className="display text-2xl">Recommendations</h2>
      {recs.map((rec) => (
        <article key={rec.id} className="card">
          <h3 className="display text-xl">{rec.title}</h3>
          <p className="mt-2">{rec.body}</p>
          <p className="muted mt-2">{rec.why}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button className="btn" onClick={async () => { await post(`/api/recommendations/${rec.id}`, { action: "accept" }); await load(); }}>Accept</button>
            <button className="btn secondary" onClick={async () => { await post(`/api/recommendations/${rec.id}`, { action: "dismiss" }); await load(); }}>Dismiss</button>
            <button className="btn secondary" onClick={async () => {
              const modifiedText = prompt("Modify this suggestion");
              if (modifiedText) { await post(`/api/recommendations/${rec.id}`, { action: "modify", modifiedText }); await load(); }
            }}>Modify</button>
          </div>
        </article>
      ))}
    </section>
  );
}

function GoalsView({ onError }: { onError: (v: string) => void }) {
  const [goals, setGoals] = useState<any[]>([]);
  async function load() {
    try { setGoals(await api("/api/goals")); } catch (err) { onError(err instanceof Error ? err.message : "Could not load goals."); }
  }
  useEffect(() => { load(); }, []);
  return (
    <section className="flex flex-col gap-4">
      <h1 className="display text-4xl">Goals</h1>
      <form className="card flex flex-col gap-3" onSubmit={async (e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        await post("/api/goals", { title: form.get("title"), area: form.get("area"), details: form.get("details") });
        e.currentTarget.reset();
        await load();
      }}>
        <input className="field" name="title" placeholder="Goal title" required />
        <input className="field" name="area" placeholder="Area of life" />
        <textarea className="field" name="details" placeholder="Details" />
        <button className="btn">Add private goal</button>
      </form>
      {goals.map((goal) => (
        <article key={goal.id} className="card">
          <h2 className="display text-xl">{goal.title}</h2>
          <p className="muted">{goal.area} · {goal.status} · {goal.visibility}</p>
          <p className="mt-2">{goal.details}</p>
          <button className="btn secondary mt-3" onClick={async () => { await patch(`/api/goals/${goal.id}`, { status: goal.status === "active" ? "paused" : "active" }); await load(); }}>
            {goal.status === "active" ? "Pause" : "Resume"}
          </button>
        </article>
      ))}
    </section>
  );
}

function ExperimentsView({ onError }: { onError: (v: string) => void }) {
  const [items, setItems] = useState<any[]>([]);
  async function load() {
    try { setItems(await api("/api/experiments")); } catch (err) { onError(err instanceof Error ? err.message : "Could not load experiments."); }
  }
  useEffect(() => { load(); }, []);
  return (
    <section className="flex flex-col gap-4">
      <h1 className="display text-4xl">Life Experiments</h1>
      <form className="card grid gap-3" onSubmit={async (e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        await post("/api/experiments", {
          hypothesis: form.get("hypothesis"),
          activity: form.get("activity"),
          durationDays: Number(form.get("durationDays")),
          supportingData: form.get("supportingData"),
          successCriteria: form.get("successCriteria"),
        });
        e.currentTarget.reset();
        await load();
      }}>
        <textarea className="field" name="hypothesis" placeholder="Hypothesis" required />
        <input className="field" name="activity" placeholder="Intended activity or change" required />
        <input className="field" name="durationDays" type="number" defaultValue={28} />
        <input className="field" name="supportingData" placeholder="Optional supporting data" />
        <input className="field" name="successCriteria" placeholder="Success criteria" required />
        <button className="btn">Start experiment</button>
      </form>
      {items.map((item) => (
        <article key={item.id} className="card">
          <p className="chip">{item.status} · {item.duration_days} days</p>
          <h2 className="display mt-2 text-2xl">{item.hypothesis}</h2>
          <p className="mt-2">{item.activity}</p>
          <p className="muted mt-2">Success: {item.success_criteria}</p>
          {item.result && <p className="mt-2">Result: {item.result}</p>}
          <form className="mt-3 flex flex-col gap-2" onSubmit={async (e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            await post(`/api/experiments/${item.id}/reflect`, { body: form.get("body"), result: form.get("result"), worthwhile: form.get("worthwhile") === "yes" });
            await load();
          }}>
            <textarea className="field" name="body" placeholder="Reflection" required />
            <select className="field" name="result" defaultValue="continue">
              <option value="continue">Continue</option>
              <option value="change">Change</option>
              <option value="discontinue">Discontinue</option>
            </select>
            <select className="field" name="worthwhile" defaultValue="yes">
              <option value="yes">Felt worthwhile</option>
              <option value="no">Did not feel worthwhile</option>
            </select>
            <button className="btn secondary">Save reflection</button>
          </form>
          <form className="mt-2 flex gap-2" onSubmit={async (e) => {
            e.preventDefault();
            const username = new FormData(e.currentTarget).get("username");
            await post(`/api/experiments/${item.id}/invite`, { username });
          }}>
            <input className="field" name="username" placeholder="Invite a friend (optional)" />
            <button className="btn secondary">Invite</button>
          </form>
        </article>
      ))}
    </section>
  );
}

function CirclesView({ onError }: { onError: (v: string) => void }) {
  const [circles, setCircles] = useState<any[]>([]);
  async function load() {
    try { setCircles(await api("/api/circles")); } catch (err) { onError(err instanceof Error ? err.message : "Could not load circles."); }
  }
  useEffect(() => { load(); }, []);
  return (
    <section className="flex flex-col gap-4">
      <h1 className="display text-4xl">My Circles</h1>
      <p className="muted">Private spaces. Membership never opens anyone&apos;s journal.</p>
      <form className="card flex flex-col gap-3" onSubmit={async (e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        await post("/api/circles", { name: form.get("name"), description: form.get("description") });
        e.currentTarget.reset();
        await load();
      }}>
        <input className="field" name="name" placeholder="Circle name" required />
        <input className="field" name="description" placeholder="Description" />
        <button className="btn">Create circle</button>
      </form>
      {circles.map((circle) => (
        <Link key={circle.id} href={`/circles/${circle.id}`} className="card">
          <h2 className="display text-2xl">{circle.name}</h2>
          <p className="muted">{circle.member_count} members · {circle.role}</p>
          <p className="mt-2">{circle.last_message || "No messages yet."}</p>
        </Link>
      ))}
    </section>
  );
}

function CircleDetail({ id, onError }: { id: string; onError: (v: string) => void }) {
  const [detail, setDetail] = useState<any>(null);
  const [messages, setMessages] = useState<any[]>([]);
  const [polls, setPolls] = useState<any[]>([]);
  const [activities, setActivities] = useState<any[]>([]);
  const [goals, setGoals] = useState<any[]>([]);
  const [challenges, setChallenges] = useState<any[]>([]);
  const [tab, setTab] = useState("chat");
  const [ai, setAi] = useState<any>(null);

  async function load() {
    try {
      setDetail(await api(`/api/circles/${id}`));
      setMessages(await api(`/api/circles/${id}/messages`));
      setPolls(await api(`/api/circles/${id}/polls`));
      setActivities(await api(`/api/circles/${id}/activities`));
      setGoals(await api(`/api/circles/${id}/goals`));
      setChallenges(await api(`/api/circles/${id}/challenges`));
    } catch (err) {
      onError(err instanceof Error ? err.message : "Could not load circle.");
    }
  }
  useEffect(() => {
    load();
    const timer = setInterval(() => {
      api<any[]>(`/api/circles/${id}/messages`).then(setMessages).catch(() => undefined);
    }, 2500);
    return () => clearInterval(timer);
  }, [id]);

  if (!detail) return <p className="muted">Opening circle…</p>;
  return (
    <section className="flex flex-col gap-4">
      <div>
        <p className="gold text-sm uppercase tracking-[0.18em]">Private circle</p>
        <h1 className="display text-4xl">{detail.circle.name}</h1>
        <p className="muted">{detail.circle.description}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {["chat", "polls", "activities", "goals", "people", "ai", "settings"].map((name) => (
          <button key={name} className={`btn ${tab === name ? "" : "secondary"}`} onClick={() => setTab(name)}>{name}</button>
        ))}
      </div>
      {tab === "chat" && (
        <div className="card flex flex-col gap-3">
          {messages.map((message) => (
            <div key={message.id}>
              <p className="muted text-sm">{message.display_name}</p>
              <p>{message.body}</p>
              {message.media_url && <img src={message.media_url} alt="" className="mt-2 max-h-48 rounded-xl" />}
              <button className="chip mt-1" onClick={async () => { await post(`/api/circles/${id}/messages/${message.id}/react`, { emoji: "👍" }); await load(); }}>👍</button>
            </div>
          ))}
          <form className="flex flex-col gap-2" onSubmit={async (e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            const file = form.get("media") as File | null;
            let mediaUrl;
            if (file && file.size) mediaUrl = await fileToDataUrl(file);
            await post(`/api/circles/${id}/messages`, { body: form.get("body"), mediaUrl, mediaKind: file?.type });
            e.currentTarget.reset();
            await load();
          }}>
            <input className="field" name="body" placeholder="Message the circle" />
            <input className="field" name="media" type="file" accept="image/*,video/*" />
            <button className="btn">Send</button>
          </form>
        </div>
      )}
      {tab === "polls" && (
        <div className="flex flex-col gap-3">
          <form className="card flex flex-col gap-2" onSubmit={async (e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            await post(`/api/circles/${id}/polls`, { question: form.get("question"), options: String(form.get("options")).split(",").map((s) => s.trim()) });
            await load();
          }}>
            <input className="field" name="question" placeholder="Poll question" required />
            <input className="field" name="options" placeholder="Options, comma separated" required />
            <button className="btn">Create poll</button>
          </form>
          {polls.map((poll) => (
            <article key={poll.id} className="card">
              <h3 className="display text-xl">{poll.question}</h3>
              {poll.options.map((option: any) => (
                <button key={option.id} className="btn secondary mt-2 mr-2" onClick={async () => { await post(`/api/circles/${id}/polls/${poll.id}/vote`, { optionId: option.id }); await load(); }}>
                  {option.label} · {option.votes}
                </button>
              ))}
            </article>
          ))}
        </div>
      )}
      {tab === "activities" && (
        <div className="flex flex-col gap-3">
          <form className="card grid gap-2" onSubmit={async (e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            await post(`/api/circles/${id}/activities`, { title: form.get("title"), description: form.get("description"), location: form.get("location"), budget: form.get("budget"), startsAt: form.get("startsAt") });
            await load();
          }}>
            <input className="field" name="title" placeholder="Activity title" required />
            <input className="field" name="description" placeholder="Description" />
            <input className="field" name="location" placeholder="Location" />
            <input className="field" name="budget" placeholder="Optional budget" />
            <input className="field" name="startsAt" type="datetime-local" />
            <button className="btn">Suggest activity</button>
          </form>
          {activities.map((activity) => (
            <article key={activity.id} className="card">
              <h3 className="display text-xl">{activity.title}</h3>
              <p className="muted">{activity.status} · {activity.location}</p>
              <button className="btn secondary mt-2" onClick={async () => { await patch(`/api/circles/${id}/activities/${activity.id}`, { status: "planned" }); await load(); }}>Mark planned</button>
            </article>
          ))}
        </div>
      )}
      {tab === "goals" && (
        <div className="grid gap-3 md:grid-cols-2">
          <form className="card flex flex-col gap-2" onSubmit={async (e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            await post(`/api/circles/${id}/goals`, { title: form.get("title"), details: form.get("details") });
            await load();
          }}>
            <h3 className="display text-xl">Shared goal</h3>
            <input className="field" name="title" required />
            <input className="field" name="details" />
            <button className="btn">Add goal</button>
          </form>
          <form className="card flex flex-col gap-2" onSubmit={async (e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            await post(`/api/circles/${id}/challenges`, { title: form.get("title"), details: form.get("details") });
            await load();
          }}>
            <h3 className="display text-xl">Challenge</h3>
            <input className="field" name="title" required />
            <input className="field" name="details" />
            <button className="btn">Add challenge</button>
          </form>
          {goals.map((goal) => <div key={goal.id} className="card">{goal.title}</div>)}
          {challenges.map((challenge) => <div key={challenge.id} className="card">{challenge.title}</div>)}
        </div>
      )}
      {tab === "people" && (
        <div className="card flex flex-col gap-3">
          {detail.members.map((member: any) => <p key={member.id}>{member.display_name} · {member.role}</p>)}
          <form className="flex gap-2" onSubmit={async (e) => {
            e.preventDefault();
            const username = new FormData(e.currentTarget).get("username");
            await post(`/api/circles/${id}/members`, { username });
            await load();
          }}>
            <input className="field" name="username" placeholder="Invite by username" />
            <button className="btn">Invite</button>
          </form>
        </div>
      )}
      {tab === "ai" && (
        <form className="card flex flex-col gap-3" onSubmit={async (e) => {
          e.preventDefault();
          const message = new FormData(e.currentTarget).get("message");
          setAi(await post(`/api/circles/${id}/ai`, { message }));
        }}>
          <h2 className="display text-2xl">Circle assistant</h2>
          <p className="muted">Uses only circle-authorized data. Suggestions are advisory.</p>
          <textarea className="field" name="message" defaultValue="What should we do this weekend?" />
          <button className="btn">Ask the circle</button>
          {ai && <p>{ai.answer}</p>}
        </form>
      )}
      {tab === "settings" && (
        <form className="card flex flex-col gap-3" onSubmit={async (e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          await patch(`/api/circles/${id}`, { name: form.get("name"), description: form.get("description") });
          await load();
        }}>
          <input className="field" name="name" defaultValue={detail.circle.name} />
          <input className="field" name="description" defaultValue={detail.circle.description} />
          <button className="btn">Save settings</button>
        </form>
      )}
    </section>
  );
}

function FriendsView({ onError }: { onError: (v: string) => void }) {
  const [data, setData] = useState<any>(null);
  const [results, setResults] = useState<any[]>([]);
  const [invite, setInvite] = useState<any>(null);
  async function load() {
    try { setData(await api("/api/friends")); } catch (err) { onError(err instanceof Error ? err.message : "Could not load friends."); }
  }
  useEffect(() => { load(); }, []);
  if (!data) return <p className="muted">Loading friends…</p>;
  return (
    <section className="flex flex-col gap-4">
      <h1 className="display text-4xl">Friends</h1>
      <form className="card flex gap-2" onSubmit={async (e) => {
        e.preventDefault();
        const q = String(new FormData(e.currentTarget).get("q") || "");
        setResults(await api(`/api/friends/search?q=${encodeURIComponent(q)}`));
      }}>
        <input className="field" name="q" placeholder="Search username or display name" />
        <button className="btn">Search</button>
      </form>
      {results.map((person) => (
        <div key={person.id} className="card flex items-center justify-between">
          <span>{person.display_name} · @{person.username}</span>
          <button className="btn secondary" onClick={async () => { await post("/api/friends/requests", { username: person.username }); await load(); }}>Add</button>
        </div>
      ))}
      <div className="card">
        <h2 className="display text-xl">Incoming</h2>
        {data.incoming.map((req: any) => (
          <div key={req.id} className="mt-2 flex gap-2">
            <span>{req.display_name}</span>
            <button className="btn" onClick={async () => { await post(`/api/friends/requests/${req.id}/accept`); await load(); }}>Accept</button>
            <button className="btn secondary" onClick={async () => { await post(`/api/friends/requests/${req.id}/decline`); await load(); }}>Decline</button>
          </div>
        ))}
      </div>
      <div className="card">
        <h2 className="display text-xl">Outgoing</h2>
        {data.outgoing.map((req: any) => (
          <div key={req.id} className="mt-2 flex gap-2">
            <span>{req.display_name}</span>
            <button className="btn secondary" onClick={async () => { await post(`/api/friends/requests/${req.id}/cancel`); await load(); }}>Cancel</button>
          </div>
        ))}
      </div>
      <div className="card">
        <h2 className="display text-xl">Connections</h2>
        {data.friends.map((friend: any) => (
          <div key={friend.id} className="mt-2 flex flex-wrap gap-2">
            <span>{friend.display_name}</span>
            <button className="btn secondary" onClick={async () => { await del(`/api/friends/${friend.id}`); await load(); }}>Remove</button>
            <button className="btn secondary" onClick={async () => { await post("/api/blocks", { userId: friend.id }); await load(); }}>Block</button>
            <button className="btn secondary" onClick={async () => { await post("/api/reports", { targetType: "user", targetId: friend.id, reason: "Reported from friends list" }); }}>Report</button>
          </div>
        ))}
      </div>
      <button className="btn" onClick={async () => setInvite(await post("/api/invitations", { expiresInHours: 72, maxUses: 5 }))}>Create invite link</button>
      {invite && <p className="card">Share {typeof window !== "undefined" ? window.location.origin : ""}{invite.path}</p>}
    </section>
  );
}

function ExploreView({ onError }: { onError: (v: string) => void }) {
  const [data, setData] = useState<any>(null);
  const [open, setOpen] = useState<any>(null);
  async function load() {
    try { setData(await api("/api/explore")); } catch (err) { onError(err instanceof Error ? err.message : "Could not load Explore."); }
  }
  useEffect(() => { load(); }, []);
  if (!data) return <p className="muted">Loading Explore…</p>;
  return (
    <section className="flex flex-col gap-4">
      <h1 className="display text-4xl">Explore</h1>
      <p className="muted">Public communities and events. Private circles never appear here.</p>
      <div className="flex flex-wrap gap-2">
        <button className="btn" onClick={async () => { await post("/api/explore/profile", { publish: true }); await load(); }}>Publish my public profile</button>
        <button className="btn secondary" onClick={async () => { await post("/api/explore/profile", { publish: false }); await load(); }}>Unpublish profile</button>
      </div>
      <form className="card grid gap-2" onSubmit={async (e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        await post("/api/explore/communities", { name: form.get("name"), topic: form.get("topic"), description: form.get("description") });
        await load();
      }}>
        <input className="field" name="name" placeholder="Community name" required />
        <input className="field" name="topic" placeholder="Topic" required />
        <input className="field" name="description" placeholder="Description" />
        <button className="btn">Create public community</button>
      </form>
      {data.communities.map((community: any) => (
        <button key={community.id} className="card text-left" onClick={async () => setOpen(await api(`/api/explore/communities/${community.id}`))}>
          <h2 className="display text-2xl">{community.name}</h2>
          <p className="muted">{community.topic}</p>
        </button>
      ))}
      {open && (
        <div className="card flex flex-col gap-2">
          <h2 className="display text-2xl">{open.community.name}</h2>
          <button className="btn secondary" onClick={async () => { await post(`/api/explore/communities/${open.community.id}/join`); setOpen(await api(`/api/explore/communities/${open.community.id}`)); }}>Join</button>
          {open.posts.map((postItem: any) => <p key={postItem.id}>{postItem.display_name}: {postItem.body}</p>)}
          <form onSubmit={async (e) => {
            e.preventDefault();
            const body = new FormData(e.currentTarget).get("body");
            setOpen(await post(`/api/explore/communities/${open.community.id}/posts`, { body }));
          }}>
            <input className="field" name="body" placeholder="Public post" />
            <button className="btn mt-2">Post</button>
          </form>
        </div>
      )}
      <h2 className="display text-2xl">Public events</h2>
      {data.events.map((event: any) => <div key={event.id} className="card">{event.title} · {event.location}</div>)}
      <form className="card grid gap-2" onSubmit={async (e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        await post("/api/explore/events", { title: form.get("title"), location: form.get("location"), description: form.get("description") });
        await load();
      }}>
        <input className="field" name="title" placeholder="Publish an event" required />
        <input className="field" name="location" placeholder="Location" />
        <input className="field" name="description" placeholder="Description" />
        <button className="btn">Publish event</button>
      </form>
      <h2 className="display text-2xl">Discoverable people</h2>
      {data.people.map((person: any) => <div key={person.id} className="card">{person.display_name} · @{person.username}</div>)}
    </section>
  );
}

function ConnectionsView({ onError }: { onError: (v: string) => void }) {
  const [data, setData] = useState<any>(null);
  const [dgx, setDgx] = useState<any>(null);
  async function load() {
    try {
      setData(await api("/api/connections"));
      setDgx(await api("/api/system/dgx-status"));
    } catch (err) {
      onError(err instanceof Error ? err.message : "Could not load connections.");
    }
  }
  useEffect(() => { load(); }, []);
  if (!data) return <p className="muted">Loading connections…</p>;
  return (
    <section className="flex flex-col gap-4">
      <h1 className="display text-4xl">Connections</h1>
      <article className="card">
        <h2 className="display text-2xl">DGX Spark Host</h2>
        <p className="mt-2">Mode: {dgx?.mode === "dgx-spark" ? "DGX Spark" : "Built-in Local Engine"}</p>
        <p className="muted">Configured: {String(dgx?.configured)} · Reachable: {String(dgx?.reachable)} · Latency: {dgx?.latencyMs ?? "—"} ms</p>
        {dgx?.baseUrlHost && <p className="muted">Host: {dgx.baseUrlHost}</p>}
        {dgx?.lastError && <p className="muted">Last error: {dgx.lastError}</p>}
        <p className="muted mt-3 text-sm">
          To wire a DGX Spark, run an OpenAI-compatible server (vLLM, Ollama, or NIM), expose it with Cloudflare Tunnel, Tailscale Funnel, or a reverse proxy, then set DGX_SPARK_BASE_URL, optional DGX_SPARK_API_KEY, DGX_SPARK_MODEL, and optional DGX_SPARK_BACKEND_URL on Vercel. If the host is down, Ollie falls back automatically.
        </p>
        <button className="btn secondary mt-3" onClick={load}>Refresh status</button>
      </article>
      {data.providers.map((provider: any) => (
        <article key={provider.id} className="card">
          <h2 className="display text-2xl">{provider.name}</h2>
          <p className="chip mt-2">{provider.platformStatus}</p>
          <p className="muted mt-2">{provider.summary}</p>
          <p className="muted text-sm">Imported records: {provider.importedCount} · Status: {provider.account?.status || "disconnected"}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button className="btn" onClick={async () => { await post(`/api/connections/${provider.id}/connect`); await load(); }}>Connect</button>
            <button className="btn secondary" onClick={async () => { await post(`/api/connections/${provider.id}/sync`); await load(); }}>Sync sample</button>
            <button className="btn secondary" onClick={async () => {
              const title = prompt("Manual record title");
              if (title) { await post(`/api/connections/${provider.id}/import`, { records: [{ title }] }); await load(); }
            }}>Manual import</button>
            <button className="btn danger" onClick={async () => { await post(`/api/connections/${provider.id}/disconnect`, { deleteImports: true }); await load(); }}>Disconnect</button>
          </div>
        </article>
      ))}
    </section>
  );
}

function PrivacyView({ onError }: { onError: (v: string) => void }) {
  const [data, setData] = useState<any>(null);
  const [audit, setAudit] = useState<any[]>([]);
  const [exported, setExported] = useState("");
  async function load() {
    try {
      setData(await api("/api/privacy"));
      setAudit(await api("/api/privacy/audit"));
    } catch (err) {
      onError(err instanceof Error ? err.message : "Could not load privacy center.");
    }
  }
  useEffect(() => { load(); }, []);
  if (!data) return <p className="muted">Loading privacy center…</p>;
  const prefs = data.preferences || {};
  return (
    <section className="flex flex-col gap-4">
      <h1 className="display text-4xl">Privacy Center</h1>
      <div className="card">
        <h2 className="display text-xl">Inventory</h2>
        <p className="muted mt-2">Journal {data.counts.journal} · Check-ins {data.counts.checkins} · Goals {data.counts.goals} · Insights {data.counts.insights} · Imports {data.counts.imports}</p>
      </div>
      <form className="card flex flex-col gap-2" onSubmit={async (e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        await patch("/api/privacy", {
          aiJournal: form.get("aiJournal") === "on",
          aiCheckins: form.get("aiCheckins") === "on",
          aiGoals: form.get("aiGoals") === "on",
          aiExperiments: form.get("aiExperiments") === "on",
          aiConnectors: form.get("aiConnectors") === "on",
          circleInterestShare: form.get("circleInterestShare") === "on",
          discoverable: form.get("discoverable") === "on",
        });
        await load();
      }}>
        <h2 className="display text-xl">AI and visibility permissions</h2>
        {[
          ["aiJournal", "Let personal AI read journals", prefs.ai_journal],
          ["aiCheckins", "Let personal AI read check-ins", prefs.ai_checkins],
          ["aiGoals", "Let personal AI read goals", prefs.ai_goals],
          ["aiExperiments", "Let personal AI read experiments", prefs.ai_experiments],
          ["aiConnectors", "Let personal AI read connector imports", prefs.ai_connectors],
          ["circleInterestShare", "Share interests with circles I join", data.profile?.circle_interest_share],
          ["discoverable", "Discoverable by display name", data.profile?.discoverable],
        ].map(([name, label, checked]) => (
          <label key={String(name)} className="flex items-center gap-2">
            <input type="checkbox" name={String(name)} defaultChecked={Boolean(checked)} /> {label}
          </label>
        ))}
        <button className="btn">Save permissions</button>
      </form>
      <div className="card">
        <h2 className="display text-xl">Active shares</h2>
        {data.shares.length === 0 && <p className="muted">No circle shares.</p>}
        {data.shares.map((share: any) => (
          <div key={share.id} className="mt-2 flex gap-2">
            <span>{share.resource_type}</span>
            <button className="btn secondary" onClick={async () => { await del(`/api/circles/${share.circle_id}/share`, { resourceType: share.resource_type, resourceId: share.resource_id }); await load(); }}>Revoke</button>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <button className="btn" onClick={async () => setExported(JSON.stringify(await api("/api/privacy/export"), null, 2))}>Export JSON</button>
        <button className="btn danger" onClick={async () => { if (confirm("Delete this account and personal data?")) { await post("/api/privacy/delete"); window.location.href = "/"; } }}>Delete account</button>
      </div>
      {exported && <pre className="card overflow-auto text-xs">{exported}</pre>}
      <div className="card">
        <h2 className="display text-xl">Audit log</h2>
        {audit.slice(0, 20).map((row) => <p key={row.id} className="muted text-sm">{row.action} · {new Date(row.created_at).toLocaleString()}</p>)}
      </div>
    </section>
  );
}

function NotificationsView({ onError }: { onError: (v: string) => void }) {
  const [items, setItems] = useState<any[]>([]);
  useEffect(() => {
    api<any[]>("/api/notifications").then(setItems).catch((err) => onError(err.message));
  }, [onError]);
  return (
    <section className="flex flex-col gap-3">
      <h1 className="display text-4xl">Notifications</h1>
      <button className="btn secondary" onClick={async () => setItems(await patch("/api/notifications", { markRead: true }))}>Mark all read</button>
      <form className="card flex flex-col gap-2" onSubmit={async (e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        await patch("/api/notifications", {
          notify: { friends: true, circles: true, messages: form.get("messages") === "on", insights: form.get("insights") === "on" },
          quietStart: form.get("quietStart"),
          quietEnd: form.get("quietEnd"),
        });
      }}>
        <label><input type="checkbox" name="messages" defaultChecked /> Message alerts</label>
        <label><input type="checkbox" name="insights" defaultChecked /> Insight alerts</label>
        <input className="field" name="quietStart" placeholder="Quiet hours start, e.g. 22:00" />
        <input className="field" name="quietEnd" placeholder="Quiet hours end, e.g. 07:00" />
        <button className="btn">Save notification preferences</button>
      </form>
      {items.map((item) => (
        <article key={item.id} className="card">
          <p className="muted text-sm">{item.category}</p>
          <h2>{item.title}</h2>
          <p>{item.body}</p>
        </article>
      ))}
    </section>
  );
}

function fileToDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}
