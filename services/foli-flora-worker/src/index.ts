import {
  AdjustCustomBouquetStemStockBody,
  AdjustCustomBouquetStemStockParams,
  ArchiveCustomBouquetStemParams,
  AdjustProductStockBody,
  AdjustProductStockParams,
  ArchiveProductParams,
  CreateCategoryBody,
  CreateCustomBouquetStemBody,
  CreateProductBody,
  DeleteCategoryParams,
  GetOrderParams,
  GetStoreProductParams,
  ListAdminProductsQueryParams,
  ListOrdersQueryParams,
  ListStockMovementsQueryParams,
  PlaceOrderBody,
  RequestBouquetBuilderImageUploadBody,
  RequestProductImageUploadBody,
  UpdateBouquetBuilderSettingsBody,
  UpdateCategoryBody,
  UpdateCategoryParams,
  UpdateCustomBouquetStemBody,
  UpdateCustomBouquetStemParams,
  UpdateOrderStatusBody,
  UpdateOrderStatusParams,
  UpdateOrderDeliveryDateBody,
  UpdateOrderDeliveryDateParams,
  UpdateProductBody,
  UpdateProductParams,
  UpdateStoreSettingsBody,
  RequestHeroVideoUploadBody,
  RequestHeroVideoUploadResponse,
} from "@workspace/api-zod";
import { readCatalog, mutateCatalog } from "./catalog";
import { handleAdminAuth, hasValidAdminSession, AdminLoginRateLimiter } from "./auth";
import { defaultStoreSettings, readStoreState, transactStoreState } from "./firebase";
import { DEFAULT_BOUQUET_BUILDER_SETTINGS } from "./bouquet-builder";
import type { Catalog, CatalogProduct, Env, OrderLine, StoreOrder, StoreState, StockMovement } from "./types";
import type { BouquetBuilderSettings } from "@workspace/api-zod";

const API_PREFIX = "/api";
const CORE_CATEGORY_NAME = "Bouquet du jour";
const CORE_CATEGORY_SLUG = "bouquet-du-jour";
const FINAL_ORDER_STATUSES = new Set(["rejected", "cancelled", "delivered"]);
const ACCEPTED_ORDER_STATUSES = new Set(["confirmed", "preparing", "ready"]);

class HttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

function json(data: unknown, status = 200, headers?: HeadersInit): Response {
  return Response.json(data, { status, headers });
}

function stemIdBase(name: string, variety: string): string {
  const normalized = `${name}-${variety}`.toLowerCase().normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return (normalized || "flower").slice(0, 80).replace(/-+$/g, "");
}

function validateStemImages(urls: string[] | undefined, imageUrl: string | null | undefined, env: Env): string[] {
  const images = urls ?? (imageUrl ? [imageUrl] : []);
  if (images.length > 10 || images.some((url) => !isCloudinaryImageUrl(url, env))) {
    throw new HttpError(400, "Flower photos must be secure Cloudinary image URLs, with no more than 10 photos per flower.");
  }
  return [...new Set(images)];
}

function adminStem(stem: StoreState["stems"][string]) {
  const imageUrls = stem.imageUrls?.length ? stem.imageUrls : stem.imageUrl ? [stem.imageUrl] : [];
  return {
    ...stem,
    imageUrls,
    imageUrl: imageUrls[0] ?? null,
    isActive: stem.isActive !== false,
    availableStock: stem.stockOnHand - stem.reservedStock,
  };
}

function errorResponse(error: unknown): Response {
  if (error instanceof HttpError) return json({ error: error.message }, error.status);
  const status = error && typeof error === "object" && "status" in error
    ? Number((error as { status: unknown }).status)
    : 500;
  const message = error instanceof Error ? error.message : "The request could not be completed.";
  return json({ error: status >= 400 && status < 600 ? message : "The request could not be completed." }, status >= 400 && status < 600 ? status : 500);
}

function corsHeaders(request: Request, env: Env): Headers {
  const headers = new Headers({
    "Access-Control-Allow-Methods": "GET, POST, PATCH, PUT, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Credentials": "true",
    "Access-Control-Max-Age": "600",
    "Vary": "Origin",
  });
  const origin = request.headers.get("Origin");
  if (origin && [env.PUBLIC_SITE_ORIGIN, env.DEV_PREVIEW_ORIGIN].some((allowedOrigin) => {
    if (!allowedOrigin) return false;
    try {
      return new URL(origin).origin === new URL(allowedOrigin).origin;
    } catch {
      return false;
    }
  })) {
    headers.set("Access-Control-Allow-Origin", origin);
  }
  return headers;
}

function withCors(response: Response, cors: Headers): Response {
  const headers = new Headers(response.headers);
  cors.forEach((value, key) => headers.set(key, value));
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

async function readJson(request: Request): Promise<unknown> {
  const text = await request.text();
  if (text.length > 1_000_000) throw new HttpError(413, "The request body is too large.");
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, "Provide valid JSON.");
  }
}

function valid<T>(schema: { safeParse(value: unknown): { success: true; data: T } | { success: false; error: { message: string } } }, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) throw new HttpError(400, result.error.message);
  return result.data;
}

function productInventory(state: StoreState, productId: number) {
  return state.inventory[String(productId)] ?? { stockOnHand: 0, reservedStock: 0 };
}

function adminProduct(catalog: Catalog, state: StoreState, product: CatalogProduct) {
  const category = catalog.categories.find((item) => item.id === product.categoryId);
  const inventory = productInventory(state, product.id);
  return {
    ...product,
    categoryName: category?.name ?? "Uncategorized",
    stockOnHand: inventory.stockOnHand,
    reservedStock: inventory.reservedStock,
    availableStock: inventory.stockOnHand - inventory.reservedStock,
  };
}

function storeProduct(catalog: Catalog, state: StoreState, product: CatalogProduct) {
  const inventory = productInventory(state, product.id);
  return {
    id: product.id,
    categoryId: product.categoryId,
    categoryName: catalog.categories.find((item) => item.id === product.categoryId)?.name ?? "",
    slug: product.slug,
    name: product.name,
    description: product.description,
    priceDzd: product.priceDzd,
    availableStock: inventory.stockOnHand - inventory.reservedStock,
    hasPendingReservation: inventory.reservedStock > 0,
    images: product.images,
    colorSelectionEnabled: product.colorSelectionEnabled === true && product.availableColors.length > 0,
    availableColors: product.availableColors,
  };
}

