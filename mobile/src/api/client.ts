import AsyncStorage from "@react-native-async-storage/async-storage";

export type MobileRole = "owner" | "admin" | "manager" | "server" | "kitchen" | "pos";

export interface ApiResult<T> { ok: boolean; status: number; data: T }

const baseUrl = () => (process.env.EXPO_PUBLIC_API_BASE_URL ?? "").replace(/\/$/, "");
const STAFF_TOKEN_KEY = "tabletap.staff.session";
const ADMIN_TOKEN_KEY = "tabletap.admin.session";
const DEVICE_TOKEN_KEY = "tabletap.device.credential";

async function call<T>(path: string, init?: RequestInit, tokenKey: string = STAFF_TOKEN_KEY): Promise<ApiResult<T>> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  let response: Response;
  try {
    const token = await AsyncStorage.getItem(tokenKey);
    const deviceToken = await AsyncStorage.getItem(DEVICE_TOKEN_KEY);
    const headers: Record<string, string> = {
      "content-type": "application/json",
      ...((init?.headers as Record<string, string> | undefined) ?? {}),
    };
    if (token) headers.authorization = `Bearer ${token}`;
    if (deviceToken) headers["x-device-token"] = deviceToken;
    response = await fetch(`${baseUrl()}${path}`, { ...init, signal: controller.signal, headers });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw new Error("The server took too long to respond. Check your internet connection.");
    throw new Error("Could not connect to the TableTap server. Check your internet connection.");
  } finally {
    clearTimeout(timeout);
  }
  const data = (await response.json().catch(() => ({}))) as T;
  return { ok: response.ok, status: response.status, data };
}

const post = <T>(path: string, body: Record<string, unknown>, tokenKey: string = STAFF_TOKEN_KEY) => call<T>(path, {
  method: "POST",
  body: JSON.stringify(body),
}, tokenKey);

export interface SessionUser { id?: number; name?: string; email?: string; role: MobileRole }
interface StaffAuthResponse { staff?: SessionUser; token?: string; error?: string }
interface AdminAuthResponse { admin?: { email: string }; token?: string; error?: string }

async function storeToken<T extends { token?: string; deviceToken?: string }>(result: ApiResult<T>, key: string) {
  if (result.ok && result.data.token) await AsyncStorage.setItem(key, result.data.token);
  if (result.ok && result.data.deviceToken) await AsyncStorage.setItem(DEVICE_TOKEN_KEY, result.data.deviceToken);
  return result;
}

export const mobileApi = {
  pair: async (code: string, name?: string) => storeToken(await post<{ screen?: { name: string; role: MobileRole; moduleOrder?: string[] }; deviceToken?: string; error?: string }>("/api/pair", { code, name }), STAFF_TOKEN_KEY),
  clearPairedDevice: () => AsyncStorage.removeItem(DEVICE_TOKEN_KEY),
  signIn: async (email: string, password: string) => storeToken(await post<StaffAuthResponse>("/api/auth", { email, password }), STAFF_TOKEN_KEY),
  signOut: async () => {
    const result = await post<{ ok?: boolean }>("/api/auth", { action: "logout" });
    await AsyncStorage.removeItem(STAFF_TOKEN_KEY);
    return result;
  },
  adminSignIn: async (email: string, password: string) => storeToken(await post<AdminAuthResponse>("/api/admin", { action: "login", email, password }, ADMIN_TOKEN_KEY), ADMIN_TOKEN_KEY),
  adminSignOut: async () => {
    const result = await post<{ ok?: boolean }>("/api/admin", { action: "logout" }, ADMIN_TOKEN_KEY);
    await AsyncStorage.removeItem(ADMIN_TOKEN_KEY);
    return result;
  },
  currentAdmin: () => call<{ admin?: { email: string } }>("/api/admin", undefined, ADMIN_TOKEN_KEY),
  currentUser: () => call<{ staff?: SessionUser }>("/api/auth"),
  owner: () => call<Record<string, unknown>>("/api/owner"),
  staff: () => call<Record<string, unknown>>("/api/staff"),
  operations: () => call<Record<string, unknown>>("/api/operations"),
  admin: () => call<Record<string, unknown>>("/api/admin", undefined, ADMIN_TOKEN_KEY),
  ownerAction: (body: Record<string, unknown>) => post<Record<string, unknown>>("/api/owner", body),
  staffAction: (body: Record<string, unknown>) => post<Record<string, unknown>>("/api/staff", body),
  operationsAction: (body: Record<string, unknown>) => post<Record<string, unknown>>("/api/operations", body),
  reauthenticate: (body: Record<string, unknown>) => post<Record<string, unknown>>("/api/reauth", body),
  saveLayout: (moduleOrder: string[]) => post<Record<string, unknown>>("/api/staff", { action: "saveLayout", moduleOrder }),
};
