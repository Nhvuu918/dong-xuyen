# Iteration 62C Hardening · 3.0.0-alpha.63 · 050

Nhánh `integration/62c-hardening` từ `integration/62` (`8da954f433f570c53fdc5557be119070c02d79eb`), đã tích hợp `origin/backend/62c` (`2b34f47727f91060246049e93f66865e88005471`, migration `050` + rollback) không xung đột. Chưa merge `main`, chưa deploy Production.

- **P0 (`markReadThrough`):** [app/community/actions.ts](app/community/actions.ts) chuyển sang `authClient(true)` + kiểm tra tường minh `dx_session_active()`, trả `false` khi phiên vô hiệu (không redirect loop); [components/use-read-through.ts](components/use-read-through.ts) khóa `confirmed` theo `${room}:${last}` và dừng retry sau 3 lần lỗi liên tiếp.
- **P1 (`notifications` filter/pagination):** Hợp nhất `lib/notification-return.ts` và `app/notifications/actions.ts` từ `backend/62c`; [app/notifications/page.tsx](app/notifications/page.tsx) truyền `return_to` vào cả `markAllNotificationsRead` và `markNotificationRead` để giữ filter/cursor cả khi mất `Referer`.
- **P1 (`friend request direction`):** Hợp nhất migration `050` (`dx_search_members.relationship_status`, `avatar_path` cho lời mời/đã chặn/hội thoại/bình luận tường, `giftable`/`category_slug`/`metadata`, `other_display_name`, `recipient_id`/`recipient_display_name`, `seller_id`, `outcome`, `dx_map_countries_list`); [app/community/page.tsx](app/community/page.tsx) hiển thị đúng **Chấp nhận/Từ chối** (`pending_incoming`), **Đã gửi lời mời/Hủy lời mời** (`pending_outgoing`), **Bạn bè** (`accepted`), **Kết bạn** (`none`/`rejected`) và `<AvatarImage>`.
- **P1 (`map` session redirect):** [app/map/actions.ts](app/map/actions.ts) thêm `requireActiveClient()` để phân biệt `/login?status=session` với `/login`, kiểm tra `adminError` và thông điệp hết phiên ở `checkinAtPlace`/`rsvpMapEvent`.
- **P2 (migration 050 & game error wiring):** Cập nhật [app/store/seller/page.tsx](app/store/seller/page.tsx), [app/store/wallet/page.tsx](app/store/wallet/page.tsx), [app/store/orders/page.tsx](app/store/orders/page.tsx), [app/store/page.tsx](app/store/page.tsx), [components/game-center.tsx](components/game-center.tsx), [components/gomoku-center.tsx](components/gomoku-center.tsx).
- **Staging Readiness:** Xem [STAGING_READINESS_62C.md](STAGING_READINESS_62C.md). Hosted staging: `BLOCKED` (chờ secrets & dự án staging từ chủ dự án).
- **Kiểm thử cục bộ:** `typecheck` PASS, `scan:syntax` 120/120 PASS, `test:source` 306/306 PASS, `test` 313/313 PASS, `verify:release:strict` PASS (50 migrations, 256 SECURITY DEFINER), `next build` PASS (33 routes), HTTP smoke cục bộ PASS (`/api/health` 200 `alpha.63`, `/api/ready` & 5 route protected 503). `playwright-core` chưa có trong `node_modules` nên chưa chạy browser E2E cục bộ; SQL 001–050 + lint + transaction tests chạy trên CI.

## Lịch sử Integration 62 Final

# Integration 62 Final · 3.0.0-alpha.62 · 049

Tích hợp `backend/62-hardening` (`f8f35f8b6928923bc1aac4929b785d33df121204`) vào `integration/62` (nền `414cb558e4d494f1e276a98de458848b38ffaafb`), 0 xung đột tệp. Chưa merge `main`, chưa deploy Production.

