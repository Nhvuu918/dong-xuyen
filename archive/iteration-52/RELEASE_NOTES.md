# Đông Xuyên · Bản 52

Trong Studio, mở **Thành viên** để tìm theo tên hoặc UUID, lọc danh sách bị khóa và xem lý do gần nhất. Chọn thao tác, ghi lý do nội bộ và xác nhận. Cả hai Admin có quyền như nhau và đều được bảo vệ khỏi các thao tác này.

Từ **Báo cáo**, Admin có thể xem người bị báo cáo hoặc tác giả tin nhắn. Khi khóa từ trang này, hệ thống đóng báo cáo trong cùng giao dịch. Báo cáo về cả cuộc trò chuyện cần được xem xét riêng. Nếu hai Admin cùng sửa một tài khoản, thao tác dùng phiên bản cũ sẽ bị từ chối.

Hệ thống lưu lý do gần nhất trong bảng riêng. Nhật ký chung chỉ ghi thông tin thao tác, mã tài khoản, Admin và thời điểm. Không ghi lý do vào nhật ký.

Khóa chặn các thao tác đi qua kiểm tra phiên của ứng dụng. Thu hồi phiên yêu cầu đăng nhập lại. Mở khóa không khôi phục phiên cũ. Hệ thống giữ dữ liệu thành viên và không xóa phiên ở máy chủ Supabase Auth. Khách vẫn có thể xem nội dung công khai. Không thu hồi dữ liệu đã tải về thiết bị.
