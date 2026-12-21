# 62Q · 3.0.0-alpha.63 · 053

Trên cơ sở dữ liệu cô lập, sau 052 áp dụng `supabase/migrations/202612170053_account_lifecycle.sql` trước ứng dụng 62Q. Giữ 052 và hai ghế hiện có. Kiểm tra mức 53, checks.account_lifecycle và checks.checkout_pricing_integrity, publication dx_inbox_versions và 34 tệp SQL. Không áp dụng lên hosted theo hướng dẫn thử nghiệm này.

Chỉ khi chưa có lần xóa nào hoàn tất, dừng ghi từ 62Q rồi dùng `supabase/rollback/202612170053_account_lifecycle.rollback.sql` cùng ứng dụng 052. Xác nhận trở lại mức 52 và vẫn bảo vệ giá. Sau khi có xóa đã commit, rollback từ chối bằng 55000 để tránh khôi phục quyền hoặc làm lộ định danh. Sửa bằng migration tiếp theo, giữ dấu xóa.

# Integration 62O + 62P · 3.0.0-alpha.63 · 052

Từ `051` chỉ áp dụng `supabase/migrations/202612170052_checkout_pricing_integrity.sql` (giữ nguyên `runtime_version: 3.0.0-alpha.63`, nâng `migration_level: 52`). Bổ sung `dx_store_checkout_quote(uuid,text)` (read-only), khóa/từ chối hoàn toàn RPC cũ `dx_store_checkout(uuid,uuid,text)` (`checkout_quote_required`, thu hồi quyền thực thi từ `public/anon/authenticated`), và triển khai `dx_store_checkout(uuid,uuid,text,jsonb,integer,integer)` xác minh `p_expected_items`, `p_expected_subtotal`, `p_expected_total` ngay trong cùng transaction đã khóa cart, products, promotion và wallets. Xác nhận `checks.checkout_pricing_integrity = true` và đủ **33 tệp SQL** trong [runner](scripts/run-sql-acceptance.mjs).

Khi quay về `051`, tạm dừng ứng dụng `052`, chạy `supabase/rollback/202612170052_checkout_pricing_integrity.rollback.sql`, triển khai lại ứng dụng `051`, chạy `notify pgrst, 'reload schema'` và xác nhận `migration_level = 51` (không còn khóa `checkout_pricing_integrity` trong `checks`). Lưu ý rollback khôi phục lại khoảng hở TOCTOU giá trước khi giao dịch khóa.

# Iteration 62E–62G · 3.0.0-alpha.63 · 051

Từ `050` chỉ áp dụng `supabase/migrations/202612170051_lint_and_security_hardening.sql` trên DB cô lập được duyệt (giữ nguyên `runtime_version: 3.0.0-alpha.63`, nâng `migration_level: 51`). Dọn sạch 5 cảnh báo PL/pgSQL (`public`, `dx_private`), khóa oracle trạng thái bán sản phẩm trong `dx_store_seller_product_save` (`42501`), thêm index `dx_notifications_user_feed_idx` (bỏ `dx_notifications_user_created_idx`) và `dx_friendships_user_high_status_idx`. Xác nhận `checks.lint_security_hardening = true` và đủ **32 tệp SQL** trong [runner](scripts/run-sql-acceptance.mjs).

Khi quay về `050`, chạy `supabase/rollback/202612170051_lint_and_security_hardening.rollback.sql`, chạy `notify pgrst, 'reload schema'` và xác nhận `migration_level = 50` (không còn khóa `lint_security_hardening` trong `checks`). Rollback khôi phục lỗi oracle trạng thái bán sản phẩm cũ ở `/store/seller`; cần tạm ngưng chỉnh sửa seller khi kiểm thử rollback và áp dụng lại `051` trước khi mở lại.

# Iteration 62C–62D · 3.0.0-alpha.63 · 050

Từ `049` chỉ áp dụng `supabase/migrations/202612170050_data_contracts.sql` trên DB cô lập được duyệt. Mở rộng hợp đồng Store, chat, chiều kết bạn (`pending_incoming`/`pending_outgoing`), `avatar_path`, `outcome`, và `dx_map_countries_list`. Xác nhận `version = 3.0.0-alpha.63`, `migration_level = 50`, `checks.data_contract_access = true` và 31 tệp SQL.

Khi quay về `049`, tạm dừng bản ứng dụng `alpha.63`, chạy `supabase/rollback/202612170050_data_contracts.rollback.sql`, quay lại `alpha.62`, chạy `notify pgrst, 'reload schema'` và kiểm tra `migration_level = 49`.

