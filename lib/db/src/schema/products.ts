import { boolean, check, integer, pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { sql } from "drizzle-orm";
import { z } from "zod/v4";
import { categoriesTable } from "./categories";

export const productsTable = pgTable("products", {
  id: serial("id").primaryKey(),
  categoryId: integer("category_id").notNull().references(() => categoriesTable.id),
  slug: text("slug").notNull().unique(),
  sku: text("sku").unique(),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  priceDzd: integer("price_dzd").notNull(),
  stockOnHand: integer("stock_on_hand").notNull().default(0),
  reservedStock: integer("reserved_stock").notNull().default(0),
  images: text("images").array().notNull().default([]),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (table) => [
  check(
    "products_stock_consistent",
    sql`${table.stockOnHand} >= 0 AND ${table.reservedStock} >= 0 AND ${table.reservedStock} <= ${table.stockOnHand}`,
  ),
  check("products_price_nonnegative", sql`${table.priceDzd} >= 0`),
]);

export const insertProductSchema = createInsertSchema(productsTable).omit({
  id: true,
  reservedStock: true,
  createdAt: true,
  updatedAt: true,
});
export type InsertProduct = z.infer<typeof insertProductSchema>;
export type Product = typeof productsTable.$inferSelect;
