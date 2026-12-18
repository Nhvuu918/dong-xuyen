# Frontend — thiết kế và tích hợp
Đây là định hướng thiết kế, không phải mô tả màn hình đã được xây dựng. Yêu cầu mới nhất ưu tiên frontend trong ChatGPT, backend bàn giao cho Antigravity.

## Design direction
Đông Xuyên • 东川, Á Đông hiện đại, thanh lịch, tinh tế; không rối mắt. Đề xuất dùng typography tiếng Việt rõ ràng, serif display có dấu tiếng Việt, fallback CJK phù hợp (ví dụ Noto Serif SC), sans UI dễ đọc; kiểm tra license khi đưa font/ảnh vào repo. Hạn chế họa tiết ở nền/viền, dùng khoảng trắng, phân cấp rõ ràng, responsive mobile trước. Chủ đề cũ Vân Mặc, Nguyệt Khuyết, Xích Vũ, Thanh Sơn giữ làm tham khảo.

## Information architecture đề xuất
- Public: trang chủ, khám phá nội dung công khai, thế giới/map nếu được phép, game đơn, đăng nhập/đăng ký.
- Member: home/feed, hồ sơ, chat (nhóm chính, DM, nhóm tự tạo), Moments, world/map, game hub, bảng xếp hạng, thông báo, cài đặt.
- Admin: dashboard, duyệt tài khoản/nhân vật nếu áp dụng, kiểm duyệt/report, game/economy, audit; hai Admin cùng quyền theo policy.
- Desktop sidebar gọn; mobile bottom navigation cho các mục thường dùng, mục ít dùng trong menu; tránh đưa tất cả 20 module lên thanh chính.

## Implementation contract
Design tokens (color/typography/space/radius/motion), primitive accessible, layout shell, reusable cards/dialogs/forms/chat components. Keyboard/focus, contrast, reduced motion, skeleton/loading/empty/error/offline/permission denied. Frontend guard chỉ là UX; backend mới quyết định quyền. API adapters + typed models, fixture/mock tách riêng, có nhãn dev rõ, không giả login/chat/payout thật. Không đưa service key vào browser. Không hiển thị dữ liệu private với khách, pending/locked phải theo policy server.

## Tiêu chí kiểm thử đề xuất
Kiểm tra 360/390/768/1024/1440px, không tràn ngang, menu và modal dùng được bàn phím, Việt/Hán không lỗi dấu, chat nhiều tin không giật, form có lỗi rõ, game solo chạy ở guest, nhóm/DM có loading và lỗi quyền, Admin không có affordance đặc quyền không hợp lệ. Kiểm thử screenshot và E2E sau giai đoạn chính. Không ghi PASS nếu chưa chạy.