# Backend 62B · 3.0.0-alpha.62 · 049

Từ 62A đã có 048 chỉ áp dụng `202612170049_profile_cosmetic_access.sql` trên DB cô lập được duyệt. Giữ nguyên hook 048. Xác nhận mức 49, `checks.profile_cosmetic_access` và 30 tệp SQL. Không đổi hợp đồng trả về. Khung hoặc chủ đề không hợp lệ trả null cho cả title và metadata.

Nếu phải quay về 048, tạm ngừng truy cập hồ sơ thành viên trước khi dùng `supabase/rollback/202612170049_profile_cosmetic_access.rollback.sql` và ứng dụng alpha.61. Rollback khôi phục cả lỗi hiển thị cũ. Áp dụng lại bản sửa trước khi mở lại quyền xem.

# Đông Xuyên • 东川 — Backend 62A · 3.0.0-alpha.61 · 048

DB cô lập mới chạy lần lượt 001–048. Từ 61C đã có 047, chỉ áp dụng [048](supabase/migrations/202612170048_registration_hook.sql) sau khi kiểm tra lịch sử 041/046/047, bản sao dự phòng và kế hoạch nâng cấp. Dừng nếu khác lịch sử. Không cấp quyền chuyển sang vai trò quản trị Auth cho người chạy SQL.

1. Tạm đóng đăng ký mới khi nâng cấp. 048 cài hàm kiểm tra email chạy theo quyền người gọi, cấp quyền thực thi cho `supabase_auth_admin` và cập nhật hợp đồng phát hành. Không chuyển đổi tài khoản cũ.
2. Chạy 29 tệp trong [runner](scripts/run-sql-acceptance.mjs), kiểm tra version, migration_level và từng mục readiness. Xác minh cấu hình Auth riêng theo [quy trình staging](STAGING_62A.md). `supabase/config.toml` chỉ bật hook cho môi trường CLI cục bộ.
3. Khi quay lui, đóng đăng ký và **tắt Before User Created trong Auth trước**. Hoàn tác riêng [048](supabase/rollback/202612170048_registration_hook.rollback.sql), khôi phục ứng dụng 61C cùng cấu hình Auth tương ứng, xác nhận `3.0.0-alpha.60` / 047 rồi chạy lại kiểm tra nền. Giữ quyền USAGE dùng chung trên schema public. Nếu thiếu hook, giữ đăng ký đóng cho đến khi có biện pháp thay thế đã duyệt. Không tự hạ xuống 046 hoặc thu hồi dữ liệu tài khoản.

# Đông Xuyên • 东川 — Backend 61 · 3.0.0-alpha.60 · 047

DB mới chạy 001–047 theo thứ tự. Từ 60.1 đã áp dụng 046, đối chiếu migration và bản sao lưu trước khi chạy riêng 202612170047_store_admin_sellers_list.sql. Không sửa lịch sử 011. Ứng dụng và DB phải cùng phiên bản alpha.60, mức 47.

Kiểm tra dx_platform_release_status(), store_admin_seller_access và 27 tệp SQL trên DB thử cô lập. Kiểm tra này có dùng tài khoản giả trong giao dịch. Rollback 047 khôi phục 046 và lỗi truy vấn 42702, nên chỉ dùng khi cần quay lại bản ứng dụng tương ứng. Không chạy cả hai biến thể 041.

# Iteration 60 · 3.0.0-alpha.59

DB mới áp dụng 001–046 theo thứ tự. DB của 59 chỉ cần 046 sau khi đối chiếu lịch sử và bản sao lưu. Nếu 041 không khớp 202612170041_wall_notifications_and_hardening.sql, dừng nâng cấp và đối chiếu schema. Không chạy thêm 041 của FE.

Sau 046 kiểm tra public.dx_platform_release_status(), xác nhận version, migration_level, từng check và 27 SQL. Không bỏ qua admin_slots ở staging. Rollback 046 khôi phục chính xác định nghĩa 045, kể cả lỗi kiểm tra chữ ký sáu tham số. Không chuyển lưu lượng về 045 khi readiness lỗi. Ưu tiên áp dụng lại 046 hoặc khôi phục bản sao đã xác minh.

# Iteration 59 · 3.0.0-alpha.58

Fresh V3 databases apply 001–045 in order. From release 58 apply only `supabase/migrations/202612170045_friend_notifications_and_session_hardening.sql` before switching apps. Check `friend_notification_hardening` in `dx_platform_release_status` and run the staging SQL acceptance suite (`27` files).

