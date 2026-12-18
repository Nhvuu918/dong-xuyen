# QA — Iteration 47

## Delivered
- Added `dx_game_leaderboard_v2(text,text,integer)` for overall and per-game rankings.
- Added deterministic row positions, metric validation, game-key validation and a hard result cap of 50.
- Leaderboard returns XP, Coin, games played, wins, draws, losses and win rate.
- Blocked relationships are excluded from the viewer's leaderboard result.
- RPC execution is restricted to authenticated users; source wallet/statistics tables remain inaccessible directly.
- Game Center now has ranking tabs for overall XP, Cờ XO wins and Cờ Caro wins.
- Added migration 033, rollback 033, SQL acceptance, source regression and release-readiness check.

## Executed checks
| Check | Result |
|---|---|
| Source-only Node tests | 214/214 PASS (23 files) |
| Focused Iteration 47 tests | 3/3 PASS |
| Release source verifier strict | PASS; 33 migrations and 174 SECURITY DEFINER definitions inspected |
| Strict deployment preflight | PASS; release `3.0.0-alpha.46`, migration level 33 |
| TypeScript syntax scan | 76 files, 0 parse errors |
| Full Node test suite | 214 passed, 2 blocked by missing `sharp` and `typescript` packages |

## Not executed / not verified
- `npm ci` and exact dependency installation.
- Semantic TypeScript typecheck and Next.js production build.
- PostgreSQL migration execution, SQL acceptance and seeded leaderboard query checks on Supabase staging.
- Browser E2E, concurrent staging load and deployment.

## Release decision
Not Production Ready. Static/source checks pass, but dependency-bound tests and live database/browser verification remain outstanding.
