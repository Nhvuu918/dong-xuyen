# Local acceptance · Iteration 59

Verified in source-only mode under Node v24.22.3 without installed `node_modules`:
- `npm run test:source`: 33 test files, 265 assertions passed (0 failed, 0 skipped); external-dependency suites (`image-processor.test.mjs`, `rpc-bindings.test.mjs`) were deferred because `node_modules` is absent in this archive.
- `npm run verify:release:strict`: PASS (45 migrations inspected, 235 `SECURITY DEFINER` functions inspected, release and rollback contracts verified through Iteration 59).
- `npm run preflight -- --strict`: PASS (release `3.0.0-alpha.58`, 45 migrations, strict lockfile sync verified).

Pending environment-bound checks (run before staging/production promotion):
- `npm ci` followed by `npm run acceptance -- --strict` (dependency integrity, `image-processor.test.mjs`, `rpc-bindings.test.mjs`, syntax scan, `tsc --noEmit`, `next build`).
- `supabase db reset`, `supabase db lint --fail-on error`, `npm run acceptance:sql` (27 SQL acceptance files including `friend_notification_hardening.sql`), and `scripts/smoke-pglite.mjs` rollback verification of migration `045`.
- Hosted staging two-browser E2E across friend request/accept notification routing & preference gating, friend profile Coin gifting, and Admin session revocation across all `/studio` routes.
