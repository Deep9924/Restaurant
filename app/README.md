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
Runs as systemd unit `tabletap` (PORT=3200, HOSTNAME=100.98.140.23, data in `~/tabletap/data`).

## Demo logins (Ember & Oak, Regina)
- Owner: owner@emberandoak.ca / ember2026 — or owner PIN 1001
- Manager PIN 2002 · Server PIN 3003 · Kitchen PIN 4004
- Guest demo table: /t/eo7-t5-hd54 (Table 5). Open its session on the Staff screen first.

⚠️ These are seeded demo credentials for the Tailscale-only demo deployment.
They are public (they live in `lib/seed.ts` and this README): before any
real or public deployment, disable seeding and create real staff accounts —
do not treat the seeded logins as production defaults.
