# Bàn giao 62Q · Studio và Trà Quán

Codex phụ trách `engineering/62q-admin-community-polish` từ `965e4d50c3b951d2aeab26f31328c4c648a22535`. Anti giữ RC và staging. Chủ dự án đã xác nhận hai ghế chính thức trên staging. Các ghi chú cũ về chuyển ghế đã hết hiệu lực. Không gán lại ghế, dọn tài khoản trên hosted hoặc triển khai theo tài liệu này.

## Phạm vi và thao tác

- Từ hàng đã hiển thị, trước đây mở Quản lý, chọn lệnh, nhập lý do, đánh dấu xác nhận, mở Áp dụng, xác nhận. Nay chọn Khóa hoặc Mở khóa, nhập lý do, xác nhận bằng nút ghi rõ hành động. Chromium với máy chủ dữ liệu mẫu ghi nhận 6 → 3 bước cho từng luồng, 1 → 0 chuyển hướng và 1 → 0 lần báo làm mới trang. Đóng báo cáo trò chuyện từ trạng thái mở chỉ cần chọn Đã xử lý thay cho chọn trạng thái rồi lưu. Ẩn nội dung vẫn có bước xác nhận. Đo từ khi đã thấy hàng, tính mỗi lần điền một trường là một bước.
- `/studio` tải số liệu và 25 thành viên đầu, không tải CMS. `/studio/members` giữ bộ lọc và liên kết cũ. `app/studio/members/desk.tsx` cập nhật dòng theo dữ liệu trả về, xử lý xung đột phiên bản 40001 bằng đọc lại. `/studio/community` dùng lại hộp thoại. Bộ lọc và khóa gắn báo cáo vẫn do RPC kiểm tra. `/studio?view=content` giữ luồng nháp và xuất bản. `app/studio/navigation.tsx` thay các thanh điều hướng lặp. Gộp form tạo và sửa cho mỗi loại địa điểm, sự kiện, cùng thao tác duyệt hồ sơ bán hàng và sản phẩm. Thu gọn từng cấu hình trò chơi, nhiệm vụ và thành tựu.
- Kiểm tra bố cục tổng quan và chat ở 320, 390 và 1440 px, 6 bảng màu × 2 chế độ. 72 tổ hợp không tràn chiều ngang của tài liệu. Ảnh trước/sau dùng Chromium và dữ liệu giả lập. Chưa kiểm tra trên thiết bị thật hoặc CDN hosted.

## Hợp đồng xóa vĩnh viễn

`app/studio/members/actions.ts` kiểm tra người dùng, phiên, quyền, mã thành viên và lý do. Cả hai Admin có cùng quyền. `dx_admin_begin_deletion` yêu cầu chuỗi XÓA kèm 8 ký tự cuối UUID, phiên gốc, phiên bản và UUID yêu cầu. `dx_admin_delete_member` chỉ hoàn tất khi có phiên mới cùng Admin sau thử thách, JWT có AMR password và phiên gốc vẫn hợp lệ trong cửa sổ 3 phút. Không đưa mật khẩu vào RPC, nhật ký hoặc bộ nhớ trình duyệt của ứng dụng. Phiên xác minh tạm được đăng xuất cục bộ. Khóa bảng ghế, hàng yêu cầu, phiên bản tài khoản và khóa giao dịch theo UUID chặn đổi đích, tự xóa, xóa Admin khác và ghi trùng. Thử lại cùng mã trả kết quả cũ. Mỗi lần xóa có một sự kiện member.delete. Không thể dùng mở khóa để khôi phục.

| Phạm vi | Kết quả và lý do |
| --- | --- |
| Auth và phiên | Xóa phiên, định danh đăng nhập, token làm mới, OTP và MFA khi có bảng tương ứng. Xóa email, điện thoại, mật khẩu, metadata và mã xác minh. Cấm đăng nhập, thu hồi phiên và đánh dấu đã xóa. Giữ UUID bị vô hiệu hóa vì khóa ngoại của chứng từ và lịch sử. |
| Hồ sơ và cộng đồng | Xóa hồ sơ, liên kết ảnh, quan hệ, lời mời, chặn, presence, tùy chọn, đăng ký sự kiện, tương tác và thông báo liên quan. Tìm kiếm, danh bạ, bảng xếp hạng và luồng tường không còn hồ sơ để hiển thị. Xóa nội dung và đường dẫn ảnh bài viết, bình luận do người đó tạo. Giữ lời của người khác. |
| DM, nhóm và trả lời | Đóng DM, rút thành viên, chuyển quyền nhóm theo trạng thái hoạt động, vai trò và thâm niên hoặc lưu trữ nhóm trống. Giữ khóa tin để bảo toàn con trỏ, xóa thân tin của tác giả, bỏ liên kết trả lời tới tin đã xóa. Các tin khác không bị xóa. Không có bảng mention riêng. Không tự biên tập chuỗi tên hay @ trong văn bản của người khác. |
| Trò chơi và Thương Phố | Dừng ván đang chơi, ẩn UUID trong kết quả phòng và nước đi. Xóa giỏ, ẩn danh và đình chỉ gian hàng, lưu trữ sản phẩm, xóa ghi chú chuyển Coin do người này viết. Giữ kết quả, check-in, đơn, quà, quyền sở hữu, ví và sổ Coin theo mã để đối soát, không hoàn lại hoặc chuyển số dư. Lịch sử người còn lại ẩn danh đối tác đã xóa. |
| Media | Đọc tối đa 100 đường dẫn mỗi đợt từ dx_admin_pending_media. Storage API chỉ dọn tiền tố UUID đã xóa trong dx-member-media với RLS. Nếu lỗi, còn nhiều tệp hoặc upload đến muộn, dùng Dọn tệp còn lại ở Tổng quan. Xóa DB thành công không chứng minh bộ nhớ đệm CDN đã hết hạn. |
| Bằng chứng | Giữ UUID nội bộ, lý do riêng, dấu thời gian, trạng thái xóa, mã yêu cầu, audit, báo cáo và chứng từ để bảo toàn FK, chống lặp và đối soát. Bỏ mô tả báo cáo do người đã xóa gửi. Dữ liệu giữ lại là dữ liệu giả danh, không phải cam kết xóa mọi dấu vết khỏi bản sao lưu, thiết bị hay hệ thống ngoài ứng dụng. |

