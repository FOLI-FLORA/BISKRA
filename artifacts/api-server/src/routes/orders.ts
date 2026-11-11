import { randomUUID } from "crypto";
import { and, desc, eq, inArray } from "drizzle-orm";
import { Router, type IRouter } from "express";
import {
  GetOrderParams,
  GetOrderResponse,
  ListOrdersQueryParams,
  ListOrdersResponse,
  PlaceOrderBody,
  PlaceOrderResponse,
  UpdateOrderStatusBody,
  UpdateOrderStatusParams,
  UpdateOrderStatusResponse,
} from "@workspace/api-zod";
import { db, orderItemsTable, ordersTable, productsTable, stockMovementsTable, storeSettingsTable } from "@workspace/db";
import { requireAdmin } from "../middlewares/requireAdmin";
import { serializeOrder } from "../lib/order-utils";

const router: IRouter = Router();
const adminRouter: IRouter = Router();
adminRouter.use("/admin", requireAdmin);

const finalStatuses = new Set(["rejected", "cancelled", "delivered"]);
const acceptedStatuses = new Set(["confirmed", "preparing", "ready"]);

function startOfAlgiersDay(now = new Date()): Date {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: "Africa/Algiers",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const value = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  return new Date(Date.UTC(value("year"), value("month") - 1, value("day")) - 60 * 60 * 1000);
}

router.post("/orders", async (req, res): Promise<void> => {
  const parsed = PlaceOrderBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const quantities = new Map<number, number>();
  for (const item of parsed.data.items) {
    const total = (quantities.get(item.productId) ?? 0) + item.quantity;
    if (total > 50) {
      res.status(400).json({ error: "An order can contain no more than 50 units of one product." });
      return;
    }
    quantities.set(item.productId, total);
  }

  try {
    const created = await db.transaction(async (tx) => {
      const inventory = new Map<number, typeof productsTable.$inferSelect>();
      const orderedIds = [...quantities.keys()].sort((a, b) => a - b);
      for (const productId of orderedIds) {
        const [product] = await tx.select().from(productsTable)
          .where(eq(productsTable.id, productId)).for("update").limit(1);
        if (!product || !product.isActive) throw new Error("PRODUCT_UNAVAILABLE");
        const requested = quantities.get(productId) ?? 0;
        if (product.stockOnHand - product.reservedStock < requested) throw new Error("INSUFFICIENT_STOCK");
        inventory.set(productId, product);
      }

      const [settings] = await tx.select().from(storeSettingsTable).limit(1);
      const items = orderedIds.map((productId) => {
        const product = inventory.get(productId)!;
        return {
          productId,
          productName: product.name,
          unitPriceDzd: product.priceDzd,
          quantity: quantities.get(productId)!,
        };
      });
      const totalDzd = items.reduce((sum, item) => sum + item.unitPriceDzd * item.quantity, settings?.deliveryFeeDzd ?? 0);
      const [order] = await tx.insert(ordersTable).values({
        orderNumber: `FF-${new Date().getFullYear()}-${randomUUID().slice(0, 8).toUpperCase()}`,
        status: "pending",
        customerName: parsed.data.customerName.trim(),
        customerEmail: parsed.data.customerEmail?.trim().toLowerCase() ?? "",
        customerPhone: parsed.data.customerPhone.trim(),
        deliveryAddress: parsed.data.deliveryAddress.trim(),
        customerMessage: parsed.data.customerMessage?.trim() ?? "",
        totalDzd,
      }).returning();

      await tx.insert(orderItemsTable).values(items.map((item) => ({ ...item, orderId: order.id })));
      for (const item of items) {
        const product = inventory.get(item.productId)!;
        await tx.update(productsTable)
          .set({ reservedStock: product.reservedStock + item.quantity })
          .where(eq(productsTable.id, item.productId));
        await tx.insert(stockMovementsTable).values({
          productId: item.productId,
          orderId: order.id,
          movementType: "reserved",
          quantity: -item.quantity,
          note: `Reserved for ${order.orderNumber}`,
        });
      }
      return { order, items };
    });

    res.status(201).json(PlaceOrderResponse.parse({
      ...created.order,
      items: created.items,
    }));
  } catch (error) {
    if (error instanceof Error && error.message === "INSUFFICIENT_STOCK") {
      res.status(409).json({ error: "One or more products no longer have enough stock. Refresh the bag and try again." });
      return;
    }
    if (error instanceof Error && error.message === "PRODUCT_UNAVAILABLE") {
      res.status(409).json({ error: "One or more products are no longer available." });
      return;
    }
    req.log.error({ err: error }, "Could not place customer order");
    res.status(500).json({ error: "Could not place the order. Please try again." });
  }
});

adminRouter.get("/admin/orders", async (req, res): Promise<void> => {
  const params = ListOrdersQueryParams.safeParse(req.query);
  if (!params.success) {
    res.status(400).json({ error: "Invalid order filter." });
    return;
  }
  const rows = params.data.status
    ? await db.select().from(ordersTable).where(eq(ordersTable.status, params.data.status)).orderBy(desc(ordersTable.createdAt)).limit(100)
    : await db.select().from(ordersTable).orderBy(desc(ordersTable.createdAt)).limit(100);
  const orders = await Promise.all(rows.map(serializeOrder));
  res.json(ListOrdersResponse.parse(orders));
});

