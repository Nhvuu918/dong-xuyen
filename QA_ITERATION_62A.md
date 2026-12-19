# QA Backend 62A · Đông Xuyên • 东川

[PR #4](https://github.com/Nhvuu918/dong-xuyen/pull/4) từ `backend/62` vào `main`, ở trạng thái nháp chờ Technical Lead. Phiên bản `3.0.0-alpha.61`, 048. Chưa triển khai Production.

## Phạm vi và bằng chứng

- Đã merge [PR #1](https://github.com/Nhvuu918/dong-xuyen/pull/1) với hai cha `036570c79e862fa7fa364de9817a253bc7b24021` và `94138604454e7b42dc03435f3aa4f8a4a39426aa`. Giữ nguyên `backend/61`. [CI main](https://github.com/Nhvuu918/dong-xuyen/actions/runs/50313648216) PASS tại `c37f05bca847610edd2666812f8bf1397f35ae83` trước khi tách nhánh mới.
- Mốc kiểm thử hai tài khoản và thu hồi phiên `03368f4a6181e019a0c712a14f2d03a2294354eb` PASS trên [nhánh](https://github.com/Nhvuu918/dong-xuyen/actions/runs/50341020566) và [PR](https://github.com/Nhvuu918/dong-xuyen/actions/runs/50341128688).
- Mốc mã đã kiểm thử `6825e874c3b08461da33de3ad4a874f00941404c`. [CI nhánh](https://github.com/Nhvuu918/dong-xuyen/actions/runs/50419255509) và [CI PR](https://github.com/Nhvuu918/dong-xuyen/actions/runs/50419260218). Commit bàn giao sau mốc này chỉ cập nhật tài liệu và metadata. [So sánh đầy đủ](https://github.com/Nhvuu918/dong-xuyen/pull/4/files).

| Hạng mục | Kết quả | Chi tiết |
| --- | --- | --- |
| Cài đặt sạch | PASS | Node 22.16.0, npm 10.9.2, `npm ci`, `npm audit --audit-level=high` báo 0 lỗ hổng tại lúc chạy. |
| `npm run acceptance -- --strict` | PASS | 7 bước, khóa dependency, unit, release, preflight, quét 101 tệp TS/TSX, kiểm tra kiểu và build. Preflight tĩnh không kiểm tra cấu hình đích. |
| Kiểm tra độc lập | PASS | `npm run typecheck`, `npm test` 291/291, `npm run test:source` 284/284, `npm run build`. |
| `npm run verify:release:strict` | PASS | 48 migration, 241 định nghĩa SECURITY DEFINER được quét. SQL riêng kiểm tra quyền và search_path của hàm liên quan. |
| Supabase CLI 3.5.0 | PASS trên GitHub Actions | Stack trống, `supabase db reset`, `supabase db lint --fail-on error`, 29 tệp `supabase/tests/*.sql` qua psql với ON_ERROR_STOP. Tiếp theo chạy `npm run test:isolated -- --disposable`. |
| PostgreSQL 15.20 cô lập | PASS | DB tạm mới trên Unix socket, Auth và Storage mô phỏng. Áp dụng 001–048, 29 tệp SQL theo thứ tự runner. Chạy riêng kiểm thử 4 kết nối trên DB mới rồi hủy. Supabase đầy đủ chạy trong CI do Docker VFS cục bộ thiếu chỗ. |
| PGlite 0.6.3 | PASS | `scripts/smoke-pglite.mjs` với dependency tạm, 29 SQL, rollback 048, 047, 046 rồi áp lại và kiểm tra trạng thái. |
| `node scripts/browser-local.mjs` | PASS | Chromium 390 và 1440 px trên bản build không có Auth. 18 lượt tải, không tràn ngang hoặc lỗi trang, màu đã lưu sau reload. Hai tuyến thông báo đều 503 ở cả hai kích thước. |
| Auth và E2E hai tài khoản trong CI | PASS | Provider, Mailpit, hai ngữ cảnh Chromium, Postgres Changes và đăng xuất global. Không gửi email bên ngoài. Không dùng tài khoản thật. |
| Git và checksum | PASS | `git diff --check`, so sánh tệp UI với nền, `sha256sum --quiet -c SHA256SUMS.txt` và đối chiếu với danh sách tệp Git. |
| Staging hosted | **BLOCKED** | Thiếu dự án được xác nhận, credentials staging và hai tài khoản thử trong phiên làm việc. Đã thử từ chối cấu hình thiếu/sai. Không dispatch staging. Xem [quy trình](STAGING_62A.md). |
| Production | **NOT RUN** | Chưa phê duyệt, không chạy workflow phát hành, không reset hoặc migrate DB thật. |

## Phiếu giao việc và review

Tất cả phiếu lấy gốc `c37f05b`. Mỗi vai trò có phạm vi ghi riêng, các tệp khác chỉ đọc. Lead tập hợp từ worktree, quản lý migration 048, CI, kiểm thử tích hợp và metadata.

| Phiếu | Chủ trì | Bàn giao và kết quả |
| --- | --- | --- |
| 62A-API | dx_api | PASS 57 ca tập trung ở lần bàn giao. Sửa matcher, cookie, 503 và phân loại phiên. Lead bổ sung hạn 8 giây, thông báo chưa xác minh, xác nhận logout và [API](BACKEND_HANDOVER_62A.md). |
| 62A-DATA | dx_data | PASS 3 lượt PGlite trên fixture phiên và Realtime. Kiểm tra hai ghế, Member, phiên người khác, DM ngoài phòng, khóa, mở và thu hồi. Lead chạy lại cùng 048 trên Supabase thật trong CI. |
| 62A-GAME | dx_game | PASS 3 lượt PostgreSQL tạm. Kiểm tra giao dịch có chờ khóa, XO, Caro, Ledger và quyền bảng hạng. Lead đưa vào CI, giữ luật kinh tế hiện tại. |
| 62A-R1/R2 | dx_review | Review độc lập, 92 ca ở mốc đầu. Phát hiện quyền SET ROLE, timeout, chuẩn hóa loopback, thiếu đối chứng và rủi ro SDK báo đã đăng xuất khi provider từ chối. Lead sửa và thêm kiểm thử tương ứng. |

## Hành vi được kiểm tra

- Thông báo xác minh người dùng ở Auth và `dx_session_active()` trước khi render. Thiếu cấu hình, Auth/RPC lỗi hoặc treo, response bất thường đều đóng quyền. Kiểm tra 307/303, email chưa xác minh, phiên hết hạn, khóa và thu hồi bằng test phân loại, SQL và E2E. Không trả nội dung lỗi provider ra trang.
- Hook đăng ký do Auth gọi bằng quyền invoker. Kiểm tra ngoài Gmail bị từ chối 403, hai tài khoản Gmail chưa xác minh không đăng nhập được, lần lượt xác minh qua Mailpit rồi đăng nhập. Mỗi tài khoản dùng một phiên SDK và một ngữ cảnh Chromium. Hai hồ sơ khác nhau. Kiểm tra cả hai trang và redirect của khách.
- Hai luồng DM và một luồng thông báo nhận sự kiện có kiểm soát trước thu hồi. Trình duyệt tắt thông báo DM cho tài khoản B. Tin vẫn đến cả hai phía, B không có thông báo mới, A giữ lựa chọn riêng. Sau khi bật lại, xác nhận liên kết đúng phòng và đánh dấu đã đọc qua Server Action rồi kiểm tra lại bằng RPC. Sau lệnh thu hồi, phiên cũ bị từ chối ở RPC và trình duyệt. Bên gửi vẫn thấy DM mới. Không có DM hoặc thông báo mới trên kênh bị thu hồi trong 2 giây sau đối chứng. Phiên mới đọc được thông báo đó. Đây là kiểm tra lọc sự kiện trong cửa sổ quan sát, không khẳng định WebSocket bị ngắt.
- Đăng xuất mọi thiết bị từ chối sai Origin với 403, phiên không hợp lệ với 401. Trả 204 khi Auth xác nhận. Phiên SDK khác của cùng người dùng mất quyền, tài khoản còn lại vẫn hoạt động. Test mô phỏng 401, 403, 404, 429, 500 và 503 từ provider, trường hợp không gửi request, sai scope và exception. Đổi mật khẩu giữ cảnh báo nếu không xác nhận được thu hồi.
- Bốn kết nối PostgreSQL, ba phiên xác thực của hai người dùng và kiểm tra anon. Xác nhận 7 lần chờ khóa bằng `pg_blocking_pids`. Tặng Coin và checkout trùng cùng khóa chỉ ghi một lần, đổi payload trả 22023. Tranh chấp số dư trả P0001, ví còn 85 và 80 Coin trước thưởng. Hai ván kết thúc một lần, lượt cũ 40001, gửi lại sau khi kết thúc 55000. Tổng Ledger khớp Coin và XP của hai ví, bảng hạng có đúng thắng/thua và lọc sau chặn.
- Không sửa quy tắc nhân vật, Map V3, hai hình thức multiplayer hay giao diện. Kiểm tra các tệp `*.tsx`, `*.css`, `*.svg`, `components/`, `public/` và `design/` so với main không có thay đổi.

## Lỗi đã gặp khi nghiệm thu

- [50338181578](https://github.com/Nhvuu918/dong-xuyen/actions/runs/50338181578) FAIL do postgres không được SET ROLE thành vai trò Auth quản lý. Chuyển sang kiểm tra quyền và thử hook qua provider, không nâng quyền tài khoản chạy SQL.
- [50339546659](https://github.com/Nhvuu918/dong-xuyen/actions/runs/50339546659) FAIL do cổng POP3 bận. CI bỏ hai cổng mail host không dùng, giữ Mailpit nội bộ.
- [50339829656](https://github.com/Nhvuu918/dong-xuyen/actions/runs/50339829656) FAIL do Next chuẩn hóa địa chỉ loopback. Test giữ kiểm tra cổng, path, query và protocol. API vẫn kiểm tra Origin chính xác.
- [50340367374](https://github.com/Nhvuu918/dong-xuyen/actions/runs/50340367374) FAIL ở bước chờ sự kiện trước thu hồi. Bộ thử xác thực Realtime trước khi join, tách kênh và kiểm tra sự kiện có đối chứng. Kết quả chạy lại ở đầu báo cáo.

## Ma trận Backend 20 module

Đối chiếu [quyết định V3](docs/transfer/requirements/02_YEU_CAU_HIEN_HANH_V3.md) và [danh mục module](docs/transfer/requirements/03_DAC_TA_20_MODULE.md). PASS chỉ áp dụng cho ca kiểm thử ghi rõ trong báo cáo. Không suy ra hoàn tất cả module từ sự tồn tại của schema hay một bài SQL.

| Module | Bằng chứng hiện có | Phần chưa nghiệm thu |
| --- | --- | --- |
| M01 · Tài khoản | 048, `app/login/actions.ts`, `app/auth/`, `app/api/account/sign-out-all`. Miền Gmail, xác minh email, khôi phục và đăng xuất. | SMTP thật, vòng đời thiết bị, cảnh báo đăng nhập, quy trình duyệt đăng ký. |
| M02 · Nhân vật | Hồ sơ theo tài khoản trong 003. | Chờ V3 về sở hữu, chuyển giao, lịch sử và điều kiện kích hoạt. |
| M03 · Khóa tài khoản | 038, `member_moderation.sql`, `session_realtime_access.sql`. Khóa, mở, thu hồi, từ chối phiên cũ và giữ dữ liệu. | Chính sách nhân vật khi khóa và hành vi trên staging. |
| M04 · Hồ sơ, tường | 034, 040–044. Bài, ảnh, bình luận, hiển thị và báo cáo qua `profile_wall.sql`, `wall_moderation.sql`. | Album, dòng thời gian đầy đủ và ma trận chia sẻ. |
| M05 · Mạng xã hội | 008, 044–045, `friend_notification_hardening.sql`. Kết bạn, chặn, tùy chọn và liên kết thông báo. | Theo dõi, lưu, bình chọn và gắn thẻ. |
| M06 · Chat | 008, 019, 021–029, 039. Nhóm chính, DM, nhóm tự tạo, chuyển chủ, lịch sử, con trỏ và gửi lại. `community_access.sql`, `group_transfer.sql`, RLS Realtime. | Tin đa phương tiện, tìm kiếm, phòng theo thế giới và thử mạng staging. |
| M07 · Moments | Chưa thấy Backend riêng ngoài tường 040–043. | Thời hạn 24 giờ, chia sẻ giới hạn, lưu trữ và widget. |
| M08 · Confession | Chưa thấy quy trình riêng trong schema và action. | Ẩn danh, duyệt trước đăng và sảnh riêng. |
| M09 · Sơn Hà Đồ | 012 và `app/map/actions.ts` có địa điểm, sự kiện, check-in, RSVP và chia sẻ. | Chờ đặc tả Map V3. |
| M10 · Thư viện | 001, 006 hỗ trợ nội dung trang chủ. Chưa thấy schema cho tám truyện. | Danh mục thật, quan hệ nhân vật, tổ chức và phòng. |
| M11 · Du Ngoạn | 009–010, 030, 032. Phòng riêng XO/Caro, mã tham gia, phiên bản và kết quả trong `game-economy.mjs`. | Hai hình thức multiplayer còn thiếu định nghĩa. |
| M12 · Trò chơi, học tập | `lib/game-engine.ts`, `lib/gomoku-engine.ts`, luyện tập và bài test engine. | Danh sách game mở rộng, Sudoku, cờ và học tập. |
| M13 · Thành tích, Coin, Store | 010–011, 031–034. Quà Coin, thanh toán, vật phẩm, XP, Ledger, bảng hạng và quyền xem đã kiểm tra đồng thời. | Đối soát lịch sử dài, tải kéo dài và chính sách phát thưởng mở rộng. |
| M14 · Diện mạo | `lib/content-schema.ts`, tùy chọn cục bộ. Chromium kiểm tra lưu màu sau reload. | Đồng bộ theo tài khoản, ngoài phạm vi sửa giao diện. |
| M15 · Ảnh | 007, 042, `lib/image-processor.ts`, API media hồ sơ và Studio, `media_library_access.sql`. | Live Image, vòng đời ảnh và Storage staging. |
| M16 · Admin | 037–038, 047, `actor_matrix.sql`, `admin_audit_access.sql`. Hai ghế ngang quyền, không đọc DM ngoài phòng, có audit. | Khởi tạo hai ghế thật, quy trình thay ghế và quyền bổ sung. |
| M17 · Báo cáo | 008, 038, 043. Báo cáo cộng đồng, tường và xử lý. | Loại báo cáo khác, bằng chứng và giao vụ việc. |
| M18 · Khách | Trang công khai, chơi đơn, kiểm tra Guest trong SQL và giới hạn truy cập thông báo. | Rà toàn bộ đường đọc trên staging, tiến độ cục bộ chờ quyết định. |
| M19 · Hạ tầng | CI, release gate, 048, rollback, runner cô lập và quy trình staging có xác nhận. | Phục hồi bản sao thật và quyết định phát hành. |
| M20 · Di động | Web responsive, `components/community-sync.tsx`, kiểm tra Chromium 390 px. | PWA đầy đủ, push thiết bị và ứng dụng iOS/Android. |

## Bàn giao, chặn phát hành và quay lui

- [API/RPC và hợp đồng Frontend](BACKEND_HANDOVER_62A.md). [Cấu hình staging](STAGING_62A.md). [Lịch sử và thứ tự migration](MIGRATION_ORDER.md).
- Staging độc lập còn BLOCKED. Cần kiểm tra hai ghế Admin đã được cấp thật, hook Gmail, SMTP thử, vòng đời phiên, Realtime và hành vi ở hostname staging. Không tự xác nhận các nghiệp vụ còn thiếu dữ liệu. Chưa có duyệt Production.
- PR nháp có thể đóng mà không ảnh hưởng main. Nếu 048 đã áp dụng trên staging, đóng đăng ký, tắt hook Auth trước, dùng rollback 048 theo hướng dẫn và quay về ứng dụng 61C mức 047. Kiểm tra readiness, đăng nhập và kiểm thử lại. Giữ đăng ký đóng đến khi có kiểm soát tại provider. Không dùng reset để rollback dữ liệu.

## Danh mục tệp

So sánh mã với `c37f05b` bằng `git diff --name-status c37f05b...HEAD`. A là tệp thêm, M là tệp sửa. Bản bàn giao còn cập nhật `CHECKPOINT.md`, `QA_ITERATION_62A.md`, `BACKEND_HANDOVER_62A.md`, `STAGING_62A.md`, `MIGRATION_ORDER.md`, `README.md`, `CHANGELOG.md`, `RELEASE_NOTES.md`, `RELEASE_MANIFEST.json` và `SHA256SUMS.txt`.

```text
M	.github/workflows/quality.yml
M	.github/workflows/staging-acceptance.yml
A	app/api/account/sign-out-all/route.ts
M	app/auth/update-password/actions.ts
M	lib/auth.ts
A	lib/global-sign-out.ts
M	lib/release.ts
A	lib/session-access.ts
M	middleware.ts
M	package-lock.json
M	package.json
M	scripts/browser-local.mjs
A	scripts/browser-staging.mjs
M	scripts/run-sql-acceptance.mjs
M	scripts/smoke-pglite.mjs
A	scripts/test-isolated.mjs
M	supabase/config.toml
A	supabase/migrations/202612170048_registration_hook.sql
A	supabase/rollback/202612170048_registration_hook.rollback.sql
M	supabase/tests/admin_audit_access.sql
M	supabase/tests/coin_economy_integrity.sql
M	supabase/tests/friend_notification_hardening.sql
M	supabase/tests/game_block_locking.sql
M	supabase/tests/game_completion_serialization.sql
M	supabase/tests/game_leaderboard.sql
M	supabase/tests/notification_preferences.sql
M	supabase/tests/notifications_center.sql
M	supabase/tests/platform_release_gate.sql
M	supabase/tests/profile_badge_equipment.sql
M	supabase/tests/realtime_publication_access.sql
A	supabase/tests/registration_hook.sql
M	supabase/tests/release_candidate.sql
A	supabase/tests/session_realtime_access.sql
M	supabase/tests/social_graph_controls.sql
M	supabase/tests/wall_media_and_deep_links.sql
M	supabase/tests/wall_moderation.sql
M	supabase/tests/wall_notifications.sql
M	tests/admin-audit.test.mjs
A	tests/browser-staging.test.mjs
M	tests/coin-economy-integrity.test.mjs
M	tests/game-completion-serialization.test.mjs
A	tests/global-sign-out.test.mjs
A	tests/integration/browser-accounts.mjs
A	tests/integration/game-economy.mjs
A	tests/integration/isolated-auth.mjs
A	tests/notification-auth.test.mjs
M	tests/notification-preferences.test.mjs
M	tests/platform-hardening.test.mjs
M	tests/registration-email.test.mjs
M	tests/release-operations.test.mjs
```
