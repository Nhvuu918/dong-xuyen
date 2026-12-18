# Local acceptance · Iteration 56

Verified in source-only mode under Node v24.22.3 without installed `node_modules`:
- `npm run test:source`: 30 test files, 254 assertions passed (0 failed); external-dependency suites (`image-processor.test.mjs`, `rpc-bindings.test.mjs`) were deferred because `node_modules` is absent in this archive.
- `npm run verify:release:strict`: PASS (42 migrations inspected, 224 `SECURITY DEFINER` functions inspected, release and rollback contracts verified through Iteration 56).
- `npm run preflight -- --strict`: PASS (release `3.0.0-alpha.55`, 42 migrations, strict lockfile sync verified).

Pending environment-bound checks (run before staging/production promotion):
- `npm ci` followed by `npm run acceptance -- --strict` (dependency integrity, `image-processor.test.mjs`, `rpc-bindings.test.mjs`, syntax scan, `tsc --noEmit`, `next build`).
- `supabase db reset`, `supabase db lint --fail-on error`, `npm run acceptance:sql` (24 SQL acceptance files including `wall_media_and_deep_links.sql`), and `scripts/smoke-pglite.mjs` rollback verification of migration `042`.
- Hosted staging two-browser E2E for wall media uploads, deep links past page 1, wall notifications, and profile revalidation.
