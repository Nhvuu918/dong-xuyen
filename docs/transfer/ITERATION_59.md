# Đông Xuyên · Iteration 59

Base Dong_Xuyen_Iteration_58.zip (SHA-256 1b53d016a9c22ed4f8b05699c61f10775657c8aa11cdcbb025e0cce4f9b9cb12).
3.0.0-alpha.58 · migration 045. Hardens `dx_send_friend_request` / `dx_respond_friend_request` with `'dx:block:'` serialization + `dx_private.dx_notification_enqueue` preference/dedupe routing, adds `/members/[id]` deep links for friend notifications, `Tặng Coin` shortcuts + `<datalist>` friend pickers for Coin transfers, and `email_confirmed_at` + `dx_session_active()` enforcement across remaining Studio pages/actions. No deployment.

Next checks on staging should run `npm ci`, `npm run acceptance -- --strict`, `supabase db reset`, `supabase db lint --fail-on error`, the ordered SQL acceptance suite (`27` files), and two-browser E2E testing across friend request/accept notification routing, preference gating, Coin gifting, and Admin session revocation across Studio routes.
