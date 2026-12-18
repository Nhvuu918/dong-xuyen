# Đông Xuyên • 东川 — 61C, giai đoạn A · 3.0.0-alpha.60 · 047

**Chờ Technical Lead nghiệm thu [PR #1](https://github.com/Nhvuu918/dong-xuyen/pull/1) từ `backend/61` vào `main`.** Chưa triển khai. Giai đoạn B trên `backend/62` chỉ bắt đầu sau khi duyệt baseline. Codex phụ trách Backend, Antigravity giữ Frontend.

| Mốc | Commit |
| --- | --- |
| Gốc chung 60.1 | `7942242845f30611ce900a77e036195d74383a26` |
| Backend 61, bản sửa 42702 | `67e8e1257110251bf2dc97cda8c6cd35a7abafc7` |
| Frontend 61B trong PR #2 | `a3198f753aadfc6d8b1de9a74ecd2020976d4c68` |
| Main sau PR #2 | `036570c79e862fa7fa364de9817a253bc7b24021` |
| Merge main vào backend/61, giữ cả hai cha | `39854e9c49ff5be30f050391f801e770ce0b098c` |
| Bản tích hợp kèm kiểm thử SQL 61C | `6c7ee1e038ebbb067f5f880e6ce7c22e7df0363f` |

**PASS trên bản tích hợp `f78900c063bb437b07054901ee7a8d90eda0edec`** cho [CI nhánh](https://github.com/Nhvuu918/dong-xuyen/actions/runs/50310503756) và [CI PR](https://github.com/Nhvuu918/dong-xuyen/actions/runs/50310513625). Cả hai đạt acceptance, Supabase reset, lint và 27 SQL trên DB cô lập. Bản bàn giao sau mốc này chỉ cập nhật tài liệu và checksum. Kiểm tra [CI ở đầu PR](https://github.com/Nhvuu918/dong-xuyen/pull/1/checks) trước khi duyệt.

Không thay đổi TSX, UI, API, RPC hay migration trong 61C. Từ 046 chỉ cần 047, giữ một bản 041. Hai bài kiểm tra phát hành yêu cầu `store_admin_seller_access`. Kiểm thử phiên phân biệt phiên đúng mốc thu hồi với đăng nhập mới và từ chối phiên Admin đã bị xóa.

Xem [QA 61C](QA_ITERATION_61C.md) để đối chiếu 20 module, hợp đồng Frontend, phân công, bằng chứng và rollback. **Chặn phát hành** do hai tuyến thông báo trả 200 khi thiếu Auth, chưa có staging xác thực với hai phiên và chưa kiểm chứng bootstrap hai Admin trên đích. Không dùng kết quả DB cô lập để bật Production.

## Lịch sử trước tích hợp

# Đông Xuyên • 东川 — Backend 61 · 3.0.0-alpha.60 · 047

Nhánh backend/61 kế thừa 60.1 tại 7942242. Bản gốc có ba nhánh đã đồng bộ. Thay đổi này chỉ dành cho backend/61, chưa hợp nhất và chưa triển khai.

Sửa lỗi PostgreSQL 42702 trong RPC dx_store_admin_sellers_list bằng cách định danh cột seat.user_id. Giữ nguyên dữ liệu, thứ tự danh sách và quyền của cả hai Admin. Bổ sung kiểm thử với hồ sơ người bán chờ duyệt trong giao dịch tự hoàn tác.

Xem QA_ITERATION_61.md để tái hiện lỗi trên 046 và kiểm tra bản sửa. Kiểm tra kết quả Platform quality gates theo commit của nhánh trên GitHub Actions trước khi hợp nhất. Chưa chạy E2E với tài khoản thật hoặc Supabase staging. Chưa cấp ghế Admin trong môi trường thật.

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
