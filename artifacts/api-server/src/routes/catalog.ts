import { and, eq, sql } from "drizzle-orm";
import { Router, type IRouter } from "express";
import { db, categoriesTable, productsTable, storeSettingsTable } from "@workspace/db";
import { BOUQUET_DU_JOUR_NAME, BOUQUET_DU_JOUR_SLUG } from "../lib/catalog-defaults";
import {
  GetStoreProductParams,
  GetStoreProductResponse,
  GetStoreSettingsResponse,
  ListStoreCategoriesResponse,
  ListStoreProductsResponse,
} from "@workspace/api-zod";

const router: IRouter = Router();

const storeProductFields = {
  id: productsTable.id,
  categoryId: categoriesTable.id,
  categoryName: categoriesTable.name,
  slug: productsTable.slug,
  name: productsTable.name,
  description: productsTable.description,
  priceDzd: productsTable.priceDzd,
  availableStock: sql<number>`${productsTable.stockOnHand} - ${productsTable.reservedStock}`.mapWith(Number),
  hasPendingReservation: sql<boolean>`${productsTable.reservedStock} > 0`,
  images: productsTable.images,
};

router.get("/products", async (_req, res): Promise<void> => {
  const products = await db
    .select(storeProductFields)
    .from(productsTable)
    .innerJoin(categoriesTable, eq(productsTable.categoryId, categoriesTable.id))
    .where(and(eq(productsTable.isActive, true), eq(categoriesTable.isActive, true)))
    .orderBy(productsTable.createdAt);

  res.json(ListStoreProductsResponse.parse(products));
});

router.get("/categories", async (_req, res): Promise<void> => {
  const categories = await db
    .select()
    .from(categoriesTable)
    .where(eq(categoriesTable.isActive, true))
    .orderBy(
      sql`case when ${categoriesTable.name} = ${BOUQUET_DU_JOUR_NAME} or ${categoriesTable.slug} = ${BOUQUET_DU_JOUR_SLUG} then 0 else 1 end`,
      categoriesTable.name,
    );

  res.json(ListStoreCategoriesResponse.parse(categories));
});

router.get("/products/:slug", async (req, res): Promise<void> => {
  const params = GetStoreProductParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: "Invalid product." });
    return;
  }

  const [product] = await db
    .select(storeProductFields)
    .from(productsTable)
    .innerJoin(categoriesTable, eq(productsTable.categoryId, categoriesTable.id))
    .where(and(
      eq(productsTable.slug, params.data.slug),
      eq(productsTable.isActive, true),
      eq(categoriesTable.isActive, true),
    ))
    .limit(1);

  if (!product) {
    res.status(404).json({ error: "Product not found." });
    return;
  }
  res.json(GetStoreProductResponse.parse(product));
});

router.get("/store/settings", async (_req, res): Promise<void> => {
  const [settings] = await db.select().from(storeSettingsTable).limit(1);
  const publicSettings = settings ?? {
    storeName: "Foli FLORA",
    contactEmail: "",
    contactPhone: "",
    currency: "DZD",
    deliveryFeeDzd: 0,
    lowStockThreshold: 5,
    featuredProductIds: null,
  };
  res.json(GetStoreSettingsResponse.parse(publicSettings));
});

export default router;
