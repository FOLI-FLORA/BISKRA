import { randomUUID } from "crypto";
import { and, desc, eq, inArray } from "drizzle-orm";
import { Router, type IRouter } from "express";
import {
  CustomBouquetDetails,
  CustomBouquetInput,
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
import { db, orderItemsTable, ordersTable, productsTable, stockMovementsTable, storeSettingsTable, customBouquetStemsTable, type CustomBouquetOrderDetails } from "@workspace/db";
import { CUSTOM_BOUQUET_SIZES, CUSTOM_BOUQUET_STEMS, ensureCustomBouquetStemRows, FLORIST_MIX_STEMS, FLORIST_MIX_UNIT_PRICE_DZD } from "../lib/custom-bouquet";
import { requireAdmin } from "../middlewares/requireAdmin";
import { serializeOrder, serializeOrderItem } from "../lib/order-utils";

const router: IRouter = Router();
const adminRouter: IRouter = Router();
adminRouter.use("/admin", requireAdmin);

const finalStatuses = new Set(["rejected", "cancelled", "delivered"]);
const acceptedStatuses = new Set(["confirmed", "preparing", "ready"]);
const stemById = new Map<string, (typeof CUSTOM_BOUQUET_STEMS)[number]>(
  CUSTOM_BOUQUET_STEMS.map((stem) => [stem.id, stem]),
);

function stemSelections(details: CustomBouquetOrderDetails, itemQuantity: number) {
  if ("kind" in details && details.kind === "flower") {
    return [{ stemId: details.stemId, quantity: itemQuantity }];
  }
  return details.stems;
}

function normalizeCustomBouquet(input: CustomBouquetInput, selected: Map<string, number>): {
  details: CustomBouquetDetails;
  totalDzd: number;
} {
  const size = CUSTOM_BOUQUET_SIZES[input.size];
  const stemCount = [...selected.values()].reduce((sum, count) => sum + count, 0);
  if (stemCount !== input.stemCount || stemCount < size.min || stemCount > size.max) throw new Error("INVALID_CUSTOM_BOUQUET");

  const stems = [...selected.entries()].map(([stemId, quantity]) => {
    const stem = stemById.get(stemId);
    if (!stem) throw new Error("INVALID_CUSTOM_BOUQUET");
    return {
      stemId,
      name: stem.name,
      variety: stem.variety,
      quantity,
      unitPriceDzd: input.mode === "florist" ? FLORIST_MIX_UNIT_PRICE_DZD : stem.unitPriceDzd,
    };
  });
  const stemsTotal = input.mode === "florist"
    ? stemCount * FLORIST_MIX_UNIT_PRICE_DZD
    : stems.reduce((sum, stem) => sum + stem.unitPriceDzd * stem.quantity, 0);
  const details: CustomBouquetDetails = {
    mode: input.mode,
    size: input.size,
    wrappingColor: input.wrappingColor,
    wrappingFeeDzd: size.wrappingFeeDzd,
    stemCount,
    stems,
    floristNote: input.floristNote?.trim() ?? "",
  };
  return { details, totalDzd: stemsTotal + size.wrappingFeeDzd };
}

function planFloristMix(
  stemCount: number,
  inventory: Map<string, typeof customBouquetStemsTable.$inferSelect>,
  alreadyPlanned: Map<string, number>,
): Map<string, number> {
  const selected = new Map<string, number>();
  let attempts = 0;
  while ([...selected.values()].reduce((sum, count) => sum + count, 0) < stemCount && attempts < stemCount * FLORIST_MIX_STEMS.length) {
    const stemId = FLORIST_MIX_STEMS[attempts % FLORIST_MIX_STEMS.length];
    const stem = inventory.get(stemId);
    const plannedHere = selected.get(stemId) ?? 0;
    const plannedEarlier = alreadyPlanned.get(stemId) ?? 0;
    if (stem && stem.stockOnHand - stem.reservedStock - plannedEarlier - plannedHere > 0) {
      selected.set(stemId, plannedHere + 1);
    }
    attempts += 1;
  }
  let fallbackAttempt = 0;
  while ([...selected.values()].reduce((sum, count) => sum + count, 0) < stemCount) {
    const stemId = FLORIST_MIX_STEMS[(attempts + fallbackAttempt) % FLORIST_MIX_STEMS.length];
    selected.set(stemId, (selected.get(stemId) ?? 0) + 1);
    fallbackAttempt += 1;
  }
  return selected;
}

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
  const customBouquets = parsed.data.customBouquets ?? [];
  const flowerOrderLines = parsed.data.flowerItems ?? [];
  if (parsed.data.items.length === 0 && customBouquets.length === 0 && flowerOrderLines.length === 0) {
    res.status(400).json({ error: "Add at least one product, flower, or custom bouquet." });
    return;
  }
  if (customBouquets.length > 0) {
    try {
      for (const bouquet of customBouquets) {
        const size = CUSTOM_BOUQUET_SIZES[bouquet.size];
        if (bouquet.stemCount < size.min || bouquet.stemCount > size.max) throw new Error("INVALID_CUSTOM_BOUQUET");
        if (bouquet.mode === "pick") {
          const selected = new Map<string, number>();
          for (const stem of bouquet.stems) {
            if (!stemById.has(stem.stemId)) throw new Error("INVALID_CUSTOM_BOUQUET");
            selected.set(stem.stemId, (selected.get(stem.stemId) ?? 0) + stem.quantity);
          }
          if ([...selected.values()].reduce((sum, count) => sum + count, 0) !== bouquet.stemCount) {
            throw new Error("INVALID_CUSTOM_BOUQUET");
          }
        }
      }
    } catch {
      res.status(400).json({ error: "The custom bouquet selection is invalid." });
      return;
    }
  }
  const flowerQuantities = new Map<string, number>();
  for (const item of flowerOrderLines) {
    if (!stemById.has(item.stemId)) {
      res.status(400).json({ error: "The selected flower is invalid." });
      return;
    }
    const total = (flowerQuantities.get(item.stemId) ?? 0) + item.quantity;
    if (total > 50) {
      res.status(400).json({ error: "An order can contain no more than 50 of one flower." });
      return;
    }
    flowerQuantities.set(item.stemId, total);
  }
  if (customBouquets.length > 0 || flowerOrderLines.length > 0) await ensureCustomBouquetStemRows();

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

      const stemInventory = new Map<string, typeof customBouquetStemsTable.$inferSelect>();
      const manualStemIds = customBouquets.flatMap((bouquet) => bouquet.mode === "pick" ? bouquet.stems.map((stem) => stem.stemId) : []);
      const stemIds = customBouquets.some((bouquet) => bouquet.mode === "florist")
        ? CUSTOM_BOUQUET_STEMS.map((stem) => stem.id).sort()
        : [...new Set([...manualStemIds, ...flowerQuantities.keys()])].sort();
      for (const stemId of stemIds) {
        const [stem] = await tx.select().from(customBouquetStemsTable)
          .where(eq(customBouquetStemsTable.id, stemId)).for("update").limit(1);
        if (!stem) throw new Error("INVALID_CUSTOM_BOUQUET");
        stemInventory.set(stemId, stem);
      }

      const [settings] = await tx.select().from(storeSettingsTable).limit(1);
      const productItems = orderedIds.map((productId) => {
        const product = inventory.get(productId)!;
        return {
          productId,
          productName: product.name,
          unitPriceDzd: product.priceDzd,
          quantity: quantities.get(productId)!,
          customDetails: null,
        };
      });
      const customStemQuantities = new Map<string, number>();
      const customItems = customBouquets.map((bouquet) => {
        let selected = new Map<string, number>();
        if (bouquet.mode === "florist") {
          selected = planFloristMix(bouquet.stemCount, stemInventory, customStemQuantities);
        } else {
          for (const stem of bouquet.stems) selected.set(stem.stemId, (selected.get(stem.stemId) ?? 0) + stem.quantity);
        }
        for (const [stemId, count] of selected) {
          if (!stemInventory.has(stemId)) throw new Error("INVALID_CUSTOM_BOUQUET");
          customStemQuantities.set(stemId, (customStemQuantities.get(stemId) ?? 0) + count);
        }
        const normalized = normalizeCustomBouquet(bouquet, selected);
        return {
          productId: null,
          productName: `Custom bouquet — ${bouquet.size}`,
          unitPriceDzd: normalized.totalDzd,
          quantity: 1,
          customDetails: normalized.details,
        };
      });
      const standaloneFlowerItems = [...flowerQuantities].map(([stemId, quantity]) => {
        const stem = stemInventory.get(stemId);
        if (!stem) throw new Error("INVALID_CUSTOM_BOUQUET");
        customStemQuantities.set(stemId, (customStemQuantities.get(stemId) ?? 0) + quantity);
        return {
          productId: null,
          productName: `${stem.name} · ${stem.variety}`,
          unitPriceDzd: stem.unitPriceDzd,
          quantity,
          customDetails: {
            kind: "flower" as const,
            stemId,
            name: stem.name,
            variety: stem.variety,
            color: stem.color,
          },
        };
      });
      const customStockAvailable = [...customStemQuantities].every(([stemId, requested]) => {
        const stem = stemInventory.get(stemId);
        return Boolean(stem && stem.stockOnHand - stem.reservedStock >= requested);
      });
      const savedCustomItems = customItems.map((item) => ({
        ...item,
        customDetails: {
          ...item.customDetails,
          stockReviewRequired: !customStockAvailable,
          reservedAtSubmission: customStockAvailable,
        },
      }));
      const savedFlowerItems = standaloneFlowerItems.map((item) => ({
        ...item,
        customDetails: {
          ...item.customDetails,
          stockReviewRequired: !customStockAvailable,
          reservedAtSubmission: customStockAvailable,
        },
      }));
      const items = [...productItems, ...savedCustomItems, ...savedFlowerItems];
      const deliveryFee = (parsed.data.fulfillment ?? "delivery") === "pickup" ? 0 : settings?.deliveryFeeDzd ?? 0;
      const totalDzd = items.reduce((sum, item) => sum + item.unitPriceDzd * item.quantity, deliveryFee);
      const [order] = await tx.insert(ordersTable).values({
        orderNumber: `FF-${new Date().getFullYear()}-${randomUUID().slice(0, 8).toUpperCase()}`,
        status: "pending",
        customerName: parsed.data.customerName.trim(),
        customerEmail: parsed.data.customerEmail?.trim().toLowerCase() ?? "",
        customerPhone: parsed.data.customerPhone.trim(),
        deliveryAddress: parsed.data.deliveryAddress.trim(),
        fulfillment: parsed.data.fulfillment ?? "delivery",
        scheduledDate: parsed.data.scheduledDate?.toISOString().slice(0, 10) ?? null,
        customerMessage: parsed.data.customerMessage?.trim() ?? "",
        totalDzd,
      }).returning();

      await tx.insert(orderItemsTable).values(items.map((item) => ({ ...item, orderId: order.id })));
      for (const item of productItems) {
        const product = inventory.get(item.productId!)!;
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
      if (customStockAvailable) {
        for (const [stemId, requested] of customStemQuantities) {
          const stem = stemInventory.get(stemId)!;
          await tx.update(customBouquetStemsTable)
            .set({ reservedStock: stem.reservedStock + requested })
            .where(eq(customBouquetStemsTable.id, stemId));
        }
      }
      return { order, items };
    });

    res.status(201).json(PlaceOrderResponse.parse({
      ...created.order,
      items: created.items.map(serializeOrderItem),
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
    if (error instanceof Error && error.message === "INSUFFICIENT_STEM_STOCK") {
      res.status(409).json({ error: "One or more selected stems are no longer available in the requested quantity." });
      return;
    }
    if (error instanceof Error && error.message === "INVALID_CUSTOM_BOUQUET") {
      res.status(400).json({ error: "The custom bouquet selection is invalid." });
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
      const customStemQuantities = new Map<string, number>();
      for (const item of items) {
        for (const selection of item.customDetails ? stemSelections(item.customDetails, item.quantity) : []) {
          customStemQuantities.set(selection.stemId, (customStemQuantities.get(selection.stemId) ?? 0) + selection.quantity);
        }
      }
      const customStems = new Map<string, typeof customBouquetStemsTable.$inferSelect>();
      if (mustLockInventory) {
        const productIds = [...new Set(items.flatMap((item) => item.productId === null ? [] : [item.productId]))].sort((a, b) => a - b);
        for (const productId of productIds) {
          const [product] = await tx.select().from(productsTable)
            .where(eq(productsTable.id, productId)).for("update").limit(1);
          if (product) products.set(productId, product);
        }
        for (const stemId of [...customStemQuantities.keys()].sort()) {
          const [stem] = await tx.select().from(customBouquetStemsTable)
            .where(eq(customBouquetStemsTable.id, stemId)).for("update").limit(1);
          if (stem) customStems.set(stemId, stem);
        }
      }

      for (const item of items) {
        if (item.customDetails) {
          for (const selection of stemSelections(item.customDetails, item.quantity)) {
            const stem = customStems.get(selection.stemId);
            if (!stem) throw new Error("INVENTORY_MISMATCH");

            const reservedAtSubmission = item.customDetails.reservedAtSubmission !== false;
            if (order.status === "pending" && nextStatus === "confirmed") {
              if (reservedAtSubmission) {
                if (stem.reservedStock < selection.quantity || stem.stockOnHand < selection.quantity) {
                  throw new Error("INVENTORY_MISMATCH");
                }
                await tx.update(customBouquetStemsTable).set({
                  reservedStock: stem.reservedStock - selection.quantity,
                  stockOnHand: stem.stockOnHand - selection.quantity,
                }).where(eq(customBouquetStemsTable.id, stem.id));
                stem.reservedStock -= selection.quantity;
                stem.stockOnHand -= selection.quantity;
              } else {
                if (stem.stockOnHand - stem.reservedStock < selection.quantity) {
                  throw new Error("INSUFFICIENT_STEM_STOCK");
                }
                await tx.update(customBouquetStemsTable)
                  .set({ stockOnHand: stem.stockOnHand - selection.quantity })
                  .where(eq(customBouquetStemsTable.id, stem.id));
                stem.stockOnHand -= selection.quantity;
              }
              if (item.customDetails.stockReviewRequired) {
                await tx.update(orderItemsTable).set({
                  customDetails: { ...item.customDetails, stockReviewRequired: false },
                }).where(eq(orderItemsTable.id, item.id));
              }
            } else if (order.status === "pending" && (nextStatus === "rejected" || nextStatus === "cancelled")) {
              if (reservedAtSubmission) {
                if (stem.reservedStock < selection.quantity) throw new Error("INVENTORY_MISMATCH");
                await tx.update(customBouquetStemsTable)
                  .set({ reservedStock: stem.reservedStock - selection.quantity })
                  .where(eq(customBouquetStemsTable.id, stem.id));
                stem.reservedStock -= selection.quantity;
              }
            } else if (acceptedStatuses.has(order.status) && nextStatus === "cancelled") {
              await tx.update(customBouquetStemsTable)
                .set({ stockOnHand: stem.stockOnHand + selection.quantity })
                .where(eq(customBouquetStemsTable.id, stem.id));
              stem.stockOnHand += selection.quantity;
            }
          }
          continue;
        }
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
    if (error instanceof Error && error.message === "INSUFFICIENT_STEM_STOCK") {
      res.status(409).json({ error: "One or more requested flowers or custom bouquet stems are unavailable. Restock them before confirming this order." });
      return;
    }
    req.log.error({ err: error }, "Could not update order status");
    res.status(500).json({ error: "Could not update the order." });
  }
});

router.use(adminRouter);
export default router;
