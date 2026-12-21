import { and, desc, eq, gte, inArray, sql } from "drizzle-orm";
import { Router, type IRouter } from "express";
import {
  AdjustProductStockBody,
  AdjustProductStockParams,
  AdjustProductStockResponse,
  ArchiveProductParams,
  ArchiveProductResponse,
  CreateCategoryBody,
  CreateCategoryResponse,
  CreateProductBody,
  CreateProductResponse,
  DeleteCategoryParams,
  GetAdminDashboardResponse,
  ListAdminProductsQueryParams,
  ListAdminProductsResponse,
  ListCategoriesResponse,
  ListStockMovementsQueryParams,
  ListStockMovementsResponse,
  ListStockMovementsResponseItem,
  ListAdminProductsResponseItem,
  UpdateCategoryBody,
  UpdateCategoryParams,
  UpdateCategoryResponse,
  UpdateProductBody,
  UpdateProductParams,
  UpdateProductResponse,
  UpdateStoreSettingsBody,
  UpdateStoreSettingsResponse,
} from "@workspace/api-zod";
import { db, categoriesTable, ordersTable, productsTable, stockMovementsTable, storeSettingsTable } from "@workspace/db";
import { requireAdmin } from "../middlewares/requireAdmin";
import { serializeOrder } from "../lib/order-utils";
import { BOUQUET_DU_JOUR_NAME, BOUQUET_DU_JOUR_SLUG } from "../lib/catalog-defaults";

const router: IRouter = Router();
router.use("/admin", requireAdmin);

const adminProductFields = {
  id: productsTable.id,
  categoryId: categoriesTable.id,
  categoryName: categoriesTable.name,
  slug: productsTable.slug,
  sku: productsTable.sku,
  name: productsTable.name,
  description: productsTable.description,
  priceDzd: productsTable.priceDzd,
  stockOnHand: productsTable.stockOnHand,
  reservedStock: productsTable.reservedStock,
  availableStock: sql<number>`${productsTable.stockOnHand} - ${productsTable.reservedStock}`.mapWith(Number),
  images: productsTable.images,
  isActive: productsTable.isActive,
};

async function readAdminProduct(id: number) {
  const [product] = await db
    .select(adminProductFields)
    .from(productsTable)
    .innerJoin(categoriesTable, eq(productsTable.categoryId, categoriesTable.id))
    .where(eq(productsTable.id, id))
    .limit(1);
  return product ? ListAdminProductsResponseItem.parse(product) : null;
}

router.get("/admin/dashboard", async (_req, res): Promise<void> => {
  const [settings] = await db.select().from(storeSettingsTable).limit(1);
  const threshold = settings?.lowStockThreshold ?? 5;
  const [pending] = await db.select({ count: sql<number>`count(*)`.mapWith(Number) }).from(ordersTable).where(eq(ordersTable.status, "pending"));
  const [confirmed] = await db.select({ count: sql<number>`count(*)`.mapWith(Number) }).from(ordersTable).where(inArray(ordersTable.status, ["confirmed", "preparing", "ready"]));
  const [activeProducts] = await db.select({ count: sql<number>`count(*)`.mapWith(Number) }).from(productsTable).where(eq(productsTable.isActive, true));
  const [lowStock] = await db
    .select({ count: sql<number>`count(*)`.mapWith(Number) })
    .from(productsTable)
    .where(and(
      eq(productsTable.isActive, true),
      sql`${productsTable.stockOnHand} - ${productsTable.reservedStock} <= ${threshold}`,
    ));
  const now = new Date();
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: "Africa/Algiers",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const value = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  const startOfDay = new Date(Date.UTC(value("year"), value("month") - 1, value("day")) - 60 * 60 * 1000);
  const [sales] = await db
    .select({ total: sql<number>`coalesce(sum(${ordersTable.totalDzd}), 0)`.mapWith(Number) })
    .from(ordersTable)
    .where(and(
      gte(ordersTable.createdAt, startOfDay),
      inArray(ordersTable.status, ["confirmed", "preparing", "ready", "delivered"]),
    ));
  const recent = await db.select().from(ordersTable).orderBy(desc(ordersTable.createdAt)).limit(5);
  const recentOrders = await Promise.all(recent.map(serializeOrder));

  res.json(GetAdminDashboardResponse.parse({
    pendingOrders: pending.count,
    confirmedOrders: confirmed.count,
    activeProducts: activeProducts.count,
    lowStockProducts: lowStock.count,
    salesTodayDzd: sales.total,
    recentOrders,
  }));
});

