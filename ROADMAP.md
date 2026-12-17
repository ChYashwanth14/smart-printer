# ROADMAP.md

## Phase 1–6C: Implemented

- Initial React customer portal
- MongoDB shop seeding
- Shop and shopkeeper models
- Document upload and R2 storage
- Customer order submission
- PDF, DOCX, image support
- Server-side print configuration and page calculation
- Shopkeeper authentication and MongoDB sessions
- Document preview and original download
- Owner dashboard, queue, search, filters and pagination
- Payment and print status transitions
- 48-hour completed-order access window
- Immediate cancelled-order access closure
- Shop-specific order and file isolation

## Phase 6D Part 1: Testing and Cleanup Design

### Implemented in This Phase

- Root project documentation
- Server test command for existing Node tests
- Isolated tests for status, payment, expiry, isolation, storage accounting, duplicate replay and concurrent updates where feasible
- Detailed cleanup design with no deletion activation

### Not Implemented in This Phase

- Automatic R2 deletion
- MongoDB record removal
- Storage-quota cleanup execution
- Scheduled cleanup worker
- Orphan deletion
- Cleanup configuration

## Future Phase: Automatic Cleanup

Before implementation, confirm:

1. Whether cancelled order metadata must be preserved or removed.
2. Whether minimal order history should be removed after 90 days.
3. Which identifier and audit fields should remain.
4. Whether cleanup intervals and retry windows are per-shop or global.
5. The alerting mechanism for repeated cleanup failures.
6. How orphaned legacy objects should be handled.

Proposed implementation sequence:

1. Add cleanup state models and indexes.
2. Add dry-run reporting and bounded claiming.
3. Implement R2 verification and retry records.
4. Implement quota recovery with idempotent deductions.
5. Add MongoDB metadata reduction and history retention.
6. Add legacy standalone reconciliation.
7. Add scheduled and operational controls.
8. Run against isolated fixtures only before controlled activation.

## Multi-Shop Expansion

Future features should include:

- Additional owner roles and shop staff
- Per-shop retention configuration
- Per-shop dashboard and notification settings
- Shop-level audit logs
- Centralized operations monitoring
- Configurable cleanup schedules
- Data export and privacy controls
