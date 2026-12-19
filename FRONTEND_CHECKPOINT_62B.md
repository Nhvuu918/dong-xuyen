# Đông Xuyên • 东川 — Frontend Iteration 62B Checkpoint

## 1. Trạng thái Git ban đầu và cuối cùng
- **Nhánh làm việc:** `frontend/62-wip` (tách từ `origin/main` `036570c`)
- **Commit đầu đợt 62B:** `d8069fd` (`feat(frontend): complete iteration 62 UI upgrades and visual QA`)
- **Nhánh sao lưu giữ nguyên:** `backup/integration-61c` (`e061219`), `integration/61c` (`e061219` trong `DX-INTEGRATION-61C`), `frontend/61` (`a3198f7`), `backup/frontend-61a` (`5d74346`)
- **Trạng thái môi trường:** Chỉ có `.env.example`, chưa có `.env.local` hay Supabase staging (`BLOCKED` kiểm thử E2E DB thật).
- **Trạng thái commit:** Đã commit cục bộ toàn bộ thay đổi 62B lên `frontend/62-wip` (chưa push, chưa merge vào `main`, chưa deploy).

---

## 2. Danh sách Sub-agent và nhiệm vụ

1. **Studio & System Auditor (`research`):** Kiểm toán toàn bộ 9 tuyến `/studio/*`, `Home`, `Auth`, `Shell` và tài nguyên CSS/ảnh toàn cục.
2. **Community & Chat Deep Auditor (`research`):** Kiểm toán race condition, memory leak, double-submit, focus modal, responsive `320px–1920px` và hợp đồng RPC/FormData cho Community, Chat, Sync, Wall, Profile, Account, Notifications, Coin Transfer.
3. **Games, Map & Store Deep Auditor (`research`):** Kiểm toán Games Hub, XO, Gomoku, Ghép cặp hoa lê, Sơn Hà Đồ, Store/Wallet/Orders/Seller và hợp đồng kinh tế/RPC.
4. **Design System & Studio Engineer (`design-art-director`):** Triển khai nâng cấp CSS `320px–1920px`, sửa `.dx-inline-confirm[open]`, nâng cấp 9 trang Studio + `app/studio/loading.tsx`, đồng bộ `AuthForms` / `Home` / `AppearancePanel`.
5. **Community & Chat Hardening Engineer (`community-chat-engineer`):** Sửa lỗi `idempotency_key` ở Coin Transfer, reset media trên OC Wall, chống double-submit và hồi sinh nháp Chat, tách lỗi DB khỏi `404`, tối ưu `CommunitySync`/`useReadThrough`/`PresenceHeartbeat`.
6. **Game & World Polish Engineer (`game-world-engineer`):** Xây dựng `StoreCheckoutForm`, phân biệt thắng/thua/hòa/bỏ dở và lỗi polling XO/Gomoku, điều hướng phím mũi tên Gomoku 15×15, định vị GPS chuẩn xác hơn ở Sơn Hà Đồ, Việt hóa và xử lý lỗi Store/Wallet/Orders/Seller.
7. **Frontend Regression Test Engineer (`frontend-engineer`):** Bổ sung 4 nhóm regression tests trong `tests/frontend-62.test.mjs` (nâng tổng `npm test` lên `286/286`).
8. **Independent Browser Visual QA 62B (`browser`):** Nghiệm thu trình duyệt độc lập trên `http://localhost:3131` qua 7 viewport (`320`, `375`, `390`, `768`, `1024`, `1440`, `1920 px`) và zoom `200%`, 6 palette, Light/Dark/System mode và bàn phím.

---

## 3. Danh sách lỗi phát hiện trong 62B

