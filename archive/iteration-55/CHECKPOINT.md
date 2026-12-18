# Đông Xuyên · Iteration 55

Base Dong_Xuyen_Iteration_54.zip (SHA-256 e9b2ee989d012ce0ec3c0d27629ea0967de7d75cf4849a23f18147b45fbfab9c).
3.0.0-alpha.54 · migration 041. Completes wall-specific notifications (`wall_comment`, `wall_reaction`), `wall_activity` preferences, `wall` activity filtering, block-pair serialization in `dx_wall_write`, own-profile cosmetics parity, active-session checks in wall actions, thread-preserving post redirects, and release gate checks for migrations 038–041. No deployment.

Next checks on staging should run `npm ci`, `npm run acceptance -- --strict`, `supabase db reset`, `supabase db lint --fail-on error`, the ordered SQL acceptance suite, and two-browser wall + notification E2E tests. Media attachments on wall posts remain outside this release.