function categoryOrder<T extends { name: string; slug: string }>(categories: T[]): T[] {
  return [...categories].sort((left, right) => {
    const leftCore = left.name === CORE_CATEGORY_NAME || left.slug === CORE_CATEGORY_SLUG;
    const rightCore = right.name === CORE_CATEGORY_NAME || right.slug === CORE_CATEGORY_SLUG;
    if (leftCore !== rightCore) return leftCore ? -1 : 1;
    return left.name.localeCompare(right.name);
  });
}

function publicCategories(catalog: Catalog) {
  return categoryOrder(catalog.categories.filter((item) => item.isActive));
}

function allOrders(state: StoreState): StoreOrder[] {
  return Object.values(state.orders).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

function compareOrdersByDeliveryDate(a: StoreOrder, b: StoreOrder): number {
  const aDate = a.deliveryDate ?? a.scheduledDate;
  const bDate = b.deliveryDate ?? b.scheduledDate;
  if (aDate && bDate) return aDate.localeCompare(bDate) || Date.parse(a.createdAt) - Date.parse(b.createdAt);
  if (aDate) return -1;
  if (bDate) return 1;
  return Date.parse(b.createdAt) - Date.parse(a.createdAt);
}

function addMovement(
  state: StoreState,
  productId: number,
  productName: string,
  movementType: string,
  quantity: number,
  note: string,
  orderId: number | null = null,
): void {
  if (quantity === 0) return;
  state.movements.unshift({
    id: state.nextMovementId++,
    productId,
    productName,
    orderId,
    movementType,
    quantity,
    note,
    createdAt: new Date().toISOString(),
  });
  state.movements = state.movements.slice(0, 2000);
}

function customSelections(line: OrderLine): Array<{ stemId: string; quantity: number }> {
  if (line.flowerDetails && typeof line.flowerDetails.stemId === "string") {
    return [{ stemId: line.flowerDetails.stemId, quantity: line.quantity }];
  }
  const stems = line.customDetails?.stems;
  if (!Array.isArray(stems)) return [];
  return stems.flatMap((stem) => {
    if (!stem || typeof stem !== "object") return [];
    const value = stem as { stemId?: unknown; quantity?: unknown };
    return typeof value.stemId === "string" && typeof value.quantity === "number"
      ? [{ stemId: value.stemId, quantity: value.quantity }]
      : [];
  });
}

function statusTransitionAllowed(current: StoreOrder["status"], next: StoreOrder["status"]): boolean {
  const allowed: Record<string, string[]> = {
    pending: ["confirmed", "rejected", "cancelled"],
    confirmed: ["preparing", "cancelled"],
    preparing: ["ready", "cancelled"],
    ready: ["delivered", "cancelled"],
  };
  return !FINAL_ORDER_STATUSES.has(current) && current !== next && Boolean(allowed[current]?.includes(next));
}

function cloudinaryDigest(value: string): Promise<ArrayBuffer> {
  return crypto.subtle.digest("SHA-1", new TextEncoder().encode(value));
}

function toHex(bytes: ArrayBuffer): string {
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

const MAX_HERO_VIDEO_SIZE = 100 * 1024 * 1024;
const HERO_VIDEO_FORMATS = "mp4,webm,mov";

async function cloudinaryHeroVideoUploadRequest(env: Env, input: unknown) {
  const body = valid(RequestHeroVideoUploadBody, input);
  if (body.size > MAX_HERO_VIDEO_SIZE) throw new HttpError(400, "Hero videos must be 100 MB or smaller.");
  if (!env.CLOUDINARY_CLOUD_NAME || !env.CLOUDINARY_API_KEY || !env.CLOUDINARY_API_SECRET) {
    throw new HttpError(503, "Cloudinary video uploads are not configured.");
  }
  const timestamp = Math.floor(Date.now() / 1000);
  const publicIdBytes = new Uint8Array(18);
  crypto.getRandomValues(publicIdBytes);
  const publicId = `foli-flora/hero/${body.slot}/${[...publicIdBytes].map((byte) => byte.toString(16).padStart(2, "0")).join("")}`;
  const signature = toHex(await cloudinaryDigest(
    `allowed_formats=${HERO_VIDEO_FORMATS}&public_id=${publicId}&timestamp=${timestamp}${env.CLOUDINARY_API_SECRET}`,
  ));
  return RequestHeroVideoUploadResponse.parse({
    uploadURL: `https://api.cloudinary.com/v1_1/${encodeURIComponent(env.CLOUDINARY_CLOUD_NAME)}/video/upload`,
    uploadParameters: {
      api_key: env.CLOUDINARY_API_KEY,
      timestamp,
      public_id: publicId,
      signature,
      allowed_formats: HERO_VIDEO_FORMATS,
      max_file_size: MAX_HERO_VIDEO_SIZE,
    },
  });
}

function isCloudinaryHeroVideoUrl(value: string | null, env: Env): boolean {
  if (value === null) return true;
  if (!env.CLOUDINARY_CLOUD_NAME) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:"
      && url.hostname === "res.cloudinary.com"
      && url.pathname.startsWith(`/${env.CLOUDINARY_CLOUD_NAME}/video/upload/`);
  } catch {
    return false;
  }
}

function isCloudinaryImageUrl(value: string | null, env: Env): boolean {
  if (value === null) return true;
  if (!env.CLOUDINARY_CLOUD_NAME) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:"
      && url.hostname === "res.cloudinary.com"
      && url.pathname.startsWith(`/${env.CLOUDINARY_CLOUD_NAME}/image/upload/`);
  } catch {
    return false;
  }
}

