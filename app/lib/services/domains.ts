import { resolveTxt } from "node:dns/promises";

// Custom-domain verification (scope §20, mirroring §12's rule: verified by
// DNS TXT record before it goes live, so nobody can claim someone else's
// domain). The owner adds a TXT record containing `tabletap-verify=<token>`
// — checked on the domain itself and on the conventional
// `_tabletap-verify.<domain>` host — and points the domain at the platform
// (CNAME to the platform host, or an A record to the platform IP).

export const DOMAIN_CNAME_TARGET = process.env.PLATFORM_DOMAIN || "ontable.duckdns.org";
export const DOMAIN_A_TARGET = "129.80.138.165";

export function normaliseDomain(raw: string): string | null {
  const d = raw.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/\.$/, "");
  if (!/^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/.test(d)) return null;
  return d;
}

export async function verifyDomainToken(domain: string, token: string): Promise<boolean> {
  const want = `tabletap-verify=${token}`;
  for (const host of [`_tabletap-verify.${domain}`, domain]) {
    try {
      const records = await resolveTxt(host);
      for (const parts of records) {
        if (parts.join("").trim() === want) return true;
      }
    } catch {
      // NXDOMAIN / no TXT — try the next host, then fail closed.
    }
  }
  return false;
}
