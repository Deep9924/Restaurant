// Typed client for the app's own API routes. Screens call these named
// functions instead of scattering raw fetch URLs and JSON plumbing.

export interface ApiResult<T = Record<string, unknown>> { ok: boolean; status: number; data: T }

async function call<T = Record<string, unknown>>(url: string, init?: RequestInit): Promise<ApiResult<T>> {
  const res = await fetch(url, init);
  const data = (await res.json().catch(() => ({}))) as T;
  return { ok: res.ok, status: res.status, data };
}
const postJson = (url: string, body: unknown) =>
  call(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

export const authApi = {
  me: () => call("/api/auth"),
  signIn: (body: Record<string, unknown>) => postJson("/api/auth", body),
  logout: () => postJson("/api/auth", { action: "logout" }),
};

export const guestApi = (token: string) => ({
  load: (deviceId: string) => call(`/api/guest/${token}?deviceId=${deviceId}`),
  post: (body: Record<string, unknown>) => postJson(`/api/guest/${token}`, body),
});

export const staffApi = {
  load: (station?: string) => call(station ? `/api/staff?station=${station}` : "/api/staff"),
};

export const ownerApi = {
  load: () => call("/api/owner"),
  post: (body: Record<string, unknown>) => postJson("/api/owner", body),
};

export const webApi = {
  load: () => call("/api/web"),
  post: (body: Record<string, unknown>) => postJson("/api/web", body),
  orderStatus: (id: number, accessKey: string) => call(`/api/web?orderId=${id}&key=${encodeURIComponent(accessKey)}`),
};

/** Website-ordering API bound to one tenant (scope §20): used by the
    /site/<slug> and /embed/<slug> pages on the platform host. On a tenant
    host the server ignores the parameter — the Host decides. */
export const webApiFor = (tenantSlug?: string) => {
  if (!tenantSlug) return webApi;
  const q = `tenant=${encodeURIComponent(tenantSlug)}`;
  return {
    load: () => call(`/api/web?${q}`),
    post: (body: Record<string, unknown>) => postJson(`/api/web?${q}`, body),
    orderStatus: (id: number, accessKey: string) => call(`/api/web?${q}&orderId=${id}&key=${encodeURIComponent(accessKey)}`),
  };
};

export const pairApi = {
  pair: (code: string) => postJson("/api/pair", { code }),
};
