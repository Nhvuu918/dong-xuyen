# Local acceptance · Iteration 58

Verified in source-only mode under Node v24.22.3 without installed `node_modules`:
- `npm run test:source`: 32 test files, 262 assertions passed (0 failed); external-dependency suites (`image-processor.test.mjs`, `rpc-bindings.test.mjs`) were deferred because `node_modules` is absent in this archive.
- `npm run verify:release:strict`: PASS (44 migrations inspected, 232 `SECURITY DEFINER` functions inspected, release and rollback contracts verified through Iteration 58).
- `npm run preflight -- --strict`: PASS (release `3.0.0-alpha.57`, 44 migrations, strict lockfile sync verified).

Pending environment-bound checks (run before staging/production promotion):
- `npm ci` followed by `npm run acceptance -- --strict` (dependency integrity, `image-processor.test.mjs`, `rpc-bindings.test.mjs`, syntax scan, `tsc --noEmit`, `next build`).
- `supabase db reset`, `supabase db lint --fail-on error`, `npm run acceptance:sql` (26 SQL acceptance files including `social_graph_controls.sql`), and `scripts/smoke-pglite.mjs` rollback verification of migration `044`.
- Hosted staging two-browser E2E across friendship lifecycle (send, cancel, accept, reject, unfriend), block/unblock management, wall visibility & moderation, media attachments, and notifications.
