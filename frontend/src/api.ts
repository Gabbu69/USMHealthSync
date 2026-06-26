import type { LoginResponse } from "./types";

const TOKEN_KEY = "usm_healthsync_token";

export function getToken(): string | null {
  return sessionStorage.getItem(TOKEN_KEY);
}

export function saveToken(token: string): void {
  sessionStorage.setItem(TOKEN_KEY, token);
}

export function clearToken(): void {
  sessionStorage.removeItem(TOKEN_KEY);
}

export async function api<T>(
  path: string,
  options: RequestInit = {},
  authenticated = true,
): Promise<T> {
  const token = getToken();
  const headers = new Headers(options.headers);
  headers.set("Content-Type", "application/json");
  if (authenticated && token) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  const response = await fetch(`/api${path}`, { ...options, headers });
  if (response.status === 401 && authenticated) {
    clearToken();
  }
  if (!response.ok) {
    const body = await response.json().catch(() => ({ detail: "Unexpected server error." }));
    throw new Error(body.detail ?? "Unexpected server error.");
  }
  return response.json() as Promise<T>;
}

export function login(username: string, password: string): Promise<LoginResponse> {
  return api<LoginResponse>(
    "/auth/login",
    { method: "POST", body: JSON.stringify({ username, password }) },
    false,
  );
}

