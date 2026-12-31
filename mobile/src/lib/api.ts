// Typed fetch layer over the shared FastAPI backend. The website's address answers /api too (vercel.json), so the
// app talks to it like the website does. EXPO_PUBLIC_BACKEND_URL is only for development.
export const SITE = (process.env.EXPO_PUBLIC_BACKEND_URL || "https://travel-with-share.vercel.app").replace(/\/$/, "");

export class ApiError extends Error {
  status: number;
  body: unknown;
  constructor(status: number, body: unknown) {
    super(`request failed with ${status}`);
    this.name = "ApiError";
    this.status = status;
    this.body = body;
  }
}

let getToken: (() => Promise<string | null>) | null = null;
/** The login gives a fresh, short token for every call. */
export function setTokenGetter(fn: (() => Promise<string | null>) | null): void {
  getToken = fn;
}

async function request<T>(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const token = await getToken?.();
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${SITE}/api${path}`, { method, headers, signal, body: body === undefined ? undefined : JSON.stringify(body) });
  if (!res.ok) throw new ApiError(res.status, await res.json().catch(() => null));
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export const apiGet = <T>(path: string, signal?: AbortSignal) => request<T>("GET", path, undefined, signal);
export const apiPost = <T>(path: string, body?: unknown) => request<T>("POST", path, body ?? null);
export const apiPut = <T>(path: string, body?: unknown) => request<T>("PUT", path, body ?? null);
export const apiPatch = <T>(path: string, body?: unknown) => request<T>("PATCH", path, body ?? null);
export const apiDelete = <T>(path: string) => request<T>("DELETE", path);
