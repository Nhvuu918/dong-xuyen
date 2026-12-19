# Bản nháp Iteration 62H · 3.0.0-alpha.63 · 051

Chưa phát hành. Bản tích hợp giữ hợp đồng dữ liệu 050, sửa quyền người bán và chỉ mục 051, cùng cải tiến giao diện 62F. Studio yêu cầu quyết định duyệt rõ ràng, báo lỗi khi dữ liệu đã thay đổi và giữ nguyên phần thưởng nếu biểu mẫu thiếu giá trị. CI kiểm tra tính toàn vẹn của gói nguồn và diễn tập hoàn tác trên cơ sở dữ liệu dùng một lần. Vẫn cần nghiệm thu và diễn tập trên staging trước khi phát hành.

# Đông Xuyên • 东川 — Backend 62A · 3.0.0-alpha.61 · 048

Bản đề nghị nghiệm thu trên `backend/62`. Chưa phát hành. Cần ghép ứng dụng với DB 048. Không đưa cấu hình CLI lên dự án hosted mà thiếu bước kích hoạt Auth và xác minh thực tế.

- [Hợp đồng cho Frontend](BACKEND_HANDOVER_62A.md) mô tả chuyển hướng, 503 và API đăng xuất mọi thiết bị. Không đổi giao diện hoặc luật trò chơi.
- [Kiểm thử và giới hạn](QA_ITERATION_62A.md) phân biệt CI cô lập với [staging](STAGING_62A.md).
- Khi cần quay lui, tắt hook trước khi hoàn tác 048 theo [thứ tự migration](MIGRATION_ORDER.md).

# Đông Xuyên • 东川 — Backend 61 · 3.0.0-alpha.60 · 047

Sửa lỗi PostgreSQL 42702 trong RPC dx_store_admin_sellers_list bằng cách định danh cột seat.user_id. Giữ nguyên dữ liệu, thứ tự danh sách và quyền của cả hai Admin. Bổ sung kiểm thử với hồ sơ người bán chờ duyệt trong giao dịch tự hoàn tác.

# Iteration 60 · 3.0.0-alpha.59

Xem CHECKPOINT.md cho phạm vi hợp nhất và QA_ITERATION_60.md cho kiểm thử.

# Đông Xuyên • 东川 — Bản 59

- **Thông báo kết bạn chuẩn hóa & đi thẳng hồ sơ**: Lời mời kết bạn (`friend_request`) và thông báo chấp nhận kết bạn (`friend_accepted`) giờ đi qua hàng đợi thông báo chuẩn (`friend_activity` + chống trùng theo phút) và bấm vào sẽ mở thẳng trang cá nhân `/members/[id]`.
- **Tặng Coin nhanh cho bạn bè**: Trang hồ sơ bạn bè có nút **Tặng Coin** mở sẵn người nhận tại `/store/wallet`, kèm gợi ý danh sách bạn bè trong biểu mẫu chuyển Coin ở `/store` và `/store/wallet`.
- **Đồng bộ kiểm tra phiên tại Studio**: Toàn bộ khu vực quản trị Studio (tổng quan, CMS, media, trò chơi, bản đồ) kiểm tra xác thực email và phiên hoạt động `dx_session_active()`.