`supabase/rollback/202612170045_friend_notifications_and_session_hardening.rollback.sql` restores Iteration 58 `dx_send_friend_request` and `dx_respond_friend_request` while preserving existing friendships and notification rows.

## Earlier releases

# Iteration 58 · 3.0.0-alpha.57

Fresh V3 databases apply 001–044 in order. From release 57 apply only `supabase/migrations/202612170044_social_graph_controls.sql` before switching apps. Check `social_graph_controls` in `dx_platform_release_status` and run the staging SQL acceptance suite (`26` files).

`supabase/rollback/202612170044_social_graph_controls.rollback.sql` removes the three new social-graph RPCs while preserving existing friendships and block rows.

# Iteration 57 · 3.0.0-alpha.56

Fresh V3 databases apply 001–043 in order. From release 56 apply only `supabase/migrations/202612170043_wall_moderation_and_reports.sql` before switching apps. Check `wall_moderation` in `dx_platform_release_status` and run the staging SQL acceptance suite (`25` files).

`supabase/rollback/202612170043_wall_moderation_and_reports.rollback.sql` refuses rollback if any wall reports exist. Preserve existing moderation records and use a forward fix in that situation.

# Iteration 56 · 3.0.0-alpha.55

Fresh V3 databases apply 001–042 in order. From release 55 apply only `supabase/migrations/202612170042_wall_media_and_deep_links.sql` before switching apps. Check `wall_media_and_deep_links` in `dx_platform_release_status` and run the staging SQL acceptance suite (`24` files).

`supabase/rollback/202612170042_wall_media_and_deep_links.rollback.sql` refuses rollback if any wall posts carry `media_path` or empty captions. Preserve existing data and use a forward fix in that situation.

# Iteration 55 · 3.0.0-alpha.54

Fresh V3 databases apply 001–041 in order. From release 54 apply only `supabase/migrations/202612170041_wall_notifications_and_hardening.sql` before switching apps. Check `wall_notifications` in `dx_platform_release_status` and run the staging SQL acceptance suite (`23` files).

`supabase/rollback/202612170041_wall_notifications_and_hardening.rollback.sql` restores Iteration 54 RPCs and drops the `wall_activity` preference column while preserving existing notification history.

# Iteration 54 · 3.0.0-alpha.53

Fresh V3 databases apply 001–040 in order. From release 53 apply only supabase/migrations/202612170040_profile_wall.sql before switching apps. Check profile_wall in dx_platform_release_status and run the staging suite.

The script supabase/rollback/202612170040_profile_wall.rollback.sql refuses rollback if posts exist, including hidden posts. Preserve existing data and use a forward fix in that situation.

# Iteration 53 · 3.0.0-alpha.52

Apply 001 through 039 in order on fresh V3 databases. From 52 apply only supabase/migrations/202612170039_group_transfer.sql before deploying the app. Verify group_transfer in dx_platform_release_status and run the staging acceptance suite.

For rollback switch back to the previous app and run supabase/rollback/202612170039_group_transfer.rollback.sql. This removes the transfer RPC and restores the old role function. Completed transfers are retained.

## Earlier migration notes

# Iteration 52 · 3.0.0-alpha.51

Fresh V3 databases apply 001 through 038 in order. From Iteration 51 apply only `supabase/migrations/202612170038_member_moderation.sql` before switching the app. Keep the two existing Admin seats. Confirm the release status, then test with disposable accounts on staging.

Rollback via `supabase/rollback/202612170038_member_moderation.rollback.sql` is permitted only before any member control records exist. Once decisions exist, use a forward fix to preserve restrictions. Never clear the controls table to bypass the guard.

## Prior instructions for 037 and seat assignment

# Migration order — Iteration 51

Apply all ordered migrations `202612170001` through `202612170037` on a fresh V3 database. Migration `202612170037_admin_audit_and_bootstrap.sql` creates the audit ledger, installs 11 metadata-only capture triggers, protects the ledger against UPDATE/DELETE/TRUNCATE, adds the authenticated Admin reader, and advances release identity to `3.0.0-alpha.50` / level 37.

After both intended Admin accounts register and confirm email, run `supabase/bootstrap/assign_two_admins.sql` as the database operator after replacing the two email placeholders. This bootstrap is not a migration and must not be exposed as an application RPC.

Rollback: `supabase/rollback/202612170037_admin_audit_and_bootstrap.rollback.sql`. Export audit history before rollback if retention is required. The rollback does not change Admin seat assignments.
