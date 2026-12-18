# Iteration 53 · Local acceptance

Node 22.16.0, locked packages reused from the Iteration 52 workspace. Run npm run acceptance -- --strict. The suite covers 247 Node tests, dependency and release gates, TypeScript and Next.js build. New tests cover retry timing, channel cancellation, obsolete callbacks, Vietnamese member filtering and live message counting.

The optional scripts/smoke-pglite.mjs runner uses @electric-sql/pglite 0.6.3. Install separately in a disposable checkout. It simulates Auth, Storage and publication metadata locally. Applied migrations 001–039, ran 21 SQL files and rolled back 039 to release 52. The simulated database has no permanent Admin slots. Tests assign temporary seats inside transactions.

The new SQL test exercises forward and reverse ownership transfer, single-owner membership, loss of former owner authority and rejected transfers to self, non-member, locked account, blocked account and system room.

Not tested against hosted Supabase, real websocket outages, browser E2E or simultaneous transactions. No deployment. Membership updates from another device are reconciled on refresh or periodic polling.
