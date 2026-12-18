# Đông Xuyên • 东川 — Frontend Handover for Codex Web (Iteration 61B)

## 1. Repository GitHub URL
- **URL:** `https://github.com/Nhvuu918/dong-xuyen.git` (Private Repository)

## 2. Frontend Branch
- **Branch:** `frontend/61`

## 3. Frontend Commit SHA
- **Iteration 61A Commit SHA:** `5d743462a6d9d0c0357bacb1001e58ff15bd99e4` (`5d74346`)
  - Message: `feat(frontend): complete iteration 61A design system and visual QA`
  - Parent: `7942242845f30611ce900a77e036195d74383a26`
- **Backup ref cục bộ (không push):** `backup/frontend-61a` → `5d74346`

## 4. Baseline Commit
- **Baseline / Merge Base (`origin/main` & `origin/backend/61`):** `7942242845f30611ce900a77e036195d74383a26` (`7942242`)
- **Backend Head đã đối chiếu (`origin/backend/61`):** `67e8e1257110251bf2dc97cda8c6cd35a7abafc7` (`67e8e12`, migration `047`)

## 5. Danh sách thay đổi Frontend 61A (151 tệp trong commit `5d74346` + tài liệu này)

### Tệp chỉnh sửa (21 tệp)
- **Layout, Shell & Appearance:** `app/layout.tsx`, `app/page.tsx`, `app/frontend-shell.tsx`, `app/appearance-sync.tsx`, `app/appearance-panel.tsx`
- **Home & Auth UI:** `app/home.tsx`, `app/login/page.tsx`, `app/forgot-password/page.tsx`, `app/auth/update-password/page.tsx`
- **Design System, Tokens & Stylesheets:** `app/tokens.css`, `design/tokens.css`, `app/globals.css`, `app/frontend-foundation.css`, `app/frontend-workspace.css`, `app/frontend-detail.css`, `app/frontend-polish.css`, `app/frontend-brand.css`, `app/chat.css`
- **SVG & Icons:** `app/frontend-icons.tsx`, `public/pear-blossom.svg`, `public/pear-garden.svg`

### Tệp mới (130 tệp trong `5d74346` + `FRONTEND_HANDOVER_61B.md`)
- `app/fonts.css` — Khai báo `@font-face` (`font-display: swap`, `unicode-range`) cho 6 font body + `Noto Serif SC` trỏ về `/fonts/*.woff2` (tuân thủ CSP `font-src 'self' data:`).
- `public/fonts/*.woff2` (124 tệp, `SIL OFL 1.1`) + `public/fonts/LICENSES.txt`
- `app/global-error.tsx` — Root error boundary dự phòng cho `app/layout.tsx`.
- `components/auth-forms.tsx` — Client form tách tab `Đăng nhập` / `Đăng ký Gmail`, toggle ẩn/hiện mật khẩu, trạng thái pending `useFormStatus`.
- `public/east-asian-horizon.svg` — Họa tiết sông nước, mây núi và trúc tối giản.
- `FRONTEND_CHECKPOINT_61A.md` — Checkpoint nghiệm thu Frontend 61A.
- `FRONTEND_HANDOVER_61B.md` — Tài liệu bàn giao tích hợp cho Codex Web.

## 6. API & FormData / Storage Contracts liên quan

Frontend 61A **giữ nguyên 100%** toàn bộ Server Actions, Route Handlers, CSP và FormData contracts hiện hữu:

- **CSP (`next.config.ts`):** Không sửa đổi; font nạp cục bộ qua `/fonts/*.woff2` tương thích `font-src 'self' data:`; inline anti-FOUC script trong `app/layout.tsx` tương thích `script-src 'self' 'unsafe-inline'`.
- **`/login` → `app/login/actions.ts#authenticate`:**
  - `FormData`: `email` (max 254), `password` (`8..128` cho `mode="login"`, `12..128` cho `mode="signup"`), `mode` (`'login' | 'signup'`).
  - Đăng ký mới giữ ràng buộc `@gmail.com` (`isRegistrationEmail`).
  - Query `status`: `gmail`, `unavailable`, `session`, `invalid`, `failed`, `check`, `callback`, `password_updated`, `password_updated_warning`.
- **`/forgot-password` → `app/forgot-password/actions.ts#requestPasswordReset`:**
  - `FormData`: `email`. Query `status`: `sent | invalid | unavailable`.
- **`/auth/update-password` → `app/auth/update-password/actions.ts#updatePassword`:**
  - Giữ kiểm tra server `getUser()` (`email_confirmed_at`) và `dx_session_active === true` trước khi render.
  - `FormData`: `password`, `confirmation` (`12..128`). Query `status`: `invalid | failed`.
