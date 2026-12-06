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

## Demo logins (Ember & Oak, Regina)
Rotated 2026-12-06 when the app went public on DuckDNS — the original seeded
values (owner password `ember2026`, PINs 1001/2002/3003/4004, guest token
`eo7-t5-hd54`) are dead and must never be restored.
- Owner: owner@emberandoak.ca / EmberOak-Maple-7429! — or owner PIN 7319
- Manager PIN 4826 · Server PIN 9154 · Kitchen PIN 6083
- Guest demo table: /t/t5-xJzdy7441OZt39iVQ7jx4Q (Table 5). Open its session on the Staff screen first.

⚠️ Demo credentials for a demo deployment. `lib/seed.ts` seeds these same
rotated values and generates fresh high-entropy QR tokens on every seed.
Before any real restaurant use, create real staff accounts and disable
seeding — do not treat the demo logins as production defaults.
