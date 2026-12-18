# Đông Xuyên • 东川 | Chạy hai nhóm trên Windows

## 1. Chuẩn bị một lần

Cài Git, Node theo .nvmrc, Codex và Antigravity. Giải nén vào thư mục mới, ví dụ D:\DongXuyen. Mở đúng thư mục có package.json, AGENTS.md, .codex và .agents. Đừng chép đè lên thư mục localhost cũ có chỉnh sửa. Tắt máy chủ cũ bằng Ctrl+C nếu dùng lại cổng 3000.

Trong PowerShell, với bản ZIP mới chưa có Git, chạy từng dòng. Nếu đã có kho Git, bắt đầu từ commit tích hợp đã duyệt và bỏ qua bốn dòng khởi tạo kho.
```powershell
git init -b main
git add .
git status --short
git commit -m "Dong Xuyen 60.1"
git worktree add -b backend/61 ../DX-BE HEAD
git worktree add -b frontend/61 ../DX-FE HEAD
```
Kiểm tra danh sách trước khi commit. Chỉ .env.example được phép đi cùng mã. Git có thể yêu cầu bạn đặt user.name và user.email lần đầu. Chạy npm ci riêng trong DX-BE và DX-FE. Không dùng chung node_modules hoặc .next. Mở DX-FE và chạy npm run dev để xem http://localhost:3000/games. Nếu cần chạy cả DX-BE dùng npm run dev -- -p 3001 trong DX-BE. Không đưa khóa quản trị hoặc dữ liệu thật vào prompt.

## 2. Codex trong DX-BE

Mở dự án đã kiểm tra và tin cậy trong Codex. Phiên chính là Lead. Bốn hồ sơ TOML nằm ở .codex/agents. Dán yêu cầu thử này trước khi cho sửa mã.

> Đọc AGENTS.md và CHECKPOINT.md. Bạn là Backend Lead. Hãy tạo ba sub-agent dx_game, dx_data và dx_api. dx_game kiểm tra bộ bài 16 thẻ có đúng tám cặp. dx_data đối chiếu điều kiện ghi thưởng của game luyện tập với migration. dx_api rà luồng khách ở /games. Chỉ đọc, nêu tệp và bằng chứng. Chờ cả ba xong, giao dx_review phản biện độc lập rồi tổng hợp. Báo nếu không gọi được agent.

Kiểm tra tên và kết quả từng phiên con. Nếu không thấy, kiểm tra phiên bản Codex, quyền tin cậy thư mục và hỗ trợ custom agents. Có thể mở các phiên độc lập và giao nội dung developer_instructions của từng TOML. Khi sửa, chia phạm vi riêng theo AGENTS.md.

## 3. Antigravity trong DX-FE

Trong cửa sổ Agent, thử /dx-frontend. Nếu danh sách không hiện, mở .agents/workflows/dx-frontend.md và dán nội dung vào phiên Lead. Các tệp Markdown là quy trình. Việc tạo phiên con phụ thuộc phiên bản Antigravity. Dùng Agent Manager nếu có, hoặc mở từng phiên riêng. Mỗi phiên chỉ sửa các tệp được giao.

> Bạn là Frontend Lead. Đọc AGENTS.md và CHECKPOINT.md. Giao /dx-design rà tương phản sáu bảng màu, chỉ đề xuất. Giao /dx-play kiểm tra bàn Ghép cặp hoa lê ở 320, 390 và 1440 px, chỉ được sửa components/memory-art.tsx và CSS dành cho game. Sau khi ghép, giao /dx-visual-qa kiểm thử bằng chuột, bàn phím và chụp ảnh trước/sau. Không thay luật, RPC hoặc điểm. Trả diff và bằng chứng.

Dùng /dx-chat khi làm chat. Có thể chọn Gemini trong Antigravity nếu tài khoản có sẵn. Chưa cần DeepSeek hoặc thêm API key. Hai ứng dụng không tự đồng bộ phiên hội thoại. Bàn giao qua Git và phiếu trong AGENTS.md.

## 4. Ghép tại thư mục gốc

Yêu cầu mỗi Lead commit trên nhánh riêng sau khi duyệt diff. Trong thư mục gốc, kiểm tra git status sạch rồi chạy từng dòng. Khi có xung đột, dừng để Lead đối chiếu nghiệp vụ, tránh chọn toàn bộ một phía.
```powershell
git switch -c integration/61
git merge --no-ff backend/61
git merge --no-ff frontend/61
npm ci
npm run typecheck
npm test
npm run verify:release:strict
npm run build
```
Chạy lại kiểm thử trình duyệt và SQL nếu có thay đổi liên quan. Gửi cho phiên điều phối hai commit, git diff --stat main...HEAD, log và ảnh. Nếu phiên không truy cập được repo, đính kèm diff đã loại bí mật. Chỉ nhập main sau khi duyệt. Cập nhật checkpoint và gói mới.
