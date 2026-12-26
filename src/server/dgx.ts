export type InferenceMode = "dgx-spark" | "builtin-local";

export type DgxStatus = {
  configured: boolean;
  reachable: boolean;
  mode: InferenceMode;
  model: string;
  baseUrlHost: string | null;
  backendConfigured: boolean;
  latencyMs: number | null;
  lastError: string | null;
  checkedAt: string;
};

function trimUrl(value: string | undefined) {
  return value?.trim().replace(/\/+$/, "") ?? "";
}

export function dgxConfig() {
  const baseUrl = trimUrl(process.env.DGX_SPARK_BASE_URL);
  const backendUrl = trimUrl(process.env.DGX_SPARK_BACKEND_URL);
  const model = process.env.DGX_SPARK_MODEL?.trim() || "ollie-local";
  const apiKey = process.env.DGX_SPARK_API_KEY?.trim() || "";
  return { baseUrl, backendUrl, model, apiKey, configured: baseUrl !== "" };
}

function hostOf(url: string) {
  try {
    return new URL(url).host;
  } catch {
    return "invalid-url";
  }
}

async function fetchWithTimeout(url: string, init: RequestInit, ms: number) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function probeDgx(): Promise<DgxStatus> {
  const cfg = dgxConfig();
  const checkedAt = new Date().toISOString();
  if (!cfg.configured) {
    return {
      configured: false,
      reachable: false,
      mode: "builtin-local",
      model: cfg.model,
      baseUrlHost: null,
      backendConfigured: cfg.backendUrl !== "",
      latencyMs: null,
      lastError: null,
      checkedAt,
    };
  }

  const headers: Record<string, string> = { accept: "application/json" };
  if (cfg.apiKey) headers.authorization = `Bearer ${cfg.apiKey}`;
  const started = Date.now();
  try {
    const modelsUrl = `${cfg.baseUrl}/models`;
    let response = await fetchWithTimeout(modelsUrl, { method: "GET", headers }, 4000);
    if (!response.ok) {
      response = await fetchWithTimeout(
        `${cfg.baseUrl}/chat/completions`,
        {
          method: "POST",
          headers: { ...headers, "content-type": "application/json" },
          body: JSON.stringify({
            model: cfg.model,
            messages: [{ role: "user", content: "ping" }],
            max_tokens: 1,
          }),
        },
        4000,
      );
    }
    const latencyMs = Date.now() - started;
    if (!response.ok) {
      return {
        configured: true,
        reachable: false,
        mode: "builtin-local",
        model: cfg.model,
        baseUrlHost: hostOf(cfg.baseUrl),
        backendConfigured: cfg.backendUrl !== "",
        latencyMs,
        lastError: `Host returned HTTP ${response.status}`,
        checkedAt,
      };
    }
    return {
      configured: true,
      reachable: true,
      mode: "dgx-spark",
      model: cfg.model,
      baseUrlHost: hostOf(cfg.baseUrl),
      backendConfigured: cfg.backendUrl !== "",
      latencyMs,
      lastError: null,
      checkedAt,
    };
  } catch (error) {
    return {
      configured: true,
      reachable: false,
      mode: "builtin-local",
      model: cfg.model,
      baseUrlHost: hostOf(cfg.baseUrl),
      backendConfigured: cfg.backendUrl !== "",
      latencyMs: Date.now() - started,
      lastError: error instanceof Error ? error.message : "Unreachable",
      checkedAt,
    };
  }
}

export async function dgxChat(system: string, user: string): Promise<{ text: string; mode: InferenceMode }> {
  const cfg = dgxConfig();
  if (!cfg.configured) {
    return { text: "", mode: "builtin-local" };
  }
  const headers: Record<string, string> = {
    "content-type": "application/json",
    accept: "application/json",
  };
  if (cfg.apiKey) headers.authorization = `Bearer ${cfg.apiKey}`;
  try {
    const response = await fetchWithTimeout(
      `${cfg.baseUrl}/chat/completions`,
      {
        method: "POST",
        headers,
        body: JSON.stringify({
          model: cfg.model,
          temperature: 0.3,
          messages: [
            { role: "system", content: system },
            { role: "user", content: user },
          ],
        }),
      },
      12000,
    );
    if (!response.ok) return { text: "", mode: "builtin-local" };
    const data = (await response.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    const text = data.choices?.[0]?.message?.content?.trim() ?? "";
    if (!text) return { text: "", mode: "builtin-local" };
    return { text, mode: "dgx-spark" };
  } catch {
    return { text: "", mode: "builtin-local" };
  }
}

export async function dgxEmbed(texts: string[]): Promise<number[][] | null> {
  const cfg = dgxConfig();
  const target = cfg.backendUrl || (cfg.configured ? `${cfg.baseUrl}/embeddings` : "");
  if (!target) return null;
  const headers: Record<string, string> = {
    "content-type": "application/json",
    accept: "application/json",
  };
  if (cfg.apiKey) headers.authorization = `Bearer ${cfg.apiKey}`;
  try {
    const response = await fetchWithTimeout(
      target.endsWith("/embeddings") || cfg.backendUrl === "" ? target : `${cfg.backendUrl}/embeddings`,
      {
        method: "POST",
        headers,
        body: JSON.stringify({ model: cfg.model, input: texts }),
      },
      8000,
    );
    if (!response.ok) return null;
    const data = (await response.json()) as { data?: { embedding: number[] }[] };
    return data.data?.map((row) => row.embedding) ?? null;
  } catch {
    return null;
  }
}
