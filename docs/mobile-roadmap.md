# Mobile migration roadmap

TableTap already has the right server boundary for a companion app. The existing API routes expose owner, staff, admin, guest, pairing, and web-order operations. The mobile client should call those routes and keep pricing, permissions, tenant isolation, and order state on the server.

## Website audit

The deployed owner route renders a compact sign-in card correctly at phone width. After authentication, the owner shell uses a sticky header with a horizontally scrolling tab rail. That keeps every section reachable, but it makes frequent mobile navigation slower than a role-focused bottom bar or a short “More” menu.

The staff route is closer to a tablet workflow. Its mobile order is calls, approvals, floor, selected-table detail, and rewards. Its desktop layout moves the selected-table panel into a sticky right column. That priority order should remain the reference for the mobile app.

The admin route is readable on mobile login, but its restaurant and AI-usage tables depend on horizontal scrolling. The mobile app should replace those tables with summary cards, filters, and drill-down screens.

## First mobile slice

The initial `mobile/` workspace provides:

- Restaurant owner or manager sign-in through `/api/auth`.
- Platform-admin sign-in through `/api/admin`.
- Role-aware module definitions for owner, admin, manager, server, kitchen, and POS.
- A service-mode lock that freezes navigation and requires owner, manager, or platform-admin authentication to unlock layout editing.
- A shared API client that keeps backend and business rules in the existing Next.js application.

The lock is intentionally an authorization boundary, not a cosmetic toggle. The next backend phase should add a signed workstation profile with a device ID, allowed role, module order, lock state, and audit trail. Revocation should happen from the owner’s Screens area.

## Current implementation status

- **P0 workstation profiles:** pairing, native device identity, role scope, revocation, audit events, locked mobile layouts, and server-persisted per-device module ordering are implemented.
- **P0 offline operations:** safe reversible action queue with retry and conflict states is implemented; payments are intentionally excluded.
- **P0 course firing / send-and-stay:** server-side course metadata, safe migration/backfill, automatic course-one firing, idempotent course firing, KDS filtering, and bump/serve guards are implemented; mobile API consumers can invoke the action, while richer course composition UI remains open.
- **P0 staff permissions:** server role matrix now also restricts POS payments by role and blocks force-serving unfired courses; finer-grained mobile permission visibility and manager re-auth flows remain pending.
- **P1 inventory / 86 tracking:** stock counts, low-stock thresholds, alerts, mobile owner controls, idempotent stock deduction on kitchen bump, restock-order creation, and receiving workflows are implemented.
- **P1 scheduling / clock-in:** server-side shifts, tenant-safe manager shift creation, audited idempotent clock-in/out, staff upcoming shifts, and React Native Time and Team views are implemented.

## Product improvements worth adding

| Priority | Improvement | Why it matters | Product slice |
| --- | --- | --- | --- |
| P0 | Persistent device/workstation profiles | Service devices should reopen in the right role and stay focused | Pair device, assign role, lock, revoke, audit |
| P0 | Offline queue with conflict states | Restaurants cannot stop service when Wi-Fi drops | Queue safe actions, show sync state, prevent duplicate payments |
| P0 | Course firing and “send & stay” | Servers need to fire drinks, appetizers, and mains separately | Order batches, ticket IDs, kitchen status |
| P0 | Better staff permissions | Each role should see only its work and money actions | Per-module access plus manager re-auth for sensitive actions |
| P1 | Waitlist and reservations | Floor software benefits from seating and wait-time context | Waitlist, reservations, SMS updates, table assignment |
| P1 | Inventory and 86 tracking | Menu availability should reflect actual stock | Counts, low-stock alerts, item 86 workflow |
| P1 | Scheduling and clock-in | Staff operations need labor context | Shifts, clock in/out, schedule exceptions |
| P1 | Mobile reporting | Owners need sales and service visibility away from a desktop | Sales, tips, order times, table turns, exports |
| P2 | Loyalty, guest history, and gift cards | These increase repeat visits and give staff context | Guest profiles, rewards, campaigns |
| P2 | Multi-location controls | Platform admins and growing restaurant groups need rollups | Location switcher, consolidated reports, shared catalog |

Toast’s official casual-dining material highlights handheld ordering, kitchen display systems, course firing, waitlist and reservation management, QR ordering, offline operation, reporting, and staff scheduling. Lightspeed’s official feature page highlights adjustable floor plans, staff-specific permissions, offline mode, mobile reporting, inventory, timed promotions, and multi-location controls. Square’s official Send & Stay documentation shows the value of sending partial tickets while keeping an order open for later courses.

Sources:

- [Toast casual dining POS](https://pos.toasttab.com/restaurant-pos/casual-dining)
- [Lightspeed Restaurant features](https://www.lightspeedhq.com/pos/restaurant/features/)
- [Square Send & Stay](https://squareup.com/help/us/en/article/8612-set-up-send-stay-for-your-restaurant)

## Migration order

1. Finish the mobile shell and workstation profile contract.
2. Migrate owner dashboard, floor plan, tables, and approvals.
3. Add staff and kitchen actions with offline-safe queues.
4. Add admin restaurant management and reporting.
5. Add POS and payment workflows only after device permissions and payment idempotency are complete.

## Completion pass — December 2026

The remaining operational workstreams now have implemented server/API and mobile support:

1. **Course composition and Send & Stay UI:** mobile kitchen tickets expose explicit course-fire controls, while the server preserves partial-ticket state, idempotent firing, and unfired-course guards.
2. **Manager re-authentication:** `/api/reauth` issues a ten-minute, staff-bound re-auth token after password verification for sensitive workflows.
3. **Schedule editor:** manager/owner operations support shift creation with overlap validation, editing, cancellation, and mobile Team controls.
4. **Advanced reporting:** operations reporting includes revenue, tips, completed orders, average order value, labor hours, reservation status, and CSV export.
5. **Reservations and waitlist:** tenant-safe reservation creation/update/cancellation and waitlist add/seat operations are available at `/api/operations` and in the mobile Guests workspace.
6. **Loyalty and guest CRM:** consent-aware guest profiles, tenant-safe guest notes, points visibility, and CRM mobile surfaces use the existing retention tables plus guest notes.
7. **Multi-location controls:** location groups and location membership tables/actions provide the platform foundation for rollups without weakening restaurant tenant isolation.
8. **External POS integrations:** server-side Square, Clover, and Toast adapter contracts are implemented; Square/Clover status, persisted single-use OAuth state and callback token exchange, encrypted server-side credential storage, provider endpoint mappings, signed webhook intake with database deduplication, and a protected retrying sync worker are available. Toast remains partner-gated rather than pretending credentials are available.
9. **Offline hub/conflict UI:** the existing safe-action queue remains the only offline write path for reversible actions, with queued/conflict counts shown in the locked workspace; payments and irreversible external sync remain online-only.
10. **Production hardening:** health endpoint, SQLite backup/restore commands, synchronized primary/legacy DDL, typechecks, production build, Expo config validation, and the GitHub standalone APK workflow are in place.

The remaining acceptance items are provider activation and device certification rather than missing local code. A physical Android device is still needed for final APK touch/printing/peripheral acceptance. Square and Clover still require developer-app credentials, merchant OAuth authorization, webhook registration, sandbox verification, production merchant testing, and reconciliation sign-off. Toast requires Toast partner approval, partner-issued API credentials, accessible-restaurant authorization, webhook registration, and Toast production certification. No live provider credentials were available in this repository, so live API calls and certification cannot be honestly completed here.
