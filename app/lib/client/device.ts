"use client";

// Stable per-browser device id (localStorage), used for guest soft-flags
// and the one-pending-order-per-phone rule.
export function deviceId(): string {
  if (typeof window === "undefined") return "";
  let d = localStorage.getItem("tt_device");
  if (!d) {
    d = typeof crypto !== "undefined" && "randomUUID" in crypto
      ? `dev-${crypto.randomUUID().slice(0, 12)}`
      : `dev-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem("tt_device", d);
  }
  return d;
}
