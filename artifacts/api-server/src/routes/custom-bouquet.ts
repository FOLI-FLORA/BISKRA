import { eq, sql } from "drizzle-orm";
import { Router, type IRouter } from "express";
import {
  AdjustCustomBouquetStemStockBody,
  AdjustCustomBouquetStemStockParams,
  AdjustCustomBouquetStemStockResponse,
  ListAdminCustomBouquetStemsResponse,
  ListCustomBouquetStemsResponse,
} from "@workspace/api-zod";
import { db, customBouquetStemsTable } from "@workspace/db";
import { ensureCustomBouquetStemRows } from "../lib/custom-bouquet";
import { requireAdmin } from "../middlewares/requireAdmin";

const router: IRouter = Router();

const adminStemFields = {
  id: customBouquetStemsTable.id,
  name: customBouquetStemsTable.name,
  variety: customBouquetStemsTable.variety,
  category: customBouquetStemsTable.category,
  unitPriceDzd: customBouquetStemsTable.unitPriceDzd,
  color: customBouquetStemsTable.color,
  stockOnHand: customBouquetStemsTable.stockOnHand,
  reservedStock: customBouquetStemsTable.reservedStock,
  availableStock: sql<number>`${customBouquetStemsTable.stockOnHand} - ${customBouquetStemsTable.reservedStock}`.mapWith(Number),
};

router.get("/custom-bouquet/stems", async (_req, res): Promise<void> => {
  await ensureCustomBouquetStemRows();
  const stems = await db.select({
    id: customBouquetStemsTable.id,
    name: customBouquetStemsTable.name,
    variety: customBouquetStemsTable.variety,
    category: customBouquetStemsTable.category,
    unitPriceDzd: customBouquetStemsTable.unitPriceDzd,
    color: customBouquetStemsTable.color,
    availableStock: sql<number>`${customBouquetStemsTable.stockOnHand} - ${customBouquetStemsTable.reservedStock}`.mapWith(Number),
  }).from(customBouquetStemsTable);

  res.json(ListCustomBouquetStemsResponse.parse(stems));
});

router.use("/admin", requireAdmin);

router.get("/admin/custom-bouquet/stems", async (_req, res): Promise<void> => {
  await ensureCustomBouquetStemRows();
  const stems = await db.select(adminStemFields).from(customBouquetStemsTable);
  res.json(ListAdminCustomBouquetStemsResponse.parse(stems));
});

router.patch("/admin/custom-bouquet/stems/:id/stock", async (req, res): Promise<void> => {
  const params = AdjustCustomBouquetStemStockParams.safeParse(req.params);
  const parsed = AdjustCustomBouquetStemStockBody.safeParse(req.body);
  if (!params.success || !parsed.success) {
    res.status(400).json({ error: "Invalid stem stock count." });
    return;
  }

  await ensureCustomBouquetStemRows();
  try {
    const updated = await db.transaction(async (tx) => {
      const [stem] = await tx.select().from(customBouquetStemsTable)
        .where(eq(customBouquetStemsTable.id, params.data.id)).for("update").limit(1);
      if (!stem) return null;
      if (parsed.data.stockOnHand < stem.reservedStock) throw new Error("STOCK_BELOW_RESERVED");
      const [result] = await tx.update(customBouquetStemsTable)
        .set({ stockOnHand: parsed.data.stockOnHand })
        .where(eq(customBouquetStemsTable.id, stem.id))
        .returning();
      return result;
    });

    if (!updated) {
      res.status(404).json({ error: "Stem not found." });
      return;
    }
    const [result] = await db.select(adminStemFields).from(customBouquetStemsTable)
      .where(eq(customBouquetStemsTable.id, updated.id)).limit(1);
    res.json(AdjustCustomBouquetStemStockResponse.parse(result));
  } catch (error) {
    if (error instanceof Error && error.message === "STOCK_BELOW_RESERVED") {
      res.status(400).json({ error: "Stock cannot be lower than stems reserved for pending orders." });
      return;
    }
    throw error;
  }
});

export default router;
