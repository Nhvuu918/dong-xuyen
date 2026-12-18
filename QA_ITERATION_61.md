# QA 61 · Danh sách người bán của Admin

Bản 7942242 (60.1) đạt kiểm thử ứng dụng nhưng GitHub Actions dừng ở bước supabase db lint --fail-on error. Xem [lần chạy trên main](https://github.com/Nhvuu918/dong-xuyen/actions/runs/50249070121). Lỗi PostgreSQL 42702 xảy ra vì tên tham số đầu ra user_id của public.dx_store_admin_sellers_list() cũng là tên cột trong admin_slots.

## Bằng chứng trước khi gửi nhánh

- Đã chạy actor_matrix.sql mới trên 046 trong PGlite. Tái hiện lỗi ở điều kiện IF ngay khi Admin thứ nhất gọi danh sách.
- 047 chỉ rõ seat.user_id. Trên 047, cả hai Admin đều thấy đơn QA Store, còn thành viên, khách và người dùng với phiên không khớp bị từ chối. Fixture nằm trong transaction rollback.
- Node 24.22.3, npm run test:source đạt 271/271. npm run acceptance -- --strict đạt cả 7 bước gồm 278 kiểm thử, 47 migration, 96 tệp kiểm tra cú pháp, typecheck và production build.
- scripts/smoke-pglite.mjs với @electric-sql/pglite 0.6.3 chạy trên DB cô lập có auth/storage mô phỏng. Cả 27 tệp SQL theo thứ tự đều đạt. Đã hoàn tác 047 rồi 046, áp dụng lại 046 rồi 047, đối chiếu readiness và chạy lại actor_matrix. admin_slots vẫn false ngoài giao dịch thử.

## Xác minh sau khi gửi nhánh

Xem [Platform quality gates của backend/61](https://github.com/Nhvuu918/dong-xuyen/actions/workflows/quality.yml?query=branch%3Abackend%2F61) tại commit chứa 047 để kiểm tra Supabase CLI trên GitHub. Chưa triển khai staging, production hay chạy hai trình duyệt đăng nhập.