- **Published Content (`lib/content-schema.ts`):**
  - `app/home.tsx` hỗ trợ động `content.sections` từ `0` đến `12` mục, `content.appearance` mặc định (`6 palettes × 6 fonts × 3 modes`).
- **Local Preference Storage:**
  - Key: `dong-xuyen.appearance.v1` (`{ palette, mode, font }`) đồng bộ với thuộc tính `data-palette`, `data-font`, `data-theme` trên `<html>`.
- **Các endpoint hiện hữu không bị thay đổi:** `/api/health`, `/api/ready`, `/api/profile/media`, `/api/studio/media`, `/auth/callback`.

## 7. RPC Contracts liên quan

Frontend 61A **không sửa bất kỳ chữ ký, tham số hay gọi RPC mới nào**. Các RPC được trang server trong phạm vi 61A gọi (fail-closed về `false` trong `try/catch` khi thiếu cấu hình/khách):

- `app/layout.tsx`: `dx_session_active()`, `dx_is_admin()` — chỉ hiển thị link `/studio` trên `.dx-rail` khi cả `email_confirmed_at`, `dx_session_active === true`, và `dx_is_admin === true` đều xác thực từ server.
- `app/page.tsx`: `dx_session_active()` — điều hướng CTA tài khoản trên `/` sang `/account` (đã xác thực) hoặc `/login` (khách).
- Toàn bộ RPC thuộc Game, Map, Store, Community, Notifications, Studio giữ nguyên 100%.

## 8. Các tệp có khả năng xung đột với Backend (`origin/backend/61` vs `frontend/61`)

- **Đối chiếu trực tiếp với `origin/backend/61` (`67e8e12`):** **0 tệp trùng lặp.**
  - `origin/backend/61` sửa 28 tệp tập trung tại: `supabase/migrations/202612170047_*`, `supabase/rollback/*`, `supabase/tests/*.sql`, `tests/*.test.mjs`, `scripts/smoke-pglite.mjs`, `lib/release.ts`, `package.json`, `package-lock.json`, `CHANGELOG.md`, `CHECKPOINT.md`, `MIGRATION_ORDER.md`, `QA_ITERATION_61.md`, `README.md`, `RELEASE_MANIFEST.json`, `RELEASE_NOTES.md`, `SHA256SUMS.txt`.
  - `frontend/61` chỉ sửa/thêm trong `app/`, `components/auth-forms.tsx`, `design/tokens.css`, `public/`, `FRONTEND_CHECKPOINT_61A.md`, `FRONTEND_HANDOVER_61B.md`.
- **Tệp hỗn hợp cần lưu ý cho các đợt tích hợp/61B–61C tiếp theo:**
  - `middleware.ts` (Frontend chưa sửa; cần Backend rà soát matcher cho `/notifications`),
  - `lib/content.ts` (Frontend chưa sửa; hiện ép `https://` khi đọc content từ Supabase),
  - `app/layout.tsx` và `app/page.tsx` (đều đã có kiểm tra an toàn `try/catch`, nhưng nếu Backend thay đổi contract `dx_session_active` hoặc `dx_is_admin` thì cần đồng bộ),
  - `app/games/page.tsx`, `app/store/page.tsx`, `app/map/page.tsx`, `app/notifications/page.tsx` (chưa sửa trong 61A, giữ nguyên để tránh xung đột).

## 9. Kết quả kiểm thử thực tế (sau chỉnh sửa 61A)

- `npm run typecheck`: **PASS**
- `npm test`: **PASS (278/278)**
- `npm run scan:syntax`: **PASS (98 files, 0 parse errors)**
- `npm run verify:dependencies`: **PASS (11 declared packages checked)**
- `npm run verify:release:strict`: **PASS (46 migrations, 238 SECURITY DEFINER functions inspected)**
- `npm run build`: **PASS**
- `git diff --check` / `git diff --cached --check`: **PASS**
- **Kiểm thử trình duyệt cục bộ (`http://localhost:3126`, `next start`, chưa cấu hình Supabase):**
  - `/` tại `320, 360, 390, 768, 850, 900, 1024, 1440 px` và zoom `200%`: **PASS** (`0px` tràn ngang, `0` lỗi console/hydration).
  - Bảng `#appearance` (`6 palette × sáng/tối + system`, `6 font` xác nhận tải `.woff2` theo nhu cầu, lưu `dong-xuyen.appearance.v1` qua reload): **PASS**.
  - Điều hướng bàn phím (`Tab` skip link, `Enter`/`Escape` panel): **PASS**.
  - `/login`, `/forgot-password`, `/games` (*Ghép cặp hoa lê*), `/map` (empty), `/store` (empty): **PASS**.
  - `/community`, `/account`: `503` theo middleware khi thiếu Supabase (không tính là PASS chức năng).
  - `/notifications`: **FAIL / BLOCKED** khi thiếu Supabase (xem mục 10).

