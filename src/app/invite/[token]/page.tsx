"use client";

import { use, useState } from "react";
import { useRouter } from "next/navigation";
import { post } from "@/lib/api";

export default function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const router = useRouter();
  const [message, setMessage] = useState("Accept this invitation to connect. It does not share your journal or insights.");

  async function accept() {
    try {
      const result = await post<{ kind: string; circleId?: string }>(`/api/invites/${token}/accept`);
      router.push(result.circleId ? `/circles/${result.circleId}` : "/friends");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Could not accept invitation.");
    }
  }

  return (
    <main className="mx-auto max-w-lg px-5 py-16">
      <div className="card flex flex-col gap-4">
        <h1 className="display text-3xl">Invitation</h1>
        <p className="muted">{message}</p>
        <button className="btn" onClick={accept}>Accept invitation</button>
        <button className="btn secondary" onClick={() => router.push("/")}>Go to sign in</button>
      </div>
    </main>
  );
}
