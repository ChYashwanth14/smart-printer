# PROJECT_CONTEXT.md

## Product

Smart Printer (PrintNear) connects customers with local printing shops. A customer identifies a shop through a URL, uploads documents, chooses print settings, and receives an order ID. The shopkeeper signs in to a private dashboard, manages the queue and payment state, previews or downloads documents, and prints the order.

## Current Status

Phases 1 through 6C are implemented. The repository is on `development` at the installed Phase 6C checkpoint. The implementation is not yet production-finalized and does not perform automatic document deletion.

## Implemented Business Requirements

- Every shop has a unique ID and URL slug.
- Customer submissions are scoped to the selected active shop.
- Documents are accepted from PDF, DOCX, JPG, JPEG, and PNG files.
- File size and format are validated on the server.
- Customers may upload up to 10 files, with each file limited to 50 MB.
- Print settings are not trusted from the client; the server reconstructs the plan.
- PDF ranges and page counts are validated server-side.
- DOCX page counts can remain unknown until shop handling.
- Orders use a unique public ID and a private idempotency request ID.
- Payment is recorded separately from printing progress.
- Payment collection is not a payment-gateway integration.
- No prices are calculated or stored.
- Shop owners authenticate with a shop ID and password.
- Protected owner operations require a valid MongoDB session.
- Order records and R2 objects are isolated by shop.
- Completed orders retain file access for exactly 48 hours.
- Cancelled orders lose file access immediately.
- New and active printing orders retain their documents.
- Abandoned active orders must not be deleted automatically.

## Remaining Business and Technical Work

Planned work includes automatic cleanup, failed-upload reconciliation, orphan detection, storage-quota recovery, and a 90-day minimal metadata retention policy for later review. The policy is not enabled by this phase.

## Testing Instructions

- Use `npm test` in `server` for server tests.
- Use `npm run build` and `npm run lint` in `client`.
- Tests must not contact live MongoDB or R2 services.
- Mock database and storage boundaries for unit and integration tests.

## Multi-Shop Expansion

The architecture is already shop-scoped by MongoDB ObjectId and storage prefix:

```text
shops/<SHOP_ID>/<RANDOM_OBJECT_NAME>.<EXTENSION>
```

Future expansion must preserve:

- Unique shop slugs and IDs
- Independent storage limits and retention settings
- One authenticated owner per shop unless a later role model is approved
- Shop-specific order, document, queue, and file access checks
- No cross-shop search or object access
- Independent shop quotas
