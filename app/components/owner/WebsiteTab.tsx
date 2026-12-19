"use client";
import { useState } from "react";
import { btnDark, cardCls, inputCls } from "@/components/shared/primitives";
import { notifySuccess } from "@/components/shared/notify";
import type { OwnerState } from "@/lib/client/types";
import type { OwnerActFn } from "@/components/owner/types";

/** Owner "Website & embed" panel (scope §20): the tenant's addresses,
    copy-paste snippets for their own website, and custom-domain setup
    with DNS verification. */
export function WebsiteTab({ state, act }: { state: OwnerState; act: OwnerActFn }) {
  const w = state.website;
  const [domain, setDomain] = useState(w.customDomain ?? "");
  const [copied, setCopied] = useState("");

  const copy = async (label: string, text: string) => {
    try { await navigator.clipboard.writeText(text); setCopied(label); setTimeout(() => setCopied(""), 2000); } catch { /* clipboard unavailable */ }
  };

  const linkSnippet = `<a href="${w.siteUrl}" style="display:inline-block;background:${state.restaurant.primaryColor};color:#ffffff;padding:12px 22px;border-radius:10px;font-family:inherit;font-weight:600;text-decoration:none">Order online</a>`;
  const iframeSnippet = `<iframe src="${w.embedUrl}" title="Order from ${state.restaurant.name}" style="width:100%;max-width:480px;height:720px;border:1px solid #e7e5e4;border-radius:16px" loading="lazy"></iframe>`;

  const snippet = (label: string, text: string) => (
    <div>
      <div className="flex items-center gap-2 mb-1.5">
        <span className="font-medium">{label}</span>
        <button onClick={() => copy(label, text)} className="ml-auto text-xs underline underline-offset-2 text-stone-500">
          {copied === label ? "Copied" : "Copy"}
        </button>
      </div>
      <pre className="bg-stone-900 text-stone-100 text-xs rounded-xl p-3 overflow-x-auto whitespace-pre-wrap break-all">{text}</pre>
    </div>
  );

  return (
    <div className="grid gap-4 xl:grid-cols-2 items-start text-sm">
      <section className={`${cardCls} p-5`}>
        <h2 className="font-display text-base mb-3">Your ordering addresses</h2>
        <div className="grid gap-2">
          <p>Subdomain: <a className="underline underline-offset-2 font-medium" href={w.subdomainUrl} target="_blank" rel="noreferrer">{w.subdomainUrl.replace("https://", "")}</a></p>
          <p>On TableTap: <a className="underline underline-offset-2 font-medium" href={w.sitePath} target="_blank" rel="noreferrer">{w.sitePath}</a></p>
          {w.domainVerified && w.customDomain
            ? <p>Your domain: <a className="underline underline-offset-2 font-medium" href={`https://${w.customDomain}`} target="_blank" rel="noreferrer">{w.customDomain}</a> <span className="text-emerald-700 font-medium">· verified, live</span></p>
            : <p className="text-stone-500">No custom domain connected yet — set one up below.</p>}
          <p className="text-xs text-stone-400">Every address serves the same menu, cart and checkout, in your colours. Table QR codes keep working exactly as before.</p>
        </div>
      </section>

      <section className={`${cardCls} p-5`}>
        <h2 className="font-display text-base mb-3">Put ordering on your own website</h2>
        <div className="grid gap-4">
          {snippet("Order button (link)", linkSnippet)}
          {snippet("Embedded ordering (iframe)", iframeSnippet)}
          <p className="text-xs text-stone-400">The embed is just your menu and checkout — no TableTap header — sized for a sidebar or an ordering page. It works on any site that allows iframes.</p>
          <div>
            <span className="font-medium block mb-1.5">Preview the embed</span>
            <iframe src={w.embedUrl} title="Embed preview" className="w-full max-w-[480px] h-[420px] border border-stone-200 rounded-2xl bg-white" loading="lazy" />
          </div>
        </div>
      </section>

      <section className={`${cardCls} p-5`}>
        <h2 className="font-display text-base mb-3">Your own domain</h2>
        <p className="mb-3">Point a domain you own (for example <span className="font-medium">order.yourrestaurant.ca</span>) at TableTap and it serves your ordering site, your branding, nothing else.</p>
        <div className="flex flex-wrap gap-2">
          <input value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="order.yourrestaurant.ca" className={`${inputCls} flex-1 min-w-56`} aria-label="Your domain" />
          <button onClick={async () => { await act({ action: "setDomain", domain }); }} className={`${btnDark} min-h-11 px-4`}>Save domain</button>
          {w.customDomain && !w.domainVerified && (
            <button onClick={async () => { const d = await act({ action: "verifyDomain" }); if ((d as { verified?: boolean })?.verified) notifySuccess("Domain verified — it's live.", "domain-verified"); }} className="min-h-11 px-4 rounded-xl border border-stone-300 font-medium transition duration-150 hover:border-stone-400 active:bg-stone-100">Check verification</button>
          )}
          {w.customDomain && (
            <button onClick={async () => { await act({ action: "removeDomain" }); setDomain(""); }} className="min-h-11 px-4 rounded-xl border border-stone-300 font-medium text-red-700 transition duration-150 hover:border-red-300 active:bg-red-50">Remove</button>
          )}
        </div>
        {w.customDomain && (
          <div className="mt-4 grid gap-2 bg-[#f3efe9] rounded-xl p-4">
            <p className="font-medium">{w.domainVerified ? "Verified — these records are in place:" : "Add these records at your DNS provider, then check verification:"}</p>
            <p><span className="font-medium">1. Prove it&rsquo;s yours</span> — TXT record on <span className="font-mono text-[13px]">{w.dns.txtHost}</span><br />Value: <span className="font-mono text-[13px]">{w.dns.txtValue}</span></p>
            <p><span className="font-medium">2. Point it here</span> — CNAME <span className="font-mono text-[13px]">{w.customDomain}</span> → <span className="font-mono text-[13px]">{w.dns.cname}</span><br />
              <span className="text-stone-500">Using a root domain with no CNAME support? An A record to <span className="font-mono text-[13px]">{w.dns.aRecord}</span> works too.</span></p>
            <p className="text-xs text-stone-400">DNS changes can take a few minutes to a few hours. Nothing changes for your guests until the domain verifies.</p>
          </div>
        )}
      </section>
    </div>
  );
}
