import { check, date, integer, jsonb, pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { sql } from "drizzle-orm";
import { z } from "zod/v4";
import { productsTable } from "./products";

export type FlowerOrderDetails = {
  kind: "flower";
  stemId: string;
  name: string;
  variety: string;
  color: string;
  stockReviewRequired?: boolean;
  reservedAtSubmission?: boolean;
};

export type CustomBouquetOrderDetails = {
  kind?: "bouquet";
  mode: "pick" | "florist";
  size: "small" | "medium" | "large";
  wrappingColor: "black" | "white" | "red" | "pink";
  wrappingFeeDzd: number;
  stemCount: number;
  stems: Array<{
    stemId: string;
    name: string;
    variety: string;
    quantity: number;
    unitPriceDzd: number;
  }>;
  floristNote: string;
  stockReviewRequired?: boolean;
  reservedAtSubmission?: boolean;
} | FlowerOrderDetails;

export const ordersTable = pgTable("orders", {
  id: serial("id").primaryKey(),
  orderNumber: text("order_number").notNull().unique(),
  status: text("status").notNull().default("pending"),
  customerName: text("customer_name").notNull(),
  customerEmail: text("customer_email").notNull(),
  customerPhone: text("customer_phone").notNull(),
  deliveryAddress: text("delivery_address").notNull(),
  fulfillment: text("fulfillment").notNull().default("delivery"),
  scheduledDate: date("scheduled_date", { mode: "string" }),
  customerMessage: text("customer_message").notNull().default(""),
  totalDzd: integer("total_dzd").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (table) => [
  check("orders_total_nonnegative", sql`${table.totalDzd} >= 0`),
]);

export const orderItemsTable = pgTable("order_items", {
  id: serial("id").primaryKey(),
  orderId: integer("order_id").notNull().references(() => ordersTable.id, { onDelete: "cascade" }),
  productId: integer("product_id").references(() => productsTable.id, { onDelete: "set null" }),
  productName: text("product_name").notNull(),
  unitPriceDzd: integer("unit_price_dzd").notNull(),
  quantity: integer("quantity").notNull(),
  customDetails: jsonb("custom_details").$type<CustomBouquetOrderDetails | null>(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  check("order_items_quantity_positive", sql`${table.quantity} > 0`),
  check("order_items_price_nonnegative", sql`${table.unitPriceDzd} >= 0`),
]);

export const insertOrderSchema = createInsertSchema(ordersTable).omit({
  id: true,
  orderNumber: true,
  status: true,
  totalDzd: true,
  createdAt: true,
  updatedAt: true,
});
export type InsertOrder = z.infer<typeof insertOrderSchema>;
export type Order = typeof ordersTable.$inferSelect;
export type OrderItem = typeof orderItemsTable.$inferSelect;
