import { check, integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { sql } from "drizzle-orm";
import { z } from "zod/v4";

export const customBouquetStemsTable = pgTable("custom_bouquet_stems", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  variety: text("variety").notNull(),
  category: text("category").notNull(),
  unitPriceDzd: integer("unit_price_dzd").notNull(),
  color: text("color").notNull(),
  stockOnHand: integer("stock_on_hand").notNull().default(0),
  reservedStock: integer("reserved_stock").notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (table) => [
  check("custom_bouquet_stems_price_nonnegative", sql`${table.unitPriceDzd} >= 0`),
  check("custom_bouquet_stems_stock_nonnegative", sql`${table.stockOnHand} >= 0`),
  check("custom_bouquet_stems_reserved_nonnegative", sql`${table.reservedStock} >= 0`),
  check("custom_bouquet_stems_reserved_not_over_stock", sql`${table.reservedStock} <= ${table.stockOnHand}`),
]);

export const insertCustomBouquetStemSchema = createInsertSchema(customBouquetStemsTable);
export type InsertCustomBouquetStem = z.infer<typeof insertCustomBouquetStemSchema>;
export type CustomBouquetStem = typeof customBouquetStemsTable.$inferSelect;
