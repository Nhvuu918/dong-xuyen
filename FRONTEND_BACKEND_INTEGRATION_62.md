# Đông Xuyên • 东川 — Tài liệu Tích hợp Frontend–Backend (Iteration 62B)

- **Nhánh Frontend:** `frontend/62-wip` (phát triển từ baseline `036570c` + `d8069fd`)
- **Trạng thái môi trường hiện tại:** Chỉ có `.env.example`, **chưa có Supabase staging/local** (`BLOCKED` kiểm thử E2E thực tế với DB).
- **Nguyên tắc:** Tài liệu này tổng hợp toàn bộ hợp đồng RPC/Server Action/FormData/Realtime mà Frontend 62/62B đang sử dụng và bảo toàn 100%, đồng thời liệt kê rõ các thiếu sót/lỗi Backend cần Codex xử lý sau khi ổn định PR #1 (migration `047`).

---

## 1. Phạm vi Frontend đã hoàn thiện (độc lập với Backend)

- **Design System, Shell & System States:** 6 palette × Light/Dark/System, 6 font + 124 WOFF2 cục bộ, anti-FOUC, `.dx-rail` cuộn dọc (`200%` zoom) & mobile flex header (`320px`), `AppearancePanel` đồng bộ sự kiện `system`, `loading.tsx` toàn cục và 6 segment skeletons (`/community`, `/games`, `/map`, `/notifications`, `/store`, `/studio`), `error.tsx`, `not-found.tsx`, `global-error.tsx` (CSS nội tuyến dự phòng).
- **Home & Auth:** `app/home.tsx`, `components/auth-forms.tsx` (tách tab Đăng nhập/Đăng ký Gmail, ArrowLeft/ArrowRight WAI-ARIA tabs, `SubmitButton` dùng chung, cảnh báo khớp mật khẩu trước gửi, giữ 100% FormData).
- **Community, Chat, Wall, Profile, Notifications, Coin Transfer:**
  - Bộ lọc hội thoại client, định dạng thời gian `Asia/Ho_Chi_Minh`, `AvatarImage` fallback, tách lỗi query khỏi `404`, xác nhận nội tuyến `.dx-inline-confirm[open]`.
  - Chat: khóa double-submit `busyRef`, xóa `latestDraftRef` đồng bộ tránh `beforeunload` hồi sinh nháp, nút `"Thử lại"` khi gửi lỗi, cửa sổ sửa tin `15` phút, báo cáo từng tin nhắn, `ChatHistory` sửa vòng lặp & khôi phục focus, thu gọn member drawer trên mobile, `CommunitySync` dùng 1 client/effect, `useReadThrough` passive listeners, `PresenceHeartbeat` kiểm tra `navigator.onLine`.
  - OC Wall: reset `WallMediaInput` sau đăng bài (`publishKey` + `reset` listener), đóng `<details>` sửa bài theo `revision`, chặn đăng bài rỗng hoặc đang tải ảnh.
  - Profile/Account: hiển thị trực quan `profile_frame`, `profile_theme`, `badge`, nút xóa avatar/cover, tách trạng thái bị chặn khỏi `404`.
  - Coin Transfer: xóa `idempotency_key` đồng bộ sau khi action xử lý xong / `key_conflict`, khóa `submittingRef`, đồng bộ `<select>` bạn bè & nhập mã thủ công.
- **Games, Sơn Hà Đồ & Store:**
  - XO & Gomoku: khóa `submittingRef`, phân biệt rõ thắng/thua/hòa/bỏ dở, theo dõi `connectionState` (`connected | reconnecting | auth_expired | not_found`), dọn timer khi unmount, tô sáng nước đi cuối & ô thắng, phím mũi tên bàn cờ 15×15, nút cỡ ô `44px`, Ghép cặp hoa lê giữ focus bàn phím (`aria-disabled`).
  - Sơn Hà Đồ: `enableHighAccuracy: true`, đọc `navigator.permissions`, phân biệt lỗi quyền/tín hiệu/timeout, hiển thị `checkin_radius_m` + sai số GPS thực tế, thống nhất 1 bộ lọc `/map`.
  - Store/Wallet/Orders/Seller: `StoreCheckoutForm` bền vững `idempotency_key` theo tab, phân biệt `Đang trang bị` / `Đã sở hữu` / `Trong giỏ`, xem trước `profile_frame` / `profile_theme` / `badge` / `sticker_pack` / `gift`, kiểm tra đủ `wallet.error`/`transfers.error`/`friendsRes.error`, Việt hóa sổ cái/nhãn & mở form sửa sản phẩm người bán.
