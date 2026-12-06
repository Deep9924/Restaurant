// Shared API payload types for the client screens. These describe the JSON
// shapes the API routes return; the server remains the source of truth.

export interface ModifierOption { id: number; name: string; priceDeltaCents: number }
export interface ModifierGroup { id: number; name: string; required: number; minPicks?: number; maxPicks: number; options: ModifierOption[] }
export interface MenuItem {
  id: number; name: string; description: string; priceCents: number; photoUrl: string;
  allergens: string[]; tags: string[]; spiceLevel: number; is86ed: number;
  isAlcohol?: number; categoryId?: number; stationId?: number;
  modifierGroups: ModifierGroup[];
}
export interface MenuCategory { id: number; name: string; items: MenuItem[] }

/* ---- Guest ---- */
export interface GuestCartLine {
  key: string; itemId: number; name: string; unitCents: number; qty: number;
  modifierIds: number[]; modifierNames: string[]; instructions: string; allergenNote: string;
}
export interface GuestState {
  restaurant: { name: string; tagline: string; address: string; primaryColor: string; accentColor: string; coverUrl: string; reviewUrl: string; tipPresets: number[]; orderReviewMode?: string };
  tableLabel: string; menu: MenuCategory[]; splitAllowed: boolean;
  session: { id: number; status: string; openedAt: number } | null;
  myOrders?: { id: number; status: string; createdAt: number; totalCents: number }[];
  tableOrders?: { id: number; guestName: string; status: string; createdAt: number; items: { id: number; menuItemId: number | null; nameSnapshot: string; qty: number; priceSnapshotCents: number; status: string; modifiers: { name: string }[] }[] }[];
  bill?: { subtotalCents: number; taxCents: number; totalCents: number; paidCents: number; dueCents: number; perGuest: Record<string, { subtotalCents: number; taxCents: number }>; shares: { id: number; label: string; amountCents: number; status: string }[] };
  openCalls?: number;
}

/* ---- Staff / Kitchen / POS (one /api/staff payload) ---- */
export interface FloorEntry {
  primaryTableId: number; label: string; section: string; status: string;
  members: { id: number; label: string; seats: number; section?: string; needsClearing: number }[];
  sessionId: number | null; sessionStatus: string | null; pendingCount: number; openCallCount: number;
  dueCents: number; needsClearing: boolean; openedAt: number | null;
  shares: { id: number; label: string; amountCents: number; status: string }[];
}
export interface CourierInfo { label: string | null; status: string | null; trackingToken: string | null; etaMin: number | null }
export interface PendingOrder {
  id: number; guestName: string; deviceId: string | null; tableLabel: string; kind: string; sessionId: number | null;
  subtotalCents: number; taxCents: number; flags: string[]; createdAt: number; courier?: CourierInfo | null;
  items: { id: number; nameSnapshot: string; qty: number; instructions: string; allergenNote: string; modifiers: { name: string }[] }[];
}
export interface KdsItem { id: number; nameSnapshot: string; qty: number; status: string; instructions: string; allergenNote: string; movedFlag: string | null; modifiers: { name: string }[] }
export interface KdsOrder { orderId: number; kind: string; tableLabel: string; guestName: string; status: string; createdAt: number; approvedAt: number | null; courier?: CourierInfo | null; items: KdsItem[] }
export interface StaffState {
  staff: { id?: number; name: string; role: string };
  restaurant: { name: string; primaryColor: string; accentColor: string };
  floor: FloorEntry[]; pendingOrders: PendingOrder[];
  calls: { id: number; tableLabel: string; reason: string; status: string; createdAt: number }[];
  kds: KdsOrder[]; stations: { id: number; name: string }[];
  pendingCash: { id: number; sessionId: number | null; amountCents: number; createdAt: number }[];
  menu: MenuCategory[];
}

/* ---- Owner ---- */
export type ConfirmSpec = { title: string; description?: string; label: string; body: Record<string, unknown> };
export type AskFn = (c: ConfirmSpec) => void;
export interface OwnerState {
  restaurant: {
    id: number; name: string; tagline: string; address: string; primaryColor: string; accentColor: string;
    coverUrl: string; reviewUrl: string; gstBps: number; pstBps: number; liquorBps: number;
    perimeterLat: string; perimeterLng: string; perimeterRadiusM: number; tipPresets: number[]; orderReviewMode: string;
    delivery: { providers?: { drive?: { on: boolean; feeCents: number }; uber?: { on: boolean }; skip?: { on: boolean; feeCents: number } }; routingMode?: string; feeMode?: string; flatFeeCents?: number; freeOverCents?: number | null; radiusKm?: number; prepPaddingMin?: number };
    split: { allowed: boolean };
  };
  menu: MenuCategory[];
  tables: { id: number; label: string; seats: number; section: string; qrToken: string; active: number }[];
  staff: { id: number; name: string; role: string; email: string | null; active: number }[];
  screens: { id: number; name: string; role: string; code: string; status: string; lastSeenAt: number | null }[];
  stations: { id: number; name: string }[];
  report: { ordersToday: number; salesCents: number; tipsCents: number; paymentsToday: number; byKind: Record<string, number>; rewardsIssued: number; delivery?: { orders: number; courierCostCents: number; chargedCents: number; absorbedCents: number } };
  setup: Record<string, boolean>;
  audit: { id: number; actor: string; action: string; detail: string; createdAt: number }[];
}

/* ---- Website ordering ---- */
// Guests only ever see the outcome of routing (fee + ETA), never quotes
// or provider names — routing is invisible by design.
export interface WebFeeQuote { available: boolean; distanceKm: number; deliveryFeeCents?: number; etaMin?: number }
