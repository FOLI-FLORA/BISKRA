import { DEFAULT_STEMS } from "./stems";
import { DEFAULT_BOUQUET_BUILDER_SETTINGS, normalizeBouquetBuilderSettings } from "./bouquet-builder";
import type { Env, StoreSettings, StoreState } from "./types";

const DEFAULT_SETTINGS: StoreSettings = {
  storeName: "Foli FLORA",
  contactEmail: "",
  contactPhone: "",
  currency: "DZD",
  deliveryFeeDzd: 0,
  lowStockThreshold: 5,
  featuredProductIds: null,
  heroFlowerBagVideoUrl: null,
  heroFloralEditVideoUrl: null,
  bouquetBuilder: DEFAULT_BOUQUET_BUILDER_SETTINGS,
};

let cachedToken: { value: string; expiresAt: number } | null = null;

function serviceAccountCredentials(env: Env): { email: string; privateKey: string } {
  if (env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    try {
      const account = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_JSON) as {
        client_email?: unknown;
        private_key?: unknown;
      };
      if (typeof account.client_email === "string" && typeof account.private_key === "string") {
        return { email: account.client_email, privateKey: account.private_key };
      }
    } catch {
      throw new Error("Firebase service-account JSON is invalid.");
    }
    throw new Error("Firebase service-account JSON must include client_email and private_key.");
  }

  const email = env.FIREBASE_SERVICE_ACCOUNT_EMAIL;
  const privateKey = env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n");
  if (!email || !privateKey) throw new Error("Firebase service-account configuration is missing.");
  return { email, privateKey };
}

function base64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

function encodeJson(value: unknown): string {
  return base64Url(new TextEncoder().encode(JSON.stringify(value)));
}

async function getFirebaseAccessToken(env: Env): Promise<string> {
  const serviceAccount = serviceAccountCredentials(env);
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) return cachedToken.value;

  const issuedAt = Math.floor(Date.now() / 1000);
  const assertionHeader = encodeJson({ alg: "RS256", typ: "JWT" });
  const assertionClaims = encodeJson({
    iss: serviceAccount.email,
    scope: "https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/firebase.database",
    aud: "https://oauth2.googleapis.com/token",
    iat: issuedAt,
    exp: issuedAt + 3600,
  });
  const unsigned = `${assertionHeader}.${assertionClaims}`;
  const pem = serviceAccount.privateKey
    .replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g, "");
  const keyBytes = Uint8Array.from(atob(pem), (character) => character.charCodeAt(0));
  const key = await crypto.subtle.importKey(
    "pkcs8",
    keyBytes,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = new Uint8Array(await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    key,
    new TextEncoder().encode(unsigned),
  ));
  const assertion = `${unsigned}.${base64Url(signature)}`;
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });
  const result = await response.json() as { access_token?: string; expires_in?: number; error?: string };
  if (!response.ok || !result.access_token) {
    throw new Error(`Firebase authorization failed${result.error ? `: ${result.error}` : "."}`);
  }
  cachedToken = {
    value: result.access_token,
    expiresAt: Date.now() + Math.max(60, result.expires_in ?? 3600) * 1000,
  };
  return result.access_token;
}

function emptyState(): StoreState {
  const now = new Date().toISOString();
  const stems = Object.fromEntries(DEFAULT_STEMS.map((stem) => [stem.id, {
    ...stem,
    stockOnHand: 0,
    reservedStock: 0,
    isActive: true,
    updatedAt: now,
  }]));
  return {
    inventory: {},
    stems,
    orders: {},
    movements: [],
    settings: DEFAULT_SETTINGS,
    nextOrderId: 1,
    nextMovementId: 1,
  };
}

function normalizeRecord<T>(input: unknown, fallback: Record<string, T>): Record<string, T> {
  if (!input || typeof input !== "object") return fallback;
  return Object.fromEntries(Object.entries(input as Record<string, unknown>)
    .filter(([, value]) => value !== null && typeof value === "object")) as Record<string, T>;
}

function normalizeState(input: unknown): StoreState {
  const defaults = emptyState();
  if (!input || typeof input !== "object") return defaults;
  const value = input as Partial<StoreState>;
  return {
    ...defaults,
    ...value,
    inventory: normalizeRecord(value.inventory, defaults.inventory),
    stems: Object.fromEntries(Object.entries({ ...defaults.stems, ...(value.stems ?? {}) }).map(([id, stem]) => [
      id,
      {
        ...stem,
        imageUrls: Array.isArray(stem.imageUrls)
          ? stem.imageUrls.slice(0, 10)
          : stem.imageUrl ? [stem.imageUrl] : [],
        isActive: stem.isActive !== false,
      },
    ])),
    orders: normalizeRecord(value.orders, defaults.orders),
    movements: value.movements ?? defaults.movements,
    settings: {
      ...DEFAULT_SETTINGS,
      ...(value.settings ?? {}),
      bouquetBuilder: normalizeBouquetBuilderSettings(value.settings?.bouquetBuilder),
    },
    nextOrderId: value.nextOrderId ?? defaults.nextOrderId,
    nextMovementId: value.nextMovementId ?? defaults.nextMovementId,
  };
}

