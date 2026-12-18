# Local acceptance · Iteration 55

Verified in source-only mode under Node v24.22.3 without installed `node_modules`:
- `npm run test:source`: 29 test files, 249 assertions passed (0 failed); external-dependency suites (`image-processor.test.mjs`, `rpc-bindings.test.mjs`) were deferred because `node_modules` is absent in this archive.
- `npm run verify:release:strict`: PASS (41 migrations inspected, 220 `SECURITY DEFINER` functions inspected, release and rollback contracts verified through Iteration 55).
- `npm run preflight -- --strict`: PASS (release `3.0.0-alpha.54`, 41 migrations, strict lockfile sync verified).

Pending environment-bound checks (run before staging/production promotion):
- `npm ci` followed by `npm run acceptance -- --strict` (dependency integrity, `image-processor.test.mjs`, `rpc-bindings.test.mjs`, syntax scan, `tsc --noEmit`, `next build`).
- `supabase db reset`, `supabase db lint --fail-on error`, `npm run acceptance:sql` (23 SQL acceptance files including `wall_notifications.sql`), and `scripts/smoke-pglite.mjs` rollback verification of migration `041`.
- Hosted staging two-browser E2E for wall notifications, preference toggling, block serialization, and own-profile cosmetics.
