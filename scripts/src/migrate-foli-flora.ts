import { createHash, createSign } from "node:crypto";
import { readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  categoriesTable,
  customBouquetStemsTable,
  db,
  orderItemsTable,
  ordersTable,
  pool,
  productsTable,
  stockMovementsTable,
  storeSettingsTable,
  type Category,
  type CustomBouquetStem,
  type Order,
  type OrderItem,
  type Product,
  type StockMovement,
  type StoreSettings,
} from "@workspace/db";

type Args = {
  sourceBackup: string;
  sourceData?: string;
  targetBackup?: string;
  apply: boolean;
  replaceTarget: boolean;
  skipImageUpload: boolean;
  verifyOnly: boolean;
};
type SourceData = {
  categories: Category[];
  products: Product[];
  orders: Order[];
  orderItems: OrderItem[];
  stems: CustomBouquetStem[];
  movements: StockMovement[];
  settings: StoreSettings[];
};

const workspaceRoot = path.resolve(import.meta.dirname, "../..");
const imageExtensions = new Set([".jpg", ".jpeg", ".png", ".svg", ".webp"]);
const catalogUrl = (binId: string) => `https://api.jsonbin.io/v3/b/${encodeURIComponent(binId)}/latest`;
const firebaseUrl = (database: string) => `${database.replace(/\/+$/, "")}/store.json`;

function parseArgs(argv: string[]): Args {
  const value = (name: string) => argv.find((arg) => arg.startsWith(`${name}=`))?.slice(name.length + 1);
  const sourceBackup = value("--source-backup");
  if (!sourceBackup) {
    throw new Error("Pass --source-backup=/absolute/path/outside-the-repository.json. The source export is always created before provider writes.");
  }
  const sourceData = value("--source-data");
  const targetBackup = value("--target-backup");
  const apply = argv.includes("--apply");
  const replaceTarget = argv.includes("--replace-target");
  const skipImageUpload = argv.includes("--skip-image-upload");
  const verifyOnly = argv.includes("--verify-only");
  if (apply && !targetBackup) {
    throw new Error("--apply also requires --target-backup=/absolute/path/outside-the-repository.json.");
  }
  if (replaceTarget && !apply) throw new Error("--replace-target is only valid together with --apply.");
  if (skipImageUpload && !apply) throw new Error("--skip-image-upload is only valid together with --apply.");
  if (verifyOnly && apply) throw new Error("--verify-only cannot be used together with --apply.");
  return { sourceBackup, sourceData, targetBackup, apply, replaceTarget, skipImageUpload, verifyOnly };
}

function securePath(filePath: string): string {
  const resolved = path.resolve(filePath);
  if (resolved === workspaceRoot || resolved.startsWith(`${workspaceRoot}${path.sep}`)) {
    throw new Error("Exports and backups must be saved outside the repository because order records contain customer information.");
  }
  return resolved;
}

async function writePrivateJson(filePath: string, value: unknown): Promise<void> {
  const output = securePath(filePath);
  await writeFile(output, `${JSON.stringify(value, null, 2)}\n`, { flag: "wx", mode: 0o600 });
  console.info(`Wrote private migration file: ${output}`);
}

function sourceRows(value: unknown, key: keyof SourceData): unknown[] {
  if (!value || typeof value !== "object" || !Array.isArray((value as Record<string, unknown>)[key])) {
    throw new Error(`The production export is missing the ${key} record list.`);
  }
  return (value as Record<string, unknown>)[key] as unknown[];
}

function sourceDate(value: unknown, field: string): Date {
  const date = new Date(String(value));
  if (!Number.isFinite(date.getTime())) throw new Error(`The production export has an invalid ${field} date.`);
  return date;
}

