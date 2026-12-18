# ĐÔNG XUYÊN • 东川 — Iteration 61 (backend)

Read CHECKPOINT.md, AGENTS.md and MIGRATION_ORDER.md before integration. See QA_ITERATION_61.md for evidence and limits.

## Stack
- Next.js 15 / React 19 / TypeScript
- Supabase Auth, PostgreSQL, Storage and Realtime

## Local setup
1. Use Node.js `22.16.0` (see `.nvmrc`).
2. Install exact dependencies with `npm ci`.
3. Copy `.env.example` to `.env.local` and configure the documented values.
4. Start local Supabase and apply migrations with `supabase db reset`.
5. Run `npm run acceptance` for full gates, or `npm run acceptance -- --source-only` for the explicitly limited source-only lane.
6. Run `npm run dev`.

## Iteration 59 highlights
- `dx_send_friend_request` and `dx_respond_friend_request` now acquire `'dx:block:'` advisory locks before friendship pair locks and route notifications through `dx_private.dx_notification_enqueue` with `friend_activity` preference gating and minute-bucket dedupe keys.
- `friend_request` and `friend_accepted` notifications in `/notifications` now link directly to `/members/[id]`, and accepted friend profiles expose a **Tặng Coin** shortcut to `/store/wallet?to=...` paired with friend `<datalist>` suggestions in `/store` and `/store/wallet`.
- Studio overview, CMS (`actions.ts`), media, games, and map admin routes/actions now enforce `email_confirmed_at` and `dx_session_active()`, closing session-revocation parity across `/studio`.

## Release status
This archive has not been deployed to staging or production. Do not mark it production-ready until exact dependency installation, full acceptance, `supabase db reset`, SQL lint, staging SQL acceptance and browser E2E pass.

## Checkpoint 60.1
See HUONG_DAN_AGENT.md for Windows setup, Codex roles and Antigravity workflows. The memory practice game now uses distinct illustrated faces and a neutral back. No database change since 60.
