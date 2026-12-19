# Đông Xuyên • 东川 — Frontend Iteration 62 Checkpoint

- **Nhánh làm việc:** `frontend/62-wip` (tách từ `origin/main` `036570c`, chờ PR #1 / migration `047` ổn định trên `main` để đồng bộ sang `frontend/62`)
- **Baseline đối chiếu:** `036570c` (`Merge pull request #2 from Nhvuu918/frontend/61`)
- **Sao lưu 61C:** Nhánh `backup/integration-61c` (`e061219`), nhánh `integration/61c` (`e061219`, worktree `DX-INTEGRATION-61C`), nhánh `frontend/61` (`a3198f7`), nhánh `backup/frontend-61a` (`5d74346`)
- **Phạm vi tuân thủ:** Chỉ sửa Frontend (`app/*.css`, `app/**/page.tsx`, `app/**/loading.tsx`, `app/frontend-shell.tsx`, `app/appearance-panel.tsx`, `app/error.tsx`, `app/not-found.tsx`, `app/global-error.tsx`, `components/*`, `tests/frontend-62.test.mjs`). **Không** sửa SQL migrations, RLS, RPC, `middleware.ts`, `*actions.ts`, `lib/*`, `package.json`, `RELEASE_MANIFEST.json`, hoặc `CHECKPOINT.md`.
- **Bảo toàn 61A:** Giữ nguyên 6 palette, Light/Dark/System, 6 lựa chọn font, 124 tệp WOFF2 cục bộ, anti-FOUC, Home (`app/home.tsx`) và Auth UI (`components/auth-forms.tsx`, `/login`, `/forgot-password`, `/auth/update-password`), SVG assets (`public/*.svg`).

---

## 1. Khôi phục & kiểm kê sau gián đoạn quota (61C)

- **`DX-FE` (`/Users/yuanliuu/Documents/DongXuyen/DX-FE`):** Sạch, ở nhánh `frontend/61` (`a3198f7`), không có thay đổi chưa commit.
- **`DX-INTEGRATION-61C` (`/Users/yuanliuu/Documents/DongXuyen/DX-INTEGRATION-61C`):** Sạch, ở nhánh `integration/61c` (`e061219`), không có thay đổi chưa commit.
- **Đối chiếu phân loại diff `036570c..e061219` (36 tệp):**
  - Toàn bộ 36 tệp khớp 100% với hợp nhất sạch `origin/backend/61` (`67e8e12`, migration `047`) vào `origin/main` (`036570c`).
  - **Backend / SQL / Release (29 tệp):** `supabase/migrations/202612170047_*`, `supabase/rollback/202612170047_*`, `supabase/tests/*.sql` (18 tệp), `tests/*.test.mjs` (5 tệp), `scripts/smoke-pglite.mjs`, `lib/release.ts`, `package.json`, `package-lock.json`, `RELEASE_MANIFEST.json`, `SHA256SUMS.txt`.
  - **Tài liệu (6 tệp + `README.md`):** `CHANGELOG.md`, `CHECKPOINT.md`, `MIGRATION_ORDER.md`, `QA_ITERATION_61.md`, `README.md`, `RELEASE_NOTES.md`.
  - **Frontend ngoài `036570c`:** `0` tệp. Không có sửa đổi backend riêng từ phía Antigravity cần bàn giao lại.

---

## 2. Báo cáo từng Sub-agent

1. **Community & Chat UI Engineer** (`.agents/workflows/dx-chat.md`):
   - Phạm vi: `app/community/*`, `app/members/[id]/page.tsx`, `app/account/page.tsx`, `app/notifications/*`, `components/community-chat.tsx`, `components/chat-history.tsx`, `components/profile-wall.tsx`, `components/profile-media-picker.tsx`, `components/wall-media-input.tsx`, `components/wall-button.tsx`, `components/coin-transfer-form.tsx`, `app/chat.css`, `app/wall.css`, cùng helper `community-conversation-filter.tsx`, `profile-cover.tsx`, `notification-settings-toggle.tsx`.
   - Trạng thái: **PASS** kiểm tra nguồn/typecheck (`111/111` test liên quan, `test:source` `271/271`).
2. **Game & World UI Engineer** (`.agents/workflows/dx-play.md`):
   - Phạm vi: `app/games/*`, `components/game-center.tsx`, `components/gomoku-center.tsx`, `components/memory-art.tsx`, `app/map/*`, `components/map-explorer.tsx`, `components/map-checkin.tsx`, `components/map-event-rsvp.tsx`, `app/store/*`, cùng helper `store-friend-picker.tsx`.
   - Trạng thái: **PASS** kiểm tra nguồn/typecheck (`60/60` test liên quan, `typecheck`, `build`).
3. **Design System & Art Director** (`.agents/workflows/dx-design.md`):
   - Phạm vi: `app/globals.css`, `app/frontend-foundation.css`, `app/frontend-workspace.css`, `app/frontend-detail.css`, `app/frontend-polish.css`, `app/frontend-brand.css`, `app/frontend-shell.tsx`, `app/appearance-panel.tsx`, `app/loading.tsx`, `app/error.tsx`, `app/not-found.tsx`, `app/global-error.tsx`.
   - Trạng thái: **PASS** `frontend-foundation.test.mjs` & `frontend-polish.test.mjs` (`5/5`), `typecheck`.
4. **Frontend Test Engineer**:
   - Phạm vi: `tests/frontend-62.test.mjs` (kiểm thử runtime `cosmetic-helpers.ts` và bất biến nguồn Iteration 62).
   - Trạng thái: **PASS** (`4/4` test mới; `npm test` `282/282`).
5. **Browser Visual QA** (`.agents/workflows/dx-visual-qa.md`):
   - Phạm vi: `http://localhost:3128`, `http://localhost:3129`, `http://localhost:3130` (`next start` & `next dev`, không cấu hình Supabase).
   - Phát hiện 1 lỗi mất focus bàn phím ở Ghép cặp hoa lê (đã sửa trong `components/game-center.tsx` và xác nhận lại PASS trên `localhost:3130`) và xác nhận trang 404 sạch lỗi hydration/overflow trên bản build mới.

---

## 3. Danh sách lỗi Frontend đã sửa

1. **Giãn avatar fallback trong `.friend-row` (`app/globals.css`):** Thu hẹp selector thành `.friend-row > span:not(.member-avatar)` để chữ cái đại diện không bị kéo giãn ngang.
2. **Làm mờ quân cờ XO/Gomoku và thẻ Hoa lê (`app/frontend-workspace.css`, `app/globals.css`, `app/frontend-brand.css`):** Ghi đè specificity `.dx-workspace .tic-cell:disabled`, `.gomoku-cell:disabled`, `.memory-card.revealed:disabled`, `.memory-card.matched:disabled` về `opacity: 1`.
3. **Mất focus bàn phím khi lật thẻ Ghép cặp hoa lê (`components/game-center.tsx`):** Chỉ đặt `disabled={!memoryStarted}` và chuyển trạng thái đã lật/khóa sang `aria-disabled={visible || memoryLocked || undefined}` để giữ nguyên `document.activeElement` khi nhấn `Enter`.
4. **Vòng lặp nạp lại `ChatHistory` (`components/chat-history.tsx`):** Loại bỏ `live` (`initialMessages`) khỏi dependency array của `useEffect` để tin nhắn mới không kích hoạt lại `readHistory` liên tục; tự focus ô tìm kiếm và trả focus về nút mở khi đóng.
5. **Lệch cửa sổ sửa tin nhắn 15 phút (`components/community-chat.tsx`):** Kiểm tra cửa sổ `15 * 60 * 1000` sau mount (an toàn hydration) và hiển thị gợi ý khi đã quá hạn sửa; bổ sung xác nhận trước khi `Thu hồi`, `Gỡ` thành viên, `Rời cuộc trò chuyện`.
6. **Xóa ảnh đại diện / ảnh bìa & xung đột upload Wall (`components/profile-media-picker.tsx`, `components/profile-wall.tsx`, `components/wall-media-input.tsx`):** Thêm nút `"Xóa ảnh đại diện"`, `"Xóa ảnh bìa"`; chặn gửi bài viết rỗng hoặc đang upload ảnh dở.
7. **Tràn lưới `.notification-filter` trên tablet (`app/globals.css`):** Đổi breakpoint từ `960px` lên `1180px` và xếp dọc `.notification-hero` dưới `480px`.
8. **Che khuất bản đồ Sơn Hà Đồ trên mobile (`app/globals.css`):** Chuyển `.map-selected-card` xuống dưới `iframe` (`position: static`) tại `<= 620px` và bỏ `margin-left: 46px`.
9. **Thanh `.dx-rail` khi zoom `200%` và mobile header (`app/frontend-workspace.css`, `app/frontend-polish.css`):** Thêm `overflow-y: auto` cho `.dx-rail`, thay nút `.dx-theme-button` `position: absolute` ở `<= 700px` bằng flex row để không đè tiêu đề ở `320px`.
10. **CSS trùng lặp & tối/sáng (`app/chat.css`, `app/wall.css`, `app/frontend-detail.css`, `app/frontend-brand.css`, `app/appearance-panel.tsx`):** Bỏ `overflow-anchor` lặp, bổ sung nền giấy chat tương thích dark mode, thêm scrim tối cho đầu trang tường/cộng đồng/hồ sơ và đồng bộ `AppearancePanel` khi `mode === 'system'`.
11. **Trang lỗi gốc chưa có style (`app/global-error.tsx`):** Bổ sung `<style>` nội tuyến dự phòng hỗ trợ dark/light khi `layout.tsx` gặp sự cố.

---

## 4. Danh sách UI đã nâng cấp

- **Thành phần dùng chung mới:** `components/submit-button.tsx` (`useFormStatus`), `components/avatar-image.tsx` (`width`/`height`/`decoding="async"`/`loading="lazy"` + fallback khi lỗi ảnh), `components/cosmetic-helpers.ts` (lọc màu hex an toàn & nhãn Việt hóa), `components/sub-nav.tsx` (breadcrumb + sub-nav với `aria-current="page"`).
- **Community & Social:**
  - `/community`: `<SubNav>`, lọc hội thoại (`Tất cả`, `Chưa đọc`, `Nhắn riêng`, `Nhóm`), hiển thị `last_message_at`, trạng thái lỗi `requests.error`/`blocked.error`, gợi ý tìm kiếm `< 2` ký tự, chip avatar cho lời mời/danh sách chặn, xác nhận nội tuyến khi hủy kết bạn hoặc bỏ chặn.
  - `/community/[id]` & Chat: breadcrumb, `.dx-status-banner`, nút báo cáo từng tin nhắn (`target_type="message"`), `Ctrl/Cmd+Enter` gửi tin, bộ đếm ký tự `0/4000`, debounce lưu nháp `250ms`, thu gọn ngăn thành viên mặc định trên mobile.
  - `/members/[id]` & `/account`: áp dụng trực quan `.profile-frame-ring` và `.profile-theme-card` cho `profile_frame` / `profile_theme`, sửa `"主题 · "` thành `"Chủ đề · "`, hiển thị đủ 3 ô trang bị ở `/account`, xử lý trang bị chặn (`friendState === 'blocked'`) tách biệt 404.
  - OC Wall: trạng thái rỗng bình luận, xác nhận gỡ bình luận, làm nổi bật bài deep-link (`is-focused`).
  - Notifications & Coin Transfer: `<select>` bạn bè đồng bộ với `recipient_id`, `role="alert"` cho thông báo lỗi, nút `"Chọn tất cả / Bỏ chọn tất cả"` ở `/notifications/settings`.
- **Game & World:**
  - `/games` & XO/Gomoku/Ghép cặp hoa lê/Leaderboard: biểu mẫu `<form>` nhập mã phòng XO, nút `'Sao chép lời mời'`, hiển thị quân cờ (`Bạn cầm × / ○`), tô sáng ô thắng XO & 5 ô thắng + nước đi cuối Gomoku, nút chuyển cỡ bàn cờ Gomoku (`Cỡ gọn` / `Cỡ lớn`), mở lại phòng `waiting`/`active` từ lịch sử, đánh dấu `(Bạn)` và liên kết hồ sơ ở bảng xếp hạng.
  - `/map` & `/map/[slug]`: lọc theo danh mục & quốc gia/khu vực + nút xóa lọc, trang chi tiết hiển thị khung bản đồ đơn kèm bán kính điểm danh `checkin_radius_m`, làm mới số liệu RSVP/check-in ngay sau thao tác.
  - `/store`, `/store/wallet`, `/store/orders`, `/store/seller`: đánh dấu vật phẩm `"Đã sở hữu"` / `"Trong giỏ"`, lọc loại vật phẩm, xem trước `profile_frame` bằng màu sắc/biểu tượng metadata, chọn bạn bè tặng quà, Việt hóa sổ cái Coin & trạng thái đơn hàng/người bán, mở chi tiết đơn `?order=` và form chỉnh sửa sản phẩm cho người bán.
- **Skeletons tải tuyến:** `app/community/loading.tsx`, `app/games/loading.tsx`, `app/map/loading.tsx`, `app/notifications/loading.tsx`, `app/store/loading.tsx`.

---

## 5. Bằng chứng trình duyệt & Ảnh trước/sau

- **Ảnh kiểm chứng sau nâng cấp (Host-verified từ Browser Visual QA):**
  - `/games` (`1440×900`, dark mode): `browser_evidence/06e55df6-46e6-4dc2-8b00-f615b80fbadd/final_step_34.png`
  - `/nonexistent-route-62` (`1440×900`, dark mode): `browser_evidence/06e55df6-46e6-4dc2-8b00-f615b80fbadd/final_step_79.png`
- **Các tuyến đã xác thực trình duyệt (không Supabase):**
  - `/` (`320, 360, 390, 768, 1024, 1440 px` và zoom `200%`): **PASS** (`scrollWidth === innerWidth`, 0 tràn ngang, 0 lỗi console/hydration, 6 palette × sáng/tối, Tab/Enter/Escape `#appearance`).
  - `/games` (`320, 360, 768, 1440 px`): **PASS** (0 tràn ngang, không đè `.dx-theme-button`, Ghép cặp hoa lê giữ focus khi nhấn `Enter`, 0 lỗi console/hydration).
  - `/map`, `/store`, `/login`, `/nonexistent-route-62` (`360, 1440 px`): **PASS** (0 tràn ngang, 0 lỗi console/hydration trên bản build cuối `localhost:3130`).
- **Hạn chế / chưa thể nghiệm thu E2E thật:** Các tuyến yêu cầu xác thực Supabase (`/community`, `/community/[id]`, `/members/[id]`, `/account`, `/notifications`, `/store/wallet|orders|seller`, `/studio/*`, multiplayer realtime/polling, `profile_frame` dữ liệu DB thật) **chưa kiểm chứng chức năng thực tế** do thiếu môi trường Supabase staging.

---

## 6. Kết quả kiểm thử (trên trạng thái cuối cùng)

- `npm run typecheck`: **PASS**
- `npm test`: **PASS (`282/282`)**
- `npm run scan:syntax`: **PASS (`111` tệp, `0` lỗi cú pháp)**
- `npm run verify:dependencies`: **PASS (`11` gói)**
- `npm run verify:release:strict`: **PASS (`46` migration, `238` hàm `SECURITY DEFINER`)**
- `npm run build`: **PASS (`next build` thành công toàn bộ 32 route)**
- `git diff --check`: **PASS**

---

## 7. Các yêu cầu Backend / API gửi Codex (Không tự sửa Backend)

1. **`middleware.ts` (`matcher` cho `/notifications`):** Đưa `/notifications/:path*` vào `matcher` và kiểm tra thiếu cấu hình Supabase trả `503` đồng nhất với `/account` và `/community` (kế thừa từ 61B).
2. **`dx_search_members`:** Phân biệt `pending_outgoing` vs `pending_incoming` (tương tự `dx_get_friendship_state`) để danh sách tìm kiếm hiển thị đúng nút Chấp nhận/Từ chối cho lời mời đến.
3. **`dx_list_conversations`, `dx_list_friend_requests`, `dx_list_blocked_users`, `dx_wall_thread`:** Bổ sung `other_user_id` / `avatar_path` để hiển thị ảnh đại diện thật thay cho chip chữ cái.
4. **`dx_get_member_profile`:** Bổ sung kiểm tra `dx_store_entitlements` (`status='active'`) cho `equipped_frame_product_id` và `equipped_theme_product_id` tương tự `equipped_badge_product_id`.
5. **`reportCommunityItem` (`app/community/actions.ts`):** Hỗ trợ `return_to` an toàn về `/community/[id]` khi báo cáo `message` hoặc `conversation`.
6. **Game & Store RPCs:** Xem xét bổ sung `display_name` trong `dx_game_room_*` / `dx_gomoku_room_*` / lịch sử đấu; bổ sung `category_slug` và `giftable` trong `dx_store_seller_products_list()`; giữ nguyên chính sách phòng chờ/solo Gomoku theo quyết định kiến trúc.

---

## 8. Đề xuất tích hợp & PR hướng về `main`

- **Nhánh hiện tại:** `frontend/62-wip` (tách từ `036570c`).
- **Quy trình sau khi Codex hợp nhất PR #1 (migration `047`) lên `origin/main`:**
  1. `git fetch origin`
  2. `git switch -c frontend/62 origin/main`
  3. Merge hoặc cherry-pick commit của `frontend/62-wip` vào `frontend/62`, đối chiếu xung đột (dự kiến `0` tệp trùng vì 62 chỉ sửa UI/CSS/component/test frontend mới).
  4. Chạy lại `npm ci`, `npm run typecheck`, `npm test`, `npm run verify:release:strict`, `npm run build` và Visual QA đầy đủ cùng môi trường Supabase staging trước khi mở PR `frontend/62 -> main`.