function validateBouquetBuilderSettings(settings: BouquetBuilderSettings, state: StoreState, env: Env): void {
  const stemIds = new Set(Object.keys(state.stems));
  const enabledStemIds = new Set(settings.enabledStemIds);
  if (settings.enabledStemIds.length === 0
    || settings.enabledStemIds.some((id) => !stemIds.has(id))
    || settings.floristMixStemIds.some((id) => !enabledStemIds.has(id) || !stemIds.has(id))) {
    throw new HttpError(400, "Choose available flower varieties for the bouquet builder and florist mix.");
  }
  if (!settings.floristMixStemIds.some((id) => state.stems[id]?.isActive !== false)) {
    throw new HttpError(400, "The florist mix must include at least one active flower variety.");
  }
  for (const size of Object.values(settings.sizes)) {
    if (size.min > size.max) throw new HttpError(400, "Each bouquet size must have a minimum no greater than its maximum.");
  }
  const activeWraps = settings.wrappingOptions.filter((option) => option.isActive);
  if (activeWraps.length === 0 || new Set(settings.wrappingOptions.map((option) => option.id)).size !== settings.wrappingOptions.length) {
    throw new HttpError(400, "Keep at least one active wrapping option and use unique option IDs.");
  }
  for (const option of settings.wrappingOptions) {
    if (!isCloudinaryImageUrl(option.imageUrl, env)) {
      throw new HttpError(400, "Wrapping images must be secure Cloudinary image URLs.");
    }
  }
  if (!isCloudinaryImageUrl(settings.foliageImageUrl, env)) {
    throw new HttpError(400, "The foliage image must be a secure Cloudinary image URL.");
  }
  for (const [stemId, urls] of Object.entries(settings.flowerImages)) {
    if (!stemIds.has(stemId) || urls.some((url) => !isCloudinaryImageUrl(url, env))) {
      throw new HttpError(400, "Flower images must use known flower IDs and secure Cloudinary image URLs.");
    }
  }
}

async function cloudinaryUploadRequest(env: Env, folder = "foli-flora/uploads", optimizedWidth = 0): Promise<{
  uploadURL: string;
  imageUrl: string;
  uploadParameters: {
    api_key: string;
    timestamp: number;
    public_id: string;
    signature: string;
    allowed_formats: string;
    max_file_size: number;
  };
}> {
  if (!env.CLOUDINARY_CLOUD_NAME || !env.CLOUDINARY_API_KEY || !env.CLOUDINARY_API_SECRET) {
    throw new HttpError(503, "Cloudinary image uploads are not configured.");
  }
  const timestamp = Math.floor(Date.now() / 1000);
  const allowedFormats = "jpg,png,webp";
  const maxFileSize = 10 * 1024 * 1024;
  const publicIdBytes = new Uint8Array(18);
  crypto.getRandomValues(publicIdBytes);
  const publicId = `${folder}/${[...publicIdBytes].map((byte) => byte.toString(16).padStart(2, "0")).join("")}`;
  const signature = toHex(await cloudinaryDigest(`allowed_formats=${allowedFormats}&public_id=${publicId}&timestamp=${timestamp}${env.CLOUDINARY_API_SECRET}`));
  const uploadURL = `https://api.cloudinary.com/v1_1/${encodeURIComponent(env.CLOUDINARY_CLOUD_NAME)}/image/upload`;
  const imageUrl = `https://res.cloudinary.com/${env.CLOUDINARY_CLOUD_NAME}/image/upload/${optimizedWidth ? `c_limit,w_${optimizedWidth}/f_webp/q_auto/` : ""}${publicId}`;
  return {
    uploadURL,
    imageUrl,
    uploadParameters: {
      api_key: env.CLOUDINARY_API_KEY,
      timestamp,
      public_id: publicId,
      signature,
      allowed_formats: allowedFormats,
      max_file_size: maxFileSize,
    },
  };
}

