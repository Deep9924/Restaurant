"use client";
import { useCallback, useEffect, useState } from "react";
import { money } from "@/components/shared/format";
import { btnDark, btnOutline, btnSmOutline, cardCls, inputCls } from "@/components/shared/primitives";

interface Overview { restaurants: number; listed: number; unlisted: number; ordersToday: number; revenueTodayCents: number; activeFeatured: number }
interface TenantRow { id: number; name: string; slug: string; customDomain: string; domainVerified: boolean; listed: boolean; status: string; ordersToday: number }
interface PromoRow { id: number; restaurantName: string; planDays: number; amountCents: number; status: string; startsAt: number; endsAt: number }
interface AiUsageRow { surface: string; provider: string; model: string; attempts: number; served: number; servedPct: number; avgTotalMs: number | null; fellBackPct: number }
interface AdminData { admin: { email: string }; overview: Overview; restaurants: TenantRow[]; promotions: PromoRow[]; aiUsage: { today: AiUsageRow[]; last7: AiUsageRow[] } }

const fmtDay = (ms: number) => new Date(ms).toLocaleDateString("en-CA", { month: "short", day: "numeric", year: "numeric" });
const post = async (body: Record<string, unknown>) => {
  const res = await fetch("/api/admin", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return { ok: res.ok, status: res.status, d: (await res.json().catch(() => ({}))) as Record<string, unknown> };
};

/** Platform console (scope §24): the operator's layer — every tenant,
    platform totals, Featured promotions. Email + password only, on its
    own session; no restaurant credential opens this page. */
export default function AdminPage() {
  const [admin, setAdmin] = useState<{ email: string } | null>(null);
  const [data, setData] = useState<AdminData | null>(null);
  const [email, setEmail] = useState(""); const [password, setPassword] = useState("");
  const [error, setError] = useState(""); const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ name: "", slug: "", ownerEmail: "" });
  const [created, setCreated] = useState<{ ownerEmail: string; ownerPassword: string; ownerPin: string; slug: string } | null>(null);

  const load = useCallback(async () => {
    const { ok, d } = await post({ action: "data" });
    if (ok) { setData(d as unknown as AdminData); setAdmin((d as unknown as AdminData).admin); }
  }, []);
  useEffect(() => {
    (async () => {
      const res = await fetch("/api/admin");
      const d = (await res.json().catch(() => ({}))) as { admin?: { email: string } | null };
      if (d.admin) { setAdmin(d.admin); load(); }
    })();
  }, [load]);

  const login = async () => {
    setBusy(true); setError("");
    const { ok, d } = await post({ action: "login", email, password });
    setBusy(false);
    if (!ok) { setError((d as { error?: string }).error ?? "Sign-in failed"); return; }
    setAdmin((d as unknown as { admin: { email: string } }).admin);
    load();
  };
  const act = async (body: Record<string, unknown>) => { await post(body); load(); };
  const create = async () => {
    setError(""); setCreated(null);
    const { ok, d } = await post({ action: "createRestaurant", ...form });
    if (!ok) { setError((d as { error?: string }).error ?? "Create failed"); return; }
    setCreated(d as unknown as { ownerEmail: string; ownerPassword: string; ownerPin: string; slug: string });
    setForm({ name: "", slug: "", ownerEmail: "" });
    load();
  };

  if (!admin || !data) return (
    <main className="min-h-dvh bg-[#faf8f5] flex items-start justify-center px-4 pt-24">
      <div className={`${cardCls} p-6 w-full max-w-sm`}>
        <h1 className="font-display text-xl">Platform admin</h1>
        <p className="text-sm text-stone-500 mt-1">TableTap operator sign-in. Not a restaurant login.</p>
        <label className="block mt-5 text-sm font-medium">Email
          <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)}
            className="mt-1.5 w-full min-h-12 rounded-xl border border-stone-300 px-3.5 text-base outline-none focus:border-zinc-500 focus:ring-2 focus:ring-zinc-300" autoFocus />
        </label>
        <label className="block mt-3 text-sm font-medium">Password
          <input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && login()}
            className="mt-1.5 w-full min-h-12 rounded-xl border border-stone-300 px-3.5 text-base outline-none focus:border-zinc-500 focus:ring-2 focus:ring-zinc-300" />
        </label>
        {error && <p className="text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg px-3 py-2 mt-3">{error}</p>}
        <button onClick={login} disabled={busy || !email || !password} className={`${btnDark} w-full mt-4 min-h-12`}>Sign in</button>
      </div>
    </main>
  );

  const o = data.overview;
  return (
    <main className="min-h-dvh bg-[#faf8f5]">
      <div className="max-w-[1440px] mx-auto px-4 lg:px-8 py-6 lg:py-8">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <h1 className="font-display text-xl leading-tight">Platform console</h1>
            <p className="text-[13px] text-stone-500">{admin.email}</p>
          </div>
          <button onClick={async () => { await post({ action: "logout" }); setAdmin(null); setData(null); }} className={`${btnSmOutline} ml-auto`}>Sign out</button>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-5">
          {[
            ["Restaurants", `${o.restaurants} (${o.listed} listed · ${o.unlisted} unlisted)`],
            ["Orders today", String(o.ordersToday)],
            ["Platform revenue today", money(o.revenueTodayCents)],
            ["Active Featured promotions", String(o.activeFeatured)],
          ].map(([label, value]) => (
            <div key={label} className={`${cardCls} p-4`}>
              <div className="text-xs font-semibold uppercase tracking-wide text-stone-500">{label}</div>
              <div className="text-lg font-semibold mt-1 tabular-nums">{value}</div>
            </div>
          ))}
        </div>

        <h2 className="font-display text-lg mt-8 mb-3">Restaurants</h2>
        <div className={`${cardCls} overflow-x-auto`}>
          <table className="w-full text-sm min-w-[720px]">
            <thead><tr className="text-left text-stone-500 border-b border-stone-100">
              <th className="px-4 py-2.5 font-medium">Restaurant</th><th className="px-4 py-2.5 font-medium">Address</th>
              <th className="px-4 py-2.5 font-medium">Listed</th><th className="px-4 py-2.5 font-medium">Orders today</th>
              <th className="px-4 py-2.5 font-medium">Status</th><th className="px-4 py-2.5 font-medium">Actions</th>
            </tr></thead>
            <tbody>
              {data.restaurants.map((r) => (
                <tr key={r.id} className="border-b border-stone-50 last:border-0">
                  <td className="px-4 py-2.5 font-medium">{r.name}</td>
                  <td className="px-4 py-2.5 text-stone-500">{r.slug}.ontable.duckdns.org{r.customDomain && r.domainVerified ? ` · ${r.customDomain}` : ""}</td>
                  <td className="px-4 py-2.5">{r.listed ? "Yes" : "No"}</td>
                  <td className="px-4 py-2.5 tabular-nums">{r.ordersToday}</td>
                  <td className="px-4 py-2.5">{r.status === "suspended" ? <span className="text-red-700 font-medium">Suspended</span> : "Active"}</td>
                  <td className="px-4 py-2.5">
                    <span className="flex flex-wrap gap-1.5">
                      <a href={`/site/${r.slug}`} className={btnSmOutline}>Open site</a>
                      <a href={`https://${r.slug}.ontable.duckdns.org/owner`} className={btnSmOutline}>Owner view</a>
                      <button onClick={() => act({ action: "setListed", id: r.id, listed: !r.listed })} className={btnSmOutline}>{r.listed ? "Unlist" : "List"}</button>
                      <button onClick={() => act({ action: "setSuspended", id: r.id, suspended: r.status !== "suspended" })} className={btnSmOutline}>{r.status === "suspended" ? "Unsuspend" : "Suspend"}</button>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className={`${cardCls} p-5 mt-4 text-sm`}>
          <h3 className="font-display text-base mb-3">New restaurant</h3>
          <div className="grid sm:grid-cols-3 gap-2">
            <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Restaurant name" aria-label="Restaurant name" className={inputCls} />
            <input value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} placeholder="Slug e.g. joes-diner" aria-label="Slug" className={inputCls} />
            <input value={form.ownerEmail} onChange={(e) => setForm({ ...form, ownerEmail: e.target.value })} placeholder="Owner email" aria-label="Owner email" type="email" className={inputCls} />
          </div>
          <button onClick={create} className={`${btnDark} mt-3`}>Create restaurant</button>
          {error && <p className="text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg px-3 py-2 mt-3">{error}</p>}
          {created && (
            <div className="text-sm bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl px-3.5 py-3 mt-3">
              Created <span className="font-medium">{created.slug}</span>. Owner login (shown once — hand it over now):<br />
              Email: <span className="font-mono">{created.ownerEmail}</span> · Password: <span className="font-mono">{created.ownerPassword}</span> · Owner PIN: <span className="font-mono">{created.ownerPin}</span>
            </div>
          )}
        </div>

        <h2 className="font-display text-lg mt-8 mb-3">Featured promotions</h2>
        <div className={`${cardCls} overflow-x-auto`}>
          <table className="w-full text-sm min-w-[640px]">
            <thead><tr className="text-left text-stone-500 border-b border-stone-100">
              <th className="px-4 py-2.5 font-medium">Restaurant</th><th className="px-4 py-2.5 font-medium">Plan</th>
              <th className="px-4 py-2.5 font-medium">Window</th><th className="px-4 py-2.5 font-medium">Status</th><th className="px-4 py-2.5 font-medium">Actions</th>
            </tr></thead>
            <tbody>
              {data.promotions.map((p) => (
                <tr key={p.id} className="border-b border-stone-50 last:border-0">
                  <td className="px-4 py-2.5 font-medium">{p.restaurantName}</td>
                  <td className="px-4 py-2.5">{p.planDays} days · {money(p.amountCents)}</td>
                  <td className="px-4 py-2.5 text-stone-500">{fmtDay(p.startsAt)} → {fmtDay(p.endsAt)}</td>
                  <td className="px-4 py-2.5 capitalize">{p.status}</td>
                  <td className="px-4 py-2.5">{p.status === "active" && <button onClick={() => act({ action: "endPromotion", id: p.id })} className={btnSmOutline}>End early</button>}</td>
                </tr>
              ))}
              {data.promotions.length === 0 && <tr><td className="px-4 py-3 text-stone-500" colSpan={5}>No Featured promotions yet.</td></tr>}
            </tbody>
          </table>
        </div>
        <h2 className="font-display text-lg mt-8 mb-1">AI usage</h2>
        <p className="text-[13px] text-stone-500 mb-3">Assistant provider chain — every attempt is logged (metadata only). Chain order is config in the AI layer; use this data to tune it.</p>
        {([["Today", data.aiUsage.today], ["Last 7 days (incl. today)", data.aiUsage.last7]] as const).map(([label, rows]) => (
          <div key={label} className="mb-4">
            <h3 className="text-sm font-semibold mb-2">{label}</h3>
            <div className={`${cardCls} overflow-x-auto`}>
              <table className="w-full text-sm min-w-[680px]">
                <thead><tr className="text-left text-stone-500 border-b border-stone-100">
                  <th className="px-4 py-2.5 font-medium">Surface</th><th className="px-4 py-2.5 font-medium">Provider</th>
                  <th className="px-4 py-2.5 font-medium">Attempts</th><th className="px-4 py-2.5 font-medium">Served</th>
                  <th className="px-4 py-2.5 font-medium">Avg total (served)</th><th className="px-4 py-2.5 font-medium">Fell back</th>
                </tr></thead>
                <tbody>
                  {rows.map((u) => (
                    <tr key={`${u.surface}-${u.provider}`} className="border-b border-stone-50 last:border-0">
                      <td className="px-4 py-2.5">{u.surface}</td>
                      <td className="px-4 py-2.5 font-medium">{u.provider} <span className="text-stone-400 font-normal">{u.model}</span></td>
                      <td className="px-4 py-2.5 tabular-nums">{u.attempts}</td>
                      <td className="px-4 py-2.5 tabular-nums">{u.served} ({u.servedPct}%)</td>
                      <td className="px-4 py-2.5 tabular-nums">{u.avgTotalMs !== null ? `${(u.avgTotalMs / 1000).toFixed(1)}s` : "—"}</td>
                      <td className="px-4 py-2.5 tabular-nums">{u.fellBackPct}%</td>
                    </tr>
                  ))}
                  {rows.length === 0 && <tr><td className="px-4 py-3 text-stone-500" colSpan={6}>No AI generations logged yet.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
        ))}

        <p className="text-xs text-stone-400 mt-6">Marketplace listing is controlled per restaurant above; the Featured rail follows active promotions. Billing and plans are parked until platform pricing is decided. Support impersonation is not part of v1 — when it lands it will be audit-logged.</p>
      </div>
    </main>
  );
}
