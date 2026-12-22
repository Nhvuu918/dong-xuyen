# Đông Xuyên • 东川 — Staging & Release Readiness 62G (`3.0.0-alpha.63` · Migration `051`)

Đọc [checkpoint](CHECKPOINT.md) và [bàn giao](CODEX_TAKEOVER_HANDOFF.md) để xác định RC hiện tại. Không sử dụng dữ liệu Production, tài khoản thật hoặc `service_role` key trên client.

> Lịch sử 62G sau PR #6 (2026-12-19): **Supabase `dong-xuyen-staging` (`akvjdiolnqlrjlvzxqyo`, `ap-northeast-1`, PG `17.12`) = `READY` (`43/43` checks `true`, `001–051`, Auth hook `403`, 32/32 SQL acceptance, rollback drill `051 → 050 → 051` PASS, hosted Chrome E2E PASS).** Ruleset `protect-main` (ID `29964063`) đã **Active**, `allow_auto_merge: true`. GitHub Environment `staging` đã có **6/9 secrets**. Còn chờ chủ dự án: 3 secrets (`SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`, `STAGING_DATABASE_URL`), SMTP thật, đăng nhập Vercel Hobby (`hnd1`), và xác nhận Codex 62H trước khi chạy `staging-acceptance.yml` / merge `main`. Chưa deploy Production, chưa mở Iteration 63.

## 1. Cấu hình GitHub Environment `staging`

Environment `staging` đã được cấu hình `custom_branch_policies: true` với 3 nhánh: `main`, `integration/62`, `integration/62g-release-readiness`. Workflow `.github/workflows/staging-acceptance.yml` cần **9 secrets** (Environment scope) và **0 variables**:

| Secret | Yêu cầu | Ghi chú |
| --- | --- | --- |
| `STAGING_PROJECT_REF` | Bắt buộc | Ref dự án Supabase `dong-xuyen-staging` (20 ký tự `[a-z0-9]`); phải khớp `expected_project_ref` khi dispatch |
| `STAGING_DATABASE_URL` | Bắt buộc | PostgreSQL direct/session-pooler có TLS, cổng `5432`, chỉ 1 query param `sslmode=require|verify-ca|verify-full` |
| `SUPABASE_ACCESS_TOKEN` | Bắt buộc | Personal Access Token cho Management API / Supabase CLI (scope tối thiểu cho staging) |
| `SUPABASE_DB_PASSWORD` | Bắt buộc | Mật khẩu DB dự án `dong-xuyen-staging` |
| `STAGING_SUPABASE_ANON_KEY` | Bắt buộc (`browser_accounts`) | Publishable / anon key cùng dự án (tự động từ chối `service_role`) |
| `STAGING_TEST_EMAIL_A`, `STAGING_TEST_EMAIL_B` | Bắt buộc (`browser_accounts`) | 2 tài khoản Member `@gmail.com` khác nhau đã xác minh |
| `STAGING_TEST_PASSWORD_A`, `STAGING_TEST_PASSWORD_B` | Bắt buộc (`browser_accounts`) | Mật khẩu 12–128 ký tự |

