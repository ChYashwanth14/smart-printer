# ARCHITECTURE.md

## System Overview

```text
React/Vite Client
       |
       | HTTP / owner session cookie
       v
Express API
  |-- Shop routes
  |-- Customer order routes
  |-- Shop-owner auth and queue routes
       |
       +--> MongoDB (orders, documents, shops, owners, sessions)
       |
       +--> Cloudflare R2 (original document objects)
```

## Frontend

- `App.jsx` owns public shop routes and owner portal routes.
- `ShopPage.jsx` resolves a shop by slug.
- `UploadPage.jsx` validates selections, reconstructs print preferences, submits orders, and handles uncertain responses.
- `OwnerPortal.jsx` provides login and logout.
- `Queue.jsx` polls the owner queue, applies status filters, and provides document actions.
- `OrderFiles.jsx` previews supported files and downloads originals.

## Backend

### Main Models

- `Shop`: identity, slug, address, active state, storage limit/use, and retention setting.
- `ShopOwner`: owner identity, password material, shop link, and password-change timestamp.
- `Order`: shop, public order ID, request ID, fingerprint, print plan, payment state, print state, timestamps, and expiry.
- `Document`: shop, optional order, original name, R2 key, type, size, status, and expiry.

### Request Flow

1. The customer loads an active shop by slug.
2. The browser sends documents and server-validated print settings.
3. The server inspects file signatures and PDF page counts.
4. MongoDB creates an `uploading` order, reserves storage, and creates pending documents.
5. R2 receives the original objects.
6. MongoDB changes pending documents to `uploaded` and the order to `new`.
7. Shop-owner APIs list and update only their own shop's orders.

### Authentication

`/api/auth` routes use a MongoDB-backed rolling session. Login regenerates the session, saves the shop and owner IDs, and protects subsequent owner routes. `requireShopOwner` verifies owner activity, password-change state, shop activity, and the session/shop relationship.

## Implemented Features

- Shop discovery
- Server-side document validation
- Idempotent order submission
- PDF worker page counting
- Print plan and sheet totals
- Storage reservation
- R2 upload and download
- MongoDB session authentication
- Owner queue and status transitions
- Payment state
- Completion and cancellation expiry timestamps
- Literal shop-scoped search
- Document previews and downloads

## Planned Cleanup Architecture

Automatic cleanup is not implemented. The design uses independent MongoDB and R2 systems and must not assume a shared transaction.

### Persistent State

Candidate cleanup documents or fields will be tied to an order, shop, document set, R2 key set, and monotonically progressing state:

- `pending_cleanup`
- `deleting_objects`
- `verifying_objects`
- `mongodb_cleanup_pending`
- `cleaned`
- `cleanup_failed`

MongoDB transactions may update local state and quota atomically where replica-set transactions are available.

### Workflow

1. Scheduled worker selects expired/cancelled eligible orders.
2. Worker atomically claims a bounded batch.
3. Dry-run mode reports candidates without mutations.
4. R2 objects are deleted one at a time.
5. Each deletion result is persisted or reverified.
6. MongoDB marks documents expired and removes unnecessary personal metadata.
7. Storage quota is released exactly once using an order-level release marker.
8. Minimal order history is preserved for a proposed 90-day period.
9. Failure states remain retryable; interruption recovery claims unfinished work.

### Safety Rules

- No active `new`, `printing`, or `ready` order is eligible.
- Payment state does not determine retention.
- Cancelled orders are eligible immediately.
- Completed orders become eligible exactly 48 hours after `completedAt`.
- Cleanup is idempotent and shop-scoped.
- R2 deletion is never treated as complete until verified.
- Orphan detection compares R2 keys against MongoDB references.
- Standalone legacy uploads require a separate expiry and orphan policy.
- Logs contain IDs only where operationally useful, never document contents or credentials.

The 90-day minimal metadata policy is proposed only and is not enforced.
