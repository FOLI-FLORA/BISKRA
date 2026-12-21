import { check, integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { sql } from "drizzle-orm";
import { z } from "zod/v4";

export const storeSettingsTable = pgTable("store_settings", {
  id: integer("id").primaryKey().default(1),
  storeName: text("store_name").notNull().default("Foli FLORA"),
  contactEmail: text("contact_email").notNull().default(""),
  contactPhone: text("contact_phone").notNull().default(""),
  currency: text("currency").notNull().default("DZD"),
  deliveryFeeDzd: integer("delivery_fee_dzd").notNull().default(0),
  lowStockThreshold: integer("low_stock_threshold").notNull().default(5),
  featuredProductIds: integer("featured_product_ids").array(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (table) => [
  check(
    "store_settings_nonnegative",
    sql`${table.deliveryFeeDzd} >= 0 AND ${table.lowStockThreshold} >= 0`,
  ),
]);

export const insertStoreSettingsSchema = createInsertSchema(storeSettingsTable).omit({
  id: true,
  updatedAt: true,
});
export type InsertStoreSettings = z.infer<typeof insertStoreSettingsSchema>;
export type StoreSettings = typeof storeSettingsTable.$inferSelect;