async function readExportedSource(sourceDataPath: string): Promise<SourceData> {
  const content = await readFile(path.resolve(sourceDataPath), "utf8");
  const envelope = JSON.parse(content) as { records?: unknown };
  const value = envelope && typeof envelope === "object" && envelope.records
    ? envelope.records
    : envelope;
  return {
    categories: sourceRows(value, "categories").map((row) => {
      const item = row as Record<string, unknown>;
      return { ...item, createdAt: sourceDate(item.createdAt, "category.createdAt"), updatedAt: sourceDate(item.updatedAt, "category.updatedAt") };
    }) as Category[],
    products: sourceRows(value, "products").map((row) => {
      const item = row as Record<string, unknown>;
      return { ...item, createdAt: sourceDate(item.createdAt, "product.createdAt"), updatedAt: sourceDate(item.updatedAt, "product.updatedAt") };
    }) as Product[],
    orders: sourceRows(value, "orders").map((row) => {
      const item = row as Record<string, unknown>;
      return { ...item, createdAt: sourceDate(item.createdAt, "order.createdAt"), updatedAt: sourceDate(item.updatedAt, "order.updatedAt") };
    }) as Order[],
    orderItems: sourceRows(value, "orderItems").map((row) => {
      const item = row as Record<string, unknown>;
      return { ...item, createdAt: sourceDate(item.createdAt, "orderItem.createdAt") };
    }) as OrderItem[],
    stems: sourceRows(value, "stems").map((row) => {
      const item = row as Record<string, unknown>;
      return { ...item, updatedAt: sourceDate(item.updatedAt, "stem.updatedAt") };
    }) as CustomBouquetStem[],
    movements: sourceRows(value, "movements").map((row) => {
      const item = row as Record<string, unknown>;
      return { ...item, createdAt: sourceDate(item.createdAt, "movement.createdAt") };
    }) as StockMovement[],
    settings: sourceRows(value, "settings").map((row) => {
      const item = row as Record<string, unknown>;
      return { ...item, updatedAt: sourceDate(item.updatedAt, "settings.updatedAt") };
    }) as StoreSettings[],
  };
}

async function readSource(sourceDataPath?: string): Promise<SourceData> {
  if (sourceDataPath) return readExportedSource(sourceDataPath);
  const [categories, products, orders, orderItems, stems, movements, settings] = await Promise.all([
    db.select().from(categoriesTable),
    db.select().from(productsTable),
    db.select().from(ordersTable),
    db.select().from(orderItemsTable),
    db.select().from(customBouquetStemsTable),
    db.select().from(stockMovementsTable),
    db.select().from(storeSettingsTable),
  ]);
  return { categories, products, orders, orderItems, stems, movements, settings };
}

function serializeOrderItem(item: SourceData["orderItems"][number]) {
  const details = item.customDetails;
  if (details && "kind" in details && details.kind === "flower") {
    return {
      productId: item.productId,
      productName: item.productName,
      unitPriceDzd: item.unitPriceDzd,
      quantity: item.quantity,
      flowerDetails: details,
    };
  }
  return {
    productId: item.productId,
    productName: item.productName,
    unitPriceDzd: item.unitPriceDzd,
    quantity: item.quantity,
    ...(details ? { customDetails: details } : {}),
  };
}

