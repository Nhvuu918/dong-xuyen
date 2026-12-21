# 62Q · Studio, vòng đời tài khoản và Trà Quán · 3.0.0-alpha.63 · 053

Nhánh `engineering/62q-admin-community-polish` từ `main` tại `965e4d50c3b951d2aeab26f31328c4c648a22535`. Đã xác minh #18, #19 và #20 đã hợp nhất, [CI sau merge](https://github.com/Nhvuu918/dong-xuyen/actions/runs/50798756601) thành công. Giữ Iteration 62 và nguyên tệp 052. Anti giữ RC và quyền tích hợp. Hai ghế staging đã chuyển sang tài khoản chính thức theo chủ dự án. Không chạy bootstrap.

- Studio mở ở bảng tổng quan, dùng chung bảng thành viên với đường dẫn cũ. Khóa và mở khóa mỗi thao tác từ 6 xuống 3 bước trên Chromium với dữ liệu mẫu. Mỗi thao tác bỏ một chuyển hướng và một lần yêu cầu làm mới dữ liệu trang. Biên tập trang chủ tại `/studio?view=content`. Báo cáo mở hồ sơ ngay trong thẻ. Biểu mẫu bản đồ, sự kiện và duyệt cửa hàng dùng chung.
- 053 thêm xác thực lại bằng mật khẩu, thu hồi phiên, ẩn danh tài khoản vĩnh viễn, giữ chứng từ và kiểm soát đồng thời. Xem [hợp đồng xử lý dữ liệu và giới hạn](CODEX_TAKEOVER_HANDOFF.md) trước khi đánh giá. Dữ liệu đã xóa không thể khôi phục bằng rollback.
- Trà Quán nhận trạng thái khóa từ RPC. Cùng 54 tin mẫu giảm từ 23 nhãn “Đã gửi” xuống 0. Giữ xác thực JWT, nháp, biên nhận, trả lời, sửa, thu hồi và đối chiếu tin theo phiên.
- 34 tệp SQL chạy trên PostgreSQL cô lập. Đã thử 053 → 052 → 053 và ba giao dịch cạnh tranh với xóa. Xem Draft PR để đối chiếu đúng SHA cùng kết quả hai job. Hosted 053 **PENDING**, `production_ready=false`. Không triển khai, xóa tài khoản thật, đổi giá, phát hành Coin hay xuất bản 28 mẫu.

## Lịch sử đến #20

# Integration 62O + 62P · Migration 052 · Thương Phố & Trà Quán 2.0 · 3.0.0-alpha.63 · 052

