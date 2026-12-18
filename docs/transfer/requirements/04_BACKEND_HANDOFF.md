# Backend — giao việc cho Antigravity
## Mục tiêu
Xây dựng backend thực cho nền tảng cộng đồng, trò chuyện, giải trí và thế giới nhân vật Đông Xuyên. Không làm bản mô phỏng thay cho persistence, auth, phân quyền và kiểm thử. Stack baseline: Next.js/TypeScript, Supabase Auth/PostgreSQL/Storage/Realtime, Vercel/GitHub; xác minh stack từ code mới nhất trước khi thay đổi.

## Kiến trúc đề xuất (chưa triển khai)
- Modular monolith trước, các ranh giới rõ: identity/auth, character/world, social, messaging, games/economy, media, moderation/admin, delivery. Tách domain/application/infrastructure và DTO; một nguồn dữ liệu canonical. Không tạo auth riêng mỗi module.
- DB migration có thứ tự, schema/version/seed, rollback hoặc forward-fix, fixtures không chứa thông tin thật; chạy trên DB cô lập. RLS mặc định deny, kiểm tra actor từ auth server, cấm service key ở client. Kiểm tra quyền theo đối tượng và trạng thái, không chỉ role/JWT claims cũ.
- Các lệnh ghi quan trọng transaction + idempotency + audit, concurrency có lock order thống nhất. Lịch sử, chat, tài sản gắn account_id, không chuyển theo character. Tích hợp All Consent/hash, dual approval, Live Image/pointer state và outbox nếu quy tắc V3 còn tương thích.
- Chat: conversations, conversation_members, messages, attachments, receipts và moderation; unique group hệ thống (đề xuất), membership tự động idempotent, DM/group private chỉ thành viên hợp lệ, pagination keyset, Realtime scope, unread/read markers; kiểm tra block, lock, rời nhóm và giới hạn upload. Quyền khách không bao gồm đọc private.
- Games: registry game/rules version, room/lobby/match/participants/moves/result; server-authoritative đối với nhiều người, chống replay và gian lận, reconnect/spectator theo policy. Guest solo có thể dùng local state (đề xuất), không tự ghi điểm thật.
- Economy: ledger append-only theo account, loại tiền/XP/điểm game tách biệt; số nguyên, idempotency, chống số dư âm, transaction giữ/hoàn/thanh toán điểm ảo, leaderboard dựa kết quả đã xác minh. Không nạp/rút hay chuyển đổi tiền thật.
- Media: private bucket cho dữ liệu thành viên, kiểm tra MIME thực/kích thước, quarantine, ảnh nguồn có quyền sử dụng, signed URL ngắn hạn theo chính sách, không lưu URL ký vào DB; cache và fallback theo Live Image.
- Async: outbox lease/fencing/retry/dead-letter/reconciliation; khóa app tức thì bằng RLS/RPC, không tuyên bố JWT đã thu hồi ngay khi chưa test provider.

## Hợp đồng với frontend (đề xuất, tên route không khóa cứng)
| Nhóm | Read | Commands |
|---|---|---|
| Identity | me/session, profile, permissions | register/login/logout/recover, approve/lock/unlock |
| Character | catalog, availability, assignment/history | request, consent, transfer/approve |
| Social | feed, profile, friends, notifications | post/comment/react, follow/block/report |
| Chat | conversations, messages(cursor), unread | create DM/group, join/invite, send/edit theo policy, mark read |
| World | novels, factions, map nodes/edges | admin edit theo quyền |
| Games | catalog, room, match, leaderboard, balance | create/join/start/move/settle/cancel |
| Media | authorized media metadata | stage upload, finalize, quarantine, switch pointer |
| Admin | queue, audit, reports, members | approve/reject, moderation, privileged changes |

Response contract: schema typed, stable error codes (UNAUTHENTICATED, FORBIDDEN, VALIDATION_ERROR, CONFLICT, RATE_LIMITED, NOT_FOUND, INTERNAL_ERROR đề xuất), không lộ PII/secret, cursor cho list, request ID cho log, idempotency key cho retry. Sinh client typed sau khi API thật ổn định. Nếu code có contract khác, reconcile thay vì phá tương thích.

## Nền tảng kế thừa
Đọc archive 03–07 cho invariants, schema R2, patch 01–07, 25 QA cases, chi tiết P02. Trước khi áp dụng DDL, kiểm tra V3 nhân vật và mô hình Admin. Không dùng SQL draft như migration đã kiểm chứng. Các RPC baseline `admin_lock_account`, `admin_unlock_account`, `admin_approve_transfer_batch`, `execute_super_admin_change` chỉ là hợp đồng cũ cần reconcile.

## Deliverable bắt buộc
Mã nguồn chạy được, migration SQL thực, typed contracts, RLS/RBAC matrix, tests + logs, hướng dẫn local setup và env.example không secret, changelog, manifest, lệnh build/test, trạng thái và blockers cụ thể. Không push/deploy vào dự án thật khi chưa có quyền. Repo `Nhvuu918/wolvesville-lptv` chỉ tham khảo read-only, không phải production.
