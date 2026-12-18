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
