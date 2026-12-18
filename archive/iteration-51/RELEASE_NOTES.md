# Release notes — 3.0.0-alpha.50

## Iteration 51
- Two equal Admin seats with an explicit, guarded bootstrap runbook.
- Shared Admin audit center with immutable, metadata-only history.
- 11 audit capture targets covering homepage/CMS, Media Library, map, game catalog, store, moderation and announcement campaigns.
- No content bodies, email addresses, report details or Coin amounts copied into the audit log.
- Readiness checks fail closed when the audit table, any capture trigger, immutability trigger or Admin-only reader is missing.

## Release status
Not production-ready until exact dependency installation, full acceptance, local Supabase reset/lint, staging SQL acceptance and browser E2E pass.
