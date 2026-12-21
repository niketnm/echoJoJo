import { pgSchema, text, timestamp, uuid, jsonb } from "drizzle-orm/pg-core";

export const playerSchema = pgSchema("identity");

export const players = playerSchema.table("players", {
  id: uuid("id").defaultRandom().primaryKey(),
  platform: text("platform").notNull(),
  externalId: text("external_id").notNull(),
  username: text("username").notNull(),
  profileData: jsonb("profile_data").notNull().default("{}"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});