# Đông Xuyên • 东川 — điều phối trên cùng kho mã

Đọc CHECKPOINT.md và yêu cầu mới nhất trước khi sửa. Phân công hiện tại thay thế V3-10 và các tiêu đề bàn giao cũ. ChatGPT phụ trách kiến trúc, phản biện và quyết định tích hợp. Codex phụ trách backend. Antigravity phụ trách frontend. Giữ nền Iteration 59 cùng các cải tiến Frontend 05 đã hợp nhất.

## Cách bắt đầu

- Mở thư mục chứa tệp này làm gốc dự án. Trong Codex, phiên chính giữ vai trò Lead. Ví dụ yêu cầu “Giao dx_api xử lý action và dx_data xử lý RPC tương ứng trên các tệp riêng, sau đó giao dx_review kiểm tra bản tích hợp”. Các hồ sơ nằm ở `.codex/agents/*.toml`. Lead tự điều phối và quản lý phiên bản, CI, đóng gói. Không yêu cầu agent con tạo thêm agent.
- Trong Antigravity, chạy `/dx-frontend` nếu công cụ nhận workflow. Nếu phiên bản không tự nhận, mở `.agents/workflows/dx-frontend.md` làm hướng dẫn cho Lead và giao từng workflow liên quan cho phiên riêng. Quy trình này không tự khởi động Antigravity hay truyền dữ liệu sang dịch vụ khác.
- Nếu kho đã có Git, tạo nhánh riêng từ cùng commit đã kiểm thử cho từng người sửa, dùng `git worktree add -b dx/<task> ../dx-<task> <commit>`. Nếu chỉ có ZIP, ghi SHA-256 gói gốc, làm việc tuần tự trên một bản hoặc dùng các bản riêng rồi duyệt diff. Giữ duy nhất một người sửa mỗi tệp trong một đợt.

## Bàn giao

Lead lập phiếu trước khi giao việc. Ghi mã yêu cầu, commit hoặc hash nguồn, người thực hiện, tệp được sửa, tệp chỉ đọc, tiêu chí đạt và lệnh kiểm thử. Khi đổi giao tiếp, hai Lead ghi vào cùng phiếu tên route/action/RPC hoặc sự kiện, kiểu đầu vào và đầu ra, tên trường FormData, quyền, mã lỗi, redirect, thứ tự và cách xử lý retry. Dẫn đường dẫn mã thật. Nêu cách hỗ trợ phiên bản trước. Chốt hợp đồng trước khi sửa đồng thời.

| Vai trò | Phạm vi |
| --- | --- |
| dx_data | supabase, migration, quyền và kiểm thử SQL |
| dx_api | middleware.ts, route.ts, *actions.ts, lib về auth, chat, media và dịch vụ |
| dx_game | lib/game-engine.ts, lib/gomoku-engine.ts, app/games và app/store phần action đã được dx_api nhường, test tương ứng |
| dx_review | Đọc diff và kết quả kiểm thử, báo lỗi hồi quy kèm vị trí |
| Antigravity | CSS, giao diện TSX, assets và các phần hiển thị trong components |
| Hai Lead | Trang server TSX, hooks đồng bộ dữ liệu, hợp đồng dùng chung. Chỉ định một người sửa, bên kia duyệt |

Dữ liệu và lịch sử gắn tài khoản. Khách chỉ dùng nội dung công khai và game đơn. Giữ nhóm chính, nhóm tùy tạo, DM, điểm, bảng xếp hạng, tiền ảo và hai Admin ngang quyền. Duy trì kiểm tra quyền trên máy chủ. Không tự chốt cách hiểu hai hình thức multiplayer hoặc thay đổi luật nhân vật khi thiếu căn cứ. Giữ một migration 041 của nền 59 và các thay đổi tới 045. Không đưa khóa dịch vụ vào giao diện, phiếu hoặc log.

## Tích hợp

1. Mỗi người trả diff, giả định, lệnh, phiên bản, kết quả mong đợi và thực tế, đường dẫn bằng chứng, rủi ro còn lại. Ghi rõ PASS, FAIL, BLOCKED hoặc NOT RUN.
2. Lead duyệt theo thứ tự dữ liệu, action, giao diện. Kiểm tra thông báo kết bạn dẫn đúng hồ sơ, Tặng Coin, tùy chọn thông báo, quyền Studio sau khóa phiên và quyền xem dữ liệu riêng.
3. Chạy npm ci từ bản sạch, npm run typecheck, npm run test:source, npm run build, npm run verify:release:strict. Đối chiếu MIGRATION_ORDER.md và chạy SQL acceptance trên DB cô lập. Tách kết quả kiểm tra cấu hình khỏi SQL đã thực thi. Ghi bằng chứng trình duyệt và E2E hai phiên trên staging nếu khả dụng.
4. ChatGPT đối chiếu yêu cầu và kết quả trước khi tích hợp. Cập nhật CHECKPOINT.md, manifest, checksum và ZIP sau giai đoạn lớn. Loại dữ liệu thật, bí mật, node_modules và .next. Giữ các thư mục cấu hình ẩn. Không tự push hay deploy.