function serializeExport(source: SourceData) {
  const issues: string[] = [];
  const categoryIds = new Set(source.categories.map((category) => category.id));
  const productIds = new Set(source.products.map((product) => product.id));
  for (const product of source.products) {
    if (!categoryIds.has(product.categoryId)) issues.push(`Product ${product.id} refers to missing category ${product.categoryId}.`);
    if (product.reservedStock < 0 || product.stockOnHand < product.reservedStock) issues.push(`Product ${product.id} has inconsistent stock.`);
  }
  for (const stem of source.stems) {
    if (stem.reservedStock < 0 || stem.stockOnHand < stem.reservedStock) issues.push(`Stem ${stem.id} has inconsistent stock.`);
  }
  for (const movement of source.movements) {
    if (!productIds.has(movement.productId)) issues.push(`Stock movement ${movement.id} refers to missing product ${movement.productId}.`);
  }

  const itemsByOrder = new Map<number, SourceData["orderItems"]>();
  for (const item of source.orderItems) {
    const existing = itemsByOrder.get(item.orderId) ?? [];
    existing.push(item);
    itemsByOrder.set(item.orderId, existing);
  }
  const orders = source.orders.map((order) => ({
    ...order,
    items: (itemsByOrder.get(order.id) ?? []).map(serializeOrderItem),
  }));
  const catalog = {
    categories: source.categories.map(({ id, name, slug, description, isActive }) => ({ id, name, slug, description, isActive })),
    products: source.products.map(({ id, categoryId, slug, sku, name, description, priceDzd, images, isActive, createdAt, updatedAt }) => ({
      id, categoryId, slug, sku, name, description, priceDzd, images, isActive,
      createdAt: createdAt.toISOString(),
      updatedAt: updatedAt.toISOString(),
    })),
    revision: 0,
  };
  const inventory = Object.fromEntries(source.products.map((product) => [String(product.id), {
    stockOnHand: product.stockOnHand,
    reservedStock: product.reservedStock,
  }]));
  const stems = Object.fromEntries(source.stems.map((stem) => [stem.id, {
    ...stem,
    updatedAt: stem.updatedAt.toISOString(),
  }]));
  const orderRecords = Object.fromEntries(orders.map((order) => [String(order.id), {
    ...order,
    scheduledDate: order.scheduledDate ?? null,
    createdAt: order.createdAt.toISOString(),
    updatedAt: order.updatedAt.toISOString(),
  }]));
  const productNames = new Map(source.products.map((product) => [product.id, product.name]));
  const movements = source.movements
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .map((movement) => ({
      ...movement,
      productName: productNames.get(movement.productId) ?? "Archived product",
      createdAt: movement.createdAt.toISOString(),
    }));
  const settings = source.settings[0] ?? {
    storeName: "Foli FLORA",
    contactEmail: "",
    contactPhone: "",
    currency: "DZD",
    deliveryFeeDzd: 0,
    lowStockThreshold: 5,
    featuredProductIds: null,
  };
  const firebaseState = {
    inventory,
    stems,
    orders: orderRecords,
    movements,
    settings: {
      storeName: settings.storeName,
      contactEmail: settings.contactEmail,
      contactPhone: settings.contactPhone,
      currency: settings.currency,
      deliveryFeeDzd: settings.deliveryFeeDzd,
      lowStockThreshold: settings.lowStockThreshold,
      featuredProductIds: settings.featuredProductIds,
    },
    nextOrderId: Math.max(0, ...source.orders.map((order) => order.id)) + 1,
    nextMovementId: Math.max(0, ...source.movements.map((movement) => movement.id)) + 1,
  };

  return {
    formatVersion: 1,
    exportedAt: new Date().toISOString(),
    counts: {
      categories: source.categories.length,
      products: source.products.length,
      orders: source.orders.length,
      orderItems: source.orderItems.length,
      stems: source.stems.length,
      stockMovements: source.movements.length,
    },
    issues,
    source: {
      categories: source.categories,
      products: source.products,
      orders: source.orders,
      orderItems: source.orderItems,
      stems: source.stems,
      stockMovements: source.movements,
      settings: source.settings,
    },
    catalog,
    firebaseState,
  };
}

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Set ${name} in the local migration environment before using --apply.`);
  return value;
}

function base64Url(input: string | Buffer): string {
  return Buffer.from(input).toString("base64url");
}

async function firebaseToken(): Promise<string> {
  let email = process.env.FIREBASE_SERVICE_ACCOUNT_EMAIL?.trim();
  let privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n");
  const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (serviceAccountJson) {
    try {
      const account = JSON.parse(serviceAccountJson) as { client_email?: unknown; private_key?: unknown };
      if (typeof account.client_email !== "string" || typeof account.private_key !== "string") {
        throw new Error();
      }
      email = account.client_email;
      privateKey = account.private_key;
    } catch {
      throw new Error("FIREBASE_SERVICE_ACCOUNT_JSON is invalid or lacks client_email/private_key.");
    }
  }
  if (!email || !privateKey) {
    throw new Error("Set FIREBASE_SERVICE_ACCOUNT_JSON (or both split service-account variables) in the migration environment.");
  }
  const issued = Math.floor(Date.now() / 1000);
  const unsigned = `${base64Url(JSON.stringify({ alg: "RS256", typ: "JWT" }))}.${base64Url(JSON.stringify({
    iss: email,
    scope: "https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/firebase.database",
    aud: "https://oauth2.googleapis.com/token",
    iat: issued,
    exp: issued + 3600,
  }))}`;
  const signer = createSign("RSA-SHA256");
  signer.update(unsigned);
  const assertion = `${unsigned}.${signer.sign(privateKey).toString("base64url")}`;
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });
  const result = await response.json() as { access_token?: string; error?: string };
  if (!response.ok || !result.access_token) throw new Error(`Could not authenticate with Firebase${result.error ? `: ${result.error}` : "."}`);
  return result.access_token;
}

async function getJsonBin(): Promise<unknown> {
  const response = await fetch(catalogUrl(required("JSONBIN_BIN_ID")), {
    headers: { "X-Master-Key": required("JSONBIN_MASTER_KEY") },
  });
  if (!response.ok) throw new Error(`Could not read target JSONBin (${response.status}); no provider write was attempted.`);
  const payload = await response.json() as { record?: unknown };
  return payload.record ?? payload;
}

async function getFirebase(token: string): Promise<{ value: unknown; etag: string }> {
  const response = await fetch(firebaseUrl(required("FIREBASE_DATABASE_URL")), {
    headers: { Authorization: `Bearer ${token}`, "X-Firebase-ETag": "true" },
  });
  if (!response.ok) throw new Error(`Could not read target Firebase data (${response.status}); no provider write was attempted.`);
  return { value: await response.json(), etag: response.headers.get("ETag") ?? "null_etag" };
}

function hasCatalogData(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const catalog = value as { products?: unknown; categories?: unknown };
  return (Array.isArray(catalog.products) && catalog.products.length > 0)
    || (Array.isArray(catalog.categories) && catalog.categories.length > 0);
}

function hasFirebaseData(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const state = value as Record<string, unknown>;
  const orders = state.orders && typeof state.orders === "object" ? Object.keys(state.orders as object).length : 0;
  const movements = Array.isArray(state.movements) ? state.movements.length : 0;
  const inventory = state.inventory && typeof state.inventory === "object" ? Object.keys(state.inventory as object).length : 0;
  const stems = state.stems && typeof state.stems === "object"
    ? Object.values(state.stems as Record<string, { stockOnHand?: number; reservedStock?: number }>)
      .some((stem) => (stem.stockOnHand ?? 0) !== 0 || (stem.reservedStock ?? 0) !== 0)
    : false;
  return orders > 0 || movements > 0 || inventory > 0 || stems;
}

function normalizeForComparison(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(normalizeForComparison);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>)
      .filter(([, item]) => item !== null)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, item]) => [key, normalizeForComparison(item)]));
  }
  return value;
}

function recordsMatch(left: unknown, right: unknown): boolean {
  return JSON.stringify(normalizeForComparison(left)) === JSON.stringify(normalizeForComparison(right));
}

function cloudinarySignature(parameters: Record<string, string>, secret: string): string {
  const serialized = Object.keys(parameters).sort().map((key) => `${key}=${parameters[key]}`).join("&");
  return createHash("sha1").update(`${serialized}${secret}`).digest("hex");
}

async function uploadCloudinary(bytes: Uint8Array, filename: string, publicId: string): Promise<string> {
  const cloud = required("CLOUDINARY_CLOUD_NAME");
  const apiKey = required("CLOUDINARY_API_KEY");
  const secret = required("CLOUDINARY_API_SECRET");
  const timestamp = String(Math.floor(Date.now() / 1000));
  const fields = { overwrite: "false", public_id: publicId, timestamp };
  const form = new FormData();
  const blobBytes = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(blobBytes).set(bytes);
  form.append("file", new Blob([blobBytes]), filename);
  form.append("api_key", apiKey);
  form.append("signature", cloudinarySignature(fields, secret));
  for (const [key, value] of Object.entries(fields)) form.append(key, value);
  const response = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloud)}/image/upload`, {
    method: "POST",
    body: form,
  });
  const result = await response.json() as { secure_url?: string; error?: { message?: string } };
  if (!response.ok || !result.secure_url) {
    throw new Error(`Cloudinary rejected ${filename} without overwriting an existing asset${result.error?.message ? `: ${result.error.message}` : "."}`);
  }
  return result.secure_url;
}

