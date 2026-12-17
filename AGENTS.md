# AGENTS.md

## Repository Instructions

- Work only on the `development` branch.
- Preserve existing customer and shopkeeper behavior.
- Do not commit or push unless the user explicitly approves it.
- Do not reset, force-update, discard, or overwrite existing work.
- Do not modify or switch to `main` without permission.
- Do not modify live MongoDB records or Cloudflare R2 objects during analysis or testing.
- Do not expose, add, or modify `.env` credentials.
- Do not install or remove dependencies without explaining the need and obtaining approval when required.
- Do not implement real document deletion until a later approved phase.

## Project Stack

- Frontend: React, React Router, Tailwind CSS, Vite
- Backend: Express 5, Mongoose
- Database: MongoDB
- Object storage: Cloudflare R2 using the S3-compatible AWS SDK
- Session store: MongoDB through `express-session` and `connect-mongo`
- Tests: Node.js `node:test`

## Development Conventions

- Keep API routes and Mongoose models narrowly scoped to their shop.
- Validate print settings and file identity on the server.
- Never trust totals, prices, payment flags, or IDs supplied by the client.
- Use optimistic state matching for owner order updates.
- Keep document and order records separated; documents belong to a shop and may belong to an order.
- Use literal, escaped search expressions.
- Preserve idempotency through the order `requestId` and fingerprint.
- Keep payment independent of print status.
- Do not add pricing or online payment behavior.
- Keep personal document metadata to the minimum required for operation.

## Testing

From the repository root:

```powershell
node --test server/tests/*.test.js
```

Or:

```powershell
cd server
npm test
```

Frontend:

```powershell
cd client
npm run build
npm run lint
```

Automated tests must use temporary fixtures or mocks. They must not connect to live MongoDB Atlas or the live R2 bucket.

## Implemented vs Planned

Implemented: shop discovery, customer upload, server validation, order creation, owner authentication, sessions, owner queue, print status transitions, payment recording, document preview, document download, and storage reservation.

Planned: automatic expiry cleanup, orphan reconciliation, long-term metadata policy, additional account management, and production monitoring.