router.get("/admin/categories", async (_req, res): Promise<void> => {
  const categories = await db.select().from(categoriesTable).orderBy(
    sql`case when ${categoriesTable.name} = ${BOUQUET_DU_JOUR_NAME} or ${categoriesTable.slug} = ${BOUQUET_DU_JOUR_SLUG} then 0 else 1 end`,
    categoriesTable.name,
  );
  res.json(ListCategoriesResponse.parse(categories));
});

router.post("/admin/categories", async (req, res): Promise<void> => {
  const parsed = CreateCategoryBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  try {
    const [category] = await db.insert(categoriesTable).values({
      ...parsed.data,
      description: parsed.data.description ?? "",
    }).returning();
    res.status(201).json(CreateCategoryResponse.parse(category));
  } catch (error) {
    req.log.warn({ err: error }, "Could not create category");
    res.status(409).json({ error: "A category with that name or link already exists." });
  }
});

router.patch("/admin/categories/:id", async (req, res): Promise<void> => {
  const params = UpdateCategoryParams.safeParse(req.params);
  const parsed = UpdateCategoryBody.safeParse(req.body);
  if (!params.success || !parsed.success || Object.keys(parsed.data ?? {}).length === 0) {
    res.status(400).json({ error: "Provide a valid category update." });
    return;
  }
  const [current] = await db.select({ name: categoriesTable.name, slug: categoriesTable.slug })
    .from(categoriesTable)
    .where(eq(categoriesTable.id, params.data.id))
    .limit(1);
  if (!current) {
    res.status(404).json({ error: "Category not found." });
    return;
  }
  const isCoreCategory = current.name === BOUQUET_DU_JOUR_NAME || current.slug === BOUQUET_DU_JOUR_SLUG;
  if (isCoreCategory && (
    (parsed.data.name !== undefined && parsed.data.name !== current.name)
    || (parsed.data.slug !== undefined && parsed.data.slug !== current.slug)
    || parsed.data.isActive === false
  )) {
    res.status(409).json({ error: "The Bouquet du jour category is built in and cannot be renamed or hidden." });
    return;
  }
  try {
    const [category] = await db.update(categoriesTable).set(parsed.data)
      .where(eq(categoriesTable.id, params.data.id)).returning();
    if (!category) {
      res.status(404).json({ error: "Category not found." });
      return;
    }
    res.json(UpdateCategoryResponse.parse(category));
  } catch (error) {
    req.log.warn({ err: error }, "Could not update category");
    res.status(409).json({ error: "A category with that name or link already exists." });
  }
});

router.delete("/admin/categories/:id", async (req, res): Promise<void> => {
  const params = DeleteCategoryParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: "Invalid category." });
    return;
  }
  const [category] = await db.select({ name: categoriesTable.name, slug: categoriesTable.slug })
    .from(categoriesTable)
    .where(eq(categoriesTable.id, params.data.id))
    .limit(1);
  if (!category) {
    res.status(404).json({ error: "Category not found." });
    return;
  }
  if (category.name === BOUQUET_DU_JOUR_NAME || category.slug === BOUQUET_DU_JOUR_SLUG) {
    res.status(409).json({ error: "The Bouquet du jour category is built in and cannot be deleted." });
    return;
  }
  const [product] = await db.select({ id: productsTable.id }).from(productsTable)
    .where(eq(productsTable.categoryId, params.data.id)).limit(1);
  if (product) {
    res.status(409).json({ error: "Move or archive the category's products before removing it." });
    return;
  }
  const deleted = await db.delete(categoriesTable).where(eq(categoriesTable.id, params.data.id)).returning({ id: categoriesTable.id });
  if (!deleted.length) {
    res.status(404).json({ error: "Category not found." });
    return;
  }
  res.sendStatus(204);
});

