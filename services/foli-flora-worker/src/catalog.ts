import { withFirebaseLease } from "./firebase";
import type { Catalog, CatalogProduct, Category, DurableEnv, DurableObjectStub, Env } from "./types";

const EMPTY_CATALOG: Catalog = { categories: [], products: [], revision: 0 };
const CORE_CATEGORY_NAME = "Bouquet du jour";
const CORE_CATEGORY_SLUG = "bouquet-du-jour";

type CatalogCommand =
  | { action: "create-category"; data: Omit<Category, "id" | "isActive"> }
  | { action: "update-category"; id: number; data: Partial<Category> }
  | { action: "delete-category"; id: number }
  | { action: "create-product"; data: Omit<CatalogProduct, "id" | "createdAt" | "updatedAt"> }
  | { action: "update-product"; id: number; data: Partial<CatalogProduct> }
  | { action: "archive-product"; id: number };

function error(status: number, message: string): Response {
  return Response.json({ error: message }, { status });
}

function normalizeCatalog(value: unknown): Catalog {
  if (!value || typeof value !== "object") return EMPTY_CATALOG;
  const raw = value as Partial<Catalog>;
  if (!Array.isArray(raw.categories) || !Array.isArray(raw.products)) {
    throw new Error("JSONBin catalog must contain products and categories arrays.");
  }
  return {
    categories: raw.categories,
    products: raw.products.map((product) => ({
      ...product,
      colorSelectionEnabled: product.colorSelectionEnabled === true,
      availableColors: Array.isArray(product.availableColors) ? product.availableColors : [],
    })),
    revision: Number(raw.revision ?? 0),
  };
}

async function getLatest(env: DurableEnv): Promise<Catalog> {
  if (!env.JSONBIN_BIN_ID || !env.JSONBIN_MASTER_KEY) {
    throw new Error("JSONBin credentials are not configured on Replit.");
  }
  const response = await fetch(`https://api.jsonbin.io/v3/b/${encodeURIComponent(env.JSONBIN_BIN_ID)}/latest`, {
    headers: { "X-Master-Key": env.JSONBIN_MASTER_KEY },
  });
  if (!response.ok) {
    const hint = response.status === 400
      ? " Check that JSONBIN_BIN_ID is the ID of this saved bin and that JSONBIN_MASTER_KEY belongs to the same JSONBin account."
      : " Check the bin permissions and JSONBin credentials.";
    throw new Error(`JSONBin catalog read failed (${response.status}).${hint}`);
  }
  const payload = await response.json() as { record?: unknown };
  return normalizeCatalog(payload.record ?? payload);
}

