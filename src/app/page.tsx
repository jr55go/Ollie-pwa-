"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { post } from "@/lib/api";

export default function LandingPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const form = new FormData(event.currentTarget);
    try {
      if (mode === "register") {
        await post("/api/auth/register", {
          email: form.get("email"),
          password: form.get("password"),
          username: form.get("username"),
          displayName: form.get("displayName"),
        });
        router.push("/onboarding");
      } else {
        await post("/api/auth/login", { email: form.get("email"), password: form.get("password") });
        router.push("/home");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not continue.");
    } finally {
      setBusy(false);
    }
  }

  async function demo(username: string) {
    setBusy(true);
    setError("");
    try {
      await post("/api/auth/demo", { username });
      router.push("/home");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Demo login failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-5xl flex-col gap-8 px-5 py-10">
      <header className="flex items-center justify-between">
        <div>
          <p className="gold text-sm tracking-[0.2em] uppercase">Ollie</p>
          <h1 className="display mt-2 text-4xl md:text-6xl">Get more out of life, on your terms.</h1>
        </div>
      </header>
      <p className="muted max-w-2xl text-lg">
        A private personal intelligence space, trusted circles for people you invite, and a public Explore layer that never inherits private journals or insights.
      </p>
      <section className="grid gap-6 md:grid-cols-2">
        <form className="card flex flex-col gap-3" onSubmit={onSubmit}>
          <div className="flex gap-2">
            <button type="button" className={`btn ${mode === "login" ? "" : "secondary"}`} onClick={() => setMode("login")}>Sign in</button>
            <button type="button" className={`btn ${mode === "register" ? "" : "secondary"}`} onClick={() => setMode("register")}>Create account</button>
          </div>
          {mode === "register" && (
            <>
              <input className="field" name="displayName" placeholder="Display name" required />
              <input className="field" name="username" placeholder="Username" required />
            </>
          )}
          <input className="field" name="email" type="email" placeholder="Email" required />
          <input className="field" name="password" type="password" placeholder="Password" required minLength={8} />
          {error && <p className="text-sm" style={{ color: "var(--clay)" }}>{error}</p>}
          <button className="btn" disabled={busy}>{mode === "register" ? "Start alone" : "Continue"}</button>
          <p className="muted text-sm">You can use Ollie without inviting anyone. Friends and circles stay optional.</p>
        </form>
        <div className="card flex flex-col gap-3">
          <h2 className="display text-2xl">Explore the seed world</h2>
          <p className="muted">Demo password is not required. These accounts are synthetic and labeled as such.</p>
          <div className="flex flex-wrap gap-2">
            {["maya", "jordan", "sam", "riley", "alex"].map((name) => (
              <button key={name} className="btn secondary" disabled={busy} onClick={() => demo(name)}>
                Enter as {name}
              </button>
            ))}
          </div>
          <ul className="muted mt-2 list-disc pl-5 text-sm">
            <li>My Ollie: journal, check-ins, goals, insights, experiments</li>
            <li>My Circles: chat, polls, activities, circle AI</li>
            <li>Explore: communities and events, separate from private circles</li>
          </ul>
        </div>
      </section>
    </main>
  );
}
