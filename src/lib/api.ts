export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    credentials: "include",
    headers: { "content-type": "application/json", ...(init?.headers || {}) },
    ...init,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error((data as { error?: string }).error || `Request failed (${response.status})`);
  }
  return data as T;
}

export function post<T>(path: string, body?: unknown) {
  return api<T>(path, { method: "POST", body: JSON.stringify(body ?? {}) });
}

export function patch<T>(path: string, body?: unknown) {
  return api<T>(path, { method: "PATCH", body: JSON.stringify(body ?? {}) });
}

export function del<T>(path: string, body?: unknown) {
  return api<T>(path, { method: "DELETE", body: body ? JSON.stringify(body) : undefined });
}
