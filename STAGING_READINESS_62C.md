# Đông Xuyên • 东川 — Staging Readiness 62C (`3.0.0-alpha.63` · Migration `050`)

Tài liệu nghiệm thu staging duy nhất cho Iteration 62C. Không sử dụng dữ liệu Production, tài khoản thật hoặc service-role key trên client.

## 1. Staging Deployment Checklist

- [ ] Xác nhận dự án Supabase staging cô lập (có thể hủy) và chụp snapshot dự phòng trước khi áp dụng migration.
- [ ] Đối chiếu lịch sử migration đích: giữ duy nhất một bản `041`, xác nhận trạng thái `046`, `047`, `048`, `049` trước khi đẩy `050`.
- [ ] Bảo vệ GitHub Environment `staging` bằng giới hạn nhánh và phê duyệt thủ công.
- [ ] Đóng đăng ký công khai trong thời gian nâng cấp schema.
- [ ] Chạy workflow **Dong Xuyen staging acceptance** chế độ dry-run (`target_confirmation=dong-xuyen-staging`, `expected_project_ref=<ref>`, `apply_migrations=false`, `browser_accounts=false`).
- [ ] Sau khi duyệt dry-run, chạy `apply_migrations=true` để áp dụng `050` và chạy 31 tệp SQL acceptance.
- [ ] Cấp đúng hai ghế Admin ngang quyền bằng quy trình bootstrap được phê duyệt (không dùng fixture CI).
- [ ] Bật xác nhận email và Auth hook **Before User Created** trỏ tới `public.dx_before_user_created` trong Supabase Auth.
- [ ] Deploy ứng dụng `3.0.0-alpha.63` từ commit đã PASS CI trên `integration/62c-hardening` / `integration/62`.
- [ ] Xác minh `GET /api/health` và `GET /api/ready` trả `ready: true`, `version: "3.0.0-alpha.63"`, `migration_level: 50`.
- [ ] Chạy `browser_accounts=true` (hai tài khoản Member) trên staging và smoke test thủ công theo ma trận mục 4.

## 2. Environment Variables Checklist

| Biến | Phạm vi | Yêu cầu | Ghi chú |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Server & Client | Bắt buộc | URL dự án staging cô lập |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Server & Client | Bắt buộc | Publishable / anon key cùng dự án (KHÔNG dùng `service_role`) |
| `APP_ORIGIN` | Server | Bắt buộc | Origin chính xác (vd. `https://staging.example.com`) cho CSRF/Origin check và email callback |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only (nếu dùng media admin) | Tùy chọn / Bảo mật | Tuyệt đối không có tiền tố `NEXT_PUBLIC_`, không đưa vào log/client |
| `STAGING_PROJECT_REF` | GitHub Env `staging` | Bắt buộc (workflow) | Khớp `expected_project_ref` khi dispatch |
| `STAGING_DATABASE_URL` | GitHub Env `staging` | Bắt buộc (workflow) | PostgreSQL direct/session-pooler TLS, cổng `5432` |
| `SUPABASE_ACCESS_TOKEN` | GitHub Env `staging` | Bắt buộc (workflow) | Scope tối thiểu cho dự án staging |
| `SUPABASE_DB_PASSWORD` | GitHub Env `staging` | Bắt buộc (workflow) | Chỉ dùng trong Environment secret |
| `STAGING_SUPABASE_ANON_KEY` | GitHub Env `staging` | Bắt buộc (`browser_accounts`) | Cùng dự án với `STAGING_PROJECT_REF` |
| `STAGING_TEST_EMAIL_A/B`, `STAGING_TEST_PASSWORD_A/B` | GitHub Env `staging` | Bắt buộc (`browser_accounts`) | Hai tài khoản Member `@gmail.com` đã xác minh, mật khẩu 12–128 ký tự |

## 3. Test Account Matrix

| Tài khoản | Vai trò | Mục đích | Quy tắc |
| --- | --- | --- | --- |
| Guest | Chưa đăng nhập | Nội dung công khai, game đơn, redirect auth | Không truy cập `/community`, `/notifications`, `/account`, `/store/{wallet,orders,seller}`, `/studio` |
| Unverified | Email chưa xác minh | Xác nhận bị chặn ở middleware/action | Chuyển hướng `/login?status=check` hoặc `/login` |
| Member A | `authenticated` (đã xác minh) | Chat, kết bạn, thông báo, tường, ví Coin, Store, game | Dùng Gmail thử do nhóm kiểm soát |
| Member B | `authenticated` (đã xác minh) | Tương tác chéo 2 phiên với Member A (chặn, DM, lời mời, chuyển Coin, XO/Caro) | Khác Member A, không có ghế Admin |
| Seller | Member A/C đã duyệt gian hàng | Đăng & chỉnh sửa sản phẩm (`category_slug`, `giftable`) | Không tự mua sản phẩm của chính mình |
| Admin 1 & Admin 2 | 2 ghế Admin ngang quyền | Studio CMS, kiểm duyệt, thành viên, cửa hàng, broadcast, audit | Xác minh mất phiên bị từ chối dù vẫn giữ ghế |

## 4. Smoke Test Matrix

