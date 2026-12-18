# Đông Xuyên · Iteration 56

Base Dong_Xuyen_Iteration_55.zip (SHA-256 4934d6631828f8fc4781253d1b35dd1cc0924221b6b298771205f131b8ec610e).
3.0.0-alpha.55 · migration 042. Adds optional owned image attachments on profile wall posts via `/api/profile/media`, `dx_wall_post(bigint)` deep-link lookup for posts past page 1, immediate `/members/[id]` revalidation on profile saves, and active-session enforcement in Admin moderation/community actions. No deployment.

Next checks on staging should run `npm ci`, `npm run acceptance -- --strict`, `supabase db reset`, `supabase db lint --fail-on error`, the ordered SQL acceptance suite (`24` files), and two-browser E2E testing for wall image uploads, deep links, notifications, and mobile layouts.
