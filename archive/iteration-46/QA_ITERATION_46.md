# QA — Iteration 46

## Executed in this build environment
- Source-only regression: **211/211 PASS** across 22 files.
- Strict release verifier: **PASS**; 32 ordered migrations and 172 SECURITY DEFINER definitions inspected.
- Strict deployment preflight: **PASS**; release `3.0.0-alpha.45`, migration level 32.
- TypeScript/TSX syntax scan: **76 files, 0 parse errors**.
- ZIP integrity: **PASS**.
- SHA256 manifest: generated and verified.

## Full test suite
- Full `node --experimental-strip-types --test tests/*.test.mjs`: **211 passed, 2 blocked**.
- The two blocked dependency-bound suites cannot load because `sharp@0.35.6` and `typescript@5.8.3` are not installed in this workspace. No substitute versions were silently used.

## Scope checks
- `dx_game_record_completion` takes a per-user advisory transaction lock before updating aggregate game stats.
- Tic-Tac-Toe and Gomoku acquire both multiplayer participants' completion locks in UUID order before reward processing.
- Multiplayer rewards and wallet mutations run in the same stable UUID order.
- Completion, achievement, quest and reward mutations remain inside the game-move transaction.
- Release readiness fails closed unless the completion lock contract is present in both game RPCs and the shared completion function.
- SQL acceptance is registered in the ordered staging suite and checks function source, grants and release identity.

## Not verified
- Exact dependency installation (`npm ci`).
- Next.js production build and semantic TypeScript check.
- Live PostgreSQL/Supabase migration, SQL acceptance and actual two-session race execution.
- Browser E2E and production deployment.

No live/staging or production PASS is claimed.