router.get("/admin/products", async (req, res): Promise<void> => {
  const params = ListAdminProductsQueryParams.safeParse(req.query);
  if (!params.success) {
    res.status(400).json({ error: "Invalid product filters." });
    return;
  }
  const query = db.select(adminProductFields).from(productsTable)
    .innerJoin(categoriesTable, eq(productsTable.categoryId, categoriesTable.id));
  const products = params.data.includeArchived
    ? await query.orderBy(desc(productsTable.updatedAt))
    : await query.where(eq(productsTable.isActive, true)).orderBy(desc(productsTable.updatedAt));
  res.json(ListAdminProductsResponse.parse(products));
});

router.post("/admin/products", async (req, res): Promise<void> => {
  const parsed = CreateProductBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const [category] = await db.select().from(categoriesTable)
    .where(and(eq(categoriesTable.id, parsed.data.categoryId), eq(categoriesTable.isActive, true))).limit(1);
  if (!category) {
    res.status(400).json({ error: "Choose an active category." });
    return;
  }
  try {
    const productId = await db.transaction(async (tx) => {
      const [product] = await tx.insert(productsTable).values({
        ...parsed.data,
        sku: parsed.data.sku ?? null,
        description: parsed.data.description ?? "",
        stockOnHand: parsed.data.stockOnHand ?? 0,
        images: parsed.data.images ?? [],
        isActive: parsed.data.isActive ?? true,
      }).returning();
      if (product.stockOnHand > 0) {
        await tx.insert(stockMovementsTable).values({
          productId: product.id,
          movementType: "restock",
          quantity: product.stockOnHand,
          note: "Initial stock",
        });
      }
      return product.id;
    });
    const output = await readAdminProduct(productId);
    res.status(201).json(CreateProductResponse.parse(output));
  } catch (error) {
    req.log.warn({ err: error }, "Could not create product");
    res.status(409).json({ error: "A product with that link or SKU already exists." });
  }
});

router.patch("/admin/products/:id", async (req, res): Promise<void> => {
  const params = UpdateProductParams.safeParse(req.params);
  const parsed = UpdateProductBody.safeParse(req.body);
  if (!params.success || !parsed.success || Object.keys(parsed.data ?? {}).length === 0) {
    res.status(400).json({ error: "Provide a valid product update." });
    return;
  }
  if (parsed.data.categoryId !== undefined) {
    const [category] = await db.select({ id: categoriesTable.id }).from(categoriesTable)
      .where(and(eq(categoriesTable.id, parsed.data.categoryId), eq(categoriesTable.isActive, true))).limit(1);
    if (!category) {
      res.status(400).json({ error: "Choose an active category." });
      return;
    }
  }
  try {
    const [product] = await db.update(productsTable).set({
      ...parsed.data,
      sku: parsed.data.sku,
    }).where(eq(productsTable.id, params.data.id)).returning({ id: productsTable.id });
    if (!product) {
      res.status(404).json({ error: "Product not found." });
      return;
    }
    res.json(UpdateProductResponse.parse(await readAdminProduct(product.id)));
  } catch (error) {
    req.log.warn({ err: error }, "Could not update product");
    res.status(409).json({ error: "A product with that link or SKU already exists." });
  }
});

router.delete("/admin/products/:id", async (req, res): Promise<void> => {
  const params = ArchiveProductParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: "Invalid product." });
    return;
  }
  const [product] = await db.update(productsTable).set({ isActive: false })
    .where(eq(productsTable.id, params.data.id)).returning({ id: productsTable.id });
  if (!product) {
    res.status(404).json({ error: "Product not found." });
    return;
  }
  res.json(ArchiveProductResponse.parse(await readAdminProduct(product.id)));
});