## Đồng bộ và kiểm thử

`dx_chat_inbox` chỉ phục hồi thông tin khóa cho DM đã có và không bị chặn, cùng danh sách mã bị khóa trong nhóm liên quan. Phòng chung không có danh sách trạng thái khóa. Không trả lý do. Kiểm tra khi ghi chặn DM tới tài khoản bị khóa hoặc đã xóa. `dx_inbox_versions` chỉ chứa mã người xem và UUID đổi mới, RLS giới hạn từng phiên. Client dùng sự kiện để đọc lại qua API no-store, làm mới lịch sử khi phiên bản thay đổi và bỏ phòng mất quyền. Tin nhắn không gọi router.refresh. Khi mất mạng, nội dung đã tải có thể còn trên màn hình tới lần đối chiếu tiếp theo. Dữ liệu đã tải bên ngoài chat được cập nhật khi đọc lại.

- Xem `supabase/tests/account_lifecycle.sql`, `tests/integration/lifecycle.mjs` và `tests/integration/isolated-auth.mjs`. Dùng tài khoản tổng hợp trên cơ sở dữ liệu dùng một lần. Hai job bắt buộc là application-acceptance và database-migrations. Kết quả theo SHA được ghi trên Draft PR. Không suy diễn hosted PASS từ CI.
- Chỉ xem xét staging sau phê duyệt riêng. Cần xác minh quyền sửa Auth của chủ hàm, chính sách đăng nhập nhiều phiên, AMR password, RLS và publication Realtime, xử lý tệp thật và thời hạn CDN. Không chạy thao tác xóa thật để nghiệm thu. Kiểm tra giới hạn chi phí khi phát tín hiệu tới thành viên phòng chung. Không dùng bằng chứng rollback cũ cho 053.
- [Thứ tự migration](MIGRATION_ORDER.md) giữ 052. Sau lần xóa đã commit, rollback 053 từ chối với 55000. Chỉ sửa tiến về trước và giữ các dấu xóa khi xử lý sự cố.

## Lịch sử 62OP

# Bàn giao Tích hợp 62O + 62P · Migration 052 (`integration/62op-commerce-chat`)

