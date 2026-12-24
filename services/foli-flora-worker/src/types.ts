import type { BouquetBuilderSettings, ProductColor } from "@workspace/api-zod";

export type Category = {
  id: number;
  name: string;
  slug: string;
  description: string;
  isActive: boolean;
};

export type CatalogProduct = {
  id: number;
  categoryId: number;
  slug: string;
  sku: string | null;
  name: string;
  description: string;
  priceDzd: number;
  images: string[];
  isActive: boolean;
  colorSelectionEnabled: boolean;
  availableColors: ProductColor[];
  createdAt: string;
  updatedAt: string;
};

export type Catalog = {
  categories: Category[];
  products: CatalogProduct[];
  revision: number;
};

export type Stem = {
  id: string;
  name: string;
  variety: string;
  category: string;
  unitPriceDzd: number;
  color: string;
  imageUrl?: string | null;
  imageUrls?: string[];
  stockOnHand: number;
  reservedStock: number;
  isActive: boolean;
  updatedAt: string;
};

export type InventoryCount = {
  stockOnHand: number;
  reservedStock: number;
};

export type StockMovement = {
  id: number;
  productId: number;
  productName: string;
  orderId: number | null;
  movementType: string;
  quantity: number;
  note: string;
  createdAt: string;
};

export type OrderLine = {
  productId: number | null;
  productName: string;
  unitPriceDzd: number;
  quantity: number;
  selectedColor?: ProductColor;
  customDetails?: Record<string, unknown>;
  flowerDetails?: Record<string, unknown>;
};

export type StoreOrder = {
  id: number;
  orderNumber: string;
  status: "pending" | "confirmed" | "rejected" | "preparing" | "ready" | "delivered" | "cancelled";
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  deliveryAddress: string;
  fulfillment: "delivery" | "pickup";
  scheduledDate: string | null;
  deliveryDate?: string | null;
  customerMessage: string;
  totalDzd: number;
  items: OrderLine[];
  createdAt: string;
  updatedAt: string;
};

export type StoreSettings = {
  storeName: string;
  contactEmail: string;
  contactPhone: string;
  currency: string;
  deliveryFeeDzd: number;
  lowStockThreshold: number;
  featuredProductIds: number[] | null;
  heroFlowerBagVideoUrl: string | null;
  heroFloralEditVideoUrl: string | null;
  bouquetBuilder: BouquetBuilderSettings;
};

export type StoreState = {
  inventory: Record<string, InventoryCount>;
  stems: Record<string, Stem>;
  orders: Record<string, StoreOrder>;
  movements: StockMovement[];
  settings: StoreSettings;
  nextOrderId: number;
  nextMovementId: number;
};

export interface Env {
  JSONBIN_BIN_ID: string;
  JSONBIN_MASTER_KEY: string;
  JSONBIN_ACCESS_KEY: string;
  FIREBASE_DATABASE_URL: string;
  FIREBASE_SERVICE_ACCOUNT_JSON?: string;
  FIREBASE_SERVICE_ACCOUNT_EMAIL?: string;
  FIREBASE_PRIVATE_KEY?: string;
  ADMIN_PASSWORD: string;
  SESSION_SECRET: string;
  CLOUDINARY_CLOUD_NAME: string;
  CLOUDINARY_API_KEY: string;
  CLOUDINARY_API_SECRET: string;
  PUBLIC_SITE_ORIGIN: string;
  DEV_PREVIEW_ORIGIN?: string;
  COOKIE_DOMAIN?: string;
  SESSION_COOKIE_SAMESITE?: string;
  CATALOG_LOCK: DurableObjectNamespace;
  ADMIN_RATE_LIMITER: DurableObjectNamespace;
}

export interface DurableObjectNamespace {
  idFromName(name: string): DurableObjectId;
  get(id: DurableObjectId): DurableObjectStub;
}
export interface DurableObjectId {}
export interface DurableObjectStub {
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
}

export type DurableEnv = Pick<Env, "JSONBIN_BIN_ID" | "JSONBIN_MASTER_KEY" | "JSONBIN_ACCESS_KEY">;
