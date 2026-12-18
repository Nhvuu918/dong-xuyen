# Local acceptance · Iteration 54

Node 22.16.0, locked modules reused from the previous workspace. npm run acceptance -- --strict covers release and dependency checks, 250 Node tests, syntax scan, semantic typecheck and Next.js production build.

PGlite 0.6.3 local smoke runner with simulated Supabase Auth, Storage and publication metadata. Applied 40 migrations, ran 22 SQL acceptance files and rolled back 040 against empty wall tables. No permanent Admin seats in this fixture. For reproduction use a disposable checkout, install @electric-sql/pglite@0.6.3 without saving or changing the lockfile and run node scripts/smoke-pglite.mjs.

profile_wall.sql covers three visibility levels, rejected foreign changes, empty content, stale writes, soft deletion, reaction replacement and removal, hidden interactions, blocked readers, pagination, locked account visibility and session denial. SQL tests run sequentially. No hosted Supabase, browser E2E, CLI lint/reset or live concurrency tests performed.