- Hợp nhất nguyên lịch sử [PR #18](https://github.com/Nhvuu918/dong-xuyen/pull/18) (`395f663`, 62O Thương Phố) và [PR #19](https://github.com/Nhvuu918/dong-xuyen/pull/19) (`973fc6d`, 62P Trà Quán 2.0) lên nền `main` (`6090ad221852d8cb3d55df33fba1b65e90b154d5`).
- Bổ sung **migration `052`** (`202612170052_checkout_pricing_integrity.sql` + rollback + SQL test `checkout_pricing_integrity.sql`) khóa nguyên tử `items`, `subtotal` và `total` trong `dx_store_checkout`, bổ sung `dx_store_checkout_quote`, thu hồi/khóa RPC cũ 3 tham số. Giữ nguyên `runtime_version: 3.0.0-alpha.63`, `hosted_staging_status: PENDING` cho SHA mới, `production_ready: false`.
- **Chuyển ghế Admin (chờ chủ dự án):** Giữ nguyên 2 ghế test trong `dx_private.admin_slots`; không tự đổi ghế hoặc xóa tài khoản đang giữ ghế khi chưa có Gmail đã xác minh và phê duyệt.
- **Dọn tài khoản synthetic `dx.op62*` (chờ xử lý không phá FK):** Không xóa lịch sử hội thoại để gỡ FK; đề xuất ban tài khoản (`banned_until`) + thu hồi phiên qua Auth Admin API / `dx_private.member_controls` nếu chủ dự án duyệt.
- Các quyết định **PROPOSAL/DEFERRED** của cả 62O và 62P được bảo toàn nguyên vẹn bên dưới (28 mẫu catalog mới, sticker trong chat, typing, tệp/thoại, ghim, cảm xúc, Tư Viện, Bang hội, Presence, Thiên Hạ).

# Bàn giao 62O · Thương Phố

Codex giữ nhánh `engineering/62o-commerce-community-experience` từ `6090ad221852d8cb3d55df33fba1b65e90b154d5` (#17). Anti giữ quyền tích hợp. Xem hai job trên PR theo SHA đầu nhánh và SHA nền. Các ghi chú trước 62O ở cuối tài liệu là lịch sử. Không dùng kết quả nghiệm thu 62 cũ để xác nhận hosted 62O.

## Những gì có thể dùng

| Phần | Mức | Cách xác minh |
| --- | --- | --- |
| Hồ sơ | COMPLETED trong mã | Khung Hoa Lê dùng ảnh đại diện, chủ đề Thanh Ngọc giữ ảnh bìa, huy hiệu Bình Minh đi cùng tên. Kiểm tra trên kho, tài khoản và hồ sơ thành viên sau tải lại. RPC xác nhận quyền sở hữu. |
| Sticker và kỷ vật | PARTIAL | Bộ Hoa Lê có ba WebP nền trong suốt. Tải từ kho với quyền sở hữu. Tranh xem thử là tài nguyên công khai, không có DRM. Kỷ vật chỉ có mẫu chờ duyệt. Chat thiếu loại tin nhắn xác thực quyền dùng sticker, chưa bật trình chọn hoặc diễn giải văn bản thành ảnh. |
| Thanh toán | COMPLETED trong phạm vi RPC 051 | Xác nhận người nhận và tổng trước giảm. Giữ khóa theo tài khoản, bản chụp giỏ, mã và người nhận, khóa nhấn lặp. Đối chiếu mã đơn, người nhận, từng dòng, số giảm và tổng trả. Sau mất phản hồi, đối chiếu lịch sử và sổ ví trước khi tạo giao dịch khác. |
| Tặng bạn | PARTIAL | RPC kiểm tra kết bạn, chặn và sở hữu. Người mua đã sở hữu không thêm lại được theo quy tắc sẵn có. Biên nhận mở từ thông báo. Kho hiển thị ngày nhận. Lịch sử hiện 40 đơn, đánh dấu quà nhận khi có trong 50 thông báo kinh tế mới nhất. Không tự suy ra người tặng. Chưa có lời nhắn. |
| Gian hàng và Studio | PARTIAL | Thử màu, kiểm tra trường, gửi duyệt lại, giới hạn mã khuyến mãi và thời hạn UTC+7. Chỉ quản trị duyệt qua RPC cũ. Danh sách duyệt thiếu metadata và biểu mẫu nền tảng không lưu tranh. Bộ ảnh mới cần duyệt riêng. Không cung cấp đường dẫn ảnh tùy ý. Nhật ký theo tính năng hiện có. |

## Danh mục và giới hạn

- Chạy `node --experimental-strip-types scripts/catalog-proposal.mjs` để so với `catalog/62o.json`. Thêm `--sql` chỉ in SQL tham khảo với 28 INSERT ở trạng thái archived, bỏ qua slug trùng và kết thúc rollback. Không kết nối DB. Bốn slug đã seed chỉ làm tham chiếu. Chủ dự án duyệt từng mẫu, giá và quyền tặng trước khi có quy trình nhập riêng. Không dùng ảnh trong phòng trưng bày làm bằng chứng đã mở bán.
- 051 kiểm tra giá hiện tại rồi khóa sản phẩm, giỏ và ví trong checkout. Vẫn có khoảng thời gian giữa đọc giỏ và RPC. Đề xuất riêng sau phê duyệt là truyền phiên bản giỏ và giá dự kiến để đối chiếu trong cùng giao dịch, trả ID từng dòng trong biên nhận, và cho phép dọn dòng đã lưu trữ bị RPC đọc giỏ lọc mất. Không sửa schema trong 62O.
- Kiểm thử source và strict trên máy. Trình duyệt production cục bộ khi thiếu cấu hình kiểm tra lỗi và phòng trưng bày. Ảnh đăng nhập và các tình huống mất phản hồi dùng API mô phỏng. CI dùng Supabase tạm riêng cho xác thực, RPC, tranh chấp, sổ ví, thông báo và quyền sở hữu. Chưa kiểm chứng dịch vụ hosted, thiết bị thật, dữ liệu catalog thật hoặc mạng di động.
- Khi được duyệt staging, Anti đối chiếu mã bản dựng, tài khoản người mua, bạn bè, người bị chặn, người bán và quản trị. Kiểm tra danh mục ẩn, hết hàng, đổi giá, khuyến mãi, thử lại cùng khóa ở hai phiên, một khoản trừ cho mỗi đơn, người nhận và lịch sử. Xác nhận ảnh trên hồ sơ sau tải lại, các trạng thái từ chối, nhật ký và độ trễ trên điện thoại. Chỉ dùng tài khoản và dữ liệu thử đã duyệt. Giữ các quyết định kinh tế và xuất bản riêng.

## Đề xuất chờ duyệt · DEFERRED

1. **Tư Viện** dùng danh sách vị trí đặt đồ, tham chiếu vật phẩm còn quyền sở hữu và quy tắc xem riêng tư. Cần duyệt lưu bố cục và RLS.
2. **Giao diện trò chơi** dùng bảng màu và họa tiết cục bộ. Không thay luật chơi. Kiểm tra độ tương phản quân cờ và quyền sử dụng trước khi đồng bộ lựa chọn.
3. **Linh thú** dùng hoạt ảnh nhẹ tùy chọn, có ảnh tĩnh cho người giảm chuyển động. Cần quyết định vị trí trang bị, không có lợi thế thi đấu.
4. **Bang hội** cần mô hình thành viên, vai trò, lời mời, báo cáo, chặn và rời nhóm. Tách riêng quyết định về tài sản chung.
5. **Bộ sưu tập nâng cao** tính tiến độ từ danh mục đã công bố và quyền sở hữu đang hiệu lực. Duyệt mã bộ ổn định trước khi lưu tiến độ. Không gắn thưởng tự động.
6. **Community presence** chỉ công bố tổng hợp theo vùng, gộp nhiều tab, có thời hạn, quyền từ chối và ẩn nhóm nhỏ. Duyệt chi phí trước khi phát sinh truy vấn định kỳ.
7. **Thiên Hạ** dùng quốc gia tự khai tự nguyện và có thể xóa. Chỉ công bố nhóm đủ lớn theo kỳ. Không suy ra vị trí từ IP, GPS hay phiên truy cập.

# Bàn giao 62P · Trà Quán 2.0

**Ứng viên độc lập** · Nền #17 trên `main` tại `6090ad221852d8cb3d55df33fba1b65e90b154d5`. Codex chỉ quản lý `engineering/62p-seamless-chat` và Draft PR. Anti phụ trách staging, hosted acceptance và tích hợp. Bằng chứng rollback trước đây trong manifest thuộc release cũ. Trạng thái của các iteration cũ bên dưới chỉ dùng để tra cứu.

## Luồng dữ liệu và giới hạn

1. Máy chủ dựng trang đầu. `components/use-conversations.ts` giữ cửa sổ tối đa 80 tin và một truy vấn đang chạy, gộp yêu cầu đến sau. Chuyển phòng hủy yêu cầu cũ và kiểm tra phiên bản trước khi nhận phản hồi. Khi đổi tài khoản hoặc mất phiên, dừng kênh và gỡ nội dung.
2. Một kênh Supabase mỗi tab có hai bộ lọc Postgres Changes, gồm tin trong các phòng được phép và thông báo của chính người dùng. Phạm vi tối đa 100 UUID, ưu tiên phòng đang mở. Phần còn lại dựa vào thông báo hoặc đối chiếu. Sự kiện chỉ cung cấp khóa. `GET /api/community/sync` kiểm tra viewer, phiên và quyền qua danh sách hội thoại. Đọc tối đa 16 ID dưới RLS hoặc tải lại cửa sổ giới hạn. Loại DM không còn đối tác hợp lệ trước khi gửi preview. Phản hồi private, no-store. Không dùng khóa dịch vụ.
3. Lúc kết nối, focus, hiện tab hoặc khôi phục trang, đối chiếu cả phòng. Khi tab hiện và có mạng, đối chiếu mỗi 45 giây hoặc 15 giây lúc kênh lỗi. RLS lọc hàng đã thu hồi nên thiết bị khác có thể còn thấy tin cũ đến lần đối chiếu kế tiếp. Quyền, thành viên và con trỏ DM cũng có độ trễ này. Không suy diễn đã đọc từ hoạt động hoặc giả lập từng người trong nhóm. Nếu cần thu hồi tức thời, đề xuất sự kiện riêng chỉ mang ID và phiên bản, kiểm tra thành viên tại thời điểm phát.
4. `sendMessage` dùng `dx_send_message_idempotent`, xác thực ID, người gửi, phòng, nội dung và trích dẫn bằng truy vấn theo mã gửi. Khi mất phản hồi, đọc biên nhận trước khi gửi lại với cùng khóa. Nội dung đã sửa hoặc đổi trích dẫn sau lỗi được tính là tin mới. Chưa có hàng đợi tự gửi ngoại tuyến. Nháp nằm trên thiết bị theo tài khoản, phòng và tab, tối đa 5 bản trong 7 ngày. Nếu trình duyệt chặn lưu trữ, cần giữ tab mở. Sửa và thu hồi chỉ chốt sau RPC hiện có. Máy chủ quyết định quyền và hạn 15 phút.
5. Lịch sử đọc 30 tin mỗi trang qua RPC có con trỏ. Nhảy đến tin trong cửa sổ hiện tại hoặc mở ngữ cảnh trang cũ. Thay đổi tin ngoài cửa sổ cần truy vấn lại trang lịch sử. Chỉ trang trung tâm thông báo sử dụng refresh theo cơ chế cũ. Các hành động quản trị phòng vẫn theo redirect hiện có.

## Kiểm chứng và việc Anti cần thực hiện

- Đọc SHA và run trong Draft PR, yêu cầu `application-acceptance` và `database-migrations` thành công cho cặp SHA tích hợp. `tests/chat-state.test.mjs` thử thứ tự, chống trùng, thu hồi, con trỏ, IME và nháp. `tests/integration/isolated-auth.mjs` thử hai tài khoản trên Supabase dùng một lần, từ chối sai người xem, sửa và thu hồi với cùng DOM. Không gán số đo Chromium dùng dịch vụ mô phỏng cho hosted.
- Sau khi được duyệt, Anti nghiệm thu trên SHA đóng băng với hai tài khoản và hai thiết bị. Kiểm tra IME Việt–Hoa, bàn phím iOS/Android, vùng an toàn, thu hồi khi bị RLS lọc, đọc khi focus, mute, chặn hai chiều, mất vai trò, phiên bị thu hồi, tab ngủ, mạng yếu và backlog. So sánh độ trễ, số request và tải kênh trên dữ liệu đại diện. Không phát hành từ bằng chứng lab.
- Nếu cần quay lui trước tích hợp, bỏ ứng viên. Nếu đã tích hợp, hoàn tác riêng thay đổi ứng dụng qua PR theo quy trình của Anti. Không có schema hay dữ liệu mới cần khôi phục. Nháp v1 vẫn tương thích.

## Đề xuất riêng · DEFERRED

- **Typing** · Chưa có kênh riêng kiểm tra thành viên và chặn hai chiều khi quyền thay đổi. Chỉ cân nhắc sau khi có kiểm soát kênh. Gửi trạng thái bắt đầu và dừng, không gửi nội dung, giới hạn tần suất, TTL ngắn, xóa khi đổi phòng hoặc mất quyền.
- **Sticker** · Đã xem 4 bộ với 12 hình của #18 và danh sách sở hữu `dx_store_my_items`. Sau khi tích hợp cửa hàng, đề xuất loại tin sticker gồm mã sản phẩm và mã hình. RPC kiểm tra thành viên, chặn, sở hữu và biến thể hợp lệ trong cùng giao dịch với mã gửi. Chỉ render tài sản trong danh mục cho phép, có văn bản thay thế và trạng thái thu hồi. Không cấp vật phẩm hay trừ Coin khi gửi.
- **Ảnh, tệp và tin thoại** · Cần bucket riêng, RLS theo thành viên và phiên, giới hạn MIME, dung lượng và thời lượng, kiểm tra nội dung và metadata, hạn ngạch, quét tệp, URL ký ngắn hạn, quy trình xóa theo thu hồi. Duyệt chi phí và quyền micro trước khi triển khai. Không mở upload hay cuộc gọi.
- **Cảm xúc và ghim** · Cần RPC và khóa duy nhất theo người, tin và loại cảm xúc. Chỉ vai trò hợp lệ được ghim tin trong nhóm. Ghim hội thoại là tùy chọn riêng từng tài khoản. Xóa tham chiếu khi mất quyền.
- **Thẻ bản đồ, hồ sơ, vật phẩm** · Đề xuất lưu loại và ID tham chiếu, kiểm tra lại quyền và trạng thái xuất bản mỗi lần hiển thị. Dùng fallback khi mục ẩn hoặc bị xóa. Không sao chép dữ liệu riêng vào preview.

---

# Bàn giao Tích hợp Hậu Release 62L–62N (`integration/62-post-release`)

- **Nền đã nghiệm thu (Release 62):** `main` tại `3ee1422f9edb9c38ab1fe60883a4cec449cb84d9` ([PR #11](https://github.com/Nhvuu918/dong-xuyen/pull/11), gồm [PR #13](https://github.com/Nhvuu918/dong-xuyen/pull/13) Coin P1 retry fix), CI [50635081929](https://github.com/Nhvuu918/dong-xuyen/actions/runs/50635081929) `SUCCESS`, hosted staging acceptance [50632691811](https://github.com/Nhvuu918/dong-xuyen/actions/runs/50632691811) `PASS`, secrets `9/9`, SMTP `PASS`.
- **Ứng viên hậu release:** `integration/62-post-release` hợp nhất `#14` (`9d30d80`) → `#15` (`55e2de4`) → `#16` (`5e491e3`), bảo toàn `app/store/actions.ts`, `app/store/wallet/page.tsx`, `components/coin-transfer-form.tsx`, `tests/coin-retry.test.mjs`, `tests/frontend-62.test.mjs` từ `#13`. Xung đột chỉ nằm ở `RELEASE_MANIFEST.json` và `SHA256SUMS.txt`.
- **Trạng thái hiện tại:** `hosted_staging_status = PENDING` trên SHA mới, `production_ready = false`, giữ nguyên `3.0.0-alpha.63` và migration `051`. `dong-xuyen-staging` trên Vercel (`prj_wkO4li9qOcwxQ39jkb6UmOOs25be`) không kết nối Git repo nên merge `main` không tự kích hoạt Production deploy.
- **Tài liệu bên dưới** (62N, 62M, 62K...) được giữ lại làm lịch sử kỹ thuật và tham chiếu privacy/deferred (`Presence` và `Thiên Hạ` tiếp tục `DEFERRED`).

# Bàn giao 62N · Sơn Hà Đồ

1. Codex giữ Draft 62N trên nhánh của #15. RC #11 đã merge tại `3ee1422`. Anti vẫn phụ trách Release 62. Chờ tích hợp #14 và #15 theo thứ tự. Trước khi đổi đích PR, fetch lại, đối chiếu các thay đổi nếu squash, kiểm tra xung đột với #13, đồng bộ manifest và chạy lại hai job bắt buộc cho cặp SHA mới. Không đưa 62N vào RC #11. Hướng dẫn vận hành từ 62K bên dưới chỉ áp dụng cho release cũ.
2. Kiểm tra `application-acceptance` và `database-migrations`. `scripts/browser-local.mjs` thử điều hướng khách, bàn phím, giảm chuyển động và bản đồ địa lý. `tests/integration/isolated-auth.mjs` dùng Supabase một lần để xác minh hai vai trò, địa điểm đã xuất bản, sự kiện và lối vào check-in. Không phát thưởng, gửi tin nhắn hay lấy vị trí qua Sơn Hà Đồ. Khi được duyệt môi trường hậu release, kiểm tra thêm trên thiết bị thật và đo hiệu năng thực địa.
3. **Presence · DEFERRED.** `dx_touch_presence` và `dx_user_presence` chỉ ghi lần hiện diện gần nhất theo tài khoản. RLS giới hạn người được xem. `community-sync` nhận thay đổi tin nhắn và thông báo. Không có tổng hợp thành viên hoạt động theo vùng. Cần hợp đồng phía máy chủ về vùng công khai, thời hạn hoạt động, gộp nhiều tab theo tài khoản và ẩn nhóm nhỏ, kèm đánh giá chi phí trước khi bật. Không đọc danh tính, phòng riêng hoặc thêm heartbeat.
4. **Thiên Hạ · DEFERRED.** `dx_map_countries_list` liệt kê các quốc gia có địa điểm công khai. Hệ thống chưa có thống kê quốc gia của thành viên. Mã nguồn và thông tin deployment chưa xác nhận được độ tin cậy của header quốc gia Vercel. Quốc gia của một truy cập cũng không chứng minh nơi cư trú. Chưa có cơ chế đồng ý hoặc cơ sở đảm bảo chi phí. Đề xuất tối thiểu sau khi duyệt chính sách và lược đồ là tự nguyện chọn quốc gia, cho phép rút lại, chỉ công bố số tài khoản đồng ý theo kỳ cố định, ẩn nhóm dưới ngưỡng đã duyệt và chặn lọc kết hợp. Tách riêng mọi thống kê hoạt động và online. Không lưu IP, GPS, thành phố hoặc lịch sử di chuyển.

# Bàn giao 62M · Hậu release

1. Codex giữ Draft 62M trên nhánh của #14. Sau khi Anti kết thúc Release 62 và #14 đã tích hợp, kiểm tra lại cả hai đầu nhánh, đối chiếu phần thay đổi của #14 nếu squash, chuyển đích PR theo chính sách mới rồi xác minh lại CI. Không gộp vào RC #11. Các bước 62K bên dưới chỉ áp dụng cho luồng release cũ.
2. Xem hai job `application-acceptance` và `database-migrations` trong PR 62M. Bài thử avatar trên Supabase dùng một lần chặn phản hồi upload để kiểm tra lỗi và khóa lưu. Luồng lưu thành công cục bộ dùng API Next, Sharp và Server Action thật với dịch vụ Supabase mô phỏng. Khi có môi trường hậu release được duyệt, xác nhận lưu vào Storage thật và popup của địa điểm đã xuất bản.
3. Nền bản đồ do ứng dụng tự phục vụ từ `public/geography`. Nguồn và giấy phép ở NOTICE.txt. Dữ liệu 1:50 triệu chỉ phù hợp cho xem tổng quan. Không suy ra trạng thái staging, SMTP hay Production từ kết quả 62M.

# Bàn giao 62K · Codex và Anti

1. Chạy `git fetch origin` rồi dùng worktree sạch của `origin/integration/62`. Từ checkout tin cậy có Git đầy đủ, gh đã xác thực và curl, chạy `npm run --silent release:readiness -- --live`. Đọc JSON trên stdout. Mã 1 báo lỗi nguồn, mã 2 báo thiếu bằng chứng và mã 0 yêu cầu đủ cả điều kiện ghi trong manifest và bằng chứng trực tiếp. Không có `--live`, lệnh chỉ kiểm tra nguồn và luôn chặn kết luận READY. Lệnh chỉ đọc, không cấp quyền triển khai.
2. Xem `work`, PR mở và bình luận RC. Nhận việc bằng một bình luận tại RC ghi người phụ trách, phạm vi, nhánh và SHA gốc. Mỗi phạm vi chỉ có một người sửa. Dùng nhánh kỹ thuật riêng, cập nhật `handoff` của manifest với nhánh, tiêu đề, chủ việc và PR tiền đề đã merge. Khi base đổi, fetch và merge base trên nhánh riêng, giữ thay đổi của cả hai bên, xử lý xung đột nguồn trước rồi chạy `npm run release:sync`. Không tự chọn một phía khi xung đột nghiệp vụ.
3. Sau kiểm thử, commit và push nhánh. `npm run pr:handoff -- --open` chỉ tạo Draft nếu chưa từng có PR cho nhánh và đã tích hợp đúng base. Dùng lại lệnh không có `--open` để kiểm tra. Chỉ tích hợp sau review, cả hai job trên đúng cặp SHA và xác minh lại đầu nhánh. Khi xong hoặc bị chặn, trả phạm vi ở bình luận RC, ghi SHA, link CI, blocker và người tiếp tục. Không bật auto-merge nếu integration thiếu bảo vệ.
4. Anti giữ staging, SMTP và RC. Theo [hướng dẫn nghiệm thu](STAGING_READINESS_62G.md), cập nhật bằng chứng tại RC sau mỗi lần đổi SHA. Chỉ sau khi đã xác minh HTTPS, email xác nhận và đặt lại mật khẩu, rollback và áp lại, ghi kết quả kèm liên kết và một dòng riêng `HTTPS + SMTP + rollback verified @ <SHA đủ 40 ký tự>` trong mô tả RC. Đây là xác nhận thủ công của người phụ trách. Bỏ HOLD và Draft chỉ khi đủ điều kiện. Không tự suy ra phê duyệt Production từ CI. Hai quyết định P3 và việc mở Iteration 63 vẫn chờ chủ dự án.

# Bàn giao 62I · Codex → Anti

- Lấy `origin/integration/62` mới nhất sau khi PR 62I đã merge và CI push đạt. [Bình luận tại #8](https://github.com/Nhvuu918/dong-xuyen/pull/8) ghi SHA cuối. [Checkpoint](CHECKPOINT.md) lưu hai merge #7, #8 và bốn lượt CI. Đã giữ commit bằng chứng 62G `eed8816`, không cần đưa lại các commit này vào PR mới.
- Trước khi tích hợp, thống nhất một người phụ trách trên PR. Chạy `git fetch origin`, kiểm tra SHA, đồng bộ base bằng merge commit nếu thay đổi, chạy `npm run release:sync` rồi xác minh lại. Với nhánh 62H/62I, `npm run pr:handoff -- --open` chỉ tạo Draft khi chưa có PR. Lệnh không có `--open` chỉ đọc trạng thái. Chỉ merge sau khi tất cả check đã đạt trên đúng SHA và không còn review chưa giải quyết. Không bật tự động merge trên nhánh chưa buộc check.
- Giữ `3.0.0-alpha.63` và migration 051. Xem [bằng chứng staging 62G](STAGING_READINESS_62G.md). Anti đối chiếu ba secret còn thiếu qua kênh an toàn, hoàn tất SMTP và HTTPS, chạy workflow staging trên SHA cuối và ghi URL kết quả. Kiểm tra lại `npm run release:readiness` trước khi xét RC. Chưa merge main hoặc triển khai Production.

## Lịch sử bàn giao 62H

# Bàn giao 62H · Codex → Anti

- Nhánh `integration/62h-engineering-automation` từ `44bfc09320b46ba097e952d36ec42b0983390719`. [PR 62H và kết quả theo HEAD](https://github.com/Nhvuu918/dong-xuyen/pulls?q=is%3Apr+head%3Aintegration%2F62h-engineering-automation). Đích `integration/62` ở `602b761f7c195f33fb726127f2ece8b6d180325f` khi tách nhánh. [#7](https://github.com/Nhvuu918/dong-xuyen/pull/7) của Anti đã merge tại `fcc8f1f`.
- Phạm vi gồm Studio, kiểm thử RPC và rollback trên DB dùng một lần, tự động kiểm tra gói phát hành và PR. Không đổi schema 051. Source 325/325. [PR #8](https://github.com/Nhvuu918/dong-xuyen/pull/8) ghi head SHA, build, SQL và CI theo từng lần chạy. Lần khởi động Supabase trong Cloud bị chặn do Docker thiếu dung lượng.
- Bản ZIP hỗ trợ kiểm tra strict ở chế độ chỉ đọc. Sau khi thêm các tệp nguồn mới vào Git, chạy `npm run release:sync`, kiểm tra diff của manifest và checksum, đưa cả hai vào cùng commit. Chạy `npm run acceptance -- --strict`. Đối chiếu số test trong manifest với kết quả thực tế. `npm run release:readiness` trả 1 khi kiểm tra thất bại, 2 khi thiếu bằng chứng, 0 khi hồ sơ đầy đủ. Lệnh không cấp quyền deploy.
- Sau push, chạy `git fetch origin` và `npm run pr:handoff -- --open` từ checkout sạch đã xác thực gh. Lệnh chỉ tạo Draft khi thiếu PR. Chạy lại không có `--open` để đọc head, base, PR, CI và blockers. Mã 2 yêu cầu xem blockers. Nếu base thay đổi, tích hợp base, tạo lại checksum và kiểm tra lại. Không dùng `gh pr merge --auto` trên nhánh thiếu bảo vệ vì lệnh có thể merge ngay.
- Anti xác minh [staging](STAGING_READINESS_62G.md), đăng nhập hai tài khoản, SMTP, Auth hook, hai Admin và rollback 051 → 050 → 051. Chỉ xem xét tích hợp 62H sau #7 khi cả hai job CI xanh trên đúng SHA, đã xử lý review, không còn P0/P1 hoặc nguy cơ lộ bí mật. Chưa cho phép lên main hoặc Production.

## Lịch sử bàn giao 62B

# Đông Xuyên • 东川 — Codex Takeover Handoff (Iteration 62B)

Tài liệu ngắn dành cho phiên Codex mới tiếp quản Backend (không có lịch sử hội thoại cũ). Toàn bộ hợp đồng chi tiết và danh sách 17 mục Backend được ghi tại [`FRONTEND_BACKEND_INTEGRATION_62.md`](./FRONTEND_BACKEND_INTEGRATION_62.md).

## 1. Trạng thái Repository & Nhánh

- **Repository:** `https://github.com/Nhvuu918/dong-xuyen`
- **Main SHA hiện tại:** `c37f05b` (`Merge pull request #1 from Nhvuu918/backend/61`)
- **PR #1 status:** `MERGED` (`2026-12-18T14:17:41Z`, [`pull/1`](https://github.com/Nhvuu918/dong-xuyen/pull/1)) — đã hợp nhất `origin/backend/61` (`9413860`) và migration `047`.
- **CI `main` status:** `success` (`Platform quality gates`, [`runs/50313648216`](https://github.com/Nhvuu918/dong-xuyen/actions/runs/50313648216))
- **Backend branch gần nhất:** `origin/backend/61` (`9413860`)
- **Frontend branch:** `frontend/62-wip` (tách từ `036570c`; 0 xung đột tệp với `036570c..c37f05b`, commit nền 62A `d8069fd`, 62B `82858ad` + commit bàn giao này)
- **Frontend Draft PR:** [`pull/3`](https://github.com/Nhvuu918/dong-xuyen/pull/3) (`frontend/62-wip` -> `main`, giữ ở trạng thái `Draft` chờ Integration QA)

## 2. Tài liệu cần đọc theo thứ tự

1. [`AGENTS.md`](./AGENTS.md) — quy tắc phối hợp Backend (`Codex`) / Frontend (`Antigravity`) / Lead.
2. [`CHECKPOINT.md`](./CHECKPOINT.md), [`MIGRATION_ORDER.md`](./MIGRATION_ORDER.md), [`QA_ITERATION_61C.md`](./QA_ITERATION_61C.md) — nền Backend & migration `047`.
3. [`FRONTEND_CHECKPOINT_62.md`](./FRONTEND_CHECKPOINT_62.md) & [`FRONTEND_CHECKPOINT_62B.md`](./FRONTEND_CHECKPOINT_62B.md) — trạng thái Frontend, kiểm thử `286/286`, `next build` 32 route, bằng chứng tại [`docs/qa/frontend-62/`](./docs/qa/frontend-62/).
4. [`FRONTEND_BACKEND_INTEGRATION_62.md`](./FRONTEND_BACKEND_INTEGRATION_62.md) — hợp đồng RPC/Action/FormData/Realtime (mục 3), 17 vấn đề Backend P0–P3 (mục 4), và kịch bản E2E tích hợp (mục 5).

## 3. Tóm tắt trọng tâm kỹ thuật cho Codex

- **Migration `047`, PR #1 & Database lint:** PR #1 đã merge lên `main` (`c37f05b`). Khi rà soát/tích hợp tiếp, giữ nguyên `001–047` theo `MIGRATION_ORDER.md`, chạy database lint và SQL acceptance trên môi trường Supabase staging cô lập.
- **Coin Transfer & Store Checkout `idempotency_key`:** Frontend (`components/coin-transfer-form.tsx`, `components/store-checkout-form.tsx`) lưu `{ key, fingerprint }` trong `sessionStorage`, xoay key khi payload/giỏ hàng thay đổi và dọn key đồng bộ sau khi submit hoặc gặp `paid` / `key_conflict`. Backend cần bảo đảm tính lũy đẳng theo `idempotency_key` ở `dx_store_coin_transfer` và `dx_store_checkout`.
- **Chat & Realtime Synchronization:** Frontend giữ nguyên `dx_messages` (`conversation_id=eq.<id>`), `dx_send_message_idempotent`, `dx_chat_history`, `dx_read_through`. Cần Codex rà soát `markReadThrough` (`activeClient()` + `dx_session_active()` + tăng đơn điệu trong DB), `editMessage` redirect khi nội dung rỗng và `reportCommunityItem` `return_to` ([chi tiết mục 4](./FRONTEND_BACKEND_INTEGRATION_62.md#4-danh-sách-lỗi--thiếu-sót-backend-đề-xuất-codex-xử-lý)).
- **Notifications:** Bổ sung `/notifications/:path*` vào `middleware.ts` `matcher` (trả `503` khi thiếu Supabase như `/account` và `/community`), giữ filter/pagination query khi `notifications/actions.ts` redirect lỗi, giữ đồng bộ `dx_notifications` realtime và `campaign_key` `8..100` ký tự.
- **OC Wall & Profile Cosmetics:** `dx_get_member_profile` hiện mới kiểm tra `dx_store_entitlements.status = 'active'` cho `badge`; cần bổ sung kiểm tra tương tự cho `profile_frame` và `profile_theme`. Xem thêm thiếu sót `avatar_path`/`other_user_id` ở `dx_wall_thread`, `dx_list_conversations`, `dx_list_friend_requests`, `dx_list_blocked_users`.
- **Games & Sơn Hà Đồ:** Giữ nguyên luật server-authoritative XO/Gomoku và bán kính GPS check-in; xem đề xuất P2/P3 về `player_x`/`player_o`/`outcome` trong lịch sử đấu và `dx_map_countries_list`.
- **Studio Authorization:** `app/studio/members/page.tsx` cần kiểm tra đủ `email_confirmed_at` + `dx_session_active()` đồng bộ với các trang Studio khác; `app/studio/store/page.tsx` cần redirect `/login?status=session` khi phiên hết hạn.
- **Routes đang `BLOCKED` (thiếu Supabase staging):** `/community/*`, `/members/[id]`, `/account`, `/notifications/*`, `/store/wallet`, `/store/orders`, `/store/seller`, `/studio/*`, `/auth/update-password`.

## 4. Ưu tiên & Điều kiện tích hợp (Codex thực hiện trước tiên)

1. **P0 (Bảo mật & Middleware):** Sửa `middleware.ts` (`/notifications/:path*`), `app/studio/members/page.tsx` (`email_confirmed_at` + `dx_session_active`), `markReadThrough` (`activeClient` + monotonic DB check), `dx_get_member_profile` entitlement check cho `profile_frame` & `profile_theme`.
2. **P1 (Hành vi Action & Tìm kiếm):** Sửa redirect lỗi ở `editMessage`, `reportCommunityItem`, `app/notifications/actions.ts`, `app/studio/store/page.tsx`; đồng bộ độ dài `campaign_key`; phân biệt `pending_outgoing`/`pending_incoming` ở `dx_search_members`.
3. **P2/P3 (Trường hiển thị RPC):** Bổ sung các trường còn thiếu ở `dx_store_seller_products_list` (`giftable`, `category_slug`), `dx_store_coin_transfer_history` (`other_display_name`), `dx_game_history`/`dx_gomoku_history`, và `avatar_path`.
4. **Cổng tích hợp trước khi bỏ Draft PR #3:**
   - Rebase/sync nhánh `frontend/62` lên `origin/main` (`c37f05b` hoặc mới hơn) — hiện tại `0` xung đột tệp.
   - Chạy SQL lint + SQL acceptance tới migration `047` trên Supabase staging.
   - Chạy đủ `npm ci`, `npm run typecheck`, `npm test`, `npm run verify:release:strict`, `npm run build` và kịch bản E2E hai phiên trình duyệt tại mục 5 của [`FRONTEND_BACKEND_INTEGRATION_62.md`](./FRONTEND_BACKEND_INTEGRATION_62.md).