| Phân hệ | Kịch bản chính | Kết quả đạt |
| --- | --- | --- |
| Auth & Session | Đăng ký ngoài Gmail bị chặn; Gmail xác nhận email; đăng nhập; đăng xuất cục bộ; `POST /api/account/sign-out-all` | `403` cho non-Gmail, `204` cho sign-out-all, xóa private state client, phiên cũ bị từ chối |
| Missing Auth | Truy cập `/notifications`, `/notifications/settings`, `/community`, `/account`, `/studio` khi thiếu config | HTTP `503` thống nhất, `Cache-Control: private, no-store` |
| Friend Direction | A tìm B gửi lời mời; B tìm A thấy **Chấp nhận / Từ chối**; A tìm B thấy **Đã gửi lời mời / Hủy lời mời** | Đúng `relationship_status`, đúng avatar, hủy/từ chối/chấp nhận đồng bộ |
| Chat & Read Cursor | Gửi/sửa/thu hồi/báo cáo tin nhắn; đọc qua `markReadThrough`; gửi lại sau thu hồi phiên | Giữ đúng phòng khi sửa lỗi/báo cáo; con trỏ đơn điệu không lùi; dừng retry sau lỗi liên tiếp khi mất phiên |
| Notifications | Lọc category/date/unread + phân trang; giả lập `read_failed`/`invalid`; bật/tắt 10 preferences; realtime | Giữ nguyên filter/cursor qua `return_to`; chặn open redirect & query injection |
| Cosmetics & Store | Trang bị/gỡ frame, theme, badge; kiểm tra hồ sơ người khác không sở hữu frame/theme; tặng Coin & checkout idempotent; sửa sản phẩm seller | 049 chặn frame/theme không hợp lệ, giữ nguyên badge; 050 giữ `category_slug`/`giftable`, hiển thị `other_display_name`, `recipient_display_name`, ẩn mua sản phẩm tự đăng |
| Games & Map | Chơi XO & Caro 2 phiên (`outcome` win/loss/draw); di chuyển khi hết phiên/không đúng lượt; check-in & RSVP | Phân loại lỗi `stale`/`finished`/`inactive`/`permission_denied`/`auth`; `map/actions` giữ `/login?status=session` |
| Studio | Truy cập từng vai trò (Guest/Member/Admin mất phiên/Admin hợp lệ); broadcast `campaign_key` 8–100 | Member về `/account`, mất phiên về `/login?status=session`, `campaign_key` sai độ dài bị từ chối |

## 5. Migration Verification (`001–050`)

- Chuỗi migration: `001` đến `050` không thiếu số, giữ duy nhất một bản `041`.
- Hàm kiểm tra phát hành: `public.dx_platform_release_status()` phải trả:
  - `version`: `"3.0.0-alpha.63"`
  - `migration_level`: `50`
  - `checks.profile_cosmetic_access`: `true` (049)
  - `checks.data_contract_access`: `true` (050)
  - `checks.registration_hook_grants`: `true` (048)
  - `ready`: `true` (bao gồm kiểm tra 2 ghế Admin đã cấp)
- Kiểm tra tự động trên CI: `supabase db reset`, `supabase db lint --fail-on error`, 31 tệp SQL acceptance trong `scripts/run-sql-acceptance.mjs`, kiểm thử giao dịch đồng thời trên Supabase tạm.

## 6. Rollback Procedure

1. **Từ 050 về 049:** Tạm dừng bản ứng dụng `alpha.63`, chạy `supabase/rollback/202612170050_data_contracts.rollback.sql`, triển khai lại `alpha.62`, chạy `notify pgrst, 'reload schema'`, kiểm tra `migration_level = 49`.
2. **Từ 049 về 048:** Chỉ thực hiện khi tạm ngưng truy cập `/members/[id]` (rollback khôi phục lỗi hiển thị cũ của frame/theme). Chạy `supabase/rollback/202612170049_profile_cosmetic_access.rollback.sql` và ứng dụng `alpha.61`.
3. **Từ 048 về 047:** Đóng đăng ký và tắt Auth hook `dx_before_user_created` trước khi chạy rollback `048`; khôi phục ứng dụng `61C` cùng DB `047`.

## 7. Release Acceptance Criteria

- [ ] Toàn bộ P0/P1 đã được xử lý và có regression test.
- [ ] `typecheck`, `test:source`, `test`, `verify:release:strict`, `next build`, secret scan, `git diff --check`, `SHA256SUMS.txt` đều PASS.
- [ ] CI `Platform quality gates` (`application-acceptance` & `database-migrations`) PASS trên commit HEAD của PR.
- [ ] `Dong Xuyen staging acceptance` PASS cả `apply_migrations=true` và `browser_accounts=true` trên dự án staging cô lập.
- [ ] Technical Lead nghiệm thu kết quả E2E 2 phiên (bao gồm Realtime, email thật, GPS check-in, Studio hai Admin) trước khi bỏ Draft / merge `main`.

## 8. Blockers cần chủ dự án cung cấp

1. Dự án Supabase staging cô lập và xác nhận `STAGING_PROJECT_REF`.
2. GitHub Environment secrets cho `staging` (`STAGING_DATABASE_URL`, `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`, `STAGING_SUPABASE_ANON_KEY`, `STAGING_TEST_EMAIL_A/B`, `STAGING_TEST_PASSWORD_A/B`).
3. Hostname HTTPS staging thật + cấu hình `APP_ORIGIN` + SMTP/Auth hook `dx_before_user_created` đã bật trên dashboard Supabase staging.
4. Quyết định cấp 2 ghế Admin thử trên staging để hoàn tất kiểm thử Studio hai Admin.
5. Phê duyệt tạo/duyệt PR vào `integration/62` (và sau đó `main` khi staging PASS).