async function placeOrder(env: Env, input: unknown): Promise<Response> {
  const body = valid(PlaceOrderBody, input);
  const customBouquets = body.customBouquets ?? [];
  const flowerItems = body.flowerItems ?? [];
  if (body.items.length === 0 && customBouquets.length === 0 && flowerItems.length === 0) {
    throw new HttpError(400, "Add at least one product, flower, or custom bouquet.");
  }
  const catalog = await readCatalog(env);
  const productQuantities = new Map<number, number>();
  const productSelections = new Map<string, { productId: number; quantity: number; selectedColor?: OrderLine["selectedColor"] }>();
  for (const item of body.items) {
    const product = catalog.products.find((candidate) => candidate.id === item.productId);
    if (product?.colorSelectionEnabled && product.availableColors.length > 0 && !item.selectedColor) {
      throw new HttpError(400, "Choose a color for each selected product.");
    }
    if (product && item.selectedColor && (!product.colorSelectionEnabled || !product.availableColors.includes(item.selectedColor))) {
      throw new HttpError(400, "Choose an available color for this product.");
    }
    const quantity = (productQuantities.get(item.productId) ?? 0) + item.quantity;
    if (quantity > 50) throw new HttpError(400, "An order can contain no more than 50 units of one product.");
    productQuantities.set(item.productId, quantity);
    const key = `${item.productId}:${item.selectedColor ?? ""}`;
    const selection = productSelections.get(key);
    productSelections.set(key, {
      productId: item.productId,
      quantity: (selection?.quantity ?? 0) + item.quantity,
      ...(item.selectedColor ? { selectedColor: item.selectedColor } : {}),
    });
  }
  for (const item of flowerItems) {
    const quantity = flowerItems.filter((other) => other.stemId === item.stemId).reduce((sum, other) => sum + other.quantity, 0);
    if (quantity > 50) throw new HttpError(400, "An order can contain no more than 50 of one flower.");
  }
  const orderTimestamp = new Date().toISOString();
  const orderNumber = `FF-${new Date().getFullYear()}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;

  const created = await transactStoreState(env, (current) => {
    const next: StoreState = structuredClone(current);
    for (const [productId, requested] of productQuantities) {
      const product = catalog.products.find((item) => item.id === productId && item.isActive);
      if (!product || !catalog.categories.some((item) => item.id === product.categoryId && item.isActive)) {
        throw new HttpError(409, "One or more products are no longer available.");
      }
      const count = productInventory(next, productId);
      if (count.stockOnHand - count.reservedStock < requested) {
        throw new HttpError(409, "One or more products no longer have enough stock. Refresh the bag and try again.");
      }
    }

    const plannedStemCounts = new Map<string, number>();
    const customItems: OrderLine[] = [];
    const builder = next.settings.bouquetBuilder;
    if (customBouquets.length && !builder.enabled) {
      throw new HttpError(409, "Custom bouquets are temporarily unavailable.");
    }
    const availableForStem = (stemId: string) => {
      const stem = next.stems[stemId];
      return stem ? stem.stockOnHand - stem.reservedStock - (plannedStemCounts.get(stemId) ?? 0) : 0;
    };
    for (const bouquet of customBouquets) {
      const size = builder.sizes[bouquet.size];
      if (bouquet.stemCount < size.min || bouquet.stemCount > size.max) {
        throw new HttpError(400, "The custom bouquet selection is invalid.");
      }
      const wrappingOption = builder.wrappingOptions.find((option) => option.id === bouquet.wrappingColor && option.isActive);
      if (!wrappingOption) throw new HttpError(400, "Choose an available wrapping option.");
      const selected = new Map<string, number>();
      if (bouquet.mode === "pick") {
        for (const selection of bouquet.stems) {
          if (!builder.enabledStemIds.includes(selection.stemId)
            || !next.stems[selection.stemId] || next.stems[selection.stemId].isActive === false) {
            throw new HttpError(409, "One or more selected flowers are no longer available.");
          }
          selected.set(selection.stemId, (selected.get(selection.stemId) ?? 0) + selection.quantity);
        }
      } else {
        const mixStems = builder.floristMixStemIds.filter((stemId) =>
          builder.enabledStemIds.includes(stemId) && next.stems[stemId]?.isActive !== false && next.stems[stemId],
        );
        if (mixStems.length === 0) throw new HttpError(409, "The florist mix has no active flower varieties.");
        let cursor = 0;
        while ([...selected.values()].reduce((sum, count) => sum + count, 0) < bouquet.stemCount && cursor < bouquet.stemCount * mixStems.length) {
          const stemId = mixStems[cursor % mixStems.length];
          if (availableForStem(stemId) - (selected.get(stemId) ?? 0) > 0) {
            selected.set(stemId, (selected.get(stemId) ?? 0) + 1);
          }
          cursor += 1;
        }
        let fallback = 0;
        while ([...selected.values()].reduce((sum, count) => sum + count, 0) < bouquet.stemCount) {
          const stemId = mixStems[fallback % mixStems.length];
          selected.set(stemId, (selected.get(stemId) ?? 0) + 1);
          fallback += 1;
        }
      }
      const stemCount = [...selected.values()].reduce((sum, count) => sum + count, 0);
      if (stemCount !== bouquet.stemCount) throw new HttpError(400, "The custom bouquet selection is invalid.");
      const stems = [...selected.entries()].map(([stemId, quantity]) => {
        const stem = next.stems[stemId];
        plannedStemCounts.set(stemId, (plannedStemCounts.get(stemId) ?? 0) + quantity);
        return {
          stemId,
          name: stem.name,
          variety: stem.variety,
          quantity,
          unitPriceDzd: bouquet.mode === "florist" ? builder.floristMixUnitPriceDzd : stem.unitPriceDzd,
        };
      });
      const stemsTotal = bouquet.mode === "florist"
        ? stemCount * builder.floristMixUnitPriceDzd
        : stems.reduce((sum, stem) => sum + stem.unitPriceDzd * stem.quantity, 0);
      customItems.push({
        productId: null,
        productName: `Custom bouquet — ${bouquet.size}`,
        unitPriceDzd: stemsTotal + size.wrappingFeeDzd,
        quantity: 1,
        customDetails: {
          mode: bouquet.mode,
          size: bouquet.size,
          wrappingColor: wrappingOption.id,
          wrappingFeeDzd: size.wrappingFeeDzd,
          stemCount,
          stems,
          floristNote: bouquet.floristNote?.trim() ?? "",
        },
      });
    }
    const standaloneItems: OrderLine[] = flowerItems.map((selection) => {
      const stem = next.stems[selection.stemId];
      if (!stem || stem.isActive === false) throw new HttpError(409, "The selected flower is no longer available.");
      plannedStemCounts.set(selection.stemId, (plannedStemCounts.get(selection.stemId) ?? 0) + selection.quantity);
      return {
        productId: null,
        productName: `${stem.name} · ${stem.variety}`,
        unitPriceDzd: stem.unitPriceDzd,
        quantity: selection.quantity,
        flowerDetails: {
          stemId: stem.id,
          name: stem.name,
          variety: stem.variety,
          color: stem.color,
        },
      };
    });
    const canReserveStems = [...plannedStemCounts].every(([stemId, quantity]) => {
      const stem = next.stems[stemId];
      return Boolean(stem && stem.stockOnHand - stem.reservedStock >= quantity);
    });
    const productItems: OrderLine[] = [...productSelections.values()].map(({ productId, quantity, selectedColor }) => {
      const product = catalog.products.find((item) => item.id === productId)!;
      return {
        productId,
        productName: product.name,
        unitPriceDzd: product.priceDzd,
        quantity,
        ...(selectedColor ? { selectedColor } : {}),
      };
    });
    const allItems = [
      ...productItems,
      ...customItems.map((item) => ({
        ...item,
        customDetails: { ...item.customDetails, stockReviewRequired: !canReserveStems, reservedAtSubmission: canReserveStems },
      })),
      ...standaloneItems.map((item) => ({
        ...item,
        flowerDetails: { ...item.flowerDetails, stockReviewRequired: !canReserveStems, reservedAtSubmission: canReserveStems },
      })),
    ];
    const id = next.nextOrderId++;
    const deliveryFee = (body.fulfillment ?? "delivery") === "pickup" ? 0 : next.settings.deliveryFeeDzd;
    const order: StoreOrder = {
      id,
      orderNumber,
      status: "pending",
      customerName: body.customerName.trim(),
      customerEmail: body.customerEmail?.trim().toLowerCase() ?? "",
      customerPhone: body.customerPhone.trim(),
      deliveryAddress: body.deliveryAddress.trim(),
      fulfillment: body.fulfillment ?? "delivery",
      scheduledDate: body.scheduledDate?.toISOString().slice(0, 10) ?? null,
      deliveryDate: null,
      customerMessage: body.customerMessage?.trim() ?? "",
      totalDzd: allItems.reduce((sum, item) => sum + item.unitPriceDzd * item.quantity, deliveryFee),
      items: allItems,
      createdAt: orderTimestamp,
      updatedAt: orderTimestamp,
    };
    for (const [productId, quantity] of productQuantities) {
      const count = productInventory(next, productId);
      next.inventory[String(productId)] = { ...count, reservedStock: count.reservedStock + quantity };
      const product = catalog.products.find((item) => item.id === productId)!;
      addMovement(next, productId, product.name, "reserved", -quantity, `Reserved for ${order.orderNumber}`, id);
    }
    if (canReserveStems) {
      for (const [stemId, quantity] of plannedStemCounts) next.stems[stemId].reservedStock += quantity;
    }
    next.orders[String(id)] = order;
    return { next, result: order };
  });
  return json(created, 201);
}

async function updateOrderStatus(env: Env, id: number, nextStatus: StoreOrder["status"]): Promise<StoreOrder> {
  return transactStoreState(env, (current) => {
    const next = structuredClone(current);
    const order = next.orders[String(id)];
    if (!order) throw new HttpError(404, "Order not found.");
    if (!statusTransitionAllowed(order.status, nextStatus)) throw new HttpError(400, "This order cannot move to that status.");
    const wasPending = order.status === "pending";
    const release = nextStatus === "rejected" || nextStatus === "cancelled";
    const selling = wasPending && nextStatus === "confirmed";
    const cancellingAccepted = ACCEPTED_ORDER_STATUSES.has(order.status) && nextStatus === "cancelled";
    if (wasPending || cancellingAccepted) {
      for (const item of order.items) {
        // Firebase RTDB omits null-valued object fields, so custom bouquet lines may read back as undefined.
        if (item.productId == null) continue;
        const count = productInventory(next, item.productId);
        if (selling) {
          if (count.reservedStock < item.quantity || count.stockOnHand < item.quantity) {
            throw new HttpError(409, "Inventory changed unexpectedly; review stock before updating this order.");
          }
          next.inventory[String(item.productId)] = {
            stockOnHand: count.stockOnHand - item.quantity,
            reservedStock: count.reservedStock - item.quantity,
          };
          addMovement(next, item.productId, item.productName, "sold", -item.quantity, `Confirmed ${order.orderNumber}`, id);
        } else if (wasPending && release) {
          if (count.reservedStock < item.quantity) throw new HttpError(409, "Inventory changed unexpectedly; review stock before updating this order.");
          next.inventory[String(item.productId)] = { ...count, reservedStock: count.reservedStock - item.quantity };
          addMovement(next, item.productId, item.productName, "released", item.quantity, `${nextStatus} ${order.orderNumber}`, id);
        } else if (cancellingAccepted) {
          next.inventory[String(item.productId)] = { ...count, stockOnHand: count.stockOnHand + item.quantity };
          addMovement(next, item.productId, item.productName, "released", item.quantity, `Cancelled ${order.orderNumber}`, id);
        }
      }
      const stemCounts = new Map<string, number>();
      for (const item of order.items) {
        for (const selection of customSelections(item)) {
          stemCounts.set(selection.stemId, (stemCounts.get(selection.stemId) ?? 0) + selection.quantity);
        }
      }
      for (const [stemId, quantity] of stemCounts) {
        const stem = next.stems[stemId];
        if (!stem) throw new HttpError(409, "Inventory changed unexpectedly; review stock before updating this order.");
        const details = order.items.find((item) => customSelections(item).some((selection) => selection.stemId === stemId));
        const reserved = details?.customDetails?.reservedAtSubmission !== false
          && details?.flowerDetails?.reservedAtSubmission !== false;
        if (selling) {
          if (reserved) {
            if (stem.reservedStock < quantity || stem.stockOnHand < quantity) throw new HttpError(409, "Inventory changed unexpectedly; review stock before updating this order.");
            stem.reservedStock -= quantity;
            stem.stockOnHand -= quantity;
          } else {
            if (stem.stockOnHand - stem.reservedStock < quantity) {
              throw new HttpError(409, "One or more requested flowers or custom bouquet stems are unavailable. Restock them before confirming this order.");
            }
            stem.stockOnHand -= quantity;
          }
        } else if (wasPending && release && reserved) {
          if (stem.reservedStock < quantity) throw new HttpError(409, "Inventory changed unexpectedly; review stock before updating this order.");
          stem.reservedStock -= quantity;
        } else if (cancellingAccepted) {
          stem.stockOnHand += quantity;
        }
        stem.updatedAt = new Date().toISOString();
      }
    }
    order.status = nextStatus;
    order.updatedAt = new Date().toISOString();
    return { next, result: order };
  });
}

async function handleApi(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method.toUpperCase();

  const authResponse = await handleAdminAuth(request, env);
  if (authResponse) return authResponse;
  if (path === `${API_PREFIX}/healthz` && method === "GET") return json({ status: "ok" });

  const requiresAdmin = path.startsWith(`${API_PREFIX}/admin/`)
    || path === `${API_PREFIX}/storage/uploads/request-url`
    || path === `${API_PREFIX}/storage/bouquet-builder-uploads/request-url`
    || path === `${API_PREFIX}/storage/hero-videos/request-url`;
  if (requiresAdmin && !await hasValidAdminSession(request, env)) {
    return json({ error: "Admin session required." }, 401);
  }

  if (path === `${API_PREFIX}/products` && method === "GET") {
    const [catalog, state] = await Promise.all([readCatalog(env), readStoreState(env)]);
    const products = catalog.products.filter((product) => product.isActive
      && catalog.categories.some((category) => category.id === product.categoryId && category.isActive));
    return json(products.map((product) => storeProduct(catalog, state, product)));
  }
  if (path === `${API_PREFIX}/categories` && method === "GET") return json(publicCategories(await readCatalog(env)));
  if (path === `${API_PREFIX}/products/${path.slice(`${API_PREFIX}/products/`.length)}` && method === "GET"
    && path.startsWith(`${API_PREFIX}/products/`)) {
    const slug = decodeURIComponent(path.slice(`${API_PREFIX}/products/`.length));
    valid(GetStoreProductParams, { slug });
    const [catalog, state] = await Promise.all([readCatalog(env), readStoreState(env)]);
    const product = catalog.products.find((item) => item.slug === slug && item.isActive
      && catalog.categories.some((category) => category.id === item.categoryId && category.isActive));
    if (!product) throw new HttpError(404, "Product not found.");
    return json(storeProduct(catalog, state, product));
  }
  if (path === `${API_PREFIX}/store/settings` && method === "GET") {
    return json((await readStoreState(env)).settings);
  }
  if (path === `${API_PREFIX}/custom-bouquet/stems` && method === "GET") {
    const state = await readStoreState(env);
    return json(Object.values(state.stems).filter((stem) => stem.isActive !== false).map((stem) => {
      const imageUrls = stem.imageUrls?.length ? stem.imageUrls : stem.imageUrl ? [stem.imageUrl] : [];
      return {
        id: stem.id,
        name: stem.name,
        variety: stem.variety,
        category: stem.category,
        unitPriceDzd: stem.unitPriceDzd,
        color: stem.color,
        imageUrl: imageUrls[0] ?? null,
        imageUrls,
        availableStock: stem.stockOnHand - stem.reservedStock,
      };
    }));
  }
  if (path === `${API_PREFIX}/orders` && method === "POST") return placeOrder(env, await readJson(request));

  if (path === `${API_PREFIX}/admin/dashboard` && method === "GET") {
    const [catalog, state] = await Promise.all([readCatalog(env), readStoreState(env)]);
    const orders = allOrders(state);
    const localDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Algiers", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
    return json({
      pendingOrders: orders.filter((order) => order.status === "pending").length,
      confirmedOrders: orders.filter((order) => ACCEPTED_ORDER_STATUSES.has(order.status)).length,
      activeProducts: catalog.products.filter((product) => product.isActive).length,
      lowStockProducts: catalog.products.filter((product) => product.isActive
        && productInventory(state, product.id).stockOnHand - productInventory(state, product.id).reservedStock <= state.settings.lowStockThreshold).length,
      salesTodayDzd: orders.filter((order) => ACCEPTED_ORDER_STATUSES.has(order.status) || order.status === "delivered")
        .filter((order) => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Algiers", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(order.createdAt)) === localDay)
        .reduce((sum, order) => sum + order.totalDzd, 0),
      recentOrders: orders.slice(0, 5),
    });
  }
  if (path === `${API_PREFIX}/admin/categories` && method === "GET") return json(categoryOrder((await readCatalog(env)).categories));
  if (path === `${API_PREFIX}/admin/categories` && method === "POST") {
    const body = valid(CreateCategoryBody, await readJson(request));
    return mutateCatalog(env, { action: "create-category", data: { ...body, description: body.description ?? "" } });
  }
  const categoryMatch = path.match(/^\/api\/admin\/categories\/(\d+)$/);
  if (categoryMatch && method === "PATCH") {
    const id = valid(UpdateCategoryParams, { id: categoryMatch[1] }).id;
    const body = valid(UpdateCategoryBody, await readJson(request));
    if (Object.keys(body).length === 0) throw new HttpError(400, "Provide a valid category update.");
    return mutateCatalog(env, { action: "update-category", id, data: body });
  }
  if (categoryMatch && method === "DELETE") {
    const id = valid(DeleteCategoryParams, { id: categoryMatch[1] }).id;
    return mutateCatalog(env, { action: "delete-category", id });
  }

  if (path === `${API_PREFIX}/admin/products` && method === "GET") {
    const query = valid(ListAdminProductsQueryParams, Object.fromEntries(url.searchParams));
    const [catalog, state] = await Promise.all([readCatalog(env), readStoreState(env)]);
    return json(catalog.products
      .filter((product) => query.includeArchived || product.isActive)
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
      .map((product) => adminProduct(catalog, state, product)));
  }
  if (path === `${API_PREFIX}/admin/products` && method === "POST") {
    const body = valid(CreateProductBody, await readJson(request));
    if (body.colorSelectionEnabled && !body.availableColors?.length) {
      throw new HttpError(400, "Choose at least one color for this product.");
    }
    const catalog = await readCatalog(env);
    const category = catalog.categories.find((item) => item.id === body.categoryId && item.isActive);
    if (!category) throw new HttpError(400, "Choose an active category.");
    const result = await mutateCatalog(env, {
      action: "create-product",
      data: {
        ...body,
        sku: body.sku ?? null,
        description: body.description ?? "",
        images: body.images ?? [],
        isActive: body.isActive ?? true,
        colorSelectionEnabled: body.colorSelectionEnabled ?? false,
        availableColors: body.availableColors ?? [],
      },
    });
    if (!result.ok) return result;
    const product = await result.json() as CatalogProduct;
    const initialStock = body.stockOnHand ?? 0;
    const state = await transactStoreState(env, (current) => {
      const next = structuredClone(current);
      next.inventory[String(product.id)] = { stockOnHand: initialStock, reservedStock: 0 };
      if (initialStock > 0) addMovement(next, product.id, product.name, "restock", initialStock, "Initial stock");
      return { next, result: next };
    });
    return json(adminProduct(catalog, state, product), 201);
  }
  const productMatch = path.match(/^\/api\/admin\/products\/(\d+)$/);
  if (productMatch && method === "PATCH") {
    const id = valid(UpdateProductParams, { id: productMatch[1] }).id;
    const body = valid(UpdateProductBody, await readJson(request));
    if (Object.keys(body).length === 0) throw new HttpError(400, "Provide a valid product update.");
    const currentCatalog = await readCatalog(env);
    const currentProduct = currentCatalog.products.find((product) => product.id === id);
    const enabled = body.colorSelectionEnabled ?? currentProduct?.colorSelectionEnabled ?? false;
    const colors = body.availableColors ?? currentProduct?.availableColors ?? [];
    if (enabled && colors.length === 0 && (body.colorSelectionEnabled === true || body.availableColors !== undefined)) {
      throw new HttpError(400, "Choose at least one color for this product.");
    }
    const result = await mutateCatalog(env, { action: "update-product", id, data: body });
    if (!result.ok) return result;
    const [catalog, state] = await Promise.all([readCatalog(env), readStoreState(env)]);
    return json(adminProduct(catalog, state, await result.json() as CatalogProduct));
  }
  if (productMatch && method === "DELETE") {
    const id = valid(ArchiveProductParams, { id: productMatch[1] }).id;
    const result = await mutateCatalog(env, { action: "archive-product", id });
    if (!result.ok) return result;
    const [catalog, state] = await Promise.all([readCatalog(env), readStoreState(env)]);
    return json(adminProduct(catalog, state, await result.json() as CatalogProduct));
  }
  const stockMatch = path.match(/^\/api\/admin\/products\/(\d+)\/stock$/);
  if (stockMatch && method === "POST") {
    const id = valid(AdjustProductStockParams, { id: stockMatch[1] }).id;
    const body = valid(AdjustProductStockBody, await readJson(request));
    if (body.quantity === 0) throw new HttpError(400, "Enter a non-zero stock adjustment and a reason.");
    const catalog = await readCatalog(env);
    const product = catalog.products.find((item) => item.id === id);
    if (!product) throw new HttpError(404, "Product not found.");
    const updated = await transactStoreState(env, (current) => {
      const next = structuredClone(current);
      const count = productInventory(next, id);
      const stockOnHand = count.stockOnHand + body.quantity;
      if (stockOnHand < count.reservedStock || stockOnHand < 0) {
        throw new HttpError(400, "Stock cannot be lower than the quantity already reserved for orders.");
      }
      next.inventory[String(id)] = { stockOnHand, reservedStock: count.reservedStock };
      addMovement(next, id, product.name, body.quantity > 0 ? "restock" : "adjustment", body.quantity, body.note);
      return { next, result: next };
    });
    return json(adminProduct(catalog, updated, product));
  }

  if (path === `${API_PREFIX}/admin/custom-bouquet/stems` && method === "GET") {
    const state = await readStoreState(env);
    return json(Object.values(state.stems).map(adminStem));
  }
  if (path === `${API_PREFIX}/admin/custom-bouquet/stems` && method === "POST") {
    const body = valid(CreateCustomBouquetStemBody, await readJson(request));
    const imageUrls = validateStemImages(body.imageUrls, body.imageUrl, env);
    const created = await transactStoreState(env, (current) => {
      const next: StoreState = structuredClone(current);
      const base = stemIdBase(body.name, body.variety);
      let id = base;
      for (let suffix = 2; next.stems[id]; suffix += 1) id = `${base.slice(0, 74)}-${suffix}`;
      const stem = {
        id,
        name: body.name.trim(),
        variety: body.variety.trim(),
        category: body.category,
        unitPriceDzd: body.unitPriceDzd,
        color: body.color.toLowerCase(),
        imageUrl: imageUrls[0] ?? null,
        imageUrls,
        stockOnHand: body.stockOnHand,
        reservedStock: 0,
        isActive: true,
        updatedAt: new Date().toISOString(),
      };
      next.stems[id] = stem;
      return { next, result: stem };
    });
    return json(adminStem(created), 201);
  }
  const stemUpdateMatch = path.match(/^\/api\/admin\/custom-bouquet\/stems\/([^/]+)$/);
  if (stemUpdateMatch && method === "PATCH") {
    const id = decodeURIComponent(stemUpdateMatch[1]);
    valid(UpdateCustomBouquetStemParams, { id });
    const body = valid(UpdateCustomBouquetStemBody, await readJson(request));
    if (Object.keys(body).length === 0) throw new HttpError(400, "Provide at least one flower variety change.");
    const updated = await transactStoreState(env, (current) => {
      const next: StoreState = structuredClone(current);
      const stem = next.stems[id];
      if (!stem) throw new HttpError(404, "Flower variety not found.");
      const stockOnHand = body.stockOnHand ?? stem.stockOnHand;
      if (stockOnHand < stem.reservedStock) throw new HttpError(400, "Stock cannot be lower than stems reserved for pending orders.");
      const imageUrls = body.imageUrls !== undefined || body.imageUrl !== undefined
        ? validateStemImages(body.imageUrls, body.imageUrl, env)
        : stem.imageUrls?.length ? stem.imageUrls : stem.imageUrl ? [stem.imageUrl] : [];
      const updatedStem = {
        ...stem,
        ...body,
        ...(body.imageUrls !== undefined || body.imageUrl !== undefined
          ? { imageUrls, imageUrl: imageUrls[0] ?? null }
          : { imageUrls }),
        ...(body.name !== undefined ? { name: body.name.trim() } : {}),
        ...(body.variety !== undefined ? { variety: body.variety.trim() } : {}),
        ...(body.color !== undefined ? { color: body.color.toLowerCase() } : {}),
        updatedAt: new Date().toISOString(),
      };
      next.stems[id] = updatedStem;
      return { next, result: updatedStem };
    });
    return json(adminStem(updated));
  }
  const permanentStemDeleteMatch = path.match(/^\/api\/admin\/custom-bouquet\/stems\/([^/]+)\/permanent$/);
  if (permanentStemDeleteMatch && method === "DELETE") {
    const id = decodeURIComponent(permanentStemDeleteMatch[1]);
    valid(ArchiveCustomBouquetStemParams, { id });
    await transactStoreState(env, (current) => {
      const next: StoreState = structuredClone(current);
      const stem = next.stems[id];
      if (!stem) throw new HttpError(404, "Flower variety not found.");
      const usedByOpenOrder = Object.values(next.orders).some((order) =>
        !FINAL_ORDER_STATUSES.has(order.status)
        && order.items.some((item) => customSelections(item).some((selection) => selection.stemId === id)),
      );
      if (stem.reservedStock > 0 || usedByOpenOrder) {
        throw new HttpError(409, "This flower is referenced by an open order or reservation and cannot be permanently deleted yet.");
      }
      delete next.stems[id];
      return { next, result: null };
    });
    return new Response(null, { status: 204 });
  }
  const archiveStemMatch = path.match(/^\/api\/admin\/custom-bouquet\/stems\/([^/]+)$/);
  if (archiveStemMatch && method === "DELETE") {
    const id = decodeURIComponent(archiveStemMatch[1]);
    valid(ArchiveCustomBouquetStemParams, { id });
    const archived = await transactStoreState(env, (current) => {
      const next: StoreState = structuredClone(current);
      const stem = next.stems[id];
      if (!stem) throw new HttpError(404, "Flower variety not found.");
      stem.isActive = false;
      stem.updatedAt = new Date().toISOString();
      return { next, result: stem };
    });
    return json(adminStem(archived));
  }
  const stemMatch = path.match(/^\/api\/admin\/custom-bouquet\/stems\/([^/]+)\/stock$/);
  if (stemMatch && method === "PATCH") {
    const id = decodeURIComponent(stemMatch[1]);
    const body = valid(AdjustCustomBouquetStemStockBody, await readJson(request));
    valid(AdjustCustomBouquetStemStockParams, { id });
    const updated = await transactStoreState(env, (current) => {
      const next = structuredClone(current);
      const stem = next.stems[id];
      if (!stem) throw new HttpError(404, "Stem not found.");
      if (body.stockOnHand < stem.reservedStock) throw new HttpError(400, "Stock cannot be lower than stems reserved for pending orders.");
      stem.stockOnHand = body.stockOnHand;
      stem.updatedAt = new Date().toISOString();
      return { next, result: stem };
    });
    return json({ ...updated, availableStock: updated.stockOnHand - updated.reservedStock });
  }
  if (path === `${API_PREFIX}/admin/stock-movements` && method === "GET") {
    const query = valid(ListStockMovementsQueryParams, Object.fromEntries(url.searchParams));
    const state = await readStoreState(env);
    return json(state.movements
      .filter((movement) => query.productId === undefined || movement.productId === query.productId)
      .slice(0, 200));
  }

  if (path === `${API_PREFIX}/admin/settings` && method === "GET") return json((await readStoreState(env)).settings);
  if (path === `${API_PREFIX}/admin/settings` && method === "PUT") {
    const body = valid(UpdateStoreSettingsBody, await readJson(request));
    if (!isCloudinaryHeroVideoUrl(body.heroFlowerBagVideoUrl, env)
      || !isCloudinaryHeroVideoUrl(body.heroFloralEditVideoUrl, env)) {
      throw new HttpError(400, "Hero video URLs must be secure Cloudinary video URLs or null.");
    }
    const updated = await transactStoreState(env, (current) => {
      if (body.bouquetBuilder) validateBouquetBuilderSettings(body.bouquetBuilder, current, env);
      const next = structuredClone(current);
      next.settings = {
        ...body,
        currency: "DZD",
        featuredProductIds: body.featuredProductIds ?? null,
        heroFlowerBagVideoUrl: body.heroFlowerBagVideoUrl,
        heroFloralEditVideoUrl: body.heroFloralEditVideoUrl,
        bouquetBuilder: body.bouquetBuilder ?? current.settings.bouquetBuilder ?? DEFAULT_BOUQUET_BUILDER_SETTINGS,
      };
      return { next, result: next.settings };
    });
    return json(updated);
  }
  if (path === `${API_PREFIX}/admin/bouquet-builder` && method === "PUT") {
    const settings = valid(UpdateBouquetBuilderSettingsBody, await readJson(request));
    const current = await readStoreState(env);
    validateBouquetBuilderSettings(settings, current, env);
    const updated = await transactStoreState(env, (stored) => {
      const next = structuredClone(stored);
      next.settings.bouquetBuilder = settings;
      return { next, result: next.settings.bouquetBuilder };
    });
    return json(updated);
  }

  if (path === `${API_PREFIX}/admin/orders` && method === "GET") {
    const query = valid(ListOrdersQueryParams, Object.fromEntries(url.searchParams));
    const orders = allOrders(await readStoreState(env));
    return json(orders
      .filter((order) => !query.status || order.status === query.status)
      .sort(compareOrdersByDeliveryDate)
      .slice(0, 100));
  }
  const orderStatusMatch = path.match(/^\/api\/admin\/orders\/(\d+)\/status$/);
  if (orderStatusMatch && method === "PATCH") {
    const id = valid(UpdateOrderStatusParams, { id: orderStatusMatch[1] }).id;
    const body = valid(UpdateOrderStatusBody, await readJson(request));
    return json(await updateOrderStatus(env, id, body.status));
  }
  const orderDeliveryDateMatch = path.match(/^\/api\/admin\/orders\/(\d+)\/delivery-date$/);
  if (orderDeliveryDateMatch && method === "PATCH") {
    const id = valid(UpdateOrderDeliveryDateParams, { id: orderDeliveryDateMatch[1] }).id;
    const body = valid(UpdateOrderDeliveryDateBody, await readJson(request));
    const updated = await transactStoreState(env, (current) => {
      const next = structuredClone(current);
      const order = next.orders[String(id)];
      if (!order) throw new HttpError(404, "Order not found.");
      order.deliveryDate = body.deliveryDate?.toISOString().slice(0, 10) ?? null;
      order.updatedAt = new Date().toISOString();
      return { next, result: order };
    });
    return json(updated);
  }
  const orderMatch = path.match(/^\/api\/admin\/orders\/(\d+)$/);
  if (orderMatch && method === "GET") {
    const id = valid(GetOrderParams, { id: orderMatch[1] }).id;
    const order = (await readStoreState(env)).orders[String(id)];
    if (!order) throw new HttpError(404, "Order not found.");
    return json(order);
  }

  if (path === `${API_PREFIX}/storage/uploads/request-url` && method === "POST") {
    valid(RequestProductImageUploadBody, await readJson(request));
    return json(await cloudinaryUploadRequest(env));
  }
  if (path === `${API_PREFIX}/storage/bouquet-builder-uploads/request-url` && method === "POST") {
    const body = valid(RequestBouquetBuilderImageUploadBody, await readJson(request));
    return json(await cloudinaryUploadRequest(
      env,
      "foli-flora/bouquet-builder/uploads",
      body.purpose === "flower" ? 300 : body.purpose === "wrapping" ? 900 : 220,
    ));
  }
  if (path === `${API_PREFIX}/storage/hero-videos/request-url` && method === "POST") {
    return json(await cloudinaryHeroVideoUploadRequest(env, await readJson(request)));
  }

  return json({ error: "Not found." }, 404);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const cors = corsHeaders(request, env);
    if (request.method === "OPTIONS") {
      if (!request.headers.get("Origin") || !cors.has("Access-Control-Allow-Origin")) {
        return withCors(json({ error: "This request could not be verified." }, 403), cors);
      }
      return withCors(new Response(null, { status: 204 }), cors);
    }
    if (!new URL(request.url).pathname.startsWith(API_PREFIX)) return withCors(json({ error: "Not found." }, 404), cors);
    try {
      return withCors(await handleApi(request, env), cors);
    } catch (cause) {
      return withCors(errorResponse(cause), cors);
    }
  },
};

export { AdminLoginRateLimiter };
export { CatalogLock } from "./catalog";
