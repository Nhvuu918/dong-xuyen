# Iteration 52 acceptance

- Node 22.16.0, dependencies from package-lock via npm ci --ignore-scripts. Strict application acceptance covers dependency resolution, release checks, preflight without live environment, 242 Node tests, syntax, typecheck and Next.js production build. The dependency checker resolves metadata for declaration-only @types packages.
- Local PostgreSQL simulation via PGlite 0.6.3 with simplified Auth and Storage schemas. Applied migrations 001–038 in order, ran 20 SQL test files and rolled back 038 on the empty controls table. The readiness check before fixtures intentionally lacks the two Admin assignments.
- Reproduce SQL simulation from the project root with npm install --no-save --package-lock=false @electric-sql/pglite@0.6.3 followed by node scripts/smoke-pglite.mjs. Use a disposable checkout.
- The moderation fixture exercises both seats, protected targets, stale revisions, report resolution, profile RLS, chat, game and inventory access, new vs revoked session timestamps, audit count and profile retention. It simulates sign-in by changing a fixture timestamp.
- The previous community test now counts recipient notifications as the fixture owner outside sender RLS. Application operations still run as authenticated.
- Not verified on hosted Supabase. No Supabase CLI reset/lint, live token lifecycle, concurrent clients, browser E2E or deployment. Run the staging suite before rollout. Rollback stops if moderation data exists.