## 10. Các vấn đề chưa hoàn thành / Hạn chế đã biết

- **`/notifications` FAIL/BLOCKED khi thiếu Supabase:** Do `middleware.ts` chưa đưa `/notifications` vào `matcher` và điều kiện trả `503`, khi thiếu cấu hình Supabase trang ném lỗi `Auth configuration missing or invalid` và rơi vào `error.tsx` (HTTP 200).
- **Cần Backend Lead kiểm tra `middleware.ts` `matcher` và HTTP error semantics** cho `/notifications` (và các route tương đương nếu có).
- **`/community` và `/account` chưa nghiệm thu chức năng** trên trình duyệt do thiếu kết nối Supabase thực.
- **Store chưa nghiệm thu với dữ liệu `profile_frame` thực tế** (lớp scrim tối trên `pear-garden.svg` mới được kiểm chứng ở `.store-hero`, chưa có item DB thật trong `/store`).
- **Chưa thực hiện Full E2E với database** (chưa kiểm tra login thật, realtime chat, ví Coin, Studio CMS, 2 Admin seats với Supabase staging/local).
- **Chưa tích hợp Backend 61 (`67e8e12`, migration `047`)** vào `frontend/61`.
- **Các hạng mục UI 61B/61C (chưa nằm trong 61A):** Chưa chỉnh sửa luồng Community/Chat/OC Wall/Notifications UI, Game/Gomoku/Sơn Hà Đồ UI, Store/Wallet/Orders/Seller UI, và đồng bộ Appearance lên tài khoản.

## 11. Hướng dẫn Codex Web tiếp nhận Frontend

1. Fetch nhánh từ GitHub Private Repo:
   ```bash
   git fetch origin
   ```
2. Kiểm tra diff của Frontend 61A so với baseline `7942242`:
   ```bash
   git log --oneline 7942242..origin/frontend/61
   git diff --stat 7942242..origin/frontend/61
   ```
3. Kiểm tra không có thay đổi chéo vào `supabase/`, `middleware.ts`, `*actions.ts`, `package.json`, `package-lock.json`, `lib/release.ts`.
4. Rà soát mục 8 & mục 10 (đặc biệt `middleware.ts` cho `/notifications`) trước khi hợp nhất.

## 12. Phương án tích hợp (tại nhánh tích hợp `integration/61`)

Không merge trực tiếp qua lại giữa `backend/61` và `frontend/61`; hợp nhất tại nhánh riêng từ baseline `7942242`:

```bash
git switch -c integration/61 7942242
git merge --no-ff origin/backend/61
git merge --no-ff origin/frontend/61
npm ci
npm run typecheck
npm test
npm run verify:release:strict
npm run build
```

Sau khi tích hợp: chạy `supabase db reset` / SQL acceptance trên DB cô lập, cấu hình `.env.local` hợp lệ, và chạy kiểm thử E2E hai phiên trình duyệt trên toàn bộ các tuyến (đặc biệt `/notifications`, `/community`, `/account`, `/store`, `/games`, `/studio`).

## 13. Phương án Rollback

- Nếu cần hoàn tác Frontend 61A trên nhánh tích hợp:
  - Dùng `git revert -m 1 <merge-commit-sha>` hoặc tạo lại nhánh `integration/61` từ `origin/backend/61` (`67e8e12`).
- Trên nhánh `frontend/61`: commit baseline `7942242` còn nguyên vẹn trong lịch sử (`git revert` các commit sau `7942242` mà không dùng `reset --hard` hay `push --force`).
- Bản sao dự phòng cục bộ: branch `backup/frontend-61a` tại commit `5d74346` và gói lưu trữ `DX-FE-61A.zip` (SHA-256 `2be982efbe0f6a9db468277c13cdf6954f438a951bbb8474a1a8603a3660a841`).

## 14. Release Blockers (Trước khi phát hành chính thức)

1. **Middleware `/notifications`:** Cần Codex cập nhật và kiểm tra HTTP semantics khi chưa cấu hình/mất kết nối Auth.
2. **Chưa chạy Full E2E với Supabase thực (staging/local):** Toàn bộ luồng có auth (`/community`, `/members/[id]`, `/account`, `/store/wallet|orders|seller`, `/studio/*`, `/notifications`) chưa được nghiệm thu end-to-end với DB và migration `047`.
3. **Store `profile_frame` với dữ liệu thật:** Cần kiểm tra tương phản trực quan khi có sản phẩm thật từ DB.
4. **Cổng phê duyệt tích hợp:** Cần hợp nhất `backend/61` + `frontend/61`, chạy lại `npm ci`, `verify:release:strict`, `SHA256SUMS.txt` và SQL acceptance trên môi trường staging cô lập.