- **Studio (9 tuyến `/studio/*`):** `<SubNav>` + breadcrumb + `aria-current="page"`, `<SubmitButton>`, `.dx-inline-confirm` cho hành động nhạy cảm, `app/studio/loading.tsx`, Việt hóa nhãn trạng thái/kiểm duyệt, chống double-submit & `URL.revokeObjectURL` trễ ở `editor.tsx`.

---

## 2. Các chức năng BLOCKED / Chưa thể nghiệm thu do thiếu Supabase

Toàn bộ các luồng cần phiên đăng nhập, RLS và dữ liệu DB thật hiện ở trạng thái **BLOCKED (chưa nghiệm thu E2E thực tế)**:
1. Đăng nhập/đăng ký Gmail thật, xác thực email, đặt lại mật khẩu và thu hồi phiên.
2. `/community`, `/community/[id]`: realtime `dx_messages`, gửi/sửa/thu hồi/lưu trữ/tìm kiếm lịch sử tin nhắn, phân quyền chủ nhóm/phó nhóm/rời nhóm, kết bạn/hủy kết bạn/chặn/bỏ chặn, báo cáo tin nhắn/thành viên.
3. `/members/[id]`, `/account`: upload `/api/profile/media`, xóa avatar/cover, trang bị và hiển thị `profile_frame` / `profile_theme` / `badge` từ DB thật, OC Wall đăng/sửa/xóa/bình luận/cảm xúc/báo cáo.
4. `/notifications`, `/notifications/settings`: `dx_notification_center_search`, realtime `dx_notifications`, đánh dấu đã đọc và lưu 10 tùy chọn thông báo.
5. `/games`: tạo/tham gia phòng XO & Gomoku 2 người chơi thật, polling đồng bộ nước đi, tính XP/Coin, bảng xếp hạng thật.
6. `/map`, `/map/[slug]`: danh sách địa điểm/sự kiện xuất bản, GPS check-in thật trong bán kính, RSVP sự kiện, chia sẻ địa điểm vào chat.
7. `/store`, `/store/wallet`, `/store/orders`, `/store/seller`: giỏ hàng, thanh toán Coin + mã giảm giá + tặng bạn bè, sổ cái Coin, tặng Coin giữa 2 tài khoản, đơn đăng ký & duyệt người bán.
8. `/studio/*`: 2 ghế Admin ngang quyền, CMS trang chủ, Media Library `/api/studio/media`, duyệt báo cáo tường/cộng đồng, khóa/mở khóa tài khoản, cấu hình game/bản đồ/cửa hàng, phát thông báo hệ thống, nhật ký kiểm toán.

---

## 3. Hợp đồng API / RPC / FormData đang sử dụng (Bắt buộc giữ nguyên)

### A. Auth, Session & Shell
- `dx_session_active() -> boolean`, `dx_is_admin() -> boolean`, `dx_touch_presence() -> void`
- `app/login/actions.ts#authenticate`: FormData `email`, `password`, `mode` (`'login' | 'signup'`)
- `app/forgot-password/actions.ts#requestPasswordReset`: FormData `email`
- `app/auth/update-password/actions.ts#updatePassword`: FormData `password`, `confirmation`
- `app/account/actions.ts#saveProfile`: FormData `name`, `quote`, `bio`, `avatar_path`, `cover_path` (tất cả dạng `string`, `''` để xóa ảnh) -> `dx_update_profile`
- `POST /api/profile/media`: FormData `file` (JPEG/PNG/WebP `<= 5 MiB`) -> `201 { path, publicUrl }`