1. `/store` tạo mới `idempotency_key` bằng `randomUUID()` trên SSR mỗi lần render, mất bảo vệ idempotency khi reload/retry.
2. `CoinTransferForm` chỉ xóa `STORAGE_KEY` khi query `status` thay đổi trong `useEffect`, dẫn đến giao dịch trùng lặp liên tiếp có thể tái dùng key cũ; `<select>` không cho chọn lại tùy chọn trống; còn nhãn `"UUID"`.
3. `WallMediaInput` không reset `mediaPath`/`mediaUrl` sau khi đăng bài thành công trên OC Wall; `<details>` sửa bài vẫn giữ trạng thái mở sau khi lưu; lỗi `dx_wall_post` bị gộp thành thông báo bài bị ẩn.
4. `CommunityChat`: `submit()` chỉ kiểm tra React state async (nguy cơ double-submit cùng tick); `beforeunload` có thể ghi lại nháp đã gửi nếu bắn trước commit; thiếu nút `"Thử lại"` khi gửi lỗi; `editMessage` cho phép gửi khoảng trắng gây redirect ra khỏi phòng; mobile drawer flash giữa SSR và CSR; `.message-tools form` làm vỡ lưới `.community-form` trong báo cáo tin nhắn.
5. `.dx-inline-confirm` áp dụng viền/nền cảnh báo ngay cả khi `<details>` đang đóng; nhiều trang (`/community/[id]`, `/members/[id]`, `/account`, `/store/wallet`) ẩn lỗi query DB thành `404`, `0 Coin`, hoặc `"Chưa trang bị"`.
6. `XO` & `Gomoku`: thiếu khóa đồng bộ `submittingRef` ở thao tác đánh cờ/tạo/vào phòng; người thua hoặc phòng `abandoned` hiển thị sai thành `"Ván đấu đã kết thúc."` hoặc `"Đến lượt bạn."`; polling nuốt lỗi, không dừng khi unmount, và XO `solo` vẫn poll dư thừa.
7. `320px–390px` tràn/bóp nghẹt ở `.game-waiting > strong` (mã phòng 12 ký tự), `.member-profile-head`, `.community-search`, `.friend-row > a`, `.notification-title-line h3`, `.dx-profile-story blockquote`, nút chạm `< 44px` trên mobile chat/community/notifications, và gomoku thiếu điều hướng phím mũi tên.
8. `MapCheckin` đặt `enableHighAccuracy: false` dù ngưỡng từ chối là `150m`, không phân biệt `TIMEOUT` vs `POSITION_UNAVAILABLE`, không kiểm tra `navigator.permissions`; `/map` có hai bộ lọc song song dễ xung đột; `<footer>` lồng trong `<main>` ở `/games` và `/map`.
9. `/store` thiếu tab `sticker_pack` / `gift`, không tách `Đang trang bị` vs `Đã sở hữu`, trùng badge `"Trong giỏ"`, thiếu phân biệt hình xem trước theo loại; `/store/orders` thiếu validate UUID `?order=` và style `.ledger-row.is-selected`; còn nhiều nhãn tiếng Anh (`GAME CENTER`, `STRATEGY GAME`, `EXPLORE THE WORLD`, `DIGITAL MARKET`, `COIN WALLET`, `PURCHASE HISTORY`, `SELLER CENTER`, `PRIVACY`).
10. Toàn bộ 9 tuyến `/studio/*` thiếu `app/studio/loading.tsx`, còn dùng `.studio-nav` trùng lặp, thiếu `<SubmitButton>` và `.dx-inline-confirm` cho broadcast/kiểm duyệt/xóa nháp/lưu trữ media, lồng 2 lớp `.panel` ở Media Library, `URL.revokeObjectURL` đồng bộ trong `editor.tsx`, và thiếu `width`/`height`/`decoding` trên nhiều thẻ `<img>`.

---

## 4. Danh sách lỗi đã sửa

Toàn bộ 10 nhóm lỗi trên (53 tệp sửa + 3 tệp mới trong đợt 62B) đã được sửa triệt để ở tầng Frontend (`app/**/*.tsx`, `app/*.css`, `components/*`, `tests/frontend-62.test.mjs`) và bảo toàn `tests/friend-notifications.test.mjs` (`listId="dx-store-friends"`). Chi tiết kỹ thuật từng tệp xem tại diff cục bộ `d8069fd..HEAD`.

