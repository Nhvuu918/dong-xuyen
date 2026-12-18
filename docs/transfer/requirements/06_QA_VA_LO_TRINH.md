# Lộ trình tích hợp và QA

## Thứ tự đề xuất
1. Khôi phục ZIP mới nhất; audit code, lockfile, migrations, env, tests và changelog; xác định scope V3 còn thiếu. Không tự quay lại Iteration 40 hay R2.
2. Song song: frontend thiết kế hệ thống + public/member shell + adapter; backend identity/authorization/character theo đặc tả thực; thống nhất contract.
3. Chat, social, media, moderation: persistence/realtime/privacy/guest boundaries; kiểm thử xuyên module.
4. Game solo trước, multiplayer server-authoritative sau; economy, leaderboard, chống gian lận; kiểm thử transaction.
5. World/map, library, personalization, admin, PWA; kiểm tra phạm vi 20 module và những phụ thuộc còn thiếu.
6. Staging cô lập, migration, regression, security, responsive, backup/restore, checklist release. Chỉ triển khai khi có quyền và đủ chứng cứ.

## QA mới đề xuất — tất cả NOT RUN
| ID | Điều kiện kiểm tra | Kết quả cần có |
|---|---|---|
| V3-Q01 | Guest truy cập public/solo | Cho phép, không cần tạo tài khoản |
| V3-Q02 | Guest gọi API private/chat/multiplayer economy | Từ chối, không rò dữ liệu |
| V3-Q03 | Thành viên hợp lệ được thêm nhóm chính hai lần | Đúng một membership |
| V3-Q04 | Hai thành viên tạo nhóm, DM | Truy cập đúng người, người ngoài bị từ chối |
| V3-Q05 | Account lock trong khi đang chat/realtime | Không tiếp tục truy cập private trái policy |
| V3-Q06 | Chuyển nhân vật nếu có | Lịch sử, DM, điểm không đổi account |
| V3-Q07 | Hai Admin thao tác thông thường | Cùng quyền; thao tác đặc biệt theo dual approval đã reconcile |
| V3-Q08 | Replay hoặc gửi move không hợp lệ | Từ chối, không payout sai |
| V3-Q09 | Hai giao dịch điểm đồng thời/retry | Không âm, không chi trùng, ledger cân đối |
| V3-Q10 | Guest solo không có mạng | Nếu game hỗ trợ local, chơi được; không tạo điểm thật |
| V3-Q11 | Mobile/desktop, font Việt/Hán, keyboard | Không tràn, đọc rõ, focus hợp lệ |
| V3-Q12 | Upload ảnh sai loại/quarantine/visibility change | Không phục vụ trái quyền |
| V3-Q13 | Build/typecheck/lint/test sạch từ ZIP | Có command, phiên bản môi trường và log |
| V3-Q14 | Restore DB staging từ backup | Đối chiếu dữ liệu và quyền, ghi thời gian/kết quả |

Kế thừa QA P01/P02 và 25 case tại archive/07; reconcile lại điều kiện nếu V3 thay đổi nhân vật. Kiểm tra toàn bộ M01–20. Không đánh đồng kiểm tra ZIP/checksum với kiểm thử hệ thống.

## Kỷ luật thực thi
Gộp các tác vụ liên quan theo giai đoạn chính, không yêu cầu người dùng gõ tiếp tục sau từng tiểu mục. Test nhanh khi cần, kiểm thử tích hợp cuối giai đoạn, giữ chất lượng. Ghi lại lệnh, môi trường, commit/hash, expected/actual, log và PASS/FAIL/BLOCKED/NOT TESTED. Đóng gói thành quả thực tại mỗi điểm dừng, không hứa chạy nền hoặc tự tiếp tục khi không có công cụ. Không xác nhận lại yêu cầu đã rõ. Nếu thiếu quyết định thực sự, cô lập phần đó và thực hiện phần độc lập.