### B. Community, Chat, Friends & OC Wall
- **RPC đọc:** `dx_list_conversations()`, `dx_list_messages({ p_conversation_id, p_before, p_limit })`, `dx_list_conversation_members({ p_conversation_id })`, `dx_conversation_members` (`notifications_enabled`), `dx_search_members({ p_query, p_limit })`, `dx_list_friends()`, `dx_list_friend_requests()`, `dx_list_blocked_users()`, `dx_get_member_profile({ p_user_id })`, `dx_get_friendship_state({ p_other_user })`, `dx_wall_feed({ p_owner, p_before })`, `dx_wall_post({ p_post })`, `dx_wall_thread({ p_post, p_before })`.
- **Realtime:** `postgres_changes` trên `public.dx_messages` (`conversation_id=eq.<id>`) và `public.dx_notifications` (`user_id=eq.<userId>`).
- **Server Actions (`app/community/actions.ts`):**
  - `startDirect` (`user_id`), `createGroup` (`title`, `description`), `addGroupMember` (`conversation_id`, `user_id`), `sendMessage` (`conversation_id`, `reply_to`, `client_message_id`, `body`) -> `{ ok, message }`, `editMessage` (`conversation_id`, `message_id`, `body`), `deleteMessage` (`conversation_id`, `message_id`), `removeGroupMember` (`conversation_id`, `user_id`), `updateGroupDetails` (`conversation_id`, `title`, `description`), `setConversationNotifications` (`conversation_id`, `enabled`), `setGroupMemberRole` (`conversation_id`, `user_id`, `role`), `transferGroupOwner` (`conversation_id`, `successor`, `confirmed`), `leaveConversation` (`conversation_id`), `sendFriendRequest` / `respondFriendRequest` (`accept`) / `removeFriend` (`user_id`, `return_to?`), `blockMember` / `unblockMember` (`user_id`), `reportCommunityItem` (`target_type`, `target_id`, `reason`, `details`, `return_to?`), `readHistory(room, cursor, query, includeCursor)`, `markReadThrough(room, message, viewer)`.
- **Wall Actions (`app/members/actions.ts`):**
  - `writeWall(owner, cursor, action, post, revision, form)`: `body`, `value`, `media_path`, `comment`, `thread`, `older`
  - `reportWallContent(owner, cursor, post, comment, form)`: `reason`, `details`, `thread`, `older`

### C. Notifications
- **RPC:** `dx_notification_center_search({ p_category, p_unread_only, p_from, p_to, p_limit: 50, p_before_created_at, p_before_id })`, `dx_notification_preferences_get()`
- **Actions (`app/notifications/actions.ts`):** `markNotificationRead` (`notification_id`), `markAllNotificationsRead()`, `saveNotificationPreferences` (10 checkbox keys: `friend_activity`, `direct_messages`, `group_messages`, `group_invites`, `coin_transfers`, `store_updates`, `game_results`, `achievements`, `wall_activity`, `system_announcements`).

### D. Games, Map & Store
- **Games (`app/games/actions.ts`, `gomoku-actions.ts`):**
  - Reads: `dx_game_catalog_list`, `dx_game_wallet_get`, `dx_game_leaderboard_v2` (3 lượt gọi: `null/'xp'`, `'tic-tac-toe'/'wins'`, `'gomoku'/'wins'`), `dx_game_room_list`, `dx_game_history`, `dx_gomoku_room_list`, `dx_gomoku_history`, `dx_game_quests_get`, `dx_game_achievements_get`.
  - Actions: `createTicTacToeRoom`, `joinTicTacToeRoom`, `loadTicTacToeRoom`, `submitTicTacToeMove`; `createGomokuRoom`, `joinGomokuRoom`, `loadGomokuRoom`, `submitGomokuMove`.
- **Map (`app/map/actions.ts`):**
  - Reads: `dx_map_places_list`, `dx_map_place_get`, `dx_map_events_list`, `dx_map_my_checkins`.
  - Actions: `checkinAtPlace(placeId, lat, lng, idempotencyKey)`, `rsvpMapEvent(eventId, going)`, `shareMapPlace` (`place_id`, `conversation_id`).
