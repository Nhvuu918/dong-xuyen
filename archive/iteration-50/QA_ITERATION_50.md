# QA — Iteration 50

## Source-level checks executed
- Source-only regression: **230/230 PASS** across the dependency-independent test lane.
- Strict release verifier: **PASS**; 36 ordered migrations and 194 `SECURITY DEFINER` definitions inspected.
- Strict deployment preflight: **PASS** for release `3.0.0-alpha.49`, migration level 36 (static configuration lane; no live runtime credentials).
- TypeScript/TSX syntax scan: **81 files, 0 parse errors**.
- Integrated source-only checks: **PASS**.

## Full dependency-bound test result
- Full Node suite: **230 PASS, 2 blocked**. `tests/image-processor.test.mjs` cannot resolve project-local `sharp`; `tests/rpc-bindings.test.mjs` cannot resolve project-local `typescript`.
- Dependency gate: **BLOCKED**; all 11 direct packages are unavailable from project-local `node_modules`.
- `node_modules` is absent. Exact `npm ci`, semantic TypeScript check and Next.js production build were not run.

## Database and deployment not verified
- `psql` and Supabase CLI are unavailable in this environment.
- Migration 036 and SQL acceptance files were source-reviewed but **not executed against PostgreSQL/Supabase**.
- `supabase db reset`, SQL lint, staging SQL acceptance, browser E2E, staging deployment and production deployment were not run.

## Iteration 50 scope
- Private per-user notification preferences, enforced by a `BEFORE INSERT` database trigger for all notification insertion paths.
- Existing per-conversation mute setting remains in force.
- Per-user advisory lock serializes preference changes against notification creation; multi-recipient message/broadcast paths acquire locks in stable UUID order.
- Activity-center filters for category, unread state and Vietnam-local date range.
- Admin system announcements are gated by `dx_private.admin_slots`; a private campaign ledger makes retries idempotent and rejects reuse of a campaign key with changed content.
- Rollback restores the inherited chat-send function and prior release-readiness function; existing notification history and per-conversation settings are preserved.

## Release decision
**Not Production Ready.** Promote only after exact dependency installation, full application acceptance, `supabase db reset`, SQL lint, staging SQL acceptance and browser E2E pass.
