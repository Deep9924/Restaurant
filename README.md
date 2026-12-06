# Restaurant QR Ordering

SaaS QR table ordering for restaurants and cafes: guests scan a printed table QR to view the menu, order, and pay from their phone; staff approve every order; a kitchen display shows orders by station with timers; owners manage the menu, floor layout, branding, and retention from one dashboard.

- Guest ordering only works while staff have opened that table's session, and nothing reaches the kitchen without staff approval — a photographed QR can never cook food or charge a table.
- Static printed QR stands (no screens, no rotating codes), white-label branding, custom domain / website embed on paid tiers, and a free menu-only starter tier.
- Retention built in: opt-in next-visit rewards, points, review prompts, and referral codes with CASL-compliant consent.

Full product scope, data model, edge cases, and security model: [docs/v1-scope.md](docs/v1-scope.md)

Status: v1 in build (working prototype first, then production build on Next.js + TypeScript, Drizzle + MySQL, Stripe).
