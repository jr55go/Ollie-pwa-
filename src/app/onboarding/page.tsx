"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { post } from "@/lib/api";

const INTERESTS = ["hiking", "cooking", "reading", "music", "travel", "fitness", "learning", "family", "creativity"];

export default function OnboardingPage() {
  const router = useRouter();
  const [picked, setPicked] = useState<string[]>([]);
  const [error, setError] = useState("");

  async function finish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      await post("/api/onboarding", {
        interests: picked,
        bio: form.get("bio"),
        discoverable: form.get("discoverable") === "on",
      });
      router.push("/home");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save onboarding.");
    }
  }

  return (
    <main className="mx-auto max-w-xl px-5 py-10">
      <p className="gold text-sm uppercase tracking-[0.2em]">Onboarding</p>
      <h1 className="display mt-2 text-4xl">Start with what matters to you.</h1>
      <p className="muted mt-3">Ollie learns from what you choose to store. You can skip social invites and connectors.</p>
      <form className="card mt-6 flex flex-col gap-4" onSubmit={finish}>
        <div className="flex flex-wrap gap-2">
          {INTERESTS.map((interest) => (
            <button
              type="button"
              key={interest}
              className={`chip ${picked.includes(interest) ? "jade" : ""}`}
              onClick={() => setPicked((current) => current.includes(interest) ? current.filter((x) => x !== interest) : [...current, interest])}
            >
              {interest}
            </button>
          ))}
        </div>
        <textarea className="field" name="bio" placeholder="Optional short bio" rows={3} />
        <label className="muted flex items-center gap-2 text-sm">
          <input type="checkbox" name="discoverable" /> Allow people to find me by display name
        </label>
        {error && <p style={{ color: "var(--clay)" }}>{error}</p>}
        <div className="flex gap-2">
          <button className="btn">Enter My Ollie</button>
          <button type="button" className="btn secondary" onClick={() => router.push("/home")}>Skip for now</button>
        </div>
      </form>
    </main>
  );
}