async function verifyCloudinaryAsset(publicId: string, cloudName: string): Promise<string> {
  const encodedPublicId = publicId.split("/").map(encodeURIComponent).join("/");
  const url = `https://res.cloudinary.com/${encodeURIComponent(cloudName)}/image/upload/${encodedPublicId}`;
  const response = await fetch(url, { method: "HEAD" });
  if (!response.ok) throw new Error(`Expected Cloudinary asset was not found (${response.status}): ${publicId}`);
  return url;
}

async function readImage(source: string): Promise<{ bytes: Uint8Array; filename: string }> {
  const origin = process.env.LEGACY_STORE_ORIGIN;
  if (source.startsWith("data:")) {
    const response = await fetch(source);
    if (!response.ok) throw new Error("A stored data image could not be decoded.");
    return { bytes: new Uint8Array(await response.arrayBuffer()), filename: "legacy-image.png" };
  }
  let url: URL | null = null;
  try {
    url = new URL(source, origin);
  } catch {
    url = null;
  }
  if (url?.protocol === "http:" || url?.protocol === "https:") {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Could not download an existing image (${response.status}): ${url.pathname}`);
    const contentType = response.headers.get("content-type")?.split(";")[0] ?? "";
    if (!contentType.startsWith("image/")) throw new Error(`An existing image URL did not return an image: ${url.pathname}`);
    return {
      bytes: new Uint8Array(await response.arrayBuffer()),
      filename: path.basename(url.pathname) || "legacy-image",
    };
  }
  const basename = path.basename(source);
  const candidate = path.resolve(workspaceRoot, "artifacts/foli-flora-store/public/assets", basename);
  return { bytes: new Uint8Array(await readFile(candidate)), filename: basename };
}

async function migrateImages(exported: ReturnType<typeof serializeExport>, skipUploads: boolean): Promise<void> {
  const publicAssetDirectory = path.resolve(workspaceRoot, "artifacts/foli-flora-store/public/assets");
  const cloudName = required("CLOUDINARY_CLOUD_NAME");
  const uploadAssets = async (directory: string): Promise<void> => {
    const entries = await readdir(directory, { withFileTypes: true });
    for (const entry of entries) {
      const absolute = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        await uploadAssets(absolute);
        continue;
      }
      if (!entry.isFile() || !imageExtensions.has(path.extname(entry.name).toLowerCase())) continue;
      const relative = path.relative(publicAssetDirectory, absolute).split(path.sep).join("/");
      const publicId = `foli-flora/storefront/${relative.replace(/\.[^.]+$/, "")}`;
      if (skipUploads) {
        await verifyCloudinaryAsset(publicId, cloudName);
      } else {
        await uploadCloudinary(new Uint8Array(await readFile(absolute)), entry.name, publicId);
      }
    }
  };
  await uploadAssets(publicAssetDirectory);

  const faviconPath = path.resolve(workspaceRoot, "artifacts/foli-flora-store/public/favicon.svg");
  if (skipUploads) {
    await verifyCloudinaryAsset("foli-flora/storefront/favicon", cloudName);
  } else {
    const favicon = await readFile(faviconPath);
    await uploadCloudinary(new Uint8Array(favicon), "favicon.svg", "foli-flora/storefront/favicon");
  }

  const motionImageNames = ["left-bouquet", "right-bouquet", "arm-extension", "right-arm-extension"];
  for (const imageName of motionImageNames) {
    const url = `https://res.cloudinary.com/${encodeURIComponent(cloudName)}/image/upload/foli-flora/storefront/hero-motion/images/${imageName}`;
    const response = await fetch(url, { method: "HEAD" });
    if (!response.ok) throw new Error(`Cloudinary could not serve migrated motion artwork ${imageName} (${response.status}).`);
  }

  const productById = new Map(exported.catalog.products.map((product) => [product.id, product]));
  const sourceProducts = exported.source.products;
  for (const sourceProduct of sourceProducts) {
    const product = productById.get(sourceProduct.id);
    if (!product) continue;
    product.images = [];
    for (let index = 0; index < sourceProduct.images.length; index += 1) {
      const publicId = `product-${sourceProduct.id}-${index + 1}`;
      if (skipUploads) {
        product.images.push(await verifyCloudinaryAsset(publicId, cloudName));
      } else {
        const downloaded = await readImage(sourceProduct.images[index]);
        product.images.push(await uploadCloudinary(downloaded.bytes, downloaded.filename, publicId));
      }
    }
  }

  for (const asset of ["atelier-vase", "box-saffron", "bouquet-terracotta", "atelier-bouquet-keepsake", "foli-flora-wordmark", "foli-flora-wordmark-white", "foli-flora-wordmark-atelier", "favicon"]) {
    const url = `https://res.cloudinary.com/${encodeURIComponent(cloudName)}/image/upload/foli-flora/storefront/${asset}`;
    const response = await fetch(url, { method: "HEAD" });
    if (!response.ok) throw new Error(`Cloudinary could not serve migrated storefront artwork ${asset} (${response.status}).`);
  }
}

