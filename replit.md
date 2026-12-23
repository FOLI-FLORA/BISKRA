# Foli FLORA Flower Store

A luxury static storefront for Foli FLORA flower arrangements, keepsake gifts, product browsing, cart interactions, and checkout presentation.

## Run & Operate

- Install dependencies with `pnpm install --frozen-lockfile`.
- In Replit, start the managed workflow `artifacts/foli-flora-store: web` to open the storefront at `/`. It supplies the required `PORT` and `BASE_PATH` values.
- GitHub Pages hosts the storefront at `https://foli-flora.github.io/BISKRA/`; it calls the published Replit API at `https://foli-flora.replit.app`. The API uses JSONBin for products and categories, Firebase Realtime Database for settings, orders, and inventory, and Cloudinary for media. Admin sign-in requires the Replit API plus the `ADMIN_PASSWORD` and `SESSION_SECRET` Replit Secrets. Checkout saves pending orders and reserves stock; it does not take online payments.
- `pnpm --filter @workspace/foli-flora-store run dev` — run the storefront locally (the managed workflow provides `PORT` and `BASE_PATH`)
- `pnpm --filter @workspace/api-server run dev` — run the optional API server (the managed workflow provides its port)
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- Required API Replit Secrets: `FIREBASE_DATABASE_URL`, `FIREBASE_SERVICE_ACCOUNT_JSON`, `JSONBIN_BIN_ID`, `JSONBIN_MASTER_KEY`, `JSONBIN_ACCESS_KEY`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `ADMIN_PASSWORD`, and `SESSION_SECRET`. The non-secret `CLOUDINARY_CLOUD_NAME` environment variable must be set to the configured Cloudinary account name. Never store secret values in source control.

## Stack

- pnpm workspaces, Node.js 20, TypeScript 5.9
- API: Express 5 running the shared store API handler in Replit
- Store data: Firebase Realtime Database and JSONBin
- Media: Cloudinary
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)

## Where things live

- `artifacts/foli-flora-store/src/App.tsx` — storefront pages, product data, cart state, and checkout presentation
- `artifacts/foli-flora-store/src/index.css` — typography, theme tokens, and storefront animations
- `artifacts/foli-flora-store/public/assets/` — product and hero media
- `artifacts/api-server/` — published Replit API service
- `services/foli-flora-worker/` — shared API handler and Firebase/JSONBin/Cloudinary integration, executed by the Replit Express service (not deployed as a Cloudflare Worker)
- `lib/db/` — legacy PostgreSQL modules; not used by the active store API

## Architecture decisions

- Individual flower sales reuse the custom-bouquet stem inventory and reservation logic; keep one stock source for custom and standalone orders.
- Keep the storefront on GitHub Pages and the API on Replit. Keep Firebase, JSONBin, Cloudinary, admin-password, and session credentials in Replit Secrets; never expose them in browser code or move API traffic to Cloudflare Worker without the owner's request.

## Product

- Customers can browse products, buy individual flower stems, request custom bouquets, and place orders. Admins manage the catalog, stem stock, and order fulfillment.

## User preferences

- When the user provides a visual or HTML reference, preserve its design exactly. Add only requested functionality unless the user explicitly asks for a design change.

## Gotchas

_Populate as you build — sharp edges, "always run X before Y" rules._

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
