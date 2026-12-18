# Đông Xuyên • 东川 — Frontend Iteration 61A Checkpoint

- **Branch:** `frontend/61`
- **Baseline commit:** `7942242` (`Đông Xuyên 60.1 · verified baseline from transfer archive`)
- **Trạng thái:** Hoàn thành triển khai 61A cục bộ (chưa push, chưa merge vào `main` hoặc `backend/61`).
- **Tách biệt backend:** Không sửa backend, SQL/migration, `middleware.ts`, `*actions.ts`, RPC, `CHECKPOINT.md`, `RELEASE_MANIFEST.json`, `package.json` hay `package-lock.json`.

---

## 1. Phạm vi đã hoàn thành trong 61A

### 1.1. Typography & Font Local WOFF2 (`public/fonts/`, `app/fonts.css`)
- Đóng gói và tự lưu trữ 124 tệp WOFF2 (giấy phép `SIL OFL 1.1`, ghi rõ tại `public/fonts/LICENSES.txt`) cho cả 6 phông chữ body (`Be Vietnam Pro`, `Inter`, `Noto Sans`, `Noto Serif`, `Lora`, `Literata`) và phông Hán tự (`Noto Serif SC` tách 85 slice `unicode-range`).
- Nạp qua `@font-face` + `unicode-range` + `font-display: swap` trong `app/fonts.css`, tuân thủ hoàn toàn CSP hiện hành (`font-src 'self' data:`), không tải trước toàn bộ phông chữ khi chưa chọn.

### 1.2. Design System, Tokens & Mỹ thuật Á Đông (`app/tokens.css`, `design/tokens.css`, `app/*.css`, `app/frontend-icons.tsx`, `public/*.svg`)
- Tách riêng `--surface`, `--surface-soft`, `--surface-alt`, `--surface-muted` cho từng dark palette (`pear`, `ink`, `rose`, `tea`, `lavender`, `mono`), chấm dứt việc dùng chung nền xám `#292B30`.
- Khắc phục các điểm rớt tương phản WCAG 2.2 AA (`--gold`, `--seal`, `--dx-line`/viền input, `.amount-positive/.amount-negative`, `.seller-status`, quân O trong XO/Gomoku), bổ sung lớp scrim cho hoa lê ở Store dark mode, giữ `aria-pressed=true` tách biệt `:focus-visible`.
- Bổ sung họa tiết sông nước/mây núi/trúc thanh thoát (`public/east-asian-horizon.svg`, `.dx-river-rule`), dấu triện rõ nét và bộ SVG icon đồng bộ (`app/frontend-icons.tsx`).
- Sửa lỗi `<select>` bị bóp/xuống dòng chữ ở `#appearance`, sửa tràn lưới `.notification-filter`, chuẩn hóa nút `a.button-subtle` / `.button-link`, đồng bộ `.store-cart` tại `900px`, sửa wrap `.community-nav` và `.friend-row`, xóa CSS lặp ở `app/globals.css`.

### 1.3. Layout, App Shell & Appearance (`app/layout.tsx`, `app/page.tsx`, `app/frontend-shell.tsx`, `app/appearance-sync.tsx`, `app/appearance-panel.tsx`, `app/global-error.tsx`)
- Chống nháy giao diện (anti-FOUC) bằng `data-palette` / `data-font` / `data-theme` SSR kết hợp script đồng bộ `localStorage['dong-xuyen.appearance.v1']` trước lần vẽ đầu tiên (không nới lỏng CSP).
- Ẩn `.dx-rail` ở `/` và các trang xác thực (`/login`, `/forgot-password`, `/auth/update-password`); thêm `title` gợi ý cho rail tablet, nâng vùng chạm `.dx-theme-button` mobile lên `44px`; điều hướng Studio chỉ hiển thị khi server xác nhận `email_confirmed_at` + `dx_session_active` + `dx_is_admin`.
- `AppearancePanel` đồng bộ swatch sáng/tối theo chế độ hiện tại, có dòng xem thử phông chữ trực tiếp và khôi phục focus khi đóng hộp thoại.
- Bổ sung `app/global-error.tsx`.

