export const J = <T,>(s: string | null | undefined, fallback: T): T => {
  try { return JSON.parse(s ?? "") as T; } catch { return fallback; }
};