Nhánh `integration/62op-commerce-chat` tách từ `main` (`6090ad221852d8cb3d55df33fba1b65e90b154d5`, sau PR #17 62L–62N) và hợp nhất nguyên lịch sử [PR #18](https://github.com/Nhvuu918/dong-xuyen/pull/18) (`395f663076639e3f9b21d529ce83b49699720f83`, 62O) và [PR #19](https://github.com/Nhvuu918/dong-xuyen/pull/19) (`973fc6d5264ab0fac0397c46921b32a3916949b0`, 62P). Giữ nguyên `runtime_version: 3.0.0-alpha.63`, Sơn Hà Đồ, Caro, Sudoku, Avatar editor, Coin P1 retry fix (#13) và RLS.

- **Migration `052` (phê duyệt Phương án A):** `supabase/migrations/202612170052_checkout_pricing_integrity.sql` (cùng rollback `supabase/rollback/202612170052_checkout_pricing_integrity.rollback.sql` và SQL test `supabase/tests/checkout_pricing_integrity.sql`) xử lý triệt để Checkout Pricing Race (`TOCTOU`): bổ sung `dx_store_checkout_quote(uuid,text)`, thu hồi và khóa cứng RPC cũ `dx_store_checkout(uuid,uuid,text)` (`checkout_quote_required`), yêu cầu `dx_store_checkout(uuid,uuid,text,jsonb,integer,integer)` đối chiếu items/subtotal/total trên các dòng đã khóa `FOR UPDATE` trước khi trừ Coin (`cart_changed`/`price_changed` mã `40001`). Kiểm tra idempotency vẫn chạy trước để retry sau khi đã commit luôn trả biên nhận gốc.
- **Sửa lỗi Realtime JWT (`57e47ba`):** `components/community-sync.tsx` chờ `client.realtime.setAuth()` trước khi `channel.subscribe()` và làm mới JWT khi `TOKEN_REFRESHED`, chặn lỗi RLS lọc mất 100% sự kiện `dx_messages` trên Supabase hosted.
- **Xung đột đã xử lý:** `tests/integration/isolated-auth.mjs` (giữ cả bài thử Store 62O lẫn `checkRevocation(..., admin, ids)` của 62P), `CHECKPOINT.md`, `CODEX_TAKEOVER_HANDOFF.md`, `RELEASE_MANIFEST.json`, `SHA256SUMS.txt`. `app/notifications/page.tsx` tự động gộp cả `notification-sync` (62P) và liên kết biên nhận đơn hàng `?order=<id>#bien-nhan` (62O).
- **Trạng thái hiện tại:** `migration_level: 52`, `33` tệp SQL acceptance, `hosted_staging_status=PENDING` cho SHA mới chứa migration 052, `production_ready=false`. Chưa triển khai Production.
- **DEFERRED / PROPOSAL:** 28 mẫu catalog mới chưa xuất bản, không tự đặt giá, sticker trong chat, typing, ảnh/tệp/thoại, ghim, cảm xúc, Presence, Thiên Hạ.

## Lịch sử 62O · Thương Phố

# 62O · Thương Phố · 商街 · 3.0.0-alpha.63 · 051

Nhánh `engineering/62o-commerce-community-experience` tách từ `main` tại `6090ad221852d8cb3d55df33fba1b65e90b154d5`. [#17](https://github.com/Nhvuu918/dong-xuyen/pull/17) đã merge, [CI nền](https://github.com/Nhvuu918/dong-xuyen/actions/runs/50719540181) thành công. Giữ nguyên Sơn Hà Đồ 62N, chuyển Coin #13, migration, giá bán, công thức Coin và phân quyền. Anti phụ trách tích hợp và nghiệm thu môi trường. Hosted 62O **PENDING**. Production **chưa duyệt**.

- `/store` tách danh mục RPC khỏi phòng trưng bày. Tìm không dấu, lọc giá theo ví, quà tặng và quyền sở hữu. Khi kết nối lỗi vẫn thử được tranh. `/store/orders` tách Tàng Bảo Các và đơn, kiểm tra biên nhận, liên kết hồ sơ, thông báo và ví.
- 32 thiết kế cho 8 bộ, gồm 8 khung SVG, 8 tranh chủ đề, 8 huy hiệu, 4 bộ ba sticker và 4 kỷ vật. Bốn slug có sẵn theo seed, 28 mẫu chờ duyệt. Không suy ra số sản phẩm đang bán trên hosted từ seed. Xem [manifest](catalog/62o.json), [nguồn tranh](public/shop/NOTICE.txt) và [bàn giao](CODEX_TAKEOVER_HANDOFF.md).
- Kiểm tra cục bộ với dịch vụ giả lập gồm đổi giá, mã hết hạn, nhấn hai lần, thử lại sau lỗi, mất phản hồi, nhận quà theo đơn, hiển thị và tháo khung sau tải lại, tải sticker. Bố cục ở 10 độ rộng từ 320 đến 1440 px, 6 bảng màu, sáng và tối. 363 kiểm thử nguồn. Xem PR để biết kết quả build, CI trên đúng SHA, bằng chứng và giới hạn đo.
- Kiểm tra bắt buộc trên PR là `database-migrations` và `application-acceptance`. Bộ kiểm thử cơ sở dữ liệu chỉ chạy với Supabase dùng một lần. Chưa xuất bản sản phẩm hoặc triển khai. Phần bên dưới lưu lịch sử trước khi #17 merge.

## Lịch sử 62P · Trà Quán 2.0

# 62P · Trà Quán 2.0 · POST-RELEASE CANDIDATE

Codex tách `engineering/62p-seamless-chat` từ `main` sau #17 tại `6090ad221852d8cb3d55df33fba1b65e90b154d5`. [#18](https://github.com/Nhvuu918/dong-xuyen/pull/18) là Draft riêng tại `395f663` khi kiểm tra nền. Giữ runtime `3.0.0-alpha.63`, migration `051`, Sơn Hà Đồ, Coin và cửa hàng. Không có thay đổi SQL hoặc phụ thuộc mới.

- **COMPLETED** · Trang phòng vẫn kiểm tra quyền trên máy chủ. Khung Trà Quán giữ hộp thư khi chuyển phòng. Tin thường đi qua biên nhận hoặc truy vấn giới hạn theo phiên. Thử lại giữ mã gửi, sửa và thu hồi tại chỗ, trả lời có trích dẫn, lịch sử phân trang, bộ lọc có bàn phím, nháp theo tab và emoji.
- **PARTIAL** · Chỉ hiện Đã xem trong DM khi có đủ con trỏ của người nhận. Với cập nhật bị RLS ẩn, phòng đối chiếu khi kết nối lại, khi quay về tab hoặc theo chu kỳ. Chưa kiểm tra máy thật và hệ thống hosted trên SHA này.
- **DEFERRED** · Typing, sticker trả phí, tệp, thoại, ghim, thẻ chia sẻ và cảm xúc cần hợp đồng quyền riêng. Xem [bàn giao 62P](CODEX_TAKEOVER_HANDOFF.md).
- **Phát hành** · Anti giữ staging, nghiệm thu hosted và tích hợp. `hosted_staging_status=PENDING`, `production_ready=false`. Dùng SHA và hai job của Draft PR 62P để xác định kết quả. Các mục từ 62L–62N trở xuống là lịch sử.

---

# Post-Release Integration 62L–62N · 3.0.0-alpha.63 · 051

Nhánh `integration/62-post-release` tách từ `origin/main` (`3ee1422f9edb9c38ab1fe60883a4cec449cb84d9`) và hợp nhất nguyên chuỗi lịch sử `#14 → #15 → #16` (`5e491e3702d7444bda6693f91c84636f176f4d06`), giữ nguyên toàn bộ bản sửa Coin P1 từ [PR #13](https://github.com/Nhvuu918/dong-xuyen/pull/13) (`3f0f001164010f89edb489b16ed677b454178a26`). Không thay đổi `runtime_version` (`3.0.0-alpha.63`), `migration_level` (`51`), schema hoặc nghiệp vụ kinh tế.

- **Release 62 (ĐÃ MERGE & NGHIỆM THU):** [PR #11](https://github.com/Nhvuu918/dong-xuyen/pull/11) đã merge vào `main` tại `3ee1422f9edb9c38ab1fe60883a4cec449cb84d9`; post-merge CI [50635081929](https://github.com/Nhvuu918/dong-xuyen/actions/runs/50635081929) `SUCCESS`; staging secrets `9/9`, SMTP `PASS`, hosted staging acceptance [50632691811](https://github.com/Nhvuu918/dong-xuyen/actions/runs/50632691811) `PASS`.
- **Ứng viên hậu release 62L–62N:** đang kiểm thử CI, build, regression và hosted staging acceptance trên SHA mới của `integration/62-post-release`.
- **Hosted staging trên SHA mới:** `PENDING` (chưa ghi `PASS` cho tới khi nghiệm thu xong trên SHA đóng băng).
- **Production readiness:** `production_ready=false` (dự án Vercel `dong-xuyen-staging` không gắn Git auto-deploy; không triển khai Production).
- **Trạng thái PR gốc:** `#14` (`9d30d80`), `#15` (`55e2de4`), `#16` (`5e491e3`) giữ mở cho tới khi ứng viên tích hợp hoàn tất kiểm chứng và merge.

## Lịch sử 62N · Sơn Hà Đồ

# Iteration 62N · Sơn Hà Đồ · POST-RELEASE CANDIDATE · 3.0.0-alpha.63 · 051

Nhánh `engineering/62n-dong-xuyen-world` nối tiếp [#15](https://github.com/Nhvuu918/dong-xuyen/pull/15) tại `55e2de458aed731b5b6ed73ab28ee7dbf4ff5975`. [#13](https://github.com/Nhvuu918/dong-xuyen/pull/13) đã vào `integration/62` tại `7b89580`, độc lập với chuỗi #14 → #15 → 62N. `integration_commit` trong manifest giữ mốc tổ tiên của chuỗi này. RC [#11](https://github.com/Nhvuu918/dong-xuyen/pull/11) do Anti phụ trách đã merge vào `main` tại `3ee1422`. #14 và #15 vẫn là Draft.

- `/map` mở thế giới 1536 × 1024 theo tọa độ tranh. `lib/world.ts` mô tả vùng, công trình, phạm vi chạm, lối vào, ánh sáng và trang trí. `components/world` xử lý camera, thao tác, hiệu ứng, thẻ thông tin và danh sách thay thế. Bảy vùng dẫn đến tính năng hiện có. Vân Ngoại chưa mở. Thanh điều hướng và bản đồ dùng chung kết quả kiểm tra phiên trong một lần render. Trang đích vẫn tự kiểm tra quyền.
- `/map?view=places` giữ Leaflet và Natural Earth. Các bộ lọc cũ, trạng thái chia sẻ, liên kết sự kiện, lịch sử và `/map/[slug]` tiếp tục trỏ tới địa điểm thật. Liên kết cũ chỉ có fragment chuyển sau khi trình duyệt đọc URL. GPS chỉ dùng khi chủ động check-in tại địa điểm. Không thay đổi quản trị, chia sẻ, RSVP, XP hoặc Coin.
- Tranh gốc ImageGen và ký hiệu SVG tự vẽ. Nguồn ở `public/world/NOTICE.txt` và `public/fonts/LICENSES.txt`. Ngân sách AVIF 180/450 KiB, WebP dự phòng 230/640 KiB, font chữ Hán 10 KiB. Màn hình hẹp dùng bản 880 px rồi nâng lên bản 1536 px khi phóng to. Các lớp động tạm dừng khi ẩn tab, có lựa chọn tắt và hỗ trợ giảm chuyển động.
- Xem [bàn giao](CODEX_TAKEOVER_HANDOFF.md) về dữ liệu và quyền riêng tư. Bằng chứng kiểm thử, đo lab và CI theo cặp SHA ghi ở PR 62N. 62N chưa được phê duyệt cho Production. Trạng thái merge của #11 không xác nhận việc triển khai.

# Iteration 62M · POST-RELEASE CANDIDATE · 3.0.0-alpha.63 · 051

Codex làm việc trên `engineering/62m-product-completion`, nối tiếp [#14](https://github.com/Nhvuu918/dong-xuyen/pull/14) tại `9d30d80`. [#12](https://github.com/Nhvuu918/dong-xuyen/pull/12) đã vào `integration/62` tại `6d74757`. [#13](https://github.com/Nhvuu918/dong-xuyen/pull/13) vẫn riêng. Anti giữ RC #11, staging và quyền quyết định tích hợp.

- `/games` mở Caro 15×15 cho khách, vẫn có XO 3×3 và Ghép cặp. Sudoku lưu một ván cục bộ, phân cấp theo 44/35/27 ô cho sẵn. Hai chế độ luyện tập mới không ghi Coin hoặc XP.
- `/account` chỉnh ảnh trước khi tải. Lưu hồ sơ sau khi máy chủ xác nhận. `/map` hiển thị nền Natural Earth độc lập với RPC. Đây là bản đồ tổng quan, mức thu phóng 2–8. Đường phố xem qua liên kết OpenStreetMap ở từng địa điểm. Không tải tile hàng loạt hoặc yêu cầu vị trí.
- Dùng font OFL có sẵn và giữ lựa chọn của người đọc. Chromium phát hiện lệch ô 16 px do margin chung của nút. Kiểm tra hình học và thao tác nằm trong `scripts/browser-local.mjs`. Xem bằng chứng theo SHA trong PR 62M và [bàn giao](CODEX_TAKEOVER_HANDOFF.md).

# Iteration 62K · Kiểm chứng release · 3.0.0-alpha.63 · 051

**Release BLOCKED.** Anti giữ [RC #11](https://github.com/Nhvuu918/dong-xuyen/pull/11), staging và main. Codex phụ trách kiểm chứng kỹ thuật trên `integration/62k-release-evidence`. [Bàn giao](CODEX_TAKEOVER_HANDOFF.md) hướng dẫn đọc SHA, PR, CI và blockers hiện tại bằng `npm run --silent release:readiness -- --live`. Trường `integration_commit` là commit nền khi tách nhánh. Dùng đầu nhánh GitHub để xác định ứng viên đang xét.

- [#10](https://github.com/Nhvuu918/dong-xuyen/pull/10) đã merge vào `integration/62` tại `47213455268f933b1ae2e17eb7abbecc6d50895b`. Hai job đạt ở [push](https://github.com/Nhvuu918/dong-xuyen/actions/runs/50444235100) và [RC](https://github.com/Nhvuu918/dong-xuyen/actions/runs/50457025204) với main `c37f05b`. Anti ghi nhận E2E HTTPS tại #11. Khi tách nhánh, hai API trả 200, đúng phiên bản và mức DB, chưa có định danh build hoặc [run staging](https://github.com/Nhvuu918/dong-xuyen/actions/workflows/staging-acceptance.yml). Các bằng chứng này chỉ áp dụng cho mốc 62J.
- Trên bản sao 62J, chỉ cần đặt các cờ PASS và production_ready rồi đồng bộ checksum là lệnh readiness trả 0 dù thiếu bằng chứng. 62K yêu cầu kiểm tra trực tiếp, từ chối dry-run, job bỏ qua, sai lượt chạy, sai SHA và thiếu xác nhận. Node 22.16.0 đạt 335/335 ca nguồn, 342/342 ca tổng, acceptance strict, build và Chromium cục bộ ở 390 và 1440 px. Đã kiểm tra mã build trên /api/health bằng SHA giả lập. Kiểm tra tên secret của Environment bị GitHub trả 403 nên chưa xác minh số lượng hiện tại. Không đổi nghiệp vụ, schema, hai quyết định P3 hay quyền triển khai.
- Sau merge, xem bình luận bàn giao tại #11 và chạy lại lệnh trên từ bản tích hợp sạch. Anti xác minh cấu hình môi trường, luồng xác nhận email và đặt lại mật khẩu, bản dựng HTTPS và nghiệm thu staging trên SHA cuối. Không suy ra kết quả gửi thư từ việc đã lưu cấu hình SMTP. Các mục dưới đây là lịch sử.

# Iteration 62J · Nghiệm thu staging · 3.0.0-alpha.63 · 051

Trên `32f72af`, Supabase CLI 3.5.0 mặc định chọn DB local cho `db push` và bỏ qua mật khẩu ở `link`. Workflow 62J dùng `--remote --skip-vault` cho cả hai bước, chỉ cấp mật khẩu qua biến môi trường của bước push và chỉ tự xác nhận khi đã chọn áp dụng migration.

**Anti** chạy `staging-acceptance.yml` trên `integration/62` sau khi 62J merge. Đối chiếu SHA và ref dự án, chạy dry-run trước, duyệt kế hoạch rồi mới bật `apply_migrations` và `browser_accounts`. Ghi URL kết quả, kiểm tra riêng HTTPS và SMTP trước khi mở PR RC. Xem [điều kiện staging](STAGING_READINESS_62G.md). Chưa thao tác trên hosted staging.

# Iteration 62I · Tích hợp 62G và 62H · 3.0.0-alpha.63 · 051

| PR | HEAD đã kiểm thử | Merge commit trên `integration/62` | CI trước và sau merge |
| --- | --- | --- | --- |
| [#7](https://github.com/Nhvuu918/dong-xuyen/pull/7) | `44bfc09320b46ba097e952d36ec42b0983390719` | `fcc8f1f45526245479526e38f006210163c88a34` | [PR](https://github.com/Nhvuu918/dong-xuyen/actions/runs/50439392434) và [push](https://github.com/Nhvuu918/dong-xuyen/actions/runs/50441385078) PASS |
| [#8](https://github.com/Nhvuu918/dong-xuyen/pull/8) | `4d0f76975a2ae4f1e022e1ccdea0eb571a663b26` | `1bfbad0df4eef2d2f79eaf2721de6844aa07adb8` | [PR](https://github.com/Nhvuu918/dong-xuyen/actions/runs/50441678221) và [push](https://github.com/Nhvuu918/dong-xuyen/actions/runs/50442004184) PASS |

- Đã giữ lịch sử của từng nhánh bằng merge commit. Mỗi merge có cùng nội dung với HEAD được kiểm thử. Không đổi runtime, schema, quyền Admin hoặc hai quyết định P3.
- Sau #7, GitHub vẫn báo `CLEAN` trên #8 với `baseRefOid` cũ. Lệnh `npm run pr:handoff` đối chiếu cả hai đầu nhánh đang hoạt động, kết quả tổng hợp và lượt chạy đúng PR, base, HEAD. Lệnh nhận diện cả PR đã đóng để tránh tạo trùng.
- Anti [ghi nhận tại eed8816](https://github.com/Nhvuu918/dong-xuyen/commit/eed881671f378f8f3caab21bdac890d0499a111a) rằng SQL 32/32, hợp đồng DB 43/43, Auth hook, hai Admin, E2E qua loopback và rollback 051 → 050 → 051 đã đạt trên Supabase staging. Đây là bằng chứng 62G được bổ sung sau #7. Codex chỉ tích hợp tài liệu.
- **Release BLOCKED**. Còn ba secret cho workflow, SMTP, HTTPS và xác nhận nghiệm thu trên bản tích hợp cuối. [Bàn giao](CODEX_TAKEOVER_HANDOFF.md) ghi cách cập nhật baseline. Các mục dưới đây là lịch sử theo từng lần kiểm tra.

# Iteration 62H · 3.0.0-alpha.63 · migration 051

Codex làm việc trên `integration/62h-engineering-automation` từ `44bfc09320b46ba097e952d36ec42b0983390719` của [PR #7](https://github.com/Nhvuu918/dong-xuyen/pull/7). Base tích hợp là `integration/62` tại `602b761f7c195f33fb726127f2ece8b6d180325f`. Đã đồng bộ 62H với merge commit `fcc8f1f45526245479526e38f006210163c88a34` của #7 sau khi [CI tích hợp 62G](https://github.com/Nhvuu918/dong-xuyen/actions/runs/50441385078) đạt cả hai job. Các mục 62G trở xuống là lịch sử.

- Studio từ chối quyết định duyệt sản phẩm thiếu hoặc mâu thuẫn, kiểm tra kết quả cập nhật người bán và sản phẩm, phân biệt phần thưởng 0 với dữ liệu trống. Năm ca hồi quy thất bại trên mã cũ.
- CI cô lập kiểm tra rollback 051 → 050 → 051 trước khi tạo tài khoản thử, quyền ghi thông báo, DM, quyền Admin và thử lại giao dịch sau khi phiên hết hạn. Không thêm migration, giữ hợp đồng RPC và hai quyết định P3.
- `npm run verify:release:strict` kiểm tra SHA-256, mẫu thông tin xác thực, manifest, 51 migration, 45 rollback và danh sách 32 tệp SQL. Xem [bàn giao](CODEX_TAKEOVER_HANDOFF.md) và [bản nháp](RELEASE_NOTES.md).
- Workflow quality chạy trên mọi PR và merge queue, trên push vào main, integration/62, backend/62 và tag. Giữ cả hai job, hủy lượt PR cũ, dùng cache npm theo lockfile đã commit. Checkout bỏ lưu thông tin xác thực. Gate Production chỉ chạy thủ công từ main.
- [CI 9b90155](https://github.com/Nhvuu918/dong-xuyen/actions/runs/50440155210) đã PASS 32/32 tệp SQL, rollback cô lập, giao dịch đồng thời và Auth/Realtime. Đổi action cài Supabase sang v3.2.0 để xử lý cảnh báo Node 20, giữ CLI 3.5.0. Xem [PR #8](https://github.com/Nhvuu918/dong-xuyen/pull/8) để kiểm tra lại trên HEAD mới.
- Đã đối chiếu lại SHA lịch sử `backend/62c` với GitHub và sửa trong manifest cùng ghi chú 62C. Job ứng dụng lấy đủ lịch sử để kiểm tra các commit nguồn thuộc lịch sử của HEAD.
- GitHub đã bật native auto-merge và ruleset `protect-main` với hai job bắt buộc. Hosted staging và drill trên staging còn **BLOCKED**. Không phát hành, không gắn tag.

# Iteration 62G Prep & PR #6 Integrated Baseline · 3.0.0-alpha.63 · 051

Nhánh `integration/62g-release-readiness` tách từ `integration/62` sau khi merge commit [PR #6](https://github.com/Nhvuu918/dong-xuyen/pull/6) (`602b761f7c195f33fb726127f2ece8b6d180325f`). Không đổi DB schema (`51`), runtime version (`3.0.0-alpha.63`), RPC contracts hay business rules. Không merge `main`, không deploy Production, không mở Iteration 63.

- **Cập nhật thực thi 62G (hạ tầng & bằng chứng trực tiếp trên hosted staging):**
  - **GitHub repo & ruleset:** Đã bật native auto-merge (`allow_auto_merge: true`) và tạo ruleset active `protect-main` (ID `29964063`, target `~DEFAULT_BRANCH`, `deletion`, `non_fast_forward`, PR 0 approvals + conversation resolution, strict up-to-date required checks `application-acceptance` & `database-migrations`, `bypass_actors: []`).
  - **GitHub Environment `staging`:** `custom_branch_policies: true` cho 3 nhánh (`main`, `integration/62`, `integration/62g-release-readiness`). Đã thiết lập **6/9 secrets** (`STAGING_PROJECT_REF`, `STAGING_SUPABASE_ANON_KEY`, `STAGING_TEST_EMAIL_A/B`, `STAGING_TEST_PASSWORD_A/B`). Còn **3 secrets** cần chủ dự án nạp an toàn qua Terminal (`SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`, `STAGING_DATABASE_URL`).
  - **Supabase `dong-xuyen-staging` (`akvjdiolnqlrjlvzxqyo`, `ap-northeast-1`, PostgreSQL `17.12`):**
    - Đã đẩy sạch migration `001–051` (`supabase db push`), `supabase db lint --schema public,dx_private --fail-on error` trả **0 lỗi, 0 cảnh báo**.
    - **32/32** tệp SQL acceptance PASS trên PostgreSQL `17.12`.
    - Đã bật scoped Auth hook `dx_before_user_created` (`otp_length: 6`, `secure_password_change: true`, `additional_redirect_urls: ["http://localhost:3000/auth/callback"]`) — kiểm thử trực tiếp xác nhận signup ngoài `@gmail.com` trả **HTTP 403**.
    - Đã tạo 4 tài khoản thử tổng hợp đã xác minh email (2 Member cho `staging-acceptance.yml` + 2 Admin ngang quyền cho `dx_private.admin_slots`), `public_tables: 43`, `dx_platform_release_status()` đạt **`ready: true`, `3.0.0-alpha.63`, `migration_level: 51`, `43/43` checks `true`**.
    - **Drill rollback `051 → 050 → 051` PASS** trực tiếp trên `dong-xuyen-staging` (`050`: mất `lint_security_hardening`; áp lại `051`: `43/43` checks `true`, `ready: true`).
    - **Hosted Browser E2E (Chrome thật qua `next dev` loopback → `https://akvjdiolnqlrjlvzxqyo.supabase.co`):** `checkStagingReadiness` PASS; `testAccounts` (Member A 1440px + Member B 390px, guest redirect, login, `/notifications`, `/notifications/settings`) PASS; Admin 1 & Admin 2 vào `/studio/audit` & `/studio/community` (`200`); Member A bị chuyển từ `/studio/audit` về `/account` (lưu ý: raw HTTP trả `200` do streaming `app/studio/loading.tsx` trước RSC redirect); `sign-out-all` khác origin `403`, cùng origin `204` và hủy phiên. Đã xóa tệp tạm chứa thông tin xác thực sau E2E.
  - **Còn chờ chủ dự án / Codex 62H:** nạp 3 secret còn lại và chạy `staging-acceptance.yml`, cấu hình SMTP thật trên `dong-xuyen-staging`, đăng nhập/liên kết Vercel Hobby (region Tokyo `hnd1`) cho HTTPS staging, và xác nhận phối hợp Codex 62H trước khi bỏ Draft / merge `main`.
  - **PR #7** (`integration/62g-release-readiness` → `integration/62`) đang mở ở trạng thái Draft; chưa merge `main`, chưa deploy Production, chưa mở Iteration 63.

- **Quản trị Git & xác minh hạ tầng GitHub:**
  - `/opt/homebrew/bin/gh` v2.108.0 xác thực tài khoản `Nhvuu918` (HTTPS, auto-refresh, scopes `gist`, `read:org`, `repo`, `workflow`).
  - Ancestry đã xác minh: toàn bộ nhánh (`main`, `backend/61`, `frontend/61`, `backend/62`, `frontend/62-wip`, `backend/62-hardening`, `integration/62`, `backend/62c`, `integration/62c-hardening`, `integration/62d-acceptance`, `integration/62e-security-performance`, `integration/62f-ui-ux-polish`) đã được tích hợp tuyến tính vào `integration/62` (`602b761`).
  - [PR #6](https://github.com/Nhvuu918/dong-xuyen/pull/6) (`integration/62f-ui-ux-polish` → `integration/62`) đã PASS CI [50437211082](https://github.com/Nhvuu918/dong-xuyen/actions/runs/50437211082) (`database-migrations` + `application-acceptance`) và được merge commit tại `602b761f7c195f33fb726127f2ece8b6d180325f` (không dùng `--admin`).
  - PR cũ #3 (`frontend/62-wip`), #4 (`backend/62`), #5 (`backend/62-hardening`) đều là ancestor của `602b761`, giữ mở để tránh merge trùng cho đến khi RC cuối cùng lên `main`.
  - Xác minh `.github/workflows/`: không có deploy Production tự động khi push/merge `main`. GitHub Environments hiện chỉ có `github-pages` (`staging` chưa được tạo → **Hosted staging = `BLOCKED`**).
- **Chuẩn bị 62G:** thêm [STAGING_READINESS_62G.md](STAGING_READINESS_62G.md) (cập nhật chuẩn `051` / 32 SQL / rollback `051→050` / quy ước tag `v3.0.0-alpha.63-iter62` / cảnh báo Node.js 20 trên actions v4) và bổ sung hướng dẫn `050`–`051` vào [MIGRATION_ORDER.md](MIGRATION_ORDER.md).

## Lịch sử 62F UI/UX, Responsive & Visual Quality Polish

# Iteration 62F UI/UX, Responsive & Visual Quality Polish · 3.0.0-alpha.63 · 051

Nhánh `integration/62f-ui-ux-polish` từ `integration/62e-security-performance` (`0c74efaabd2744f41e4100d7b6fda7f00e4e1648`). Không đổi DB schema, migration level (`51`), runtime version (`3.0.0-alpha.63`), RPC contracts hay business rules. Không merge `main`, không deploy Production, không mở Iteration 63.

- **Chrome automated UI audit (`scripts/ui-audit-62f.mjs`):** **13 trang × 4 viewport (`320`, `390`, `768`, `1440`) = 52 lượt render** + **6 bảng màu (`pear`, `ink`, `rose`, `tea`, `lavender`, `mono`) × sáng/tối = 12 phép đo tương phản**:
  - Trước sửa: phát hiện **5 lỗi thực tế** (`OVERFLOW [320px] /account: +63px`, `OVERFLOW + CLIP [320px] /members/[id]: +14px`, `TOUCH_TARGET [390px] /notifications: 32px`, `TOUCH_TARGET [390px] /games: 35px`).
  - Sau sửa: **0 overflow, 0 clip, 0 input thiếu label, 0 touch target nhỏ** ở toàn bộ 13 trang; tương phản thấp nhất across 12 theme combinations: `body = 13.26:1`, `panel = 14.37:1`, `button = 7.94:1` (tất cả vượt WCAG AA 4.5:1; phạm vi kiểm tra tự động chỉ bao phủ các phần tử chính trên `/community` và kiểm tra label/focus/reduced-motion — không tuyên bố chứng nhận WCAG toàn website).
- **Sửa lỗi đã thực hiện:**
  - [app/globals.css](app/globals.css): `.auth-form/.auth-form label/.profile-media-picker/.profile-media-picker>div/.profile-upload` đặt `min-width: 0; max-width: 100%` + style gọn cho `input[type="file"]` (hết tràn `+63px` trên `320px` tại `/account`); `.member-result, .friend-row` hỗ trợ `flex-wrap: wrap` + `flex: 1 1 140px` cho tên dài; sửa cascade touch target `.notification-actions button` (`32px → 40px`, `44px` trên `<=620px`) và `.game-leaderboard-tabs button` (`34px → 40px`, `44px` trên `<=620px`).
  - [app/wall.css](app/wall.css): ràng buộc `width: 100%; max-width: 100%; min-width: 0` cho `.wall input[type="file"]` và `.wall-media-picker`/`.wall-media-label`/`.wall-tools` (hết tràn & clip `+14px` tại `/members/[id]` trên `320px`).
  - [app/account/page.tsx](app/account/page.tsx): thêm `overflowWrap: 'anywhere'` cho email dài và dùng token chuẩn `var(--border)` + `minWidth: 0`.
- **Chẩn đoán screenshots (lưu tạm ở `/tmp`, không commit):** `/tmp/dx-ui62f-community-320.png`, `/tmp/dx-ui62f-map-320.png`, `/tmp/dx-ui62f-audit-1440.png`.
- **Nhiệm vụ còn lại cho 62G (Release Engineering & Deployment Readiness):**
  1. Thiết lập GitHub Environment `staging` & secrets thực tế (`STAGING_PROJECT_REF`, `STAGING_DATABASE_URL`, `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`, `STAGING_SUPABASE_ANON_KEY`, tài khoản thử A/B).
  2. Chạy workflow `Dong Xuyen staging acceptance` (`apply_migrations=true` cho `001–051`, sau đó `browser_accounts=true`).
  3. Bật Auth hook `dx_before_user_created`, SMTP và cấp đúng 2 ghế Admin ngang quyền trên staging.
  4. Chạy drill rollback `051 → 050` trên staging cô lập (hoặc xác nhận lại log rollback từ CI/PG15).
  5. Chốt tag/release note khi tách `runtime_version` (`3.0.0-alpha.63`) khỏi `engineering_iteration` (`62`) và trình chủ dự án duyệt merge `integration/62 → main`.

## Lịch sử 62E Security, Performance & Database Hardening

# Iteration 62E Security, Performance & Database Hardening · 3.0.0-alpha.63 · 051

Nhánh `integration/62e-security-performance` từ `integration/62d-acceptance` (`bc2320569c2564cad76328b8696d34ef055b5ec2`, CI [run 50433657306](https://github.com/Nhvuu918/dong-xuyen/actions/runs/50433657306) **PASS**). Giữ nguyên `runtime_version: 3.0.0-alpha.63`, `engineering_iteration: 62`, nâng `migration_level` lên `51`. Không merge `main`, không deploy Production, không mở Iteration 63.

- **Migration `051` + rollback (`supabase/migrations/202612170051_lint_and_security_hardening.sql`):**
  - Dọn sạch **5/5 cảnh báo PL/pgSQL** trên `public` & `dx_private` (`db lint --schema public,dx_private --fail-on error` → **0 lỗi, 0 cảnh báo**): `dx_ttt_find_winning_cell` (bỏ shadow `i`, thay `to_jsonb(p_mark)` `STABLE` bằng nhánh literal `'X'`/`'O'` để giữ thuần `IMMUTABLE`), `dx_gomoku_winner` (bỏ shadow `v_step`), `dx_game_record_completion` (bỏ `v_increment`/`v_progress` thừa), `dx_store_checkout` (bỏ `v_item` thừa), `dx_store_seller_product_save` (bỏ `v_seller` thừa).
  - **Sửa lỗi bảo mật P2 (sale-state oracle):** `dx_store_seller_product_save` nay khóa và kiểm tra sở hữu `seller_id=v_user and status<>'archived'` *trước* khi kiểm tra bất biến `product_type` với `dx_store_entitlements`, chặn dò trạng thái đã bán của sản phẩm người bán khác (`42501` đồng nhất thay vì rò rỉ `22023`).
  - **Upstream Supabase image:** `extensions.apply_pg_net_grants` gọi `extensions.grant_pg_net_api_access` không tồn tại trong image `postgres:15.20.0.009` — lỗi upstream, không sửa schema nội bộ hay che giấu lint.
  - **`supabase/config.toml`:** `[auth.email] enable_signup = true` → `enabled = true` (giữ nguyên chính sách đăng ký, hết cảnh báo CLI v4). Thêm `supabase/.branches/` & `supabase/.temp/` vào `.gitignore`.
- **EXPLAIN ANALYZE trên PostgreSQL 15 cục bộ (dữ liệu tổng hợp rollback):**
  - `dx_notifications` feed đọc+chưa đọc (limit 50): `Sort (top-N heapsort)` `0.332 ms` (cost `140.23`) → `Index Only Scan (dx_notifications_user_feed_idx)` **`0.039 ms`** (cost `28.62`). Bỏ index tiền tố dư thừa `dx_notifications_user_created_idx`.
  - `dx_friendships` tra theo `user_high`: `Seq Scan` (`498` rows filtered) `0.044 ms` (cost `15.72`) → `Bitmap Heap Scan / BitmapOr (dx_friendships_user_high_status_idx)` **`0.018 ms`** (cost `13.39`).
- **E2E tách bạch (`ALL_62E_E2E_PASSED`, [scripts/browser-e2e-62e.mjs](scripts/browser-e2e-62e.mjs)):**
  - *SQL acceptance:* **32/32 PASS** + rollback `051 → 050` + reapply `050 → 051` + tái kiểm thử `051` PASS trên PostgreSQL 15 thật.
  - *API/RPC integration:* Map check-in (trong/ngoài bán kính/idempotent) + RSVP; Store seller save + double checkout + thiếu Coin + đóng oracle `051` (`42501`); Wall publish/non-owner edit denied/report/Admin 2 kiểm duyệt/Admin 1 đọc audit; Games unauthorized (`42501`), concurrent stale (`40001`), invalid cell (`22023`), finished (`55000`).
  - *Browser E2E (Chrome thật, `next dev` loopback vì `NODE_ENV=production` chặn HTTP `127.0.0.1:54321`):* upload ảnh SVG MIME (`413`), PNG giả mạo magic bytes (`415`), PNG hợp lệ (`201`); trang seller giữ `category_slug=badge` & `giftable=false`; 2 ghế Admin ngang quyền vào `/studio/audit` & `/studio/community`, Member bị đẩy về `/account`, Admin 1 không thể khóa Admin 2 (`42501 protected`), thu hồi phiên Admin 2 → `/login?status=session`, thu hồi phiên Member → `/community` redirect `/login?status=session` & `dx_map_checkin` `42501`.
- **Danh sách việc cho 62F (UI/UX & Responsive Polish):** kiểm thử trực quan 6 bảng màu ở 320/390/768/1440px cho các phần mới (`community` friend direction, `map` `<select name="country">`, `games` `outcome`, `store/seller` edit form, `studio/audit`); rà soát focus ring, tab order, contrast banner lỗi/thành công và các trạng thái empty/loading/error trên mobile.

## Lịch sử 62D Acceptance

# Iteration 62D Acceptance · 3.0.0-alpha.63 · 050

Nhánh `integration/62d-acceptance` từ `integration/62c-hardening` (`21d0dccf5f9e2ffe898f8d2cad3b1c56c06ba926`). Không merge `main`, không deploy Production, không mở Iteration 63.

- **Browser E2E 2 tài khoản thật (Chrome + local disposable Supabase 001–050):** `ALL_62D_BROWSER_E2E_PASSED` qua [scripts/browser-e2e-62d.mjs](scripts/browser-e2e-62d.mjs):
  1. Từ chối đăng ký ngoài Gmail (`403`), xác nhận 2 tài khoản Gmail qua Mailpit, đăng nhập, `sign-out-all` cùng origin (`204`) và khác origin (`403`).
  2. Chiều lời mời kết bạn: gửi (`pending_outgoing`), hủy thực tế (**Hủy lời mời**), gửi lại, nhận (`pending_incoming`: **Chấp nhận / Từ chối**), chấp nhận → `Bạn bè`.
  3. Chat DM & `dx_read_through` giữ đơn điệu (gửi trễ tin cũ không làm lùi `last_read_message_id`).
  4. `/notifications?category=messages&unread=1` giữ `return_to` qua hành động đánh dấu đã đọc.
  5. Ví `other_display_name`, checkout thật qua `dx_store_cart_add` + `dx_store_checkout`, kiểm chứng 049 chặn frame/theme không sở hữu nhưng giữ nguyên huy hiệu đã mua trên `/members/[id]`.
  6. Phân quyền Studio: Guest → `/login`, Member → `/account`, Admin hợp lệ → `200`, Admin bị thu hồi phiên (vẫn giữ ghế) → `/login?status=session`.
  7. XO nhiều người chơi kết thúc hiển thị `Thắng`/`Thua` từ `outcome` (050).
  8. Dropdown quốc gia `/map` nối `dx_map_countries_list` giữ đủ quốc gia khi đang lọc `?country=VN`, không overflow ở `390px` (`0px`).
- **P3 hoàn thành:** [app/map/page.tsx](app/map/page.tsx) và [app/globals.css](app/globals.css) thay `<input datalist>` bằng `<select name="country">` lấy động từ `dx_map_countries_list`, giữ URL query state, có trạng thái empty/error rõ ràng và responsive mobile/desktop.
- **Chuẩn hóa version vs iteration (giữ nguyên, không tự đổi):** `engineering_iteration: 62` là đợt phát triển tổng thể; `runtime_version` tăng theo từng hợp đồng phát hành schema/gate (`62A/048 → alpha.61`, `62B/049 → alpha.62`, `62C/050 → alpha.63`). `62D` không đổi schema hay contract nên giữ nguyên `3.0.0-alpha.63` / migration `50`.
- **P3 chờ chủ dự án quyết định business rules (chưa sửa DB):**
  - *Xếp hạng ngoài top N:* (A) thêm RPC `dx_game_my_rank(p_game_key, p_metric)` chỉ trả hạng người gọi; (B) hiển thị badge “Ngoài top N” ở client; (C) giữ nguyên hiện trạng.
  - *Chính sách hủy phòng game chờ/treo:* (A) chủ phòng được hủy phòng `waiting`, tự expire `waiting` sau X phút; (B) cho phép bỏ cuộc (`forfeit`) phòng `active` và tính thua cho người bỏ cuộc; (C) giữ nguyên cho đến khi có luật thưởng/phạt rõ ràng.
- **Danh sách bằng chứng cho các giai đoạn sau:**
  - **62E — Security & Performance Hardening:** dọn 5 cảnh báo `plpgsql` thực tế phát hiện qua `supabase db lint` cục bộ (`dx_private.dx_ttt_find_winning_cell` đánh dấu `IMMUTABLE` nhưng có biểu thức `STABLE` + che khuất biến `i`; `dx_private.dx_gomoku_winner` che khuất `v_step`; `dx_private.dx_game_record_completion` biến `v_increment`/`v_progress` thừa; `public.dx_store_checkout` biến `v_item` thừa; `public.dx_store_seller_product_save` biến `v_seller` thừa); loại cảnh báo `auth.email.enable_signup` trong `supabase/config.toml` trước Supabase CLI v4; cân nhắc mở rộng test Browser E2E cho `dx_map_places_list` lỗi / `dx_store_seller_product_save` / kiểm duyệt Studio & bài đăng Wall có ảnh; đánh giá index cho truy vấn thông báo và tin nhắn khi dữ liệu lớn.
  - **62F — UI/UX & Responsive Polish:** kiểm thử trực quan 6 bảng màu & màn hình 320/390/768/1440px cho các màn mới (`community` friend-request direction, `map` `<select name="country">`, `games` `outcome` badge); kiểm tra focus ring & contrast cho banner lỗi/thành công và các nút hành động trong `member-result`.
  - **62G — Release Engineering & Deployment Readiness:** gắn GitHub Environment `staging` thật, chạy workflow `Dong Xuyen staging acceptance` (`apply_migrations=true` & `browser_accounts=true`), cấu hình Auth hook `dx_before_user_created` + SMTP + 2 ghế Admin thử, chạy drill rollback `050 → 049` trên staging cô lập, và chốt quy trình tag/release note khi tách `runtime_version` khỏi `engineering_iteration`.

## Lịch sử 62C Hardening

# Iteration 62C Hardening · 3.0.0-alpha.63 · 050

Nhánh `integration/62c-hardening` từ `integration/62` (`8da954f433f570c53fdc5557be119070c02d79eb`), đã tích hợp `origin/backend/62c` (`2b34f471e1cbf91ed47d03bbb737bf576a3fd702`, migration `050` + rollback) không xung đột. Chưa merge `main`, chưa deploy Production.

- **P0 (`markReadThrough`):** [app/community/actions.ts](app/community/actions.ts) chuyển sang `authClient(true)` + kiểm tra tường minh `dx_session_active()`, trả `false` khi phiên vô hiệu (không redirect loop); [components/use-read-through.ts](components/use-read-through.ts) khóa `confirmed` theo `${room}:${last}` và dừng retry sau 3 lần lỗi liên tiếp.
- **P1 (`notifications` filter/pagination):** Hợp nhất `lib/notification-return.ts` và `app/notifications/actions.ts` từ `backend/62c`; [app/notifications/page.tsx](app/notifications/page.tsx) truyền `return_to` vào cả `markAllNotificationsRead` và `markNotificationRead` để giữ filter/cursor cả khi mất `Referer`.
- **P1 (`friend request direction`):** Hợp nhất migration `050` (`dx_search_members.relationship_status`, `avatar_path` cho lời mời/đã chặn/hội thoại/bình luận tường, `giftable`/`category_slug`/`metadata`, `other_display_name`, `recipient_id`/`recipient_display_name`, `seller_id`, `outcome`, `dx_map_countries_list`); [app/community/page.tsx](app/community/page.tsx) hiển thị đúng **Chấp nhận/Từ chối** (`pending_incoming`), **Đã gửi lời mời/Hủy lời mời** (`pending_outgoing`), **Bạn bè** (`accepted`), **Kết bạn** (`none`/`rejected`) và `<AvatarImage>`.
- **P1 (`map` session redirect):** [app/map/actions.ts](app/map/actions.ts) thêm `requireActiveClient()` để phân biệt `/login?status=session` với `/login`, kiểm tra `adminError` và thông điệp hết phiên ở `checkinAtPlace`/`rsvpMapEvent`.
- **P2 (migration 050 & game error wiring):** Cập nhật [app/store/seller/page.tsx](app/store/seller/page.tsx), [app/store/wallet/page.tsx](app/store/wallet/page.tsx), [app/store/orders/page.tsx](app/store/orders/page.tsx), [app/store/page.tsx](app/store/page.tsx), [components/game-center.tsx](components/game-center.tsx), [components/gomoku-center.tsx](components/gomoku-center.tsx).
- **Staging Readiness:** Xem [STAGING_READINESS_62C.md](STAGING_READINESS_62C.md). Hosted staging: `BLOCKED` (chờ secrets & dự án staging từ chủ dự án).
- **Kiểm thử cục bộ:** `typecheck` PASS, `scan:syntax` 120/120 PASS, `test:source` 306/306 PASS, `test` 313/313 PASS, `verify:release:strict` PASS (50 migrations, 256 SECURITY DEFINER), `next build` PASS (33 routes), HTTP smoke cục bộ PASS (`/api/health` 200 `alpha.63`, `/api/ready` & 5 route protected 503). `playwright-core` chưa có trong `node_modules` nên chưa chạy browser E2E cục bộ; SQL 001–050 + lint + transaction tests chạy trên CI.

## Lịch sử Integration 62 Final

# Integration 62 Final · 3.0.0-alpha.62 · 049

Tích hợp `backend/62-hardening` (`f8f35f8b6928923bc1aac4929b785d33df121204`) vào `integration/62` (nền `414cb558e4d494f1e276a98de458848b38ffaafb`), 0 xung đột tệp. Chưa merge `main`, chưa deploy Production.

- P0.1 (`middleware.ts` `/notifications/:path*`): RESOLVED từ 62A.
- P0.2 (`app/studio/members/page.tsx`): RESOLVED trên `integration/62` (`email_confirmed_at`, `dx_session_active` → `/login?status=session`, `dx_is_admin` → `/account`).
- P0.3 (`markReadThrough` / `dx_read_through`): DB-ENFORCED (migration 025 + regression `session_realtime_access.sql` ở 62B); action trả `false` thay vì redirect khi phiên vô hiệu.
- P0.4 (`dx_get_member_profile` frame/theme entitlement): FIXED ở 62B (migration `049`).
- P1.5 (`editMessage`), P1.6 (`reportCommunityItem`), P1.9 (`campaign_key` 8–100): FIXED ở 62B (`ddf2964`).
- P1.8 (`app/studio/store/page.tsx` redirect `/login?status=session`): RESOLVED trên `integration/62`.
- **P1 còn mở cho Codex:** mục 7 (`app/notifications/actions.ts` giữ filter/pagination khi lỗi `read_failed`) và mục 10 (`dx_search_members` phân biệt `pending_outgoing`/`pending_incoming`).
- Kiểm thử cục bộ: `typecheck` PASS, `test:source` 297/297 PASS, `test` 304/304 PASS, `verify:release:strict` PASS, `next build` PASS (33 routes). Staging hosted: `BLOCKED`. Quota: `UNKNOWN`.

## Lịch sử 62B

# Backend 62B · 3.0.0-alpha.62 · 049

Nhánh `backend/62-hardening` từ 62A `0e6be8bdaa19911398ecc39e43d0c10c2fb2ccc7`. Chỉ tích hợp sau vòng QA của Antigravity. Chưa merge, chưa deploy.

- P0.1 RESOLVED trên `integration/62` tại `414cb55`. Studio Members và Store đã kiểm tra Auth, email, phiên và Admin, điều hướng phiên lỗi về đăng nhập. 62A riêng dùng `dx_is_admin` → `dx_actor_active` và `dx_admin_members` kiểm tra lại. Giữ hai trang của Antigravity.
- P0.2 RESOLVED. Action đối chiếu viewer và email. RPC 025 kiểm tra phiên qua membership 008 và actor 038, chỉ ghi con trỏ của auth.uid() khi cặp thời gian/UUID tăng. `community_access.sql` kiểm tra request trễ. `session_realtime_access.sql` bổ sung ca sai phòng, không đổi con trỏ của người khác, phiên vô hiệu và hai ghế Admin mất phiên.
- P0.3 FIXED ở `ddd0bb7`. Tái hiện lộ khung và chủ đề của hồ sơ không sở hữu ở 048. 049 yêu cầu đúng chủ, đúng sản phẩm, đúng loại, trạng thái active và thời điểm nhận không ở tương lai. Schema hiện không có expires_at. Giữ nguyên badge và chữ ký RPC.
- P1 ở `ddf2964`. Campaign key 8–100 ký tự. Giữ phòng khi sửa tin lỗi và báo cáo. Phòng của tin lấy từ dx_messages qua RLS, bỏ qua URL tự do. Không xác minh được phòng thì về /community.
- PASS 62 test tập trung, 7 ca action mô phỏng, typecheck, diff check, verify release strict, PostgreSQL cô lập và 30 SQL PGlite gồm rollback/áp lại 049. Kiểm tra CI của PR trước tích hợp. Quota UNKNOWN. Staging hosted chưa kiểm tra.
- Sau QA, lấy lần lượt hai commit mã trên. Đồng bộ tài liệu và tạo lại checksum theo cây tích hợp. Xem [migration](MIGRATION_ORDER.md).

## Lịch sử 62A

# Đông Xuyên • 东川 — Backend 62A · 3.0.0-alpha.61 · 048

**Chờ Technical Lead nghiệm thu [PR #4](https://github.com/Nhvuu918/dong-xuyen/pull/4)** từ `backend/62` vào `main`. PR nháp, chưa merge và chưa triển khai. Frontend tiếp tục độc lập với Antigravity.

| Mốc | SHA và kết quả |
| --- | --- |
| PR #1 đã merge | `036570c79e862fa7fa364de9817a253bc7b24021` + `94138604454e7b42dc03435f3aa4f8a4a39426aa`. Giữ nhánh `backend/61`. |
| Nền 61C | `c37f05bca847610edd2666812f8bf1397f35ae83`, [CI main PASS](https://github.com/Nhvuu918/dong-xuyen/actions/runs/50313648216) trước khi tạo `backend/62`. |
| Mã 62A | `6825e874c3b08461da33de3ad4a874f00941404c`, [CI nhánh](https://github.com/Nhvuu918/dong-xuyen/actions/runs/50419255509) và [CI PR](https://github.com/Nhvuu918/dong-xuyen/actions/runs/50419260218) PASS. SHA bản đóng gói nằm ở HEAD của PR. |

- `/notifications` và `/notifications/settings` trả 503 khi thiếu Auth, xử lý riêng khách, email chưa xác minh và phiên hết hiệu lực. Thêm đăng xuất mọi thiết bị và xác nhận phản hồi provider. Hook Gmail 048 cần kích hoạt riêng trên dự án hosted.
- PASS acceptance strict, 291 unit, 284 source, build, 29 SQL, Supabase reset/lint, kiểm thử giao dịch đồng thời và Chromium hai tài khoản với Mailpit và Realtime trên runner cô lập. PGlite xác minh rollback và áp lại 046–048.
- **BLOCKED trên staging hosted** do thiếu cấu hình đích và tài khoản thử. Chưa phê duyệt Production. Khi quay lui từ 048, đóng đăng ký và tắt hook trước khi chạy rollback 048. Khôi phục ứng dụng 61C cùng DB 047.

Đọc [QA và ma trận 20 module](QA_ITERATION_62A.md), [hợp đồng Frontend](BACKEND_HANDOVER_62A.md), [staging](STAGING_62A.md) và [migration](MIGRATION_ORDER.md). Các mục bên dưới là lịch sử, trạng thái PR #1 và lỗi thông báo tại 61C đã được cập nhật ở trên.

## Lịch sử mốc 61C

# Đông Xuyên • 东川 — 61C, giai đoạn A · 3.0.0-alpha.60 · 047

**Chờ Technical Lead nghiệm thu [PR #1](https://github.com/Nhvuu918/dong-xuyen/pull/1) từ `backend/61` vào `main`.** Chưa triển khai. Giai đoạn B trên `backend/62` chỉ bắt đầu sau khi duyệt baseline. Codex phụ trách Backend, Antigravity giữ Frontend.

| Mốc | Commit |
| --- | --- |
| Gốc chung 60.1 | `7942242845f30611ce900a77e036195d74383a26` |
| Backend 61, bản sửa 42702 | `67e8e1257110251bf2dc97cda8c6cd35a7abafc7` |
| Frontend 61B trong PR #2 | `a3198f753aadfc6d8b1de9a74ecd2020976d4c68` |
| Main sau PR #2 | `036570c79e862fa7fa364de9817a253bc7b24021` |
| Merge main vào backend/61, giữ cả hai cha | `39854e9c49ff5be30f050391f801e770ce0b098c` |
| Bản tích hợp kèm kiểm thử SQL 61C | `6c7ee1e038ebbb067f5f880e6ce7c22e7df0363f` |

**PASS trên bản tích hợp `f78900c063bb437b07054901ee7a8d90eda0edec`** cho [CI nhánh](https://github.com/Nhvuu918/dong-xuyen/actions/runs/50310503756) và [CI PR](https://github.com/Nhvuu918/dong-xuyen/actions/runs/50310513625). Cả hai đạt acceptance, Supabase reset, lint và 27 SQL trên DB cô lập. Bản bàn giao sau mốc này chỉ cập nhật tài liệu và checksum. Kiểm tra [CI ở đầu PR](https://github.com/Nhvuu918/dong-xuyen/pull/1/checks) trước khi duyệt.

Không thay đổi TSX, UI, API, RPC hay migration trong 61C. Từ 046 chỉ cần 047, giữ một bản 041. Hai bài kiểm tra phát hành yêu cầu `store_admin_seller_access`. Kiểm thử phiên phân biệt phiên đúng mốc thu hồi với đăng nhập mới và từ chối phiên Admin đã bị xóa.

Xem [QA 61C](QA_ITERATION_61C.md) để đối chiếu 20 module, hợp đồng Frontend, phân công, bằng chứng và rollback. **Chặn phát hành** do hai tuyến thông báo trả 200 khi thiếu Auth, chưa có staging xác thực với hai phiên và chưa kiểm chứng bootstrap hai Admin trên đích. Không dùng kết quả DB cô lập để bật Production.

## Lịch sử trước tích hợp

# Đông Xuyên • 东川 — Backend 61 · 3.0.0-alpha.60 · 047

Nhánh backend/61 kế thừa 60.1 tại 7942242. Bản gốc có ba nhánh đã đồng bộ. Thay đổi này chỉ dành cho backend/61, chưa hợp nhất và chưa triển khai.

Sửa lỗi PostgreSQL 42702 trong RPC dx_store_admin_sellers_list bằng cách định danh cột seat.user_id. Giữ nguyên dữ liệu, thứ tự danh sách và quyền của cả hai Admin. Bổ sung kiểm thử với hồ sơ người bán chờ duyệt trong giao dịch tự hoàn tác.

Xem QA_ITERATION_61.md để tái hiện lỗi trên 046 và kiểm tra bản sửa. Kiểm tra kết quả Platform quality gates theo commit của nhánh trên GitHub Actions trước khi hợp nhất. Chưa chạy E2E với tài khoản thật hoặc Supabase staging. Chưa cấp ghế Admin trong môi trường thật.

# Đông Xuyên • 东川 — Iteration 60
3.0.0-alpha.59 · 046 · tích hợp cục bộ, chưa triển khai.

Nền Iteration 59, giao diện Frontend 05. Gói đầu vào Dong_Xuyen_Project_Transfer.zip có SHA-256 f5e8b9a554da8263c543e41218965e140ae7cb578b559683bb68114f7928cff6. Đã đối chiếu 410 mục checksum. Xem docs/AUDIT60.md và docs/transfer cho nguồn quyết định. Các hướng dẫn phân công cũ trong hồ sơ lưu đã được thay thế bởi AGENTS.md.

- Giữ actions, RPC và migration 001–045 của 59. Riêng đăng ký mới kiểm tra miền Gmail trong server action. Đăng nhập hiện hữu giữ nguyên. Cần xác minh chính sách tại Supabase Auth trước khi mở đăng ký công khai.
- Ghép khung điều hướng, bảng diện mạo, trang chủ, đăng nhập, trạng thái tải/lỗi, ngăn thành viên chat, bố cục hồ sơ và hình sản phẩm. Giữ chọn bạn tặng Coin, ảnh và báo cáo tường, liên kết sâu, phiên Studio.
- 046 sửa hai hàm kiểm tra phát hành v54/v55 còn dùng chữ ký dx_wall_write trước 042. Không thêm RPC ghi cũ. Xem MIGRATION_ORDER.md.
- Codex Lead điều phối 4 vai trò trong .codex/agents. Antigravity có 5 workflow tại .agents/workflows. Chưa chạy Antigravity native.
- Bằng chứng trong QA_ITERATION_60.md và docs/qa60. Chưa xác nhận triển khai 041 ở DB đích.

## Các giai đoạn tiếp
1. Trên staging cô lập, đối chiếu lịch sử 041, reset/lint và chạy lại 27 SQL, xác minh hai ghế Admin, chính sách Gmail, thu hồi phiên, quyền đọc và ghi giữa khách và thành viên.
2. Hai phiên trình duyệt kiểm tra nhóm chung, DM, kết bạn, chặn, thông báo, tường, tặng Coin đồng thời và Studio. Kiểm tra màn hình thật và tương phản sáu bảng màu.
3. Kiểm định game, kinh tế và bản đồ theo ma trận 20 module. Giữ mở cách hiểu hai chế độ multiplayer, điều kiện nhân vật và phạm vi bản đồ. Sau từng giai đoạn cập nhật checkpoint, bằng chứng và ZIP.

## 60.1 · Ghép cặp hoa lê
Giữ nguyên bản ứng dụng alpha.59, 046 và logic chia bài. Mặt úp dùng hoa văn chung. Mặt mở là tám hình SVG có tên tiếng Việt. Đã ghép có dấu tích. Đếm riêng cặp và lần lật. Không cộng XP hay Coin. Đọc HUONG_DAN_AGENT.md để tách hai worktree.