async function migrateProviders(exported: ReturnType<typeof serializeExport>, token: string, targetEtag: string): Promise<void> {
  const binId = required("JSONBIN_BIN_ID");
  const headers = {
    "X-Master-Key": required("JSONBIN_MASTER_KEY"),
    "X-Access-Key": required("JSONBIN_ACCESS_KEY"),
    "Content-Type": "application/json",
  };
  const catalogResponse = await fetch(`https://api.jsonbin.io/v3/b/${encodeURIComponent(binId)}`, {
    method: "PUT",
    headers,
    body: JSON.stringify(exported.catalog),
  });
  if (!catalogResponse.ok) {
    const body = await catalogResponse.text();
    let providerMessage = "";
    try {
      const parsed = JSON.parse(body) as { message?: unknown; error?: unknown };
      const value = typeof parsed.message === "string" ? parsed.message : parsed.error;
      if (typeof value === "string") providerMessage = value;
    } catch {
      providerMessage = body;
    }
    const detail = providerMessage
      .replace(/[\r\n\t]+/g, " ")
      .replace(/\s{2,}/g, " ")
      .slice(0, 240);
    throw new Error(`JSONBin catalog migration failed (${catalogResponse.status})${detail ? `: ${detail}` : ""}. Firebase was not changed.`);
  }

  const response = await fetch(firebaseUrl(required("FIREBASE_DATABASE_URL")), {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      "if-match": targetEtag,
    },
    body: JSON.stringify(exported.firebaseState),
  });
  if (!response.ok) {
    throw new Error(`Firebase migration failed (${response.status}) after JSONBin was updated. Restore the target backup before retrying.`);
  }
}