adminRouter.get("/admin/orders/:id", async (req, res): Promise<void> => {
  const params = GetOrderParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: "Invalid order." });
    return;
  }
  const [order] = await db.select().from(ordersTable)
    .where(eq(ordersTable.id, params.data.id)).limit(1);
  if (!order) {
    res.status(404).json({ error: "Order not found." });
    return;
  }
  res.json(GetOrderResponse.parse(await serializeOrder(order)));
});

adminRouter.patch("/admin/orders/:id/status", async (req, res): Promise<void> => {
  const params = UpdateOrderStatusParams.safeParse(req.params);
  const parsed = UpdateOrderStatusBody.safeParse(req.body);
  if (!params.success || !parsed.success) {
    res.status(400).json({ error: "Invalid order status." });
    return;
  }

  try {
    const orderId = await db.transaction(async (tx) => {
      const [order] = await tx.select().from(ordersTable)
        .where(eq(ordersTable.id, params.data.id)).for("update").limit(1);
      if (!order) return null;
      const nextStatus = parsed.data.status;
      if (finalStatuses.has(order.status) || order.status === nextStatus) throw new Error("INVALID_TRANSITION");

      const allowed: Record<string, string[]> = {
        pending: ["confirmed", "rejected", "cancelled"],
        confirmed: ["preparing", "cancelled"],
        preparing: ["ready", "cancelled"],
        ready: ["delivered", "cancelled"],
      };
      if (!allowed[order.status]?.includes(nextStatus)) throw new Error("INVALID_TRANSITION");

      const items = await tx.select().from(orderItemsTable)
        .where(eq(orderItemsTable.orderId, order.id));
      const mustLockInventory = order.status === "pending" || nextStatus === "cancelled";
      const products = new Map<number, typeof productsTable.$inferSelect>();
      if (mustLockInventory) {
        const productIds = [...new Set(items.flatMap((item) => item.productId === null ? [] : [item.productId]))].sort((a, b) => a - b);
        for (const productId of productIds) {
          const [product] = await tx.select().from(productsTable)
            .where(eq(productsTable.id, productId)).for("update").limit(1);
          if (product) products.set(productId, product);
        }
      }

      for (const item of items) {
        if (item.productId === null) continue;
        const product = products.get(item.productId);
        if (!product) continue;

        if (order.status === "pending" && nextStatus === "confirmed") {
          if (product.reservedStock < item.quantity || product.stockOnHand < item.quantity) {
            throw new Error("INVENTORY_MISMATCH");
          }
          await tx.update(productsTable).set({
            reservedStock: product.reservedStock - item.quantity,
            stockOnHand: product.stockOnHand - item.quantity,
          }).where(eq(productsTable.id, product.id));
          await tx.insert(stockMovementsTable).values({
            productId: product.id, orderId: order.id, movementType: "sold",
            quantity: -item.quantity, note: `Confirmed ${order.orderNumber}`,
          });
          product.reservedStock -= item.quantity;
          product.stockOnHand -= item.quantity;
        } else if (order.status === "pending" && (nextStatus === "rejected" || nextStatus === "cancelled")) {
          if (product.reservedStock < item.quantity) throw new Error("INVENTORY_MISMATCH");
          await tx.update(productsTable).set({ reservedStock: product.reservedStock - item.quantity })
            .where(eq(productsTable.id, product.id));
          await tx.insert(stockMovementsTable).values({
            productId: product.id, orderId: order.id, movementType: "released",
            quantity: item.quantity, note: `${nextStatus} ${order.orderNumber}`,
          });
          product.reservedStock -= item.quantity;
        } else if (acceptedStatuses.has(order.status) && nextStatus === "cancelled") {
          await tx.update(productsTable).set({ stockOnHand: product.stockOnHand + item.quantity })
            .where(eq(productsTable.id, product.id));
          await tx.insert(stockMovementsTable).values({
            productId: product.id, orderId: order.id, movementType: "released",
            quantity: item.quantity, note: `Cancelled ${order.orderNumber}`,
          });
          product.stockOnHand += item.quantity;
        }
      }

      await tx.update(ordersTable).set({ status: nextStatus }).where(eq(ordersTable.id, order.id));
      return order.id;
    });

    if (!orderId) {
      res.status(404).json({ error: "Order not found." });
      return;
    }
    const [order] = await db.select().from(ordersTable).where(eq(ordersTable.id, orderId)).limit(1);
    res.json(UpdateOrderStatusResponse.parse(await serializeOrder(order!)));
  } catch (error) {
    if (error instanceof Error && error.message === "INVALID_TRANSITION") {
      res.status(400).json({ error: "This order cannot move to that status." });
      return;
    }
    if (error instanceof Error && error.message === "INVENTORY_MISMATCH") {
      req.log.error({ orderId: params.data.id }, "Order reservation does not match inventory");
      res.status(409).json({ error: "Inventory changed unexpectedly; review stock before updating this order." });
      return;
    }
    req.log.error({ err: error }, "Could not update order status");
    res.status(500).json({ error: "Could not update the order." });
  }
});

router.use(adminRouter);
export default router;