- P0.1 (`middleware.ts` `/notifications/:path*`): RESOLVED từ 62A.
- P0.2 (`app/studio/members/page.tsx`): RESOLVED trên `integration/62` (`email_confirmed_at`, `dx_session_active` → `/login?status=session`, `dx_is_admin` → `/account`).
- P0.3 (`markReadThrough` / `dx_read_through`): DB-ENFORCED (migration 025 + regression `session_realtime_access.sql` ở 62B); action trả `false` thay vì redirect khi phiên vô hiệu.
- P0.4 (`dx_get_member_profile` frame/theme entitlement): FIXED ở 62B (migration `049`).
- P1.5 (`editMessage`), P1.6 (`reportCommunityItem`), P1.9 (`campaign_key` 8–100): FIXED ở 62B (`ddf2964`).
- P1.8 (`app/studio/store/page.tsx` redirect `/login?status=session`): RESOLVED trên `integration/62`.
- **P1 còn mở cho Codex:** mục 7 (`app/notifications/actions.ts` giữ filter/pagination khi lỗi `read_failed`) và mục 10 (`dx_search_members` phân biệt `pending_outgoing`/`pending_incoming`).
- Kiểm thử cục bộ: `typecheck` PASS, `test:source` 297/297 PASS, `test` 304/304 PASS, `verify:release:strict` PASS, `next build` PASS (33 routes). Staging hosted: `BLOCKED`. Quota: `UNKNOWN`.

## Lịch sử 62B

# Backend 62B · 3.0.0-alpha.62 · 049

Nhánh `backend/62-hardening` từ 62A `0e6be8bdaa19911398ecc39e43d0c10c2fb2ccc7`. Chỉ tích hợp sau vòng QA của Antigravity. Chưa merge, chưa deploy.

- P0.1 RESOLVED trên `integration/62` tại `414cb55`. Studio Members và Store đã kiểm tra Auth, email, phiên và Admin, điều hướng phiên lỗi về đăng nhập. 62A riêng dùng `dx_is_admin` → `dx_actor_active` và `dx_admin_members` kiểm tra lại. Giữ hai trang của Antigravity.
- P0.2 RESOLVED. Action đối chiếu viewer và email. RPC 025 kiểm tra phiên qua membership 008 và actor 038, chỉ ghi con trỏ của auth.uid() khi cặp thời gian/UUID tăng. `community_access.sql` kiểm tra request trễ. `session_realtime_access.sql` bổ sung ca sai phòng, không đổi con trỏ của người khác, phiên vô hiệu và hai ghế Admin mất phiên.
- P0.3 FIXED ở `ddd0bb7`. Tái hiện lộ khung và chủ đề của hồ sơ không sở hữu ở 048. 049 yêu cầu đúng chủ, đúng sản phẩm, đúng loại, trạng thái active và thời điểm nhận không ở tương lai. Schema hiện không có expires_at. Giữ nguyên badge và chữ ký RPC.
- P1 ở `ddf2964`. Campaign key 8–100 ký tự. Giữ phòng khi sửa tin lỗi và báo cáo. Phòng của tin lấy từ dx_messages qua RLS, bỏ qua URL tự do. Không xác minh được phòng thì về /community.
- PASS 62 test tập trung, 7 ca action mô phỏng, typecheck, diff check, verify release strict, PostgreSQL cô lập và 30 SQL PGlite gồm rollback/áp lại 049. Kiểm tra CI của PR trước tích hợp. Quota UNKNOWN. Staging hosted chưa kiểm tra.
- Sau QA, lấy lần lượt hai commit mã trên. Đồng bộ tài liệu và tạo lại checksum theo cây tích hợp. Xem [migration](MIGRATION_ORDER.md).

## Lịch sử 62A

# Đông Xuyên • 东川 — Backend 62A · 3.0.0-alpha.61 · 048

