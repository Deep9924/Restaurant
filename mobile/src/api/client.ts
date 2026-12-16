export type MobileRole = "owner" | "admin" | "manager" | "server" | "kitchen" | "pos";

export interface ApiResult<T> { ok: boolean; status: number; data: T }

const baseUrl = () => (process.env.EXPO_PUBLIC_API_BASE_URL ?? "").replace(/\/$/, "");

async function call<T>(path: string, init?: RequestInit): Promise<ApiResult<T>> {
  const response = await fetch(`${baseUrl()}${path}`, {
    ...init,
    headers: { "content-type": "application/json", ...(init?.headers ?? {}) },
  });
  const data = (await response.json().catch(() => ({}))) as T;
  return { ok: response.ok, status: response.status, data };
}

const post = <T>(path: string, body: Record<string, unknown>) => call<T>(path, {
  method: "POST",
  body: JSON.stringify(body),
});

export interface SessionUser { id?: number; name?: string; email?: string; role: MobileRole }

export const mobileApi = {
  signIn: (email: string, password: string) => post<{ staff?: SessionUser; error?: string }>("/api/auth", { email, password }),
  signOut: () => post<{ ok?: boolean }>("/api/auth", { action: "logout" }),
  adminSignIn: (email: string, password: string) => post<{ admin?: { email: string }; error?: string }>("/api/admin", { action: "login", email, password }),
  adminSignOut: () => post<{ ok?: boolean }>("/api/admin", { action: "logout" }),
  currentAdmin: () => call<{ admin?: { email: string } }>("/api/admin"),
  currentUser: () => call<{ staff?: SessionUser }>("/api/auth"),
  owner: () => call<Record<string, unknown>>("/api/owner"),
  staff: () => call<Record<string, unknown>>("/api/staff"),
  admin: () => call<Record<string, unknown>>("/api/admin"),
  ownerAction: (body: Record<string, unknown>) => post<Record<string, unknown>>("/api/owner", body),
  staffAction: (body: Record<string, unknown>) => post<Record<string, unknown>>("/api/staff", body),
};