Biến runtime thực tế mà ứng dụng Next.js đọc (`app/`, `lib/`, `components/`, `middleware.ts`): `APP_ORIGIN` (HTTPS origin chính xác), `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, và **`SUPABASE_SERVICE_ROLE_KEY` (server-only, tuyệt đối không dùng tiền tố `NEXT_PUBLIC_`)**. Lưu ý kỹ thuật: `readStorageServerConfig()` trong `lib/runtime-config.ts` bắt buộc có `SUPABASE_SERVICE_ROLE_KEY` cho `/api/ready` (`storage_credentials`), `/api/studio/media`, `/api/profile/media`, và `scripts/preflight.mjs` — không được xóa khỏi Vercel runtime trừ khi thiết kế lại hai route upload ảnh.

Phương án hosting HTTPS miễn phí cho staging (Next.js 15.5 SSR + Server Actions + `sharp` native):
- **Khuyến nghị số 1: Vercel Hobby (Free, $0/tháng)** — hỗ trợ native Next.js 15.5 App Router/Middleware/`sharp`, HTTPS tự động, gắn GitHub `Nhvuu918/dong-xuyen`, region Tokyo (`hnd1`) gần Supabase Tokyo (`ap-northeast-1`). (Lưu ý: chỉ phù hợp phi thương mại/staging; rà soát plan trước Production thương mại.)
- **Thay thế: Netlify Free** (hỗ trợ OpenNext + `sharp`) hoặc **Render Free** (ngủ sau 15 phút nhàn rỗi).
- **Không tương thích:** GitHub Pages (chỉ static, không hỗ trợ SSR/Server Actions) và Cloudflare Workers (không hỗ trợ native `sharp`).
- **Railway:** CLI cục bộ đã đăng nhập nhưng Free Trial hết hạn sẽ tính phí theo mức sử dụng, không ưu tiên để giữ nguyên tắc không phát sinh chi phí.

## 2. Thứ tự chạy `Dong Xuyen staging acceptance`

1. Chụp snapshot dự phòng trên dự án Supabase staging cô lập.
2. Đối chiếu lịch sử migration đích: giữ duy nhất một bản `041`, xác nhận trạng thái `046`–`050` trước khi áp dụng `051`.
3. Đóng đăng ký công khai trong lúc nâng cấp schema.
4. Dispatch workflow **Dong Xuyen staging acceptance** chế độ dry-run:
   - `target_confirmation=dong-xuyen-staging`
   - `expected_project_ref=<ref>`
   - `apply_migrations=false`
   - `browser_accounts=false`
5. Duyệt kế hoạch `supabase db push --dry-run`, sau đó dispatch lại với `apply_migrations=true` để áp dụng `001–051` và chạy đủ **32 tệp SQL acceptance** (`scripts/run-sql-acceptance.mjs --report-readiness`).
6. Xác minh `public.dx_platform_release_status()` trả:
   - `version`: `"3.0.0-alpha.63"`
   - `migration_level`: `51`
   - `checks.registration_hook_grants`: `true` (048)
   - `checks.profile_cosmetic_access`: `true` (049)
   - `checks.data_contract_access`: `true` (050)
   - `checks.lint_security_hardening`: `true` (051)
   - `checks.store_admin_seller_access`: `true`
   - `checks.admin_slots`: `true` sau bước bootstrap 2 ghế Admin
   - `ready`: `true`
7. Bật xác nhận email, SMTP thật và Auth hook **Before User Created** trỏ tới `public.dx_before_user_created`.
8. Cấp đúng **2 ghế Admin ngang quyền** bằng `supabase/bootstrap/assign_two_admins.sql` (operator DB, không dùng fixture CI).
9. Triển khai ứng dụng `3.0.0-alpha.63` từ commit RC đã PASS CI; xác minh `GET /api/health` và `GET /api/ready` (`ready: true`, `version: "3.0.0-alpha.63"`, `migration_level: 51`).
   - Vercel dùng `VERCEL_GIT_COMMIT_SHA`. Nếu build thủ công thiếu biến này, truyền `DX_BUILD_COMMIT=$(git rev-parse HEAD)` vào **môi trường build** từ checkout sạch đúng SHA. Hai API trả `build` là SHA-256 của chuỗi SHA đầy đủ, hoặc null nếu thiếu định danh hợp lệ. So sánh bằng lệnh live trước khi chốt RC.
10. Sau khi xem kế hoạch, chạy nghiệm thu cuối với cả `apply_migrations=true` và `browser_accounts=true` trên cùng SHA và cùng lượt chạy của `integration/62`. Chromium trong workflow dùng Next trên loopback và Supabase staging. Ghi nhận HTTPS riêng tại RC (hai tài khoản Member độc lập) và chạy smoke test chéo 2 phiên (bao gồm Realtime, email thật, GPS check-in, Seller edit & chặn oracle `42501`, Studio 2 Admin và thu hồi phiên).

## 3. Drill rollback `051 → 050` (và dây chuyền `050 → 047`)

Thực hiện trên staging cô lập trước khi duyệt RC:

1. **051 → 050:** Chạy `supabase/rollback/202612170051_lint_and_security_hardening.rollback.sql`, chạy `notify pgrst, 'reload schema'`, xác minh `migration_level = 50` và khóa `lint_security_hardening` không còn trong `checks` (lưu ý: rollback khôi phục oracle trạng thái bán sản phẩm P2, nên giữ tạm ngưng `/store/seller` khi test). Áp dụng lại `202612170051_lint_and_security_hardening.sql` trước khi mở lại.
2. **050 → 049:** Tạm dừng app `alpha.63`, chạy `supabase/rollback/202612170050_data_contracts.rollback.sql`, quay lại app `alpha.62`, xác nhận `migration_level = 49`.
3. **049 → 048:** Tạm ngưng `/members/[id]`, chạy rollback `049`, quay lại app `alpha.61`.
4. **048 → 047:** Đóng đăng ký và **tắt Before User Created hook trước**, chạy rollback `048`, quay lại app `61C` / `047`.

Xem chi tiết ở [MIGRATION_ORDER.md](MIGRATION_ORDER.md) và lịch sử kiểm thử ở [STAGING_READINESS_62C.md](STAGING_READINESS_62C.md).

## 4. Quy ước Tag & Release Note (`engineering_iteration` vs `runtime_version`)

- `engineering_iteration` (`62`): đợt phát triển tổng thể gồm 62A–62G.
- `runtime_version` (`3.0.0-alpha.63`): hợp đồng ứng dụng/schema; chỉ tăng khi đổi hợp đồng runtime hoặc schema gate.
- Đề xuất tag phát hành sau khi chủ dự án duyệt merge RC vào `main`: `v3.0.0-alpha.63-iter62` (chưa tạo tag cho đến khi staging PASS và `main` nhận RC).
- Release note nêu rõ: migration `050` (data contracts), migration `051` (PL/pgSQL lint 0 cảnh báo, đóng oracle seller `42501`, index `dx_notifications_user_feed_idx` & `dx_friendships_user_high_status_idx`), cải tiến UI/UX responsive 62F (52 lượt render Chrome + 12 phép đo tương phản 6 bảng màu).

## 5. Ghi nhận vận hành & PR cũ

- **Node.js 20 deprecation warning trên GitHub Actions:** `actions/checkout@v4` và `actions/setup-node@v4` đang bị runner chuyển sang Node.js 24. Không chặn CI hiện tại; lên kế hoạch nâng lên bản v5/hỗ trợ Node 24 trong đợt bảo trì CI riêng sau khi chủ dự án duyệt.
- **Không có auto-deploy Production:** Đã xác minh `.github/workflows/quality.yml` (`production-promotion-gate` chỉ chạy với `workflow_dispatch`) và `.github/workflows/staging-acceptance.yml` (`workflow_dispatch`). Merge `main` không tự kích hoạt deploy Production.
- **PR cũ đã được tích hợp đầy đủ (ancestor của `integration/62` `602b761`):**
  - PR #3 (`frontend/62-wip` `8c62528` → `main`, Draft)
  - PR #4 (`backend/62` `0e6be8b` → `main`, Draft)
  - PR #5 (`backend/62-hardening` `f8f35f8` → `backend/62`, Draft)
  Giữ mở đến khi RC cuối cùng được merge vào `main`, tránh merge trùng.

## 6. Cổng duyệt cuối cùng để merge `integration/62 → main`

- [x] Chuỗi 62A–62F đã tích hợp sạch vào `integration/62` (`602b761`, PR #6).
- [x] `typecheck`, `scan:syntax`, `test:source`, `test`, `build`, `verify:release:strict`, `SHA256SUMS.txt` PASS.
- [x] CI `Platform quality gates` (`application-acceptance`, `database-migrations`) PASS.
- [x] Đã xác minh không có deploy Production tự động khi merge `main`.
- [x] Ruleset `protect-main` (ID `29964063`) đã Active và `allow_auto_merge: true` đã bật.
- [x] Migration `001–051`, `db lint` (0/0), **32/32 SQL acceptance** trên PG `17.12`, Auth hook `dx_before_user_created` (`403` live), 2 ghế Admin, `dx_platform_release_status()` (`ready: true`, `43/43`).
- [x] Drill rollback `051 → 050 → 051` và hosted Chrome E2E (Member A/B, 2 Admin Studio, `sign-out-all` `403`/`204`) PASS trên `dong-xuyen-staging`.
- [x] 6/9 secrets đã thiết lập trên GitHub Environment `staging` (`STAGING_PROJECT_REF`, `STAGING_SUPABASE_ANON_KEY`, `STAGING_TEST_EMAIL_A/B`, `STAGING_TEST_PASSWORD_A/B`).
- [ ] Chủ dự án nạp 3 secrets còn lại (`SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`, `STAGING_DATABASE_URL`) qua Terminal an toàn và chạy `Dong Xuyen staging acceptance` (`apply_migrations=true` và `browser_accounts=true`).
- [ ] Cấu hình SMTP thật trên `dong-xuyen-staging` (và cập nhật `additional_redirect_urls` khi có HTTPS staging URL).
- [ ] Kết nối hosting HTTPS miễn phí (Vercel Hobby, region Tokyo `hnd1`) cho staging với 5 biến runtime của app.
- [ ] Xác nhận phối hợp Codex 62H và phê duyệt chính thức 2 mục business rules P3 còn mở (nếu đổi trước phát hành).
- [ ] Chuyển PR RC cuối cùng sang Ready for review, xác minh required checks xanh và merge commit vào `main` (không dùng `--admin`, không force push).

## 7. Checklist hạ tầng Production độc lập (`053` baseline)

Production **không** dùng chung DB hoặc Vercel project với `dong-xuyen-staging` (`akvjdiolnqlrjlvzxqyo`).

1. **Supabase Production project riêng** (khuyến nghị region Tokyo `ap-northeast-1`, PG 17, **bật Daily Backups / PITR trước khi bật xóa vĩnh viễn `053`** vì sau khi có lần xóa đã commit rollback `053 → 052` sẽ từ chối bằng mã `55000` — chỉ có thể forward-fix hoặc khôi phục từ backup).
   - Chạy migration `001–053` theo đúng thứ tự (`supabase db push --dry-run --remote --skip-vault` → kiểm tra → `--yes`).
   - Cấu hình Auth hook `Before User Created` trỏ `public.dx_before_user_created`, SMTP thật, `site_url` và `additional_redirect_urls` trỏ đúng HTTPS `APP_ORIGIN` Production.
   - Chạy bootstrap 2 ghế Admin ngang quyền (`supabase/bootstrap/assign_two_admins.sql`) bằng email Gmail đã xác minh của 2 Admin chính thức (không dùng tài khoản thử).
   - Xác nhận `dx_platform_release_status()` trả `ready: true`, `version: "3.0.0-alpha.63"`, `migration_level: 53`, toàn bộ 45 checks `true`.
2. **Vercel Production project riêng** (ví dụ `dong-xuyen`, region `hnd1`, gắn nhánh `main` của `Nhvuu918/dong-xuyen`, kiểm tra gói Vercel phù hợp mục đích thương mại nếu cần).
   - Cấu hình 6 biến môi trường cho `Production` (lấy từ Supabase Production, **không** dùng staging): `APP_ORIGIN`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (server-only, không tiền tố `NEXT_PUBLIC_`).
3. **GitHub Environment `production-approval`** trên repo `Nhvuu918/dong-xuyen`:
   - Bật **Required reviewers** (chủ dự án) và giới hạn **Deployment branches** chỉ `main`.
   - Khớp với job `production-promotion-gate` trong `.github/workflows/quality.yml` (chỉ chạy qua `workflow_dispatch` trên `main`).
4. **Nghiệm thu sau deploy Production:** kiểm tra `GET /api/health` (`build == sha256(main)`), `GET /api/ready` (`200`, `migration_level: 53`, 5/5 checks `true`), smoke check trình duyệt HTTPS, và chỉ đặt `production_ready: true` sau khi đạt toàn bộ gate.

### Phương án Free (\$0) phi thương mại (Alpha)
- **Giới hạn:** Supabase Free không có Daily Backups/PITR; Vercel Hobby chỉ dành cho mục đích phi thương mại.
- **Bảo vệ xóa dữ liệu (`053`):** `app/studio/members/actions.ts` mặc định khóa xóa vĩnh viễn qua Studio trừ khi đặt `DX_ALLOW_PERMANENT_DELETE=true`. Yêu cầu xóa dữ liệu cá nhân tiếp tục được xử lý theo quy trình vận hành riêng có xác minh và backup trước khi xóa.
- **Backup mã hóa:** dùng `scripts/backup-encrypted.mjs --backup <file.enc>` và `--verify <file.enc>` (AES-256-GCM + scrypt, `BACKUP_DATABASE_URL` + `BACKUP_PASSPHRASE` >= 16 ký tự); lưu bản mã hóa ở nơi riêng tư ngoài máy chủ, tách riêng passphrase.
