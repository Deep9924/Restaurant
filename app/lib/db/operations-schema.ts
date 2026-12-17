import { sqliteTable, integer, text } from "drizzle-orm/sqlite-core";

export const reservations = sqliteTable("reservations", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  restaurantId: integer("restaurant_id").notNull(),
  guestName: text("guest_name").notNull(),
  phone: text("phone"),
  email: text("email"),
  partySize: integer("party_size").notNull().default(2),
  startsAt: integer("starts_at").notNull(),
  status: text("status").notNull().default("booked"),
  tableId: integer("table_id"),
  notes: text("notes").notNull().default(""),
  createdBy: integer("created_by"),
  createdAt: integer("created_at").notNull(),
});

export const waitlistEntries = sqliteTable("waitlist_entries", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  restaurantId: integer("restaurant_id").notNull(),
  guestName: text("guest_name").notNull(),
  phone: text("phone"),
  partySize: integer("party_size").notNull().default(2),
  quotedWaitMin: integer("quoted_wait_min").notNull().default(30),
  status: text("status").notNull().default("waiting"),
  tableId: integer("table_id"),
  joinedAt: integer("joined_at").notNull(),
  seatedAt: integer("seated_at"),
  notes: text("notes").notNull().default(""),
});

export const guestNotes = sqliteTable("guest_notes", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  restaurantId: integer("restaurant_id").notNull(),
  guestId: integer("guest_id").notNull(),
  note: text("note").notNull(),
  createdBy: integer("created_by"),
  createdAt: integer("created_at").notNull(),
});

export const posIntegrations = sqliteTable("pos_integrations", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  restaurantId: integer("restaurant_id").notNull(),
  provider: text("provider").notNull(),
  status: text("status").notNull().default("configured"),
  configJson: text("config_json").notNull().default("{}"),
  lastSyncAt: integer("last_sync_at"),
  createdAt: integer("created_at").notNull(),
});

export const locationGroups = sqliteTable("location_groups", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  createdAt: integer("created_at").notNull(),
});

export const locationGroupMembers = sqliteTable("location_group_members", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  groupId: integer("group_id").notNull(),
  restaurantId: integer("restaurant_id").notNull(),
});

export const reauthSessions = sqliteTable("reauth_sessions", {
  token: text("token").primaryKey(),
  staffId: integer("staff_id").notNull(),
  createdAt: integer("created_at").notNull(),
  expiresAt: integer("expires_at").notNull(),
});
