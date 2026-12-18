# Đông Xuyên • 东川 — Đối chiếu khi tiếp nhận Iteration 60

Phạm vi là bản gốc trong gói chuyển giao. Dùng quyết định mới nhất của chủ dự án và START_HERE, kế đến yêu cầu 02–03, rồi chi tiết cũ còn tương thích. Phân công Codex phụ trách backend, Antigravity phụ trách frontend thay thế V3-10 và tiêu đề cũ của 04–05. Các đoạn mô tả trong 04–06 là thiết kế và tiêu chí kiểm thử. Trạng thái chạy thực tế xem checkpoint mới.

## Kiểm tra tĩnh hai nhánh

- Đọc 311 tệp nguồn và 89 tệp delta để so sánh byte theo đường dẫn. Tập 62 tệp thay đổi và 27 tệp chỉ có ở FE khớp DELTA_INDEX. Cả 35 đường dẫn riêng của 59 đều có trong nguồn và vắng trong delta. Phân loại 214 tệp giống nhau dựa vào chỉ mục vì thiếu bản sao thứ hai.
- Quét lời gọi trực tiếp `.rpc('dx_…')` dùng chuỗi cố định trong app, components, lib của 59. Cả 118 tên khác nhau đều có khai báo hàm public trong lịch sử 45 migration. Phép đối chiếu này chưa xác minh phiên bản cuối, chữ ký, quyền, tên động hay dữ liệu trả về.
- CHECKPOINT của FE ghi Iteration 56, alpha.54, mức 041. Bản 56 trong archive của backend đã ở alpha.55, mức 042. Đối chiếu theo nội dung. Trong 10 tệp actions.ts khác nhau, FE thiếu bốn export của 59 gồm removeFriend, unblockMember, reportWallContent, moderateWallReport. Giữ logic 59, bao gồm kiểm tra phiên Studio và gợi ý người nhận Coin.
- **041 khác nội dung** dù trùng mã 202612170041. FE dùng friend_activity và lọc chung bạn bè (SHA-256 bắt đầu af6a7754c238). Bản 59 tách wall_activity, bộ lọc wall và khóa theo cặp khi ghi tường (f6e918d8f795). Rollback cũng khác. Dùng cặp migration/rollback của 59 cho DB mới. Với DB đã tồn tại, cần đối chiếu lịch sử, cột và định nghĩa hàm thực tế trước khi nâng cấp. Nếu gặp bản FE, sao lưu và kiểm thử migration chuyển tiếp riêng trên bản sao. Không chạy chồng hai bản 041. Chưa có lịch sử DB đích.
- Bảo toàn 042 ảnh và liên kết sâu, 043 kiểm duyệt, 044 quan hệ xã hội, 045 tuần tự hóa lời mời kết bạn với chặn/bỏ chặn và chuyển thông báo qua dx_notification_enqueue.

## Ma trận phạm vi

Các số ba chữ số là đuôi migration trong supabase/migrations. Mỗi hàng chỉ nêu dấu vết triển khai và phần cần kiểm chứng hoặc bổ sung. Q là mã V3-Q trong yêu cầu 06.

