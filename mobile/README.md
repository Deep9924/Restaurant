# TableTap Mobile

The mobile companion for owners, platform admins, managers, servers, kitchen staff, and POS operators.

## Product direction

The app uses the existing Next.js API as its source of truth. Mobile screens do not duplicate pricing, permissions, table state, order state, or tenant rules. The API base URL is configured with `EXPO_PUBLIC_API_BASE_URL`.

The first shell includes role-specific modules:

- **Owner:** dashboard, floor, orders, menu, team, settings
- **Platform admin:** restaurants, activity, AI usage, settings
- **Staff:** calls, approvals, floor, payments
- **Kitchen:** active tickets, station filters, bump actions
- **POS:** menu, open checks, payment handoff

A device can be placed into **locked service mode**. In that mode, module order and visibility are frozen and the lock screen blocks navigation changes. Unlocking requires an owner or manager email/password through `/api/auth`; the server remains responsible for authorization. A later backend phase should add a signed device/workstation profile so layouts can be shared and revoked across devices.

## Run

```bash
npm install
EXPO_PUBLIC_API_BASE_URL=https://your-restaurant-host.example npm run start
```
