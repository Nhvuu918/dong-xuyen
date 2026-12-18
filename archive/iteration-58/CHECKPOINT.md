# Đông Xuyên · Iteration 58

Base Dong_Xuyen_Iteration_57.zip (SHA-256 f48d8b4ccca596704c8703c3532ba407f57f7ffdcf81c0160c82e24865faa667).
3.0.0-alpha.57 · migration 044. Completes social-graph lifecycle controls: `dx_remove_friendship` (unfriend & cancel outgoing requests), `dx_get_friendship_state` (`none` / `outgoing` / `incoming` / `accepted` / `rejected` / `blocked`), and `dx_list_blocked_users` + `dx_unblock_user` UI on `/community` and `/members/[id]`. No deployment.

Next checks on staging should run `npm ci`, `npm run acceptance -- --strict`, `supabase db reset`, `supabase db lint --fail-on error`, the ordered SQL acceptance suite (`26` files), and two-browser E2E testing across friendship changes, blocking/unblocking, wall audience updates, wall moderation, and media uploads.