| M | Dấu vết trong 59 hoặc FE05 | Khoảng trống / kiểm thử tiếp |
|---|---|---|
| 01 | app/login/actions.ts, auth/callback, forgot-password | 59 nhận địa chỉ email chung. Đối chiếu chính sách đăng ký @gmail.com cả ở Supabase, giữ riêng dấu chấm và +tag, kiểm tra duyệt tài khoản và quản lý thiết bị. |
| 02 | 003 hồ sơ, 008 thành viên theo tài khoản | Chưa thấy quản lý nhiệm kỳ sở hữu và chuyển đồng thuận theo hash. Chờ chi tiết nhân vật V3, bảo toàn lịch sử tài khoản (Q06). |
| 03 | 038 dx_admin_moderate | Thử khóa khi đang Realtime (Q05). Không áp điều kiện nhân vật cũ lên chat. |
| 04 | 034 huy hiệu, 040–043 tường, ảnh và bình luận | Thử giới hạn người xem khi hủy bạn, bài cũ ngoài trang đầu và quyền ảnh (Q12). |
| 05 | 035–036, 044–045, app/community | Thử hủy lời mời, chặn đồng thời, liên kết thông báo và tùy chọn riêng. Chưa đủ bằng chứng về theo dõi, bình chọn và lưu bài. |
| 06 | 008 tạo Đại sảnh với system_key duy nhất main, bổ sung thành viên đã xác minh, DM/nhóm, 021–029, 039 | Q02–05 với hai trình duyệt và tài khoản ngoài nhóm. Kiểm tra thêm phòng tiểu thuyết, đa phương tiện và tìm kiếm. |
| 07 | Có hạ tầng media và tường | Chưa thấy luồng Moments 24 giờ, bạn thân và kho lưu. |
| 08 | Có nhóm và kiểm duyệt cộng đồng | Chưa thấy luồng confession ẩn danh duyệt trước khi đăng. |
| 09 | 012, app/map, địa điểm, sự kiện, check-in | Sơn Hà Đồ, môn phái và quan hệ nhân vật cần đối chiếu V3. |
| 10 | 001, 006, CMS | Chưa xác minh đủ tám thư viện, danh mục và phòng riêng từng bộ. |
| 11 | 009–010, 030–033, phòng XO và Gomoku | Q08–09. M11 V2.7 ghi hai chế độ miễn phí và dùng điểm Du Ngoạn. V3 chưa xác nhận lại nghĩa này. solo/multiplayer và quyền hiển thị phòng là thuộc tính khác. Chưa thấy giữ/hoàn điểm cược hoặc đủ sáu game cũ. |
| 12 | app/games, lib/game-engine.ts, ghép cặp, XO đấu máy | Q01/Q10. Kiểm tra phạm vi Sudoku, cờ vua, flashcard và học liệu. |
| 13 | 010–011, 031–034, app/store, bảng xếp hạng, XP, Coin | Q09 với hai giao dịch và gửi lại. Giữ XP, Coin và điểm Du Ngoạn riêng biệt. |
| 14 | FE05 appearance-panel, lib/appearance.json | Q11 trên 360/390/768/1024/1440px, bàn phím và giảm chuyển động. Kiểm tra tùy biến riêng chat/tường. |
| 15 | 007, 042, lib/image-processor.ts | Q12. Patch 02 cũ là dự thảo. Cần kiểm chứng cách ly, quyền sở hữu, ảnh hiện hành và danh tính lịch sử. |
| 16 | 002 hai vị trí Admin, 005, 037–038, Studio | Q07 với cả hai tài khoản. Hai vị trí chưa chứng minh đủ hai phê duyệt gắn hash khi thay Admin. |
| 17 | 008 báo cáo cộng đồng, 043 báo cáo tường | Kiểm tra ẩn người báo cáo, bằng chứng và theo dõi xử lý. |
| 18 | app/page.tsx, app/games/page.tsx, dx_session_active | Q01–02. Thử khách xem công khai và chơi đơn, không đọc DM hoặc ghi điểm thành viên. |
| 19 | Next.js, TypeScript, Supabase, scripts, 27 tệp SQL kiểm thử | Q13–14. Cần chạy trên Supabase cô lập và diễn tập khôi phục. |
| 20 | Shell và CSS responsive FE05 | QA thiết bị thật. Chưa xác minh PWA, push, APK hay ứng dụng iOS. |

Ưu tiên sau hợp nhất là xác thực tài khoản và phiên, kiểm thử phân quyền xuyên chat/tường/Studio, tính toàn vẹn ví và khôi phục DB. Sau đó mở rộng module theo phạm vi đã rõ. Giữ riêng quyết định về nhân vật, bản đồ và luật điểm cho đến khi đủ căn cứ.
