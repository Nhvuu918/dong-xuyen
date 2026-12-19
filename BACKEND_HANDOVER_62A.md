# Đông Xuyên • 东川 — Hợp đồng Backend 62A

Phiếu 62A-API gửi Technical Lead và Antigravity. Nền 61C, ứng dụng `3.0.0-alpha.61`, DB 048. Codex phụ trách server, không sửa giao diện. Không cần đổi biểu mẫu cũ. Technical Lead điều phối nút đăng xuất mọi thiết bị ở đợt Frontend sau nếu duyệt API mới.

## Thông báo và phiên

Áp dụng cho `/notifications`, `/notifications/settings` và đường dẫn con. [Middleware](middleware.ts) xác minh người dùng với Auth rồi gọi `dx_session_active()` không đối số. Chỉ email đã xác minh và kết quả boolean `true` mới đi tiếp. Server page và action giữ bước kiểm tra riêng. Giới hạn chung 8 giây áp dụng cho bước Auth/RPC tại middleware, không phải toàn bộ thời gian tải trang.

| Trạng thái | Kết quả |
| --- | --- |
| Thiếu hoặc sai cấu hình, dịch vụ không phản hồi, lỗi RPC hoặc dữ liệu không phải boolean | HTTP 503, `text/plain`, thông báo chung, không cache. Không hiển thị lỗi provider. |
| Khách, không có cookie phiên | Chuyển đến `/login` |
| Chưa xác minh email | Chuyển đến `/login?status=check` |
| Auth báo phiên hết hạn, thu hồi, khóa hoặc RPC trả false | Chuyển đến `/login?status=session` |
| Member hoặc một trong hai Admin với phiên hợp lệ | Trả trang thông báo của chính người dùng |

GET/HEAD dùng 307. Các phương thức khác dùng 303 để không gửi lại nội dung action qua màn hình đăng nhập. Bỏ query gốc khi chuyển hướng. Nếu SDK chỉ trả thiếu phiên và không xóa cookie, xử lý như khách. Hai trang đều dùng `private, no-store`. Sau 503 có thể thử lại thao tác đọc. Không tự gửi lại lệnh ghi chưa rõ kết quả.

## Đăng xuất mọi thiết bị

`POST /api/account/sign-out-all` với cookie cùng nguồn, `Origin` trùng chính xác origin của `APP_ORIGIN`, không có tham số hoặc body. [Route](app/api/account/sign-out-all/route.ts) dùng danh tính phiên đã xác minh của chính người gọi và `auth.signOut({ scope: 'global' })`. Không nhận ID đích. Không thay đổi hành vi nút đăng xuất cục bộ hiện tại.

| HTTP | Hành vi phía ứng dụng |
| --- | --- |
| 204, body rỗng | Xóa trạng thái riêng tư, hủy subscription, về `/login`. Không gọi `response.json()`. |
| 401, `unauthorized` | Phiên không đủ điều kiện hoặc đã đăng xuất. Về đăng nhập. |
| 403, `origin_not_allowed` | Dừng, kiểm tra nguồn gửi yêu cầu. |
| 503, `unavailable` | Chưa xác nhận kết quả. Kiểm tra lại phiên trước khi cho phép thử lại. |

Không hứa JWT mất hiệu lực mật mã tức thì. RLS và RPC dùng phiên trong `auth.sessions` cùng trạng thái tài khoản. Khi đổi tài khoản hoặc mất phiên, xóa dữ liệu đã nhận trước đó khỏi bộ nhớ giao diện. Realtime chỉ báo thay đổi, luôn đọc lại qua API được phân quyền.

## Đăng ký và hợp đồng đang dùng

- [Đăng ký](app/login/actions.ts) nhận `mode=signup`, `email` tối đa 254 ký tự, `password` 12–128 ký tự. Giữ dấu chấm và phần sau dấu cộng. Miền chính xác `gmail.com`, không phân biệt hoa thường. Sai miền về `status=gmail`, kiểm tra email về `status=check`. Đăng nhập cũ vẫn dùng `mode=login`. Hook `dx_before_user_created(event jsonb)` chỉ dành cho Supabase Auth, nhận `event.user.email`, trả `{}` hoặc `error.http_code=403`. Không gọi hook từ client. Cần bật hook và xác minh email ở từng dự án hosted.
- [Thông báo](app/notifications/actions.ts) giữ `dx_notification_center_search(p_category,p_unread_only,p_from,p_to,p_limit,p_before_created_at,p_before_id)` trả `items,unread_count,has_more`. Giới hạn 50, gửi đủ cặp con trỏ. `markNotificationRead` nhận `notification_id` UUID. `markAllNotificationsRead` không tham số. `saveNotificationPreferences` nhận 10 checkbox theo tên trong action, giá trị `on` là true, thiếu là false. Gửi đủ lựa chọn qua `dx_notification_preferences_set(p_preferences)`. Kết quả về settings với `saved` hoặc `save_failed`.
- [Chat](app/community/actions.ts) dùng `dx_start_direct(p_other_user)` trả UUID. Gửi qua `dx_send_message_idempotent(p_conversation_id,p_body,p_reply_to,p_client_message_id)`. Giữ UUID của cùng tin khi thử lại. Chỉ người thuộc phòng được đọc tin. `dx_notifications` chỉ cho chủ sở hữu. Không suy quyền đọc DM từ ghế Admin.
- [Ví và Store](app/store/actions.ts) giữ `recipient_id,amount,note,idempotency_key` cho tặng bạn bè 1–100 Coin, ghi chú tối đa 120. `dx_store_coin_transfer` trả UUID. Checkout dùng `idempotency_key,recipient_id,promo_code` và `dx_store_checkout` trả `order_id,status,total_coins,idempotent`. Tái dùng UUID khi thử lại đúng giao dịch. Đổi người nhận, số lượng hoặc ý định phải dùng UUID mới. Lỗi 22023 do xung đột khóa về `key_conflict`, thiếu Coin về `insufficient`. Không tự trừ tiền khi client chưa nhận kết quả.
- [XO](app/games/actions.ts) và [Caro](app/games/gomoku-actions.ts) gọi `dx_game_play_move` hoặc `dx_gomoku_play_move` với `p_room_id,p_cell,p_expected_version`. Với 40001, tải lại trạng thái phòng trước khi gửi lượt mới. Với 55000 khi ván đã xong, dừng gửi. Không tự tính phần thưởng hoặc điểm bảng xếp hạng tại client.
- `dx_platform_release_status()` trả phiên bản `3.0.0-alpha.61`, mức 48 và thêm `checks.registration_hook_grants`. Kiểm tra này chỉ xác nhận quyền SQL. Xem [hướng dẫn staging](STAGING_62A.md) để kiểm tra cấu hình provider.