- **Store (`app/store/actions.ts`):**
  - Reads: `dx_store_catalog_list`, `dx_store_cart_get`, `dx_store_my_items`, `dx_store_orders_list`, `dx_store_order_detail`, `dx_store_coin_ledger_get`, `dx_store_coin_transfer_history`, `dx_store_seller_get`, `dx_store_seller_products_list`.
  - Actions: `addStoreItem` (`product_id`), `removeStoreItem` (`product_id`), `checkoutStoreCart` (`idempotency_key`, `promo_code`, `recipient_id`), `equipStoreItem` (`product_id`), `unequipStoreItem` (`product_type`), `sendStoreCoins` (`recipient_id`, `amount`, `note`, `idempotency_key`), `applySeller` (`store_name`, `description`), `saveSellerProduct` (`product_id?`, `category_slug`, `title`, `description`, `product_type`, `price_coins`, `giftable`).

### E. Studio
- **Actions & Routes:** `app/studio/actions.ts` (`publish`, `saveDraft`, `deleteDraft`), `POST /api/studio/media` & `app/studio/media/actions.ts` (`archiveMedia`), `app/studio/community/actions.ts` (`reviewCommunityReport`, `moderateWallReport`), `app/studio/members/actions.ts` (`moderate`), `app/studio/games/actions.ts` (`updateGameConfig`, `updateQuestConfig`, `updateAchievementConfig`), `app/map/actions.ts` (`saveMapPlace`, `saveMapEvent`), `app/store/actions.ts` (`reviewSeller`, `reviewStoreProduct`, `savePlatformProduct`, `saveStorePromotion`), `app/studio/notifications/actions.ts` (`broadcastAnnouncement`), `dx_admin_audit_list`.

---

## 4. Danh sách lỗi & thiếu sót Backend đề xuất Codex xử lý

### P0 — Bảo mật, Middleware & Độ tin cậy hành động
1. **`middleware.ts` thiếu matcher `/notifications/:path*`:** Khi chưa cấu hình Supabase, `/notifications` vượt qua middleware và rơi vào `error.tsx` thay vì trả `503` đồng nhất như `/account` và `/community`.
2. **`app/studio/members/page.tsx` kiểm tra phiên chưa đồng nhất:** Mới gọi `dx_is_admin()` ở page SSR mà chưa kiểm tra `auth.getUser()` (`email_confirmed_at`) và `dx_session_active()` giống các trang Studio khác (`members/actions.ts` đã kiểm tra).
3. **`markReadThrough` (`app/community/actions.ts`):** Gọi `authClient()` thay vì `activeClient()`, thiếu kiểm tra `dx_session_active()`; cần bảo đảm `dx_read_through` tăng đơn điệu phía DB để tránh request đến trễ ghi lùi con trỏ đã đọc.
4. **`dx_get_member_profile` chưa kiểm tra entitlement đang hiệu lực cho `profile_frame` và `profile_theme`:** Đã kiểm tra `dx_store_entitlements.status = 'active'` cho `equipped_badge_product_id`, nhưng chưa kiểm tra tương tự cho `equipped_frame_product_id` và `equipped_theme_product_id`.

### P1 — Lỗi điều hướng Action & Tính nhất quán dữ liệu
5. **`editMessage` (`app/community/actions.ts`):** Khi nội dung chỉ chứa khoảng trắng, action redirect về `/community?status=invalid` thay vì giữ người dùng ở `/community/[id]?status=edit_failed`.
6. **`reportCommunityItem` (`app/community/actions.ts`):** Bỏ qua `return_to` khi `target_type === 'message'` hoặc `'conversation'`, đẩy người dùng khỏi phòng chat về `/community?status=reported`.
7. **`app/notifications/actions.ts`:** Redirect lỗi `read_failed` làm mất các query filter/pagination hiện tại trên `/notifications`.
8. **`app/studio/store/page.tsx`:** Khi `dx_session_active` false, hiện redirect về `/account` thay vì `/login?status=session`.
9. **`app/studio/notifications/actions.ts`:** Validation TS cho phép `campaign_key` tới `120` ký tự trong khi SQL `dx_admin_broadcast_notification` giới hạn `8..100`.
10. **`dx_search_members`:** Chưa phân biệt `pending_outgoing` và `pending_incoming`, khiến kết quả tìm kiếm không thể hiển thị nút Chấp nhận/Từ chối cho lời mời đến.