---

## 5. Danh sách tính năng đã hoàn thiện

- **Design System & Studio:** Thống nhất `<SubNav>` + breadcrumb + `aria-current="page"` trên 9 trang Studio, thêm `app/studio/loading.tsx`, `<SubmitButton>` + `.dx-inline-confirm` cho các thao tác phát thông báo/khóa tài khoản/duyệt/xóa nháp, Việt hóa nhãn Studio & Store, sửa responsive `320px–1920px` và nút chạm `44px`.
- **Community, Social & Chat:** Giao dịch chuyển Coin chống lặp key và mất double-submit; OC Wall tự reset ảnh sau đăng bài; Chat chống double-submit, không hồi sinh nháp, có `"Thử lại"`, lọc thành viên có empty state, tách lỗi DB khỏi `404`; `CommunitySync` / `useReadThrough` / `PresenceHeartbeat` tối ưu tài nguyên và mạng offline.
- **Games, Sơn Hà Đồ & Store:** `StoreCheckoutForm` bền vững `idempotency_key` theo tab; phân biệt rõ thắng/thua/hòa/hủy và trạng thái kết nối polling trên XO/Gomoku; phím mũi tên + cỡ `44px` trên bàn cờ Gomoku 15×15; GPS độ chính xác cao + thông tin quyền vị trí và bán kính check-in; xem trước `profile_frame` / `profile_theme` / `badge` / `sticker_pack` / `gift` và đánh dấu `Đang trang bị` / `Đã sở hữu`.
- **Tài liệu tích hợp:** Hoàn thành [FRONTEND_BACKEND_INTEGRATION_62.md](file:///Users/yuanliuu/Documents/DongXuyen/DX-FE/FRONTEND_BACKEND_INTEGRATION_62.md).

---

## 6. Kết quả kiểm thử thực tế

- `npm run typecheck`: **PASS**
- `npm test`: **PASS (`286/286`, bao gồm 8/8 regression test trong `tests/frontend-62.test.mjs`)**
- `npm run test:source`: **PASS (`279/279` trên 37 tệp nguồn)**
- `npm run scan:syntax`: **PASS (`113` tệp, `0` lỗi cú pháp)**
- `npm run verify:dependencies`: **PASS (`11` gói)**
- `npm run verify:release:strict`: **PASS (`46` migration, `238` hàm `SECURITY DEFINER`)**
- `npm run build`: **PASS (`next build`, 32 route)**
- `git diff --check`: **PASS**

---

## 7. Bằng chứng Visual QA (`http://localhost:3131`, không Supabase)

- **Ảnh đại diện (Host-verified):** `browser_evidence/f99d0a31-aa9e-46fb-b221-178d199e32ea/final_step_54.png` (`/store` ở `320px`).
- **Trang chủ `/` (`320, 375, 390, 768, 1024, 1440, 1920 px` + zoom `200%`):** **PASS** (`0` tràn ngang, `0` lỗi console/hydration, 6 palette × sáng/tối/hệ thống, `Tab` skip link, `Đóng` & `Escape` khôi phục focus `#appearance`).
- **Trò chơi `/games` (`320–1920 px`):** **PASS** (`0` tràn ngang tài liệu, `0` lỗi console/hydration; XO khách có `.is-last-move`, `.is-winning-cell`, thông báo thua rõ ràng, không làm mờ quân; Ghép cặp hoa lê giữ focus khi nhấn `Enter` và sau khi úp lại).
- **Bản đồ `/map`, Cửa hàng `/store` (`320, 375, 1440, 1920 px`):** **PASS** (`0` tràn ngang tài liệu, `0` lỗi console/hydration, bộ lọc đơn nhất trên `/map`, đủ 6 tab loại sản phẩm trên `/store`).
- **Đăng nhập `/login`, `/forgot-password`, `/nonexistent-62b` (`320, 1440, 1920 px`):** **PASS** (`0` tràn ngang, `0` lỗi console/hydration; `ArrowRight`/`ArrowLeft` chuyển tab đúng trên `/login`; `/nonexistent-62b` trả HTTP `404` sạch lỗi hydration).
- *(Lưu ý tuyến đổi mật khẩu)*: Tuyến đúng là `/auth/update-password` (trả `503` khi thiếu Supabase theo middleware), không phải `/update-password`.

---

## 8. Danh sách công việc BLOCKED (chưa nghiệm thu E2E thực tế)

Toàn bộ luồng cần xác thực Supabase và dữ liệu thật từ DB (`/community`, `/community/[id]`, `/members/[id]`, `/account`, `/notifications`, `/notifications/settings`, `/store/wallet`, `/store/orders`, `/store/seller`, `/studio/*`, realtime chat/notifications, multiplayer XO/Gomoku thật, GPS check-in thật) đều **BLOCKED** do thiếu môi trường Supabase staging/local và chưa merge migration `047`.

---

## 9. Danh sách yêu cầu dành cho Codex

Tổng hợp đầy đủ 17 mục P0–P3 tại mục 4 của [FRONTEND_BACKEND_INTEGRATION_62.md](file:///Users/yuanliuu/Documents/DongXuyen/DX-FE/FRONTEND_BACKEND_INTEGRATION_62.md), nổi bật:
- **P0:** Thêm `/notifications/:path*` vào `middleware.ts`, kiểm tra `email_confirmed_at` + `dx_session_active` trong `app/studio/members/page.tsx`, kiểm tra `dx_session_active` + tính đơn điệu trong `markReadThrough`/`dx_read_through`, kiểm tra entitlement hiệu lực cho `profile_frame` & `profile_theme` trong `dx_get_member_profile`.
- **P1:** Sửa redirect khi `editMessage` / `reportCommunityItem` / `notifications/actions.ts` / `studio/store/page.tsx` lỗi, đồng bộ giới hạn `campaign_key` (`100` vs `120`), phân biệt `pending_outgoing`/`pending_incoming` ở `dx_search_members`.
- **P2/P3:** Bổ sung `giftable`/`category_slug` trong `dx_store_seller_products_list`, `other_display_name` trong `dx_store_coin_transfer_history`, `player_x`/`player_o`/`outcome` trong `dx_game_history`/`dx_gomoku_history`, `avatar_path`/`other_user_id` trong danh sách hội thoại/lời mời/chặn/bình luận Wall.

---

## 10. Hướng dẫn tích hợp khi Backend sẵn sàng

1. Khi PR #1 (migration `047`) đã merge vào `origin/main`:
   `git fetch origin && git switch -c frontend/62 origin/main`
2. Áp dụng chuỗi commit từ `frontend/62-wip` (từ sau `036570c` đến commit 62B cuối cùng) vào `frontend/62`.
3. Chạy `npm ci && npm run typecheck && npm test && npm run verify:release:strict && npm run build`.
4. Triển khai migration tới `047` và chạy kịch bản E2E hai phiên trình duyệt theo mục 5 của [FRONTEND_BACKEND_INTEGRATION_62.md](file:///Users/yuanliuu/Documents/DongXuyen/DX-FE/FRONTEND_BACKEND_INTEGRATION_62.md) trên môi trường staging trước khi mở PR `frontend/62 -> main`.

---

## 11. Commit hash cuối cùng
- Được ghi nhận ở commit 62B kế tiếp ngay sau `d8069fd` trên nhánh cục bộ `frontend/62-wip` (hiển thị chính xác trong báo cáo bàn giao và `git log -n 1`).

---

## 12. Xác nhận không thay đổi Backend
Xác nhận **0 thay đổi** đối với `supabase/`, RLS, RPC, `middleware.ts`, `*actions.ts`, `app/api/*`, `lib/*`, `package.json`, `package-lock.json`, `RELEASE_MANIFEST.json`, và `CHECKPOINT.md`.