### 1.4. Trang chủ & Authentication (`app/home.tsx`, `components/auth-forms.tsx`, `app/login/page.tsx`, `app/forgot-password/page.tsx`, `app/auth/update-password/page.tsx`)
- Trang chủ: bổ sung skip link `#dx-home-main`, Việt hóa nhãn chức năng (giữ `东川` / `梨花`), thay biểu tượng thô bằng `<NavIcon>`, hỗ trợ động `0–12` mục `content.sections` (4 mục xếp `2×2` cân đối, `0` mục hiện lối tắt không tạo thẻ giả), đóng `#appearance` bằng `Escape`, nút tài khoản trỏ `/account` khi đã xác thực hoặc `/login` khi khách.
- Auth: tách rõ 2 tab `Đăng nhập` (mật khẩu `8–128` ký tự) và `Đăng ký Gmail` (`@gmail.com`, mật khẩu `12–128` ký tự), nút ẩn/hiện mật khẩu, trạng thái đang gửi (`useFormStatus`), thông báo lỗi/trạng thái phân biệt `role="alert"` / `role="status"`, thống nhất bố cục 2 cột `.dx-login` cho `/forgot-password` và `/auth/update-password`, giữ nguyên toàn bộ hợp đồng `FormData` và server actions.

---

## 2. Danh sách tệp thay đổi & tệp mới

### Tệp chỉnh sửa (21 tệp)
- `app/appearance-panel.tsx`
- `app/appearance-sync.tsx`
- `app/auth/update-password/page.tsx`
- `app/chat.css`
- `app/forgot-password/page.tsx`
- `app/frontend-brand.css`
- `app/frontend-detail.css`
- `app/frontend-foundation.css`
- `app/frontend-icons.tsx`
- `app/frontend-polish.css`
- `app/frontend-shell.tsx`
- `app/frontend-workspace.css`
- `app/globals.css`
- `app/home.tsx`
- `app/layout.tsx`
- `app/login/page.tsx`
- `app/page.tsx`
- `app/tokens.css`
- `design/tokens.css`
- `public/pear-blossom.svg`
- `public/pear-garden.svg`

### Tệp mới
- `app/fonts.css`
- `app/global-error.tsx`
- `components/auth-forms.tsx`
- `public/east-asian-horizon.svg`
- `public/fonts/*.woff2` (124 tệp) và `public/fonts/LICENSES.txt`
- `FRONTEND_CHECKPOINT_61A.md`

---

## 3. Kết quả kiểm thử (Iteration 61A)

- `npm run typecheck`: **PASS**
- `npm test`: **PASS (278/278)**
- `npm run scan:syntax`: **PASS (98 files, 0 parse errors)**
- `npm run build`: **PASS**
- `git diff --check`: **PASS**
- Kiểm thử trình duyệt `http://localhost:3126` (`next start`, không cấu hình Supabase):
  - Trang chủ `/` ở `320, 360, 390, 768, 850, 900, 1024, 1440 px` và zoom `200%`: **PASS** (0 tràn ngang, 0 lỗi console/hydration).
  - Bảng `#appearance`: kiểm chứng đủ 6 palette × sáng/tối + `system`, kiểm chứng tải `.woff2` theo nhu cầu cho 6 phông chữ, lưu `dong-xuyen.appearance.v1` qua reload: **PASS**.
  - Điều hướng bàn phím (`Tab` skip link, `Enter`/`Escape` bảng diện mạo): **PASS**.
  - `/login`, `/forgot-password`, `/games` (Ghép cặp hoa lê), `/map` (trạng thái rỗng), `/store` (trạng thái rỗng): **PASS**.
  - `/community` và `/account`: trả `503` theo middleware khi thiếu Supabase (kỳ vọng môi trường cô lập, không tính là PASS chức năng).
  - `/notifications`: **FAIL / BLOCKED khi thiếu Supabase** — middleware chưa chặn `/notifications` (nằm trong danh mục phối hợp Codex), nên trang ném lỗi `Auth configuration missing or invalid` và rơi vào `error.tsx` HTTP 200 (không tính là PASS).
