# Foli FLORA Flower Store

A luxury static storefront for Foli FLORA flower arrangements, keepsake gifts, product browsing, cart interactions, and checkout presentation.

## Run & Operate

- Install dependencies with `pnpm install --frozen-lockfile`.
- In Replit, start the managed workflow `artifacts/foli-flora-store: web` to open the storefront at `/`. It supplies the required `PORT` and `BASE_PATH` values.
- The storefront loads products, flower-stem availability, settings, and orders through the API and PostgreSQL. Admin sign-in and management require the API server, PostgreSQL, and the `ADMIN_PASSWORD` and `SESSION_SECRET` Replit Secrets. The cart is stored in the browser; checkout saves pending orders and reserves available stock, but does not take online payments.
- `pnpm --filter @workspace/foli-flora-store run dev` — run the storefront locally (the managed workflow provides `PORT` and `BASE_PATH`)
- `pnpm --filter @workspace/api-server run dev` — run the optional API server (the managed workflow provides its port)
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- Required env for the API/DB packages: `DATABASE_URL` — Postgres connection string
- Required secret for admin sign-in: `ADMIN_PASSWORD` — a strong shared password of at least 12 characters; never store it in source control

## Stack

- pnpm workspaces, Node.js 20, TypeScript 5.9
- API: Express 5
- DB: PostgreSQL + Drizzle ORM
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)

## Where things live

- `artifacts/foli-flora-store/src/App.tsx` — storefront pages, product data, cart state, and checkout presentation
- `artifacts/foli-flora-store/src/index.css` — typography, theme tokens, and storefront animations
- `artifacts/foli-flora-store/public/assets/` — product and hero media
- `artifacts/api-server/` — optional Express API service
- `lib/db/` — database schema and Drizzle access

## Architecture decisions

- Individual flower sales reuse the custom-bouquet stem inventory and reservation logic; keep one stock source for custom and standalone orders.
- For the planned Cloudflare Worker migration, store provider credentials in GitHub Actions Secrets and have the deploy workflow inject runtime credentials into the Worker. Never expose them in browser code.

## Product

- Customers can browse products, buy individual flower stems, request custom bouquets, and place orders. Admins manage the catalog, stem stock, and order fulfillment.

## User preferences

- When the user provides a visual or HTML reference, preserve its design exactly. Add only requested functionality unless the user explicitly asks for a design change.

## Gotchas

_Populate as you build — sharp edges, "always run X before Y" rules._

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
