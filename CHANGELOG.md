# Đông Xuyên • 东川 — Backend 62A · 3.0.0-alpha.61 · 048

- Sửa HTTP 200 khi thiếu cấu hình cho hai tuyến thông báo. Bổ sung phân loại lỗi Auth và giới hạn thời gian kiểm tra phiên.
- Bổ sung xác nhận đăng xuất mọi thiết bị, kiểm tra phản hồi Auth khi đổi mật khẩu và hook Gmail tại provider.
- Thêm kiểm thử quyền Realtime, tranh chấp Coin và checkout, đối soát Ledger, lượt XO/Caro, Mailpit và hai ngữ cảnh Chromium. Xem [QA 62A](QA_ITERATION_62A.md).

# Đông Xuyên • 东川 — Backend 61 · 3.0.0-alpha.60 · 047

Sửa lỗi PostgreSQL 42702 trong RPC dx_store_admin_sellers_list bằng cách định danh cột seat.user_id. Giữ nguyên dữ liệu, thứ tự danh sách và quyền của cả hai Admin. Bổ sung kiểm thử với hồ sơ người bán chờ duyệt trong giao dịch tự hoàn tác.

# Iteration 60 · 3.0.0-alpha.59

Xem CHECKPOINT.md cho phạm vi hợp nhất và QA_ITERATION_60.md cho kiểm thử.

# Iteration 59

Hardened friend-request notifications (`dx_send_friend_request` and `dx_respond_friend_request` now acquire `'dx:block:'` advisory lock before friendship pair locking and route `friend_request`/`friend_accepted` notifications through `dx_private.dx_notification_enqueue` with minute-bucket dedupe keys), linked friend notifications directly to `/members/[id]`, added a `Tặng Coin` shortcut on friend profiles and friend `<datalist>` suggestions on `/store` & `/store/wallet` (with clickable friend transfer links), and enforced `email_confirmed_at` + `dx_session_active()` across Studio overview, CMS, media, games, and map admin routes/actions.

# Iteration 58

Added complete social-graph management (`dx_remove_friendship` for unfriending and cancelling outgoing requests, `dx_get_friendship_state` distinguishing incoming vs outgoing requests, and `dx_list_blocked_users`), exposed unfriend/cancel/accept/reject controls on `/members/[id]` and `/community`, and added the blocked-members list with unblock action in `/community`.

# Iteration 57

Added member wall content reporting (`dx_private.wall_reports`, `dx_wall_report`), Admin wall moderation queue (`dx_admin_list_wall_reports`, `dx_admin_moderate_wall_report`) with soft-hide and immutable audit events under `/studio/community`, and member wall cache revalidation when equipping or unequipping store cosmetics.

# Iteration 56

Added owned JPEG/PNG/WebP image attachments for profile wall posts (`dx_private.wall_posts.media_path`) reusing `/api/profile/media` sanitization and rate limiting, `dx_wall_post(bigint)` for notification deep-links past page 1, immediate profile/wall cache revalidation on profile updates, and active-session enforcement in Admin moderation/community report server actions.

# Iteration 55

Added wall-specific notifications (`wall_comment`, `wall_reaction`) with reaction deduplication, `wall_activity` preference gating, `wall` category filtering in `/notifications`, block-pair serialization for `dx_wall_write`, own-profile cosmetics/online parity on `/members/[id]`, active-session validation in wall actions, thread-preserving post redirects, and extended release verification gates through migration 041.

# Iteration 54

Added profile walls, text posts, audience controls, comments, one reaction per viewer and cursor navigation. Own profile links now open the wall.

# Iteration 53

Added group ownership handover, Vietnamese member search, role filters, reconnect retries and incoming message count. Removed the duplicate notification link.

# Iteration 52

- Added member search, lock, unlock, application session revocation and report-linked action for both Admins.
- Fixed notification date validation order, inherited badge readiness, SQL fixtures and the timing of release verification output.

# Changelog — Iteration 51

- Added a private, FORCE-RLS, append-only audit ledger for Admin changes across CMS, media, map, game catalog, store, moderation and system announcements.
- Added an authenticated Admin-only paginated audit RPC and `/studio/audit` UI.
- Added a safe, idempotent operator bootstrap for exactly two confirmed Admin accounts; it refuses to overwrite existing seats.
- Extended the database release readiness contract and SQL acceptance suite.
- Preserved both Admin seats as equal; no Super Admin hierarchy was introduced.