router.post("/admin/products/:id/stock", async (req, res): Promise<void> => {
  const params = AdjustProductStockParams.safeParse(req.params);
  const parsed = AdjustProductStockBody.safeParse(req.body);
  if (!params.success || !parsed.success || parsed.data.quantity === 0) {
    res.status(400).json({ error: "Enter a non-zero stock adjustment and a reason." });
    return;
  }
  try {
    const updatedId = await db.transaction(async (tx) => {
      const [product] = await tx.select().from(productsTable)
        .where(eq(productsTable.id, params.data.id)).for("update").limit(1);
      if (!product) return null;
      const nextStock = product.stockOnHand + parsed.data.quantity;
      if (nextStock < product.reservedStock) throw new Error("BELOW_RESERVED");
      if (nextStock < 0) throw new Error("NEGATIVE_STOCK");
      await tx.update(productsTable).set({ stockOnHand: nextStock }).where(eq(productsTable.id, product.id));
      await tx.insert(stockMovementsTable).values({
        productId: product.id,
        movementType: nextStock >= product.stockOnHand ? "restock" : "adjustment",
        quantity: parsed.data.quantity,
        note: parsed.data.note,
      });
      return product.id;
    });
    if (!updatedId) {
      res.status(404).json({ error: "Product not found." });
      return;
    }
    res.json(AdjustProductStockResponse.parse(await readAdminProduct(updatedId)));
  } catch (error) {
    if (error instanceof Error && (error.message === "BELOW_RESERVED" || error.message === "NEGATIVE_STOCK")) {
      res.status(400).json({ error: "Stock cannot be lower than the quantity already reserved for orders." });
      return;
    }
    req.log.error({ err: error }, "Could not adjust product stock");
    res.status(500).json({ error: "Could not update stock." });
  }
});

router.get("/admin/stock-movements", async (req, res): Promise<void> => {
  const params = ListStockMovementsQueryParams.safeParse(req.query);
  if (!params.success) {
    res.status(400).json({ error: "Invalid stock movement filters." });
    return;
  }
  const base = db.select({
    id: stockMovementsTable.id,
    productId: stockMovementsTable.productId,
    productName: productsTable.name,
    orderId: stockMovementsTable.orderId,
    movementType: stockMovementsTable.movementType,
    quantity: stockMovementsTable.quantity,
    note: stockMovementsTable.note,
    createdAt: stockMovementsTable.createdAt,
  }).from(stockMovementsTable).innerJoin(productsTable, eq(stockMovementsTable.productId, productsTable.id));
  const movements = params.data.productId
    ? await base.where(eq(stockMovementsTable.productId, params.data.productId)).orderBy(desc(stockMovementsTable.createdAt)).limit(200)
    : await base.orderBy(desc(stockMovementsTable.createdAt)).limit(200);
  res.json(ListStockMovementsResponse.parse(movements.map((movement) => ListStockMovementsResponseItem.parse(movement))));
});

router.get("/admin/settings", async (_req, res): Promise<void> => {
  const [settings] = await db.select().from(storeSettingsTable).where(eq(storeSettingsTable.id, 1)).limit(1);
  res.json(UpdateStoreSettingsResponse.parse(settings ?? {
    storeName: "Foli FLORA",
    contactEmail: "",
    contactPhone: "",
    currency: "DZD",
    deliveryFeeDzd: 0,
    lowStockThreshold: 5,
    featuredProductIds: null,
  }));
});

router.put("/admin/settings", async (req, res): Promise<void> => {
  const parsed = UpdateStoreSettingsBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const [settings] = await db.insert(storeSettingsTable).values(parsed.data)
    .onConflictDoUpdate({ target: storeSettingsTable.id, set: parsed.data })
    .returning();
  res.json(UpdateStoreSettingsResponse.parse(settings));
});

export default router;
