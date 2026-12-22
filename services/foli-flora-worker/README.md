# Foli FLORA managed-provider API

The provider-backed API logic in this package is bundled into the Express API in `artifacts/api-server` and served from Replit. The GitHub Pages workflow deploys only the static storefront; it does not deploy a Cloudflare Worker.

The API reads products and categories from a private JSONBin bin, stores orders and operational state in Firebase Realtime Database, and signs Cloudinary image uploads. Provider credentials stay in Replit Secrets. The static site receives only public image URLs and the public Replit API origin.

## Runtime setup

1. Keep the JSONBin bin private. Store `JSONBIN_BIN_ID`, `JSONBIN_MASTER_KEY`, and `JSONBIN_ACCESS_KEY` in Replit Secrets. The catalog lock is stored in Firebase so concurrent Replit API instances cannot overwrite each other's JSONBin updates.
2. Set Firebase Realtime Database rules from `firebase.database.rules.json` so public reads and writes are denied. Store `FIREBASE_DATABASE_URL` and `FIREBASE_SERVICE_ACCOUNT_JSON` in Replit Secrets. The service account must be able to read and write the database.
3. Store `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET` in Replit Secrets. The API signs short-lived uploads; the browser never receives the API secret.
4. Store `ADMIN_PASSWORD` and `SESSION_SECRET` in Replit Secrets. The password must contain at least 12 characters and the session secret at least 32 characters.
5. The API allows the Pages origin `https://foli-flora.github.io` by default. Keep `COOKIE_DOMAIN` empty and `SESSION_COOKIE_SAMESITE=None` for the current `https://foli-flora.github.io/BISKRA/` storefront. HTTPS admin cookies use `HttpOnly`, `Secure`, and `Partitioned`; browser support for cross-site cookies varies, so test owner sign-in in the browsers used for store management.
6. The Pages workflow defaults to `https://foli-flora.replit.app` for the API origin and `xwkdk7kd` for the public Cloudinary cloud name. Set `FOLI_FLORA_API_BASE_URL` or `FOLI_FLORA_CLOUDINARY_CLOUD_NAME` as GitHub repository variables only if either value changes. The workflow builds with `/BISKRA/` as its default base path and copies `index.html` to `404.html` for direct navigation and refresh.

The Replit API must be published as a public Autoscale deployment for GitHub Pages to reach it. The current API health route is `GET /api/healthz`. Publishing or changing Replit secrets is a separate step from the GitHub Pages workflow.

## Legacy data and image migration

The migration command accepts a production export through `--source-data` so the migration does not accidentally use the Replit development database. It writes a private normalized source export. Without `--apply`, no provider data or images are changed. Choose backup paths outside the Git repository and protect them as customer data:

```sh
pnpm --filter @workspace/scripts migrate:foli-flora -- \
  --source-data=/secure/location/foli-flora-production-source.json \
  --source-backup=/secure/location/foli-flora-source.json \
  --target-backup=/secure/location/foli-flora-target-before.json
```

Review both exports before applying. `--target-backup` performs read-only provider reads and saves a restorable target snapshot during a dry run. Configure the provider values through a protected secret environment for the one-time migration. `LEGACY_STORE_ORIGIN` is required when stored product image URLs are relative:

```sh
pnpm --filter @workspace/scripts migrate:foli-flora -- \
  --source-data=/secure/location/foli-flora-production-source.json \
  --source-backup=/secure/location/foli-flora-source.json \
  --target-backup=/secure/location/foli-flora-target-before.json \
  --apply
```

The apply step writes a second private backup of the target before uploading images or changing provider records. If a run stops after uploading the images, `--skip-image-upload` verifies every expected Cloudinary URL and reuses those assets without uploading again. The script refuses to replace non-empty JSONBin/Firebase data unless `--replace-target` is explicitly added. That flag is destructive to target-provider data and should only be used after reviewing the target backup. Reconciliation compares catalog and Firebase contents, record counts, and product image URLs; the old API, database, and object storage stay unchanged.

After applying, run `--verify-only` with the same production export to compare the migrated records and check the Cloudinary URLs again without changing provider data.

For the one-time migration, provide `JSONBIN_BIN_ID`, `JSONBIN_MASTER_KEY`, `JSONBIN_ACCESS_KEY`, `FIREBASE_DATABASE_URL`, `FIREBASE_SERVICE_ACCOUNT_JSON` (or the two split service-account variables), `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET` only to the protected migration process. These values are not added to the browser bundle or committed to the repository. Cloudinary migration uploads refuse to overwrite an existing public ID.

Do not remove the legacy API, PostgreSQL data, or Replit object storage until the export, target backup, image reconciliation, and customer/admin acceptance checks have been reviewed.

## Data safety and concurrency

- Firebase `/store.json` reads and writes use ETags and `If-Match`; conflicting order, stock, and settings updates retry rather than overwrite newer state.
- JSONBin catalog writes are serialized with a Firebase-backed lease, including across Replit API instances. Do not edit the bin directly during normal operation.
- Firebase public reads and writes are denied. Only the server-side service account accesses the database.
- Cloudinary uploads use short-lived signatures. The browser receives only upload parameters and a public image URL, never the API secret.
- Admin login attempts are stored in Firebase under hashed client identifiers and are shared across Replit API instances.
- The API validates the exact Pages origin for credentialed requests. The Pages app uses the public Replit API origin; it does not receive any provider credentials.

The Cloudflare Worker runtime is not part of the current deployment path. The Replit Express API is the runtime for these provider-backed routes.
