# Quyết định hiện hành — Đông Xuyên V3.0

## Các yêu cầu mới nhất đã xác nhận
| ID | Yêu cầu | Tác động so với V2.7 |
|---|---|---|
| V3-01 | Tên Đông Xuyên • 东川, chọn font đẹp | Đổi nhận diện hiển thị, không tự đổi repository |
| V3-02 | Chỉ thay đổi phần nhân vật trong phạm vi được người dùng nhắc tới; người có tài khoản vẫn nhắn tin như mô tả | Không cắt chat, social hoặc game vì thay đổi nhân vật; chi tiết thay đổi nhân vật chưa đủ nguồn |
| V3-03 | Khách chưa đăng nhập được xem nội dung và chơi game đơn | Mở rộng M18; chỉ nội dung công khai được phép, không ghi dữ liệu thành viên |
| V3-04 | Nhóm chat chính do hệ thống tự tạo, tự động thêm mọi thành viên | M06 có nhóm hệ thống duy nhất; thêm thành viên khi đủ điều kiện truy cập là đề xuất kỹ thuật |
| V3-05 | Thành viên tự do tạo thêm nhóm và nhắn tin với nhau | M06 có DM, nhóm tùy tạo; không áp dụng hạn chế group hệ thống cho mọi nhóm |
| V3-06 | Trò chơi nhiều người hỗ trợ cả hai hình thức | Phải khôi phục nghĩa chính xác của “cả hai hình thức” từ hội thoại/ZIP mới; đề xuất thiết kế hỗ trợ phòng riêng và ghép trận, hoặc đồng bộ cách chơi đã được chọn, không tuyên bố đã xác nhận cách diễn giải |
| V3-07 | Có điểm, bảng xếp hạng và tiền ảo; nhiều trò chơi tích hợp được | Giữ game cũ tương thích; thiết kế ledger và chống gian lận; không quy đổi tiền thật theo baseline |
| V3-08 | Á Đông hiện đại, thanh lịch, rất đẹp, không rối mắt | Ưu tiên UI/UX xuyên suốt; font tiếng Việt + Hán tự có fallback |
| V3-09 | Hai Admin ngang quyền | Không phân cấp một người cao hơn người kia; giữ dual-control cho thao tác đặc biệt nếu tương thích; kiểm tra khác biệt Admin/Super Admin/moderator cũ |
| V3-10 | Tạm dừng hoàn thiện backend trong ChatGPT, chuyển frontend; yêu cầu bàn giao backend cho Antigravity | Tách hai luồng; không tuyên bố backend đã hoàn thành hoặc frontend đã build |

## Những quyết định cũ kế thừa có điều kiện
20 module, tài khoản-centric, lịch sử gắn account_id, Gmail chính xác, All Consent, Pending Character, Live Image, Dual Approval là baseline cũ. Giữ các ràng buộc không xung đột; riêng các quy tắc bắt buộc sở hữu nhân vật, danh sách tiểu thuyết/nhân vật, map, mô hình hai Admin và khách cần đối chiếu V3 chi tiết trước khi đóng schema. Không dùng mô hình sở hữu nhân vật cũ để cấm chat/game của thành viên nếu đặc tả V3 cho phép.

## Chưa đủ dữ liệu / cần kiểm tra bản mới nhất
- Chính xác phần nhân vật đã được thay đổi ra sao (danh mục, OC hay nhân vật có sẵn, quyền sở hữu, có bắt buộc để active không).
- Yêu cầu Map V3 sau chữ “Map” trong lời nhắn cũ không đủ chi tiết; M09 giữ phạm vi V2.7 làm tham chiếu, không tự suy ra map đã bị bỏ hoặc đổi.
- Nghĩa của hai hình thức multiplayer, danh sách trò chơi cuối cùng, cách cấp/tiêu tiền ảo, giới hạn điểm, luật ghép trận.
- Hai Admin ngang quyền có còn vai trò moderator/regular admin theo V2.7 hay không; cách khởi tạo/thay thế hai người. Không tự tạo cơ chế vượt dual-control.
- Phạm vi public content, điều kiện tham gia group chính, quyền của pending/locked, khách có tiến độ local hay không; áp dụng deny-by-default cho dữ liệu riêng tư.

Các câu hỏi trên là mục cần phục hồi từ tài liệu mới nhất, không phải yêu cầu người dùng xác nhận lại những điều đã trả lời. Tiếp tục các phần độc lập khi có thể.
