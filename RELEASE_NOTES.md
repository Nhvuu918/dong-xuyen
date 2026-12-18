# Đông Xuyên • 东川 — Backend 61 · 3.0.0-alpha.60 · 047

Sửa lỗi PostgreSQL 42702 trong RPC dx_store_admin_sellers_list bằng cách định danh cột seat.user_id. Giữ nguyên dữ liệu, thứ tự danh sách và quyền của cả hai Admin. Bổ sung kiểm thử với hồ sơ người bán chờ duyệt trong giao dịch tự hoàn tác.

# Iteration 60 · 3.0.0-alpha.59

Xem CHECKPOINT.md cho phạm vi hợp nhất và QA_ITERATION_60.md cho kiểm thử.

# Đông Xuyên • 东川 — Bản 59

- **Thông báo kết bạn chuẩn hóa & đi thẳng hồ sơ**: Lời mời kết bạn (`friend_request`) và thông báo chấp nhận kết bạn (`friend_accepted`) giờ đi qua hàng đợi thông báo chuẩn (`friend_activity` + chống trùng theo phút) và bấm vào sẽ mở thẳng trang cá nhân `/members/[id]`.
- **Tặng Coin nhanh cho bạn bè**: Trang hồ sơ bạn bè có nút **Tặng Coin** mở sẵn người nhận tại `/store/wallet`, kèm gợi ý danh sách bạn bè trong biểu mẫu chuyển Coin ở `/store` và `/store/wallet`.
- **Đồng bộ kiểm tra phiên tại Studio**: Toàn bộ khu vực quản trị Studio (tổng quan, CMS, media, trò chơi, bản đồ) kiểm tra xác thực email và phiên hoạt động `dx_session_active()`.
