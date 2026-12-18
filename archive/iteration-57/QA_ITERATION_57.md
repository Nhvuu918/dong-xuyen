# Local acceptance · Iteration 57

Verified in source-only mode under Node v24.22.3 without installed `node_modules`:
- `npm run test:source`: 31 test files, 259 assertions passed (0 failed); external-dependency suites (`image-processor.test.mjs`, `rpc-bindings.test.mjs`) were deferred because `node_modules` is absent in this archive.
- `npm run verify:release:strict`: PASS (43 migrations inspected, 228 `SECURITY DEFINER` functions inspected, release and rollback contracts verified through Iteration 57).
- `npm run preflight -- --strict`: PASS (release `3.0.0-alpha.56`, 43 migrations, strict lockfile sync verified).

Pending environment-bound checks (run before staging/production promotion):
- `npm ci` followed by `npm run acceptance -- --strict` (dependency integrity, `image-processor.test.mjs`, `rpc-bindings.test.mjs`, syntax scan, `tsc --noEmit`, `next build`).
- `supabase db reset`, `supabase db lint --fail-on error`, `npm run acceptance:sql` (25 SQL acceptance files including `wall_moderation.sql`), and `scripts/smoke-pglite.mjs` rollback verification of migration `043`.
- Hosted staging two-browser E2E for wall post/comment reporting, Admin content hiding in `/studio/community`, audit log inspection, media uploads, deep links, and store equip sync.
