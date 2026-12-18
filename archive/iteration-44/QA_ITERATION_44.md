# QA report — Iteration 44

## Executed checks

| Check | Result |
|---|---:|
| Full Node regression suite | **208/208 PASS** |
| Source-only regression lane | **201/201 PASS** |
| Release source verifier (strict) | **PASS — 30 migrations; 165 SECURITY DEFINER definitions inspected** |
| Deployment preflight (strict) | **PASS — release 3.0.0-alpha.43; migration level 30** |
| TypeScript/TSX syntax scan | **75 files; 0 parse errors** |
| ZIP integrity | **PASS** |
| SHA-256 manifest | **PASS** |

The full Node test suite ran with host-provided TypeScript 5.8.3 and Sharp 0.34.1. The project lockfile declares TypeScript 5.8.3 and Sharp 0.35.6. The TypeScript version matched; Sharp did not. Therefore this is a successful regression run, but not proof of a clean, exact dependency installation.

## Not executed / not verified

- `npm ci` exact lockfile installation timed out in this environment.
- Semantic TypeScript check (`tsc --noEmit`) and Next.js production build were not run because the exact project dependency tree, including Next.js, was unavailable.
- PostgreSQL/Supabase migration execution and ordered SQL acceptance were not run against a live staging database.
- Two-session block-vs-game-join race acceptance requires two independent authenticated staging sessions and was not run here.
- Browser E2E and production deployment were not run.

**Release status: not Production Ready.** The source-level release gate passes, but live database, exact dependency, build and browser gates remain open.
