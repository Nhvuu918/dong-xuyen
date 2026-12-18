# QA 60 · Node 24.22.3, Linux
npm ci, verify:dependencies, preflight --strict (runtime false), verify:release:strict, typecheck, Next production build đạt. Source 271/271, đủ phụ thuộc 278/278. Node 22.16.0 theo .nvmrc chưa thử. Log trong docs/qa60.

PGlite 0.6.3 mô phỏng auth/storage, 46 migrations và 27 SQL đúng thứ tự, rollback định nghĩa 046 và áp dụng lại đạt. admin_slots false khi chưa gán Admin. Chưa chạy Supabase reset/lint, staging E2E, tải đồng thời hoặc hai phiên thật.

Chromium + playwright-core, npm start -- -p 3124, scripts/browser-local.mjs, 390 và 1440 px. Mỗi kích thước 6 tuyến HTTP 200, /account và /community trả 503 no-store theo middleware khi thiếu Supabase. Kiểm tra lưu bảng màu sau tải lại. Chỉ chạy cấu hình này trên máy thử cô lập.

## 60.1
npm test 278/278, typecheck và build production đạt. Chạy scripts/browser-memory.mjs với playwright-core và Chromium ở cổng 3125. Cả 390 và 1440 px đều đạt. Lật đủ 16 lá, xác nhận tám tên xuất hiện mỗi tên hai lần, thẻ sai úp lại, thẻ ghép bị khóa, hoàn thành rồi chơi lại. Log memory.txt và ảnh dx-game, dx-won trong docs/qa60. Các kết quả SQL và điều hướng chung ở trên thuộc mốc 60, trước thay đổi riêng của trò chơi.