async function verifyProviders(expected: ReturnType<typeof serializeExport>, token: string): Promise<void> {
  const [catalogValue, firebase] = await Promise.all([getJsonBin(), getFirebase(token)]);
  const catalog = catalogValue && typeof catalogValue === "object" && "record" in catalogValue
    ? (catalogValue as { record: unknown }).record
    : catalogValue;
  const actualCatalog = catalog && typeof catalog === "object"
    ? catalog as { categories?: unknown[]; products?: Array<{ images?: string[] }> }
    : {};
  const actualState = firebase.value && typeof firebase.value === "object"
    ? firebase.value as {
      orders?: Record<string, unknown>;
      inventory?: Record<string, unknown>;
      stems?: Record<string, unknown>;
      movements?: unknown[];
      settings?: unknown;
      nextOrderId?: number;
      nextMovementId?: number;
    }
    : {};
  const orderEntries = Object.entries(actualState.orders ?? {}).filter(([, order]) => order !== null && typeof order === "object");
  const inventoryEntries = Object.entries(actualState.inventory ?? {}).filter(([, inventory]) => inventory !== null && typeof inventory === "object");
  const actualOrders = Object.fromEntries(orderEntries.map(([key, order]) => {
    const id = (order as { id?: unknown }).id;
    return [typeof id === "number" || typeof id === "string" ? String(id) : key, order];
  }));
  const actualFirebaseState = {
    inventory: Object.fromEntries(inventoryEntries),
    stems: actualState.stems ?? {},
    orders: actualOrders,
    movements: actualState.movements ?? [],
    settings: actualState.settings ?? {},
    nextOrderId: actualState.nextOrderId,
    nextMovementId: actualState.nextMovementId,
  };
  const expectedCounts = expected.counts;
  const actualCounts = {
    categories: actualCatalog.categories?.length ?? 0,
    products: actualCatalog.products?.length ?? 0,
    orders: orderEntries.length,
    orderItems: orderEntries.reduce<number>((count, [, order]) => {
      const items = (order as { items?: unknown }).items;
      return count + (Array.isArray(items) ? items.length : 0);
    }, 0),
    inventory: inventoryEntries.length,
    stems: Object.keys(actualState.stems ?? {}).length,
    stockMovements: actualState.movements?.length ?? 0,
  };
  const badImageUrls = (actualCatalog.products ?? []).reduce((count, product) =>
    count + (product.images ?? []).filter((image) => !image.startsWith("https://res.cloudinary.com/")).length, 0);
  const mismatches = Object.keys(expectedCounts).filter((key) => actualCounts[key as keyof typeof actualCounts] !== expectedCounts[key as keyof typeof expectedCounts]);
  if (actualCounts.inventory !== expectedCounts.products) mismatches.push("inventory");
  if (badImageUrls) mismatches.push("productImageUrls");
  const actualCategories = [...(actualCatalog.categories ?? [])].sort((left, right) =>
    Number((left as { id?: unknown }).id) - Number((right as { id?: unknown }).id));
  const actualProducts = [...(actualCatalog.products ?? [])].sort((left, right) =>
    Number((left as { id?: unknown }).id) - Number((right as { id?: unknown }).id));
  const expectedCategories = [...expected.catalog.categories].sort((left, right) => left.id - right.id);
  const expectedProducts = [...expected.catalog.products].sort((left, right) => left.id - right.id);
  const catalogFieldDifferences = (expectedRows: Array<{ id: number }>, actualRows: unknown[]) =>
    expectedRows.flatMap((expectedRow) => {
      const actualRow = actualRows.find((row) => row && typeof row === "object"
        && Number((row as { id?: unknown }).id) === expectedRow.id) as Record<string, unknown> | undefined;
      const expectedValues = expectedRow as unknown as Record<string, unknown>;
      const fields = [...new Set([...Object.keys(expectedValues), ...Object.keys(actualRow ?? {})])]
        .filter((field) => !recordsMatch(expectedValues[field], actualRow?.[field]));
      return fields.length ? [{ id: expectedRow.id, fields }] : [];
    });
  const categoryDifferences = catalogFieldDifferences(expectedCategories, actualCategories);
  const productDifferences = catalogFieldDifferences(expectedProducts, actualProducts);
  if (categoryDifferences.length) mismatches.push("categoryContents");
  if (productDifferences.length) mismatches.push("productContents");
  if (!recordsMatch(actualFirebaseState, expected.firebaseState)) mismatches.push("firebaseContents");
  if (mismatches.length) {
    const expectedOrderIds = Object.keys(expected.firebaseState.orders);
    const actualOrderIds = orderEntries.map(([key, order]) => {
      const id = (order as { id?: unknown }).id;
      return typeof id === "number" || typeof id === "string" ? String(id) : key;
    });
    const expectedInventoryIds = Object.keys(expected.firebaseState.inventory);
    const actualInventoryIds = inventoryEntries.map(([id]) => id);
    const difference = (actual: string[], expected: string[]) => ({
      extra: actual.filter((id) => !expected.includes(id)),
      missing: expected.filter((id) => !actual.includes(id)),
    });
    throw new Error(`Provider reconciliation failed. Mismatches: ${mismatches.join(", ")}. Expected ${JSON.stringify({...expectedCounts, inventory: expectedCounts.products})}; found ${JSON.stringify(actualCounts)}; order ID differences ${JSON.stringify(difference(actualOrderIds, expectedOrderIds))}; inventory ID differences ${JSON.stringify(difference(actualInventoryIds, expectedInventoryIds))}; category field differences ${JSON.stringify(categoryDifferences)}; product field differences ${JSON.stringify(productDifferences)}; non-Cloudinary product image URLs: ${badImageUrls}. Keep both legacy systems intact.`);
  }
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const source = await readSource(args.sourceData);
  const exported = serializeExport(source);
  await writePrivateJson(args.sourceBackup, exported);
  console.info(`Source records: ${JSON.stringify(exported.counts)}`);
  if (exported.issues.length) {
    console.error(`Source checks found issues: ${exported.issues.join(" ")}`);
    if (args.apply) throw new Error("Resolve source-data inconsistencies before applying a migration.");
  }
  if (args.verifyOnly) {
    await migrateImages(exported, true);
    const firebaseAccessToken = await firebaseToken();
    await verifyProviders(exported, firebaseAccessToken);
    console.info("Provider content, record counts, and product image URLs match the source export.");
    return;
  }
  if (!args.apply) {
    if (args.targetBackup) {
      const firebaseAccessToken = await firebaseToken();
      const [currentCatalog, currentFirebase] = await Promise.all([
        getJsonBin(),
        getFirebase(firebaseAccessToken),
      ]);
      await writePrivateJson(args.targetBackup, {
        formatVersion: 1,
        savedAt: new Date().toISOString(),
        jsonbin: currentCatalog,
        firebase: currentFirebase.value,
      });
      console.info("Target provider backup created; no provider data or images were changed.");
    }
    console.info("Dry run only. No provider data or images were changed. Review the private source and target exports before using --apply.");
    return;
  }
  const hasRelativeLegacyImage = source.products.some((product) => product.images.some((image) =>
    !image.startsWith("data:") && !/^https?:\/\//i.test(image) && !image.startsWith("/assets/") && !image.startsWith("assets/"),
  ));
  if (hasRelativeLegacyImage) required("LEGACY_STORE_ORIGIN");
  const firebaseAccessToken = await firebaseToken();
  const [currentCatalog, currentFirebase] = await Promise.all([
    getJsonBin(),
    getFirebase(firebaseAccessToken),
  ]);
  const targetCatalog = currentCatalog && typeof currentCatalog === "object" && "record" in currentCatalog
    ? (currentCatalog as { record: unknown }).record
    : currentCatalog;
  if (!args.replaceTarget && (hasCatalogData(targetCatalog) || hasFirebaseData(currentFirebase.value))) {
    throw new Error("The target providers already contain store data. Save a separate target backup, review it, then choose whether --replace-target is safe.");
  }
  await writePrivateJson(args.targetBackup!, {
    formatVersion: 1,
    savedAt: new Date().toISOString(),
    jsonbin: currentCatalog,
    firebase: currentFirebase.value,
  });

  if (args.skipImageUpload) {
    console.info("Reusing existing Cloudinary assets after checking their public delivery URLs.");
  }
  await migrateImages(exported, args.skipImageUpload);
  await migrateProviders(exported, firebaseAccessToken, currentFirebase.etag);
  await verifyProviders(exported, firebaseAccessToken);
  console.info("Provider record counts and migrated product image URLs match the source export. Keep both backups and the legacy services until acceptance checks and final review pass.");
}

main()
  .catch((cause: unknown) => {
    console.error(cause instanceof Error ? cause.message : "Migration stopped.");
    process.exitCode = 1;
  })
  .finally(() => pool.end());