async function save(env: DurableEnv, catalog: Catalog): Promise<void> {
  const response = await fetch(`https://api.jsonbin.io/v3/b/${encodeURIComponent(env.JSONBIN_BIN_ID)}`, {
    method: "PUT",
    headers: {
      "X-Master-Key": env.JSONBIN_MASTER_KEY,
      "X-Access-Key": env.JSONBIN_ACCESS_KEY,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(catalog),
  });
  if (!response.ok) throw new Error(`JSONBin catalog write failed (${response.status}); check the bin's update permission and JSONBIN_ACCESS_KEY.`);
}

function nextId(records: Array<{ id: number }>): number {
  return records.reduce((largest, record) => Math.max(largest, record.id), 0) + 1;
}

function applyCommand(catalog: Catalog, command: CatalogCommand): { catalog: Catalog; status: number; result: unknown } {
  const next = structuredClone(catalog);
  const timestamp = new Date().toISOString();
  switch (command.action) {
    case "create-category": {
      if (next.categories.some((item) => item.name.toLowerCase() === command.data.name.toLowerCase() || item.slug === command.data.slug)) {
        return { catalog, status: 409, result: { error: "A category with that name or link already exists." } };
      }
      const item: Category = { ...command.data, id: nextId(next.categories), isActive: true };
      next.categories.push(item);
      return { catalog: { ...next, revision: catalog.revision + 1 }, status: 201, result: item };
    }
    case "update-category": {
      const current = next.categories.find((item) => item.id === command.id);
      if (!current) return { catalog, status: 404, result: { error: "Category not found." } };
      const isCore = current.name === CORE_CATEGORY_NAME || current.slug === CORE_CATEGORY_SLUG;
      if (isCore && ((command.data.name && command.data.name !== current.name)
        || (command.data.slug && command.data.slug !== current.slug)
        || command.data.isActive === false)) {
        return { catalog, status: 409, result: { error: "The Bouquet du jour category is built in and cannot be renamed or hidden." } };
      }
      if (next.categories.some((item) => item.id !== command.id
        && ((command.data.name && item.name.toLowerCase() === command.data.name.toLowerCase())
          || (command.data.slug && item.slug === command.data.slug)))) {
        return { catalog, status: 409, result: { error: "A category with that name or link already exists." } };
      }
      Object.assign(current, command.data);
      return { catalog: { ...next, revision: catalog.revision + 1 }, status: 200, result: current };
    }
    case "delete-category": {
      const current = next.categories.find((item) => item.id === command.id);
      if (!current) return { catalog, status: 404, result: { error: "Category not found." } };
      if (current.name === CORE_CATEGORY_NAME || current.slug === CORE_CATEGORY_SLUG) {
        return { catalog, status: 409, result: { error: "The Bouquet du jour category is built in and cannot be deleted." } };
      }
      if (next.products.some((product) => product.categoryId === command.id)) {
        return { catalog, status: 409, result: { error: "Move or archive the category's products before removing it." } };
      }
      next.categories = next.categories.filter((item) => item.id !== command.id);
      return { catalog: { ...next, revision: catalog.revision + 1 }, status: 204, result: null };
    }
    case "create-product": {
      const category = next.categories.find((item) => item.id === command.data.categoryId && item.isActive);
      if (!category) return { catalog, status: 400, result: { error: "Choose an active category." } };
      if (next.products.some((item) => item.slug === command.data.slug || (command.data.sku && item.sku === command.data.sku))) {
        return { catalog, status: 409, result: { error: "A product with that link or SKU already exists." } };
      }
      next.products.push({
        ...command.data,
        id: nextId(next.products),
        createdAt: timestamp,
        updatedAt: timestamp,
      });
      return { catalog: { ...next, revision: catalog.revision + 1 }, status: 201, result: next.products.at(-1) };
    }
    case "update-product": {
      const current = next.products.find((item) => item.id === command.id);
      if (!current) return { catalog, status: 404, result: { error: "Product not found." } };
      if (command.data.categoryId !== undefined && !next.categories.some((item) => item.id === command.data.categoryId && item.isActive)) {
        return { catalog, status: 400, result: { error: "Choose an active category." } };
      }
      if (next.products.some((item) => item.id !== command.id
        && ((command.data.slug && item.slug === command.data.slug)
          || (command.data.sku && item.sku === command.data.sku)))) {
        return { catalog, status: 409, result: { error: "A product with that link or SKU already exists." } };
      }
      Object.assign(current, command.data, { updatedAt: timestamp });
      return { catalog: { ...next, revision: catalog.revision + 1 }, status: 200, result: current };
    }
    case "archive-product": {
      const current = next.products.find((item) => item.id === command.id);
      if (!current) return { catalog, status: 404, result: { error: "Product not found." } };
      current.isActive = false;
      current.updatedAt = timestamp;
      return { catalog: { ...next, revision: catalog.revision + 1 }, status: 200, result: current };
    }
  }
  return { catalog: { ...next, revision: catalog.revision + 1 }, status: 200, result: null };
}

export class CatalogLock {
  private queue: Promise<void> = Promise.resolve();

  constructor(_state: unknown, private readonly env: Env) {}

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname === "/catalog") {
      try {
        return Response.json(await getLatest(this.env));
      } catch (cause) {
        return error(503, cause instanceof Error ? cause.message : "Could not read the product catalog.");
      }
    }
    if (request.method !== "POST" || url.pathname !== "/catalog/mutate") {
      return error(404, "Not found.");
    }

    const operation = this.queue.then(async () => {
      try {
        return await withFirebaseLease(this.env, "_locks/catalog", async () => {
          const command = await request.json() as CatalogCommand;
          const current = await getLatest(this.env);
          const applied = applyCommand(current, command);
          if (applied.status >= 400) return Response.json(applied.result, { status: applied.status });
          await save(this.env, applied.catalog);
          return applied.status === 204
            ? new Response(null, { status: 204 })
            : Response.json(applied.result, { status: applied.status });
        });
      } catch (cause) {
        return error(503, cause instanceof Error ? cause.message : "Could not update the product catalog.");
      }
    });
    this.queue = operation.then(() => undefined, () => undefined);
    return operation;
  }
}

function catalogStub(env: Env): DurableObjectStub {
  const id = env.CATALOG_LOCK.idFromName("foli-flora-catalog");
  return env.CATALOG_LOCK.get(id);
}

export async function readCatalog(env: Env): Promise<Catalog> {
  const response = await catalogStub(env).fetch("https://catalog.internal/catalog");
  if (!response.ok) {
    const payload = await response.json() as { error?: string };
    throw Object.assign(new Error(payload.error ?? "Could not read the product catalog."), { status: response.status });
  }
  return response.json() as Promise<Catalog>;
}

export async function mutateCatalog(env: Env, command: CatalogCommand): Promise<Response> {
  const response = await catalogStub(env).fetch("https://catalog.internal/catalog/mutate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(command),
  });
  return response;
}
