# QA 61C · Nền tích hợp của PR #1

Mốc mã nguồn `6c7ee1e` trên `backend/61`. [Checkpoint](CHECKPOINT.md) ghi đầy đủ các SHA. Giữ nguyên runtime 3.0.0-alpha.60 và mức 047. Không tạo nhánh tích hợp hoặc PR thứ hai. [QA 61](QA_ITERATION_61.md) giữ bằng chứng lỗi 42702 trước khi tích hợp.

## Kiểm tra nền

- Git xác nhận `origin/main` đã chứa 61A và 61B. Không có tệp trùng giữa hai tập thay đổi từ `7942242`. So với main, `app/`, `components/`, `design/` và `public/` giống hệt. So với Backend 61, giữ nguyên `supabase/migrations/`, `supabase/rollback/`, middleware, action, route và thư viện nghiệp vụ.
- [Run 50265102612](https://github.com/Nhvuu918/dong-xuyen/actions/runs/50265102612) trên main hỏng bước lint DB. [50250068200](https://github.com/Nhvuu918/dong-xuyen/actions/runs/50250068200) và [50249930309](https://github.com/Nhvuu918/dong-xuyen/actions/runs/50249930309) đạt trên Backend 61 trước khi tích hợp. Đối chiếu [Checks của PR #1](https://github.com/Nhvuu918/dong-xuyen/pull/1/checks) theo SHA mới.
- Node 22.16.0, npm 10.9.2. PASS `npm ci`, `npm run acceptance -- --strict` (7 bước, 98 tệp TS/TSX), `npm run typecheck`, `npm run build`, `npm test` (278/278), `npm run test:source` (271/271), `npm run verify:release:strict` (47 migration, 240 định nghĩa SECURITY DEFINER), `npm audit --audit-level=high` (0), `git diff --check`.
- PGlite 0.6.3 cô lập với Auth và Storage mô phỏng. `node scripts/smoke-pglite.mjs` chạy 001–047 rồi 27 tệp theo `scripts/run-sql-acceptance.mjs`. Lần đầu gặp `fresh session denied` khi tạo lại phiên trong cùng mili giây. Đã kiểm tra mốc bằng thời điểm thu hồi, tạo phiên mới với UUID riêng sau mốc đó và kiểm tra thu hồi lần nữa. Sau sửa, 3/3 lượt đạt 27/27, rollback 047 rồi 046, áp lại 046 rồi 047, so sánh readiness và chạy lại actor matrix. DB mới chỉ còn `admin_slots=false` ngoài giao dịch.
- Supabase CLI 3.5.0 cục bộ BLOCKED do Docker dùng VFS hết dung lượng khi tải stack. Chạy reset, lint và SQL trên DB cô lập của job `database-migrations` trong `.github/workflows/quality.yml`. Không chạy trên DB đích.
- Staging và hai phiên đăng nhập BLOCKED do thiếu cấu hình dự án, kết nối và tài khoản thử. Không có thao tác trên Production.
