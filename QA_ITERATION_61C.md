# QA 61C · Nền tích hợp của PR #1

Mốc mã nguồn `6c7ee1e` trên `backend/61`. [Checkpoint](CHECKPOINT.md) ghi đầy đủ các SHA. Giữ nguyên runtime 3.0.0-alpha.60 và mức 047. Không tạo nhánh tích hợp hoặc PR thứ hai. [QA 61](QA_ITERATION_61.md) giữ bằng chứng lỗi 42702 trước khi tích hợp.

## Kiểm tra nền

- Git xác nhận `origin/main` đã chứa 61A và 61B. Không có tệp trùng giữa hai tập thay đổi từ `7942242`. So với main, `app/`, `components/`, `design/` và `public/` giống hệt. So với Backend 61, giữ nguyên `supabase/migrations/`, `supabase/rollback/`, middleware, action, route và thư viện nghiệp vụ.
- [Run 50265102612](https://github.com/Nhvuu918/dong-xuyen/actions/runs/50265102612) trên main hỏng bước lint DB. [50250068200](https://github.com/Nhvuu918/dong-xuyen/actions/runs/50250068200) và [50249930309](https://github.com/Nhvuu918/dong-xuyen/actions/runs/50249930309) đạt trên Backend 61 trước khi tích hợp. Đối chiếu [Checks của PR #1](https://github.com/Nhvuu918/dong-xuyen/pull/1/checks) theo SHA mới.
- Node 22.16.0, npm 10.9.2. PASS `npm ci`, `npm run acceptance -- --strict` (7 bước, 98 tệp TS/TSX), `npm run typecheck`, `npm run build`, `npm test` (278/278), `npm run test:source` (271/271), `npm run verify:release:strict` (47 migration, 240 định nghĩa SECURITY DEFINER), `npm audit --audit-level=high` (0), `git diff --check`.
- PGlite 0.6.3 cô lập với Auth và Storage mô phỏng. `node scripts/smoke-pglite.mjs` chạy 001–047 rồi 27 tệp theo `scripts/run-sql-acceptance.mjs`. Lần đầu gặp `fresh session denied` khi tạo lại phiên trong cùng mili giây. Đã kiểm tra mốc bằng thời điểm thu hồi, tạo phiên mới với UUID riêng sau mốc đó và kiểm tra thu hồi lần nữa. Sau sửa, 3/3 lượt đạt 27/27, rollback 047 rồi 046, áp lại 046 rồi 047, so sánh readiness và chạy lại actor matrix. DB mới chỉ còn `admin_slots=false` ngoài giao dịch.
- Supabase CLI 3.5.0 cục bộ BLOCKED do Docker dùng VFS hết dung lượng khi tải stack. **PASS trên Supabase cô lập của GitHub Actions** tại `f78900c`, [push 50310503756](https://github.com/Nhvuu918/dong-xuyen/actions/runs/50310503756) và [PR 50310513625](https://github.com/Nhvuu918/dong-xuyen/actions/runs/50310513625). Cả hai đạt application-acceptance và database-migrations. Workflow `.github/workflows/quality.yml` chạy `supabase db reset`, `supabase db lint --fail-on error` và toàn bộ 27 tệp `supabase/tests/*.sql` qua `psql -v ON_ERROR_STOP=1`. Job production-promotion-gate được bỏ qua đúng cấu hình.
- Kiểm tra bổ sung trên PGlite tạm thời tái hiện 42702 với `actor_matrix.sql` tại 046 và đạt sau 047. Với từng bài `platform_release_gate.sql` và `release_candidate.sql`, thay giá trị trả về trong bộ nhớ lần lượt bằng bản thiếu cờ 047, cờ false, thiếu ready, thiếu version và thiếu migration_level. Cả 10 trường hợp bị từ chối, hai bản gốc đạt.
- Manifest và checksum đồng bộ theo Git. Sau lần ghép đầu tiên, 21 giá trị cũ sai và 131 tệp mới chưa được liệt kê. Danh sách mới phủ 507 tệp, trừ chính `SHA256SUMS.txt`. Kiểm tra bằng `sha256sum -c SHA256SUMS.txt` và đối chiếu đường dẫn với `git ls-files`. Không đóng gói cấu hình riêng, cache hoặc sản phẩm build.
- Staging và hai phiên đăng nhập BLOCKED do thiếu cấu hình dự án, kết nối và tài khoản thử. Không có thao tác trên Production.

## Phiếu 61C-A và review

Lead phụ trách Git, chạy nghiệm thu và sửa tệp. Bốn agent dùng hồ sơ tương ứng ở `.codex/agents/`, chỉ đọc. A1–A3 đối chiếu cây Git `3f6b550c42a8456366af82237b2f8e3d0349a940` của `39854e9`. A4 duyệt thêm thay đổi ở `6c7ee1e`. Các tập kiểm thử Node 24.22.3 dưới đây có phần trùng nhau, chạy bằng `node --experimental-strip-types --test tests/<tên>.test.mjs`.

| Phiếu | Kết quả | Bằng chứng và giới hạn |
| --- | --- | --- |
| A1 · dx_data | PASS 53/53 | admin-audit, release-operations, staging-sql-runner, store-commerce. Duy nhất 041 và 047, khớp 27 tệp SQL. Lead đã bổ sung kiểm thử phiên Admin bị xóa và hai kiểm tra cờ 047 theo review. |
| A2 · dx_api | PASS 119/119 | 17 bộ về auth, chat, social, media, wall, thông báo, Admin. FormData khớp 61A. Hai tuyến thông báo thiếu matcher và nhánh 503, xem kết quả HTTP. |
| A3 · dx_game | PASS 65/65 | game-*, gomoku-*, coin-economy-integrity, store-commerce, profile-badge-equipment. Không đổi engine, action hoặc RPC. Chưa có kết quả hai giao dịch đồng thời trên staging. |
| A4 · dx_review | PASS 68/68 | rpc-bindings, notification-preferences, release-operations, platform-hardening, store-commerce. Kiểm tra diff và 3 log SQL độc lập. Không phát hiện hồi quy do hợp nhất. Phát hiện kiểm thử trình duyệt cũ kỳ vọng sai cho thông báo. |

**Tệp thay đổi sau merge** gồm 4 tệp trong `supabase/tests/` là `actor_matrix.sql`, `member_moderation.sql`, `platform_release_gate.sql`, `release_candidate.sql`, cùng `CHECKPOINT.md`, `QA_ITERATION_61C.md`, `RELEASE_MANIFEST.json`, `SHA256SUMS.txt`. So với main, PR còn bao gồm bản sửa và kiểm thử của Backend 61. Xem trọn danh sách bằng `git diff --name-status 036570c...HEAD`. Không cần phiếu sửa TSX.

## HTTP và luồng khách khi thiếu cấu hình

Chạy `npm run start -- -H 127.0.0.1 -p 3124` sau build, không cấp cấu hình Supabase. Đọc trạng thái GET bằng curl. Dùng hai context Chromium 156.0.8078.79 độc lập, 390 và 1440 px, với dữ liệu thử cục bộ.

| Kiểm tra | Kết quả |
| --- | --- |
| GET `/`, `/login`, `/games`, `/map`, `/store`, `/api/health` | PASS 200. Cả hai context đều mở được 16 thẻ Ghép cặp hoa lê. |
| Đăng ký địa chỉ ngoài Gmail và đăng nhập khi thiếu cấu hình | PASS. Lần lượt nhận `/login?status=gmail` và `/login?status=unavailable`. Không gửi thư. |
| GET `/api/ready`, `/account`, `/community`, `/studio`, `/store/wallet` | PASS 503, có `no-store`. |
| GET `/notifications`, `/notifications/settings` | **FAIL** cả hai context và curl đều nhận 200 với trang lỗi thay vì 503. Log máy chủ ghi `Auth configuration missing or invalid`. |

Phiếu B đầu tiên cần kiểm tra `middleware.ts` ở cả điều kiện thiếu cấu hình và matcher, `lib/auth.ts`, `tests/platform-hardening.test.mjs` và `scripts/browser-local.mjs`. Script cũ kỳ vọng 200 cho danh sách và bỏ sót cài đặt. Kiểm tra lại khi thiếu cấu hình, Auth gián đoạn, khách, email chưa xác minh, phiên bị thu hồi và thành viên hợp lệ. Phân biệt lỗi dịch vụ với yêu cầu đăng nhập. Không đổi mã ứng dụng trước khi baseline được duyệt.

## Ma trận Backend theo đặc tả V3

Đối chiếu `docs/transfer/requirements/02_YEU_CAU_HIEN_HANH_V3.md` và `03_DAC_TA_20_MODULE.md`. “Có một phần” ghi nhận đường chạy đã thấy trong mã. Các mục chưa có bằng chứng cần được xác nhận trước khi tính là hoàn thành. Số ba chữ số chỉ migration trong `supabase/migrations/`.

| Mã | Trạng thái và bằng chứng | Phần chưa nghiệm thu |
| --- | --- | --- |
| M01 · Tài khoản | Có một phần. `app/login/actions.ts`, `app/auth/`, `supabase/config.toml` có đăng ký Gmail, xác minh, khôi phục và đăng xuất. | Chính sách Gmail phía Auth, thư thật, thiết bị, cảnh báo và điều kiện duyệt tài khoản. |
| M02 · Nhân vật | Chờ V3. Hồ sơ hiện gắn tài khoản theo 003. | Quyền sở hữu, chuyển giao, lịch sử và điều kiện kích hoạt. |
| M03 · Khóa tài khoản | Có một phần. 038 và `member_moderation.sql` kiểm tra khóa, mở, mốc thu hồi, giữ hồ sơ. | Thu hồi ở provider và kết nối Realtime đang mở, phần liên quan nhân vật chờ V3. |
| M04 · Hồ sơ và tường | Có một phần. `app/members/actions.ts`, 034, 040–044 có huy hiệu, bài đăng, ảnh, bình luận và quyền xem. | Album, dòng thời gian, đầy đủ tùy chọn riêng tư. |
| M05 · Mạng xã hội | Có một phần. 008, 044, 045 có kết bạn, chặn, thông báo và liên kết hồ sơ. | Theo dõi, lưu, bình chọn, gắn thẻ và kiểm tra hai phiên. |
| M06 · Chat | Có một phần. 008, 019, 021–029, 039 có nhóm chính tự động, DM, nhóm tự tạo, lịch sử, con trỏ đọc và chuyển chủ. | Tin đa phương tiện, tìm kiếm, phòng theo thế giới, hành vi khi khóa phiên đang kết nối. |
| M07 · Moments | Chưa thấy Backend riêng. 040–043 phục vụ tường. | Chia sẻ giới hạn, thời hạn 24 giờ, kho lưu và widget. |
| M08 · Confession | Chưa thấy quy trình riêng. `dx_create_group` chỉ tạo nhóm chat. | Gửi ẩn danh, duyệt trước đăng và sảnh riêng. |
| M09 · Sơn Hà Đồ | Chờ V3. 012 và `app/map/actions.ts` có địa điểm, sự kiện, check-in, RSVP và chia sẻ. | Phạm vi thế giới, phe phái, quan hệ và dữ liệu chính thức. |
| M10 · Thư viện | Chưa thấy thư viện tám truyện trong schema. 001 và 006 phục vụ nội dung trang chủ. | Danh mục, nhân vật, tổ chức, phòng và nhiệm vụ theo truyện. |
| M11 · Du Ngoạn | Có một phần. 009, 010, 030, 032 và `app/games/` có phòng, mã tham gia, kiểm tra lượt, kết quả XO và Caro. | Hai hình thức multiplayer, danh sách game và luật điểm chờ quyết định. |
| M12 · Trò chơi và học tập | Có một phần. `components/game-center.tsx`, `lib/game-engine.ts`, `lib/gomoku-engine.ts` có luyện tập và game. | Sudoku, cờ, học liệu, PDF và bài tập theo đặc tả. |
| M13 · Thành tích, Coin và Store | Có một phần. 010, 011, 031–034 có XP, ví, ledger, tặng Coin, đơn hàng, bảng hạng, huy hiệu. | Đồng thời, gửi lại khi mất kết nối, đối soát ví và ledger, phân loại điểm. |
| M14 · Diện mạo | Có một phần. `lib/content-schema.ts`, `app/appearance-sync.tsx` có mặc định và lưu cục bộ. | Đồng bộ theo tài khoản, tùy biến chat và tường. Giao diện thuộc Antigravity. |
| M15 · Ảnh | Có một phần. 007, 042, `lib/image-processor.ts`, API media của profile và Studio. | Live Image, quyền nguồn, thay ảnh, phạm vi hiển thị và thu hồi trên Storage. |
| M16 · Admin | Có một phần. 037, 038, 047 có hai ghế ngang quyền, audit, kiểm duyệt, danh sách người bán. | Bootstrap đích, thay ghế, quyền bổ sung và xuất dữ liệu. |
| M17 · Báo cáo | Có một phần. 008, 038, 043 có báo cáo cộng đồng, tường và xử lý. | Các loại còn lại, bằng chứng, giao vụ việc, quyền thấy danh tính người báo cáo. |
| M18 · Khách | Có một phần. `app/page.tsx`, `app/games/page.tsx` và `actor_matrix.sql` có nội dung công khai, luyện tập và kiểm tra quyền. | Rà mọi đường đọc riêng tư trên staging. Không gán nhân vật thật cho khách. |
| M19 · Hạ tầng | Có nền Next.js, Supabase, CI, readiness, kiểm thử và rollback. | Staging, kiểm chứng khôi phục bản sao và duyệt phát hành. |
| M20 · Di động | Có web responsive và đồng bộ web qua `components/community-sync.tsx`. | Chưa thấy đủ PWA, push thiết bị, ứng dụng iOS/Android hoặc APK. |

## Hợp đồng giữ cho Frontend 61A/61B

Không có thay đổi chữ ký trong 61C. Các trang thành viên xác thực người dùng và email trên máy chủ, rồi kiểm tra `dx_session_active() === true`. Thao tác Studio cần quyền Admin. Quyền kiểm tra lần cuối tại RPC và RLS. Không suy quyền từ việc liên kết Studio có hiển thị hay không.

| Điểm tích hợp | Dữ liệu và kết quả |
| --- | --- |
| `app/login/actions.ts`, `components/auth-forms.tsx` | `authenticate` nhận `mode=login` hoặc `signup`, `email` tối đa 254 ký tự và `password` 8–128 hoặc 12–128 ký tự tương ứng. Đăng ký mới giới hạn miền Gmail. Đăng nhập hợp lệ tới `/account`. Trạng thái `gmail`, `invalid`, `check`, `failed`, `unavailable` ở `/login`. |
| `app/forgot-password/actions.ts`, `app/auth/` | `requestPasswordReset(email)` dùng `sent`, `invalid`, `unavailable`. Callback nhận một `code`, đích hợp lệ là tài khoản hoặc trang đổi mật khẩu. `updatePassword` nhận `password`, `confirmation`, gọi đăng xuất toàn cục và trả `password_updated` hoặc `password_updated_warning`. |
| `app/layout.tsx`, `app/page.tsx`, `app/studio/store/page.tsx` | `dx_session_active()` và `dx_is_admin()` trả boolean. `dx_store_admin_sellers_list()` không đối số, trả các dòng gồm `user_id` UUID, `store_name`, `description`, `status` dạng text và `applied_at` timestamptz. Chờ duyệt trước, sau đó theo thời điểm nộp. Hai ghế Admin hoạt động cùng quyền, từ chối truy cập trái quyền bằng SQLSTATE `42501`. |
| `app/community/actions.ts` | `startDirect(user_id)` và `createGroup(title, description)` nhận UUID phòng từ `dx_start_direct` và `dx_create_group`, chuyển tới `/community/{id}`. `sendMessage` gửi `conversation_id`, `body`, `reply_to` tùy chọn và `client_message_id` tới `dx_send_message_idempotent`. RPC trả UUID, action trả `{ok,message}`. Giữ cùng UUID khi thử lại cùng tin. |
| Bạn bè và Realtime | `dx_send_friend_request(p_other_user)` và `dx_respond_friend_request(p_other_user,p_accept)` nhận UUID từ `user_id` và lựa chọn từ `accept`. Thông báo dẫn tới `/members/{actor_id}`. `components/community-sync.tsx` lắng nghe `postgres_changes` trên `dx_messages` theo `conversation_id` hoặc `dx_notifications` theo `user_id` và tải lại dữ liệu. |
| `app/notifications/` | `dx_notification_center_search` nhận bộ lọc, giới hạn 50 và cặp con trỏ thời gian/UUID, trả `items`, `unread_count`, `has_more`. Đánh dấu đọc dùng `notification_id` → `dx_mark_notification_read(p_id)` hoặc `dx_mark_all_notifications_read()`. Lỗi `invalid`, `read_failed`. `dx_notification_preferences_get()` và `dx_notification_preferences_set(p_preferences)` trao đổi 10 cờ boolean, checkbox vắng mặt là false. Kết quả lưu `saved` hoặc `save_failed`. |
| `app/games/actions.ts`, `gomoku-actions.ts` | `dx_game_play_move` và `dx_gomoku_play_move` nhận `p_room_id`, `p_cell`, `p_expected_version`, trả trạng thái phòng. Mã `40001` thành `stale`, cần tải lại trước lượt tiếp. `dx_game_leaderboard_v2` xếp XP tổng hoặc số trận thắng theo game. |
| `app/store/actions.ts` | `sendStoreCoins` nhận `recipient_id`, `amount`, `note`, `idempotency_key`. `dx_store_coin_transfer` trả UUID. Tặng bạn đã kết nối 1–100 Coin/lần, tối đa 300/ngày UTC. `checkoutStoreCart` nhận khóa, `recipient_id` và `promo_code` tùy chọn. `dx_store_checkout` trả `order_id` và tổng tiền. Giữ cùng khóa UUID cho cùng giao dịch. Xung đột khóa trả `key_conflict`, không tự gửi lại với khóa mới. |
| `app/api/{health,ready}/route.ts` | Health trả 200 và phiên bản. Ready cần cấu hình hợp lệ, `dx_platform_release_status().ready=true`, đúng phiên bản và mức 47 để trả 200. Thiếu điều kiện trả 503. |

## Điều kiện phát hành và rollback

1. Technical Lead duyệt chính xác SHA ở [PR #1](https://github.com/Nhvuu918/dong-xuyen/pull/1). Sau duyệt mới tạo nhánh B từ baseline được chọn. Giữ mở nhân vật, Map V3 và nghĩa hai hình thức multiplayer.
2. Chặn Production đến khi xử lý lỗi thông báo, xác nhận lịch sử 041, kiểm tra bootstrap hai Admin trên đích, xác thực email và thu hồi phiên, hoàn thành kiểm thử staging và diễn tập khôi phục. `production_ready` giữ false.
3. Staging cần hai phiên đăng nhập độc lập để nghiệm thu DM, nhóm chung và nhóm tự tạo, quyền từng đối tượng, khóa phiên đang nhận Realtime, kết bạn và cài đặt thông báo, lượt game trùng, Coin và checkout đồng thời. Đối chiếu sổ cái và số dư. Kiểm tra gửi lại khi trình duyệt không lưu được `sessionStorage` với Antigravity ở `components/coin-transfer-form.tsx`. Các ca thủ công trong `game_center_access.sql` và kiểm tra định nghĩa trong `coin_economy_integrity.sql` chưa chứng minh giao dịch đồng thời.
4. Trước merge có thể giữ PR mở và dừng tích hợp. Nếu cần hoàn tác riêng 61C trên nhánh Backend, đảo các commit tài liệu và kiểm thử theo thứ tự ngược, sau đó `git revert -m 1 39854e9` để về nội dung `67e8e12`. Không dùng lệnh này trên main. Sau merge chỉ hoàn tác qua PR riêng dựa trên commit merge thực tế, bảo toàn Frontend 61A/61B.
5. Không có DB đích nào bị thay đổi. Nếu đã áp dụng 047 ở môi trường khác, ưu tiên sửa tiến. Chỉ khi cần trở về alpha.59 và đã xác minh backup mới ghép bản ứng dụng cũ với `supabase/rollback/202612170047_store_admin_sellers_list.rollback.sql`. Rollback khôi phục cả lỗi 42702 của 046. Kiểm tra lại phiên bản, readiness, quyền hai ghế và SQL trước khi phục vụ lưu lượng. Không reset Production.
