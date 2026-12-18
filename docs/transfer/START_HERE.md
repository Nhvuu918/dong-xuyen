# ĐÔNG XUYÊN • 东川 — Chuyển Project 18/12/2026

## Đọc trước
Đây là gói kế thừa, không phải Iteration 60 đã tích hợp. `source/` là toàn bộ Iteration 59 nguyên trạng. `frontend_delta/` chứa đúng các tệp Frontend 05 khác hoặc chưa có trong Iteration 59; các tệp giống hệt không lưu lần hai. Không copy đè delta. Iteration 54 không đóng gói lại. Các báo cáo QA gốc nằm trong mã nguồn và delta; không phải kết quả chạy mới.

## Quyết định mới nhất (ưu tiên hơn mọi tài liệu cũ)
- Codex: backend; Antigravity: frontend. Thay thế chỉ dẫn cũ giao backend cho Antigravity.
- Mục tiêu tiếp theo: hợp nhất backend Iteration 59 với thiết kế Frontend 05, sau đó thiết lập Lead/Sub-agent và phát triển song song trên cùng repository. Chưa thực hiện merge.
- Tên Đông Xuyên • 东川; giao diện Á Đông hiện đại, thanh lịch, đẹp, không rối mắt. Khách xem nội dung công khai và chơi game đơn; thành viên nhắn tin riêng, tự tạo nhóm, tự động tham gia nhóm chung. Multiplayer cả hai hình thức (đối chiếu nghĩa cụ thể trong nguồn); điểm, leaderboard, tiền ảo; hai Admin ngang quyền. Không tự bỏ chức năng vì thay đổi nhân vật.
- Đọc requirements/02 và 03 trước; tài liệu legacy_reference chỉ dùng cho yêu cầu chi tiết không bị V3 thay thế. Các điểm chưa rõ không được tự tuyên bố đã xác nhận.
- Làm như Technical Lead/Senior Architect/Security/QA; tự gộp việc liên quan, không hỏi lại quyết định đã có; sửa mã nguồn thật, không chỉ viết tài liệu. Kiểm thử theo giai đoạn chính, báo cáo bằng chứng, đóng gói checkpoint trước khi kết thúc lượt; không tuyên bố làm nền khi không có công cụ.

## Hợp nhất an toàn
Đọc DELTA_INDEX.json. Giữ backend 59 làm chuẩn; xem từng diff, port UI vào các page có nghiệp vụ mới, đặc biệt members, store, notifications, community, studio. Không thay thế actions, lib, SQL, lockfile hoặc release manifest bằng bản cũ. Migration 041 khác tên giữa hai nhánh: đối chiếu SQL và lịch sử triển khai, không chạy cả hai tùy tiện. Giữ migration 045 và các kiểm thử mới. Sau merge, cập nhật manifest/checksum và chạy typecheck, build, source tests, SQL acceptance, browser QA, staging E2E khi có môi trường. Không tuyên bố production-ready nếu chưa kiểm chứng.

## Agent (đề xuất, chưa cài)
Codex Lead: architecture, database/security, API/realtime, game/economy, QA, DevOps. Antigravity Lead: UI/UX, design system, frontend, chat/realtime UI, game/map UI, frontend QA. Chia quyền theo tệp thực tế (Next.js có server actions và UI cùng cây app); dùng Git branch/worktree, hợp đồng API/event chung, review chéo thay đổi giao diện nghiệp vụ. Không tự giả định cấu hình agent native tương thích; kiểm tra phiên bản công cụ trước khi tạo. Không sửa chồng cùng tệp. Hai lead chịu trách nhiệm tích hợp.

## Bắt đầu ở Project mới
Tải ZIP vào Project, yêu cầu AI giải nén và đọc START_HERE.md, requirements, checkpoint và DELTA_INDEX. Kiểm tra nguồn thực tế trước khi tiếp tục. Nếu cần hợp nhất, tạo checkpoint riêng và ghi rõ kiểm thử nào chưa chạy.