### P2 — Trường dữ liệu hiển thị còn thiếu trong RPC
11. **`dx_store_seller_products_list()`:** Thiếu `giftable`, `category_slug`, `metadata` khiến form chỉnh sửa sản phẩm ở `/store/seller` phải đặt mặc định và cảnh báo người bán chọn lại.
12. **`dx_store_coin_transfer_history()`:** Thiếu `other_display_name`, nên giao dịch với người không còn trong danh sách bạn bè chỉ có `other_user_id`.
13. **`dx_game_history()` & `dx_gomoku_history()`:** Thiếu `player_x`, `player_o` hoặc `outcome` theo người gọi để phân biệt rõ thắng/thua trong danh sách lịch sử (hiện mới có `winner`).
14. **`dx_list_conversations()`, `dx_list_friend_requests()`, `dx_list_blocked_users()`, `dx_wall_thread()`:** Thiếu `other_user_id` / `avatar_path` để hiển thị ảnh đại diện thật đồng bộ với tìm kiếm thành viên.
15. **`dx_store_catalog_list()` & `dx_store_order_detail()`:** Thiếu `seller_id` (để ẩn nút thêm giỏ với sản phẩm tự đăng) và `recipient_id` / tên người nhận quà trong chi tiết đơn.

### P3 — Tối ưu mở rộng về sau
16. **Danh sách quốc gia Map (`dx_map_countries_list`):** Tránh thu hẹp gợi ý quốc gia khi lọc theo `country_code`.
17. **Xếp hạng cá nhân & hủy phòng Game:** Cân nhắc bổ sung hạng hiện tại của người chơi ngoài top `N` và chính sách hủy/thoát phòng chờ nếu được ChatGPT/Lead phê duyệt.

---

## 5. Kịch bản kiểm thử tích hợp sau khi merge Migration 047

1. **Chuẩn bị:** Đồng bộ `origin/main` (đã gồm PR #1 + migration `047`), nhánh `frontend/62`, chạy `npm ci`, `npm run typecheck`, `npm test`, `npm run verify:release:strict`, `npm run build`.
2. **Database staging:** Chạy `MIGRATION_ORDER.md` tới `047`, chạy bộ SQL acceptance trên DB cô lập, xác minh 2 ghế Admin ngang quyền và RLS.
3. **E2E hai trình duyệt (User A, User B, Admin):**
   - **Tài khoản & Hồ sơ:** Đăng ký `@gmail.com`, xác nhận email, upload/xóa avatar & cover, kiểm tra `/members/[id]` hiển thị `profile_frame` / `profile_theme` / `badge`, thử `blockMember` và kiểm tra trang thông báo chặn tách biệt 404.
   - **Cộng đồng, Chat & OC Wall:** Kết bạn, gửi/sửa (trong 15 phút & quá 15 phút)/thu hồi/báo cáo tin nhắn, tìm `ChatHistory`, đóng/mở drawer mobile, đăng bài Wall có ảnh và kiểm tra reset media ngay sau khi đăng.
   - **Thông báo & Coin:** Kiểm tra nhận thông báo realtime, lọc ngày không hợp lệ giữ nguyên input, chuyển Coin 2 lần liên tiếp cùng số tiền/ghi chú để xác nhận không lặp `idempotency_key`.
   - **Games & Sơn Hà Đồ:** Tạo/tham gia phòng XO & Gomoku 2 người chơi, kiểm tra thắng/thua/hòa, phím mũi tên bàn cờ 15×15, ngắt mạng tạm để xác minh `connectionState`; check-in GPS thật & RSVP trên `/map/[slug]`.
   - **Store & Studio:** Mua vật phẩm bằng `StoreCheckoutForm` (thử reload + đổi `promo_code`), trang bị/gỡ ở `/store/orders`, kiểm tra Studio CMS + duyệt Wall report + Broadcast thông báo + Nhật ký Audit.
