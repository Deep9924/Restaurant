# TableTap — real app (phase 1)

Next.js + TypeScript (App Router), Drizzle ORM over SQLite (`node:sqlite`, no native builds), Tailwind. Money in cents everywhere. Payments sit behind `lib/payments.ts` as a clearly-labelled simulation — real Stripe Connect drops in behind that interface later. Courier quotes are simulated in `lib/core.ts`.

## Run locally
```
npm install
npm run build && npm run start   # seeds itself on first request
npm run dev                      # dev server instead of the production build
npm run seed                     # seed explicitly (normally automatic)
npm run typecheck                # tsc --noEmit
```
Environment variables are documented in `.env.example` — notably
`TABLETAP_DATA_DIR` and `NEXT_PUBLIC_BASE_URL` (required for QR printing).

## Deploy (ampere-a1, Tailscale only)
Build locally, ship the standalone output:
```
npm run build
rsync -az -e "ssh -F ~/.ssh/config" .next/standalone/ ampere-a1:/home/ubuntu/tabletap/
rsync -az -e "ssh -F ~/.ssh/config" .next/static ampere-a1:/home/ubuntu/tabletap/.next/
```
Runs as systemd unit `tabletap` (PORT=3200, HOSTNAME=127.0.0.1 behind nginx,
data in `~/tabletap/data`). Public: https://ontable.duckdns.org ·
Tailscale: http://100.98.140.23:3200 (via nginx).

## Platform (scope §20)
One deployment, many restaurants. The tenant is resolved from the Host:
`<slug>.ontable.duckdns.org`, or the tenant's verified custom domain;
the platform host itself serves the marketplace at `/` and `/admin`
(platform PIN in `PLATFORM_ADMIN_PIN`). A tenant's ordering site also
lives at `/site/<slug>` and its embed widget at `/embed/<slug>` on the
platform host. Note: DuckDNS on this account cannot create wildcard
subdomains, so `<slug>.ontable.duckdns.org` does not resolve in public
DNS yet — tenant hosts are proven with Host-header requests against the
live server; `/site/<slug>` is the always-on public path.

## Demo logins

Demo logins are kept privately by the owner — not stored in this repo.