**Chờ Technical Lead nghiệm thu [PR #4](https://github.com/Nhvuu918/dong-xuyen/pull/4)** từ `backend/62` vào `main`. PR nháp, chưa merge và chưa triển khai. Frontend tiếp tục độc lập với Antigravity.

| Mốc | SHA và kết quả |
| --- | --- |
| PR #1 đã merge | `036570c79e862fa7fa364de9817a253bc7b24021` + `94138604454e7b42dc03435f3aa4f8a4a39426aa`. Giữ nhánh `backend/61`. |
| Nền 61C | `c37f05bca847610edd2666812f8bf1397f35ae83`, [CI main PASS](https://github.com/Nhvuu918/dong-xuyen/actions/runs/50313648216) trước khi tạo `backend/62`. |
| Mã 62A | `6825e874c3b08461da33de3ad4a874f00941404c`, [CI nhánh](https://github.com/Nhvuu918/dong-xuyen/actions/runs/50419255509) và [CI PR](https://github.com/Nhvuu918/dong-xuyen/actions/runs/50419260218) PASS. SHA bản đóng gói nằm ở HEAD của PR. |

- `/notifications` và `/notifications/settings` trả 503 khi thiếu Auth, xử lý riêng khách, email chưa xác minh và phiên hết hiệu lực. Thêm đăng xuất mọi thiết bị và xác nhận phản hồi provider. Hook Gmail 048 cần kích hoạt riêng trên dự án hosted.
- PASS acceptance strict, 291 unit, 284 source, build, 29 SQL, Supabase reset/lint, kiểm thử giao dịch đồng thời và Chromium hai tài khoản với Mailpit và Realtime trên runner cô lập. PGlite xác minh rollback và áp lại 046–048.
- **BLOCKED trên staging hosted** do thiếu cấu hình đích và tài khoản thử. Chưa phê duyệt Production. Khi quay lui từ 048, đóng đăng ký và tắt hook trước khi chạy rollback 048. Khôi phục ứng dụng 61C cùng DB 047.

Đọc [QA và ma trận 20 module](QA_ITERATION_62A.md), [hợp đồng Frontend](BACKEND_HANDOVER_62A.md), [staging](STAGING_62A.md) và [migration](MIGRATION_ORDER.md). Các mục bên dưới là lịch sử, trạng thái PR #1 và lỗi thông báo tại 61C đã được cập nhật ở trên.

## Lịch sử mốc 61C

# Đông Xuyên • 东川 — 61C, giai đoạn A · 3.0.0-alpha.60 · 047

**Chờ Technical Lead nghiệm thu [PR #1](https://github.com/Nhvuu918/dong-xuyen/pull/1) từ `backend/61` vào `main`.** Chưa triển khai. Giai đoạn B trên `backend/62` chỉ bắt đầu sau khi duyệt baseline. Codex phụ trách Backend, Antigravity giữ Frontend.

| Mốc | Commit |
| --- | --- |
| Gốc chung 60.1 | `7942242845f30611ce900a77e036195d74383a26` |
| Backend 61, bản sửa 42702 | `67e8e1257110251bf2dc97cda8c6cd35a7abafc7` |
| Frontend 61B trong PR #2 | `a3198f753aadfc6d8b1de9a74ecd2020976d4c68` |
| Main sau PR #2 | `036570c79e862fa7fa364de9817a253bc7b24021` |
| Merge main vào backend/61, giữ cả hai cha | `39854e9c49ff5be30f050391f801e770ce0b098c` |
| Bản tích hợp kèm kiểm thử SQL 61C | `6c7ee1e038ebbb067f5f880e6ce7c22e7df0363f` |

**PASS trên bản tích hợp `f78900c063bb437b07054901ee7a8d90eda0edec`** cho [CI nhánh](https://github.com/Nhvuu918/dong-xuyen/actions/runs/50310503756) và [CI PR](https://github.com/Nhvuu918/dong-xuyen/actions/runs/50310513625). Cả hai đạt acceptance, Supabase reset, lint và 27 SQL trên DB cô lập. Bản bàn giao sau mốc này chỉ cập nhật tài liệu và checksum. Kiểm tra [CI ở đầu PR](https://github.com/Nhvuu918/dong-xuyen/pull/1/checks) trước khi duyệt.

Không thay đổi TSX, UI, API, RPC hay migration trong 61C. Từ 046 chỉ cần 047, giữ một bản 041. Hai bài kiểm tra phát hành yêu cầu `store_admin_seller_access`. Kiểm thử phiên phân biệt phiên đúng mốc thu hồi với đăng nhập mới và từ chối phiên Admin đã bị xóa.

Xem [QA 61C](QA_ITERATION_61C.md) để đối chiếu 20 module, hợp đồng Frontend, phân công, bằng chứng và rollback. **Chặn phát hành** do hai tuyến thông báo trả 200 khi thiếu Auth, chưa có staging xác thực với hai phiên và chưa kiểm chứng bootstrap hai Admin trên đích. Không dùng kết quả DB cô lập để bật Production.

## Lịch sử trước tích hợp

# Đông Xuyên • 东川 — Backend 61 · 3.0.0-alpha.60 · 047

Nhánh backend/61 kế thừa 60.1 tại 7942242. Bản gốc có ba nhánh đã đồng bộ. Thay đổi này chỉ dành cho backend/61, chưa hợp nhất và chưa triển khai.

Sửa lỗi PostgreSQL 42702 trong RPC dx_store_admin_sellers_list bằng cách định danh cột seat.user_id. Giữ nguyên dữ liệu, thứ tự danh sách và quyền của cả hai Admin. Bổ sung kiểm thử với hồ sơ người bán chờ duyệt trong giao dịch tự hoàn tác.

Xem QA_ITERATION_61.md để tái hiện lỗi trên 046 và kiểm tra bản sửa. Kiểm tra kết quả Platform quality gates theo commit của nhánh trên GitHub Actions trước khi hợp nhất. Chưa chạy E2E với tài khoản thật hoặc Supabase staging. Chưa cấp ghế Admin trong môi trường thật.

# Đông Xuyên • 东川 — Iteration 60
3.0.0-alpha.59 · 046 · tích hợp cục bộ, chưa triển khai.

Nền Iteration 59, giao diện Frontend 05. Gói đầu vào Dong_Xuyen_Project_Transfer.zip có SHA-256 f5e8b9a554da8263c543e41218965e140ae7cb578b559683bb68114f7928cff6. Đã đối chiếu 410 mục checksum. Xem docs/AUDIT60.md và docs/transfer cho nguồn quyết định. Các hướng dẫn phân công cũ trong hồ sơ lưu đã được thay thế bởi AGENTS.md.

- Giữ actions, RPC và migration 001–045 của 59. Riêng đăng ký mới kiểm tra miền Gmail trong server action. Đăng nhập hiện hữu giữ nguyên. Cần xác minh chính sách tại Supabase Auth trước khi mở đăng ký công khai.
- Ghép khung điều hướng, bảng diện mạo, trang chủ, đăng nhập, trạng thái tải/lỗi, ngăn thành viên chat, bố cục hồ sơ và hình sản phẩm. Giữ chọn bạn tặng Coin, ảnh và báo cáo tường, liên kết sâu, phiên Studio.
- 046 sửa hai hàm kiểm tra phát hành v54/v55 còn dùng chữ ký dx_wall_write trước 042. Không thêm RPC ghi cũ. Xem MIGRATION_ORDER.md.
- Codex Lead điều phối 4 vai trò trong .codex/agents. Antigravity có 5 workflow tại .agents/workflows. Chưa chạy Antigravity native.
- Bằng chứng trong QA_ITERATION_60.md và docs/qa60. Chưa xác nhận triển khai 041 ở DB đích.

## Các giai đoạn tiếp
1. Trên staging cô lập, đối chiếu lịch sử 041, reset/lint và chạy lại 27 SQL, xác minh hai ghế Admin, chính sách Gmail, thu hồi phiên, quyền đọc và ghi giữa khách và thành viên.
2. Hai phiên trình duyệt kiểm tra nhóm chung, DM, kết bạn, chặn, thông báo, tường, tặng Coin đồng thời và Studio. Kiểm tra màn hình thật và tương phản sáu bảng màu.
3. Kiểm định game, kinh tế và bản đồ theo ma trận 20 module. Giữ mở cách hiểu hai chế độ multiplayer, điều kiện nhân vật và phạm vi bản đồ. Sau từng giai đoạn cập nhật checkpoint, bằng chứng và ZIP.

## 60.1 · Ghép cặp hoa lê
Giữ nguyên bản ứng dụng alpha.59, 046 và logic chia bài. Mặt úp dùng hoa văn chung. Mặt mở là tám hình SVG có tên tiếng Việt. Đã ghép có dấu tích. Đếm riêng cặp và lần lật. Không cộng XP hay Coin. Đọc HUONG_DAN_AGENT.md để tách hai worktree.