function databaseUrl(env: Env): string {
  if (!env.FIREBASE_DATABASE_URL) throw new Error("Firebase database URL is not configured.");
  return `${env.FIREBASE_DATABASE_URL.replace(/\/+$/, "")}/store.json`;
}

function databaseNodeUrl(env: Env, path: string): string {
  if (!env.FIREBASE_DATABASE_URL) throw new Error("Firebase database URL is not configured.");
  const nodePath = path.split("/").filter(Boolean).map(encodeURIComponent).join("/");
  if (!nodePath || nodePath.split("/").some((segment) => segment === "." || segment === "..")) {
    throw new Error("Firebase node path is invalid.");
  }
  return `${env.FIREBASE_DATABASE_URL.replace(/\/+$/, "")}/${nodePath}.json`;
}

export async function transactFirebaseNode<T>(
  env: Env,
  path: string,
  update: (current: unknown) => { next: unknown; result: T },
): Promise<T> {
  const url = databaseNodeUrl(env, path);
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const token = await getFirebaseAccessToken(env);
    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}`, "X-Firebase-ETag": "true" },
    });
    if (!response.ok) throw new Error(`Firebase read failed (${response.status}).`);
    const current: unknown = await response.json();
    const etag = response.headers.get("ETag") ?? "null_etag";
    const { next, result } = update(current);
    const write = await fetch(url, {
      method: next === null ? "DELETE" : "PUT",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        "if-match": etag,
      },
      ...(next === null ? {} : { body: JSON.stringify(next) }),
    });
    if (write.status === 412) continue;
    if (!write.ok) throw new Error(`Firebase write failed (${write.status}).`);
    return result;
  }
  throw new Error("Firebase state changed too often; retry this request.");
}

export async function withFirebaseLease<T>(
  env: Env,
  path: string,
  operation: () => Promise<T>,
  waitTimeoutMs = 30_000,
): Promise<T> {
  const ownerId = crypto.randomUUID();
  const deadline = Date.now() + waitTimeoutMs;
  let acquired = false;
  while (Date.now() < deadline) {
    acquired = await transactFirebaseNode(env, path, (current) => {
      const lock = current && typeof current === "object"
        ? current as { ownerId?: unknown; expiresAt?: unknown }
        : null;
      const heldByOther = lock
        && typeof lock.ownerId === "string"
        && lock.ownerId !== ownerId
        && typeof lock.expiresAt === "number"
        && lock.expiresAt > Date.now();
      return heldByOther
        ? { next: lock, result: false }
        : { next: { ownerId, expiresAt: Date.now() + 5 * 60_000 }, result: true };
    });
    if (acquired) break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  if (!acquired) throw new Error("The catalog is busy. Retry the change.");

  try {
    return await operation();
  } finally {
    await transactFirebaseNode(env, path, (current) => {
      const lock = current && typeof current === "object"
        ? current as { ownerId?: unknown }
        : null;
      return lock?.ownerId === ownerId
        ? { next: null, result: undefined }
        : { next: current, result: undefined };
    });
  }
}

async function readStateWithEtag(env: Env): Promise<{ state: StoreState; etag: string }> {
  const token = await getFirebaseAccessToken(env);
  const response = await fetch(databaseUrl(env), {
    headers: { Authorization: `Bearer ${token}`, "X-Firebase-ETag": "true" },
  });
  if (!response.ok) throw new Error(`Firebase read failed (${response.status}).`);
  return {
    state: normalizeState(await response.json()),
    etag: response.headers.get("ETag") ?? "null_etag",
  };
}

export async function readStoreState(env: Env): Promise<StoreState> {
  return (await readStateWithEtag(env)).state;
}

export async function transactStoreState<T>(
  env: Env,
  update: (current: StoreState) => { next: StoreState; result: T },
): Promise<T> {
  const token = await getFirebaseAccessToken(env);
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const { state, etag } = await readStateWithEtag(env);
    const { next, result } = update(state);
    const response = await fetch(databaseUrl(env), {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        "if-match": etag,
      },
      body: JSON.stringify(next),
    });
    if (response.status === 412) continue;
    if (!response.ok) throw new Error(`Firebase write failed (${response.status}).`);
    return result;
  }
  throw new Error("Firebase state changed too often; retry this request.");
}

export function defaultStoreSettings(): StoreSettings {
  return { ...DEFAULT_SETTINGS };
}
