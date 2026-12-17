import type { MobileRole } from "../api/client";

export type ModuleId = "overview" | "floor" | "orders" | "calls" | "kitchen" | "pos" | "menu" | "team" | "reports" | "settings" | "time" | "reservations" | "guests";

export interface WorkspaceModule { id: ModuleId; label: string; shortLabel: string; roles: MobileRole[]; icon: string }

export const modules: WorkspaceModule[] = [
  { id: "overview", label: "Overview", shortLabel: "Home", roles: ["owner", "manager", "admin"], icon: "▦" },
  { id: "floor", label: "Floor plan", shortLabel: "Floor", roles: ["owner", "manager", "server", "pos"], icon: "⌘" },
  { id: "orders", label: "Orders & approvals", shortLabel: "Orders", roles: ["owner", "manager", "server", "pos"], icon: "≡" },
  { id: "calls", label: "Waiter calls", shortLabel: "Calls", roles: ["owner", "manager", "server"], icon: "◉" },
  { id: "kitchen", label: "Kitchen tickets", shortLabel: "Kitchen", roles: ["kitchen", "owner", "manager"], icon: "◇" },
  { id: "pos", label: "POS", shortLabel: "POS", roles: ["pos", "owner", "manager"], icon: "$" },
  { id: "menu", label: "Menu", shortLabel: "Menu", roles: ["owner", "manager", "admin"], icon: "☷" },
  { id: "team", label: "Team", shortLabel: "Team", roles: ["owner", "manager", "admin"], icon: "♙" },
  { id: "time", label: "Time clock", shortLabel: "Time", roles: ["owner", "manager", "server", "kitchen", "pos"], icon: "◷" },
  { id: "reservations", label: "Reservations & waitlist", shortLabel: "Guests", roles: ["owner", "manager", "server"], icon: "◌" },
  { id: "guests", label: "Guest CRM & loyalty", shortLabel: "CRM", roles: ["owner", "manager", "server"], icon: "♙" },
  { id: "reports", label: "Reports", shortLabel: "Reports", roles: ["owner", "manager", "admin"], icon: "↗" },
  { id: "settings", label: "Settings", shortLabel: "More", roles: ["owner", "manager", "admin"], icon: "⚙" },
];

export const modulesForRole = (role: MobileRole) => modules.filter((module) => module.roles.includes(role));
