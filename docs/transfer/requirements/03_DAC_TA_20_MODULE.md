# Phạm vi 20 module — baseline đầy đủ + lớp cập nhật V3
Phần danh mục phía dưới được giữ nguyên từ V2.7 để không mất tính năng. Áp dụng `02_YEU_CAU_HIEN_HANH_V3.md` trước khi triển khai; các chi tiết nhân vật, map và phân quyền cũ có điều kiện.

| Module | Cập nhật V3 hoặc yêu cầu đối chiếu |
|---|---|
| 01–03 | Giữ identity tài khoản độc lập; kiểm tra lại invariant bắt buộc nhân vật theo V3 |
| 04–05 | Giữ hồ sơ, social, lịch sử và quyền riêng tư |
| 06 | Chat 1:1 + nhóm chính tự động + nhóm tự tạo; các phòng cũ là baseline |
| 07–08 | Giữ Moments/confession và kiểm duyệt |
| 09–10 | Map và thư viện cần đối chiếu yêu cầu nhân vật/map mới; không tạo dữ liệu giả |
| 11–13 | Khách chơi game đơn; thành viên nhiều người; điểm/leaderboard/tiền ảo; không tiền thật |
| 14–15 | Thiết kế Á Đông hiện đại, thanh lịch, không rối; Live Image nếu tương thích |
| 16–17 | Hai Admin ngang quyền; kiểm tra các vai trò cũ, giữ audit và report |
| 18 | Khách xem public + game đơn; không đọc DM hoặc dữ liệu riêng tư |
| 19–20 | Stack cũ là lựa chọn baseline, kiểm tra repository thực tế trước khi đổi |

---

# LỤC PHONG THIÊN VŨ — PRODUCT SPEC V2.7
## Full 20-module functional map

**Architecture direction:** Option B — modular functional architecture.  
**Important:** Do not introduce the Wolvesville/Ma Sói game as a product module. V2.7 explicitly says not to include Ma Sói.

# I. ACCOUNT AND CHARACTER SYSTEM

## Module 01 — Account and authentication
- Registration using `@gmail.com` addresses.
- Email verification.
- Login with Gmail and password.
- Password recovery by email.
- New registration enters Admin approval queue.
- Manage login sessions and devices.
- Sign out all devices.
- Notify users about suspicious account activity.

## Module 02 — Character management
- One account may own at most one character at a time.
- One character may have at most one current owner.
- Character registration.
- Character changes require Admin approval.
- Preserve complete character assignment/transfer history.
- Queue character-change requests.
- Detect reciprocal/two-way exchange requests.
- Support multi-character/multi-account transfers as one transaction.
- Never permit duplicate current ownership.

## Module 03 — Account lock and unlock
When an Admin locks an active account:
- Lock the account.
- Revoke/block application access.
- Release its current character to the available character pool.
- Allow another eligible member to request the released character.
- Preserve the locked member's personal data and community history.

When unlocking:
- If no character is available, use `pending_character`.
- Admin must assign a new available character before the account returns to active use.
- Do not restore the old character automatically if it has since been assigned to someone else.

Data that must remain attached to the account through lock/unlock or character change:
- Activity history.
- Posts and comments.
- Friends/follows.
- Messages and chat history.
- Wall/profile data.
- Badges.
- Points and achievements.

Identity in historical messages/posts must not be rewritten when a character changes owner. Account identity and character identity are distinct.

# II. COMMUNITY SYSTEM

## Module 04 — Member profiles and OC Wall
- Avatar, cover image, profile background.
- Character introduction.
- Posts, comments, reactions.
- Photo/video albums.
- Activity timeline.
- Achievements and badges.
- Friends list.
- Privacy controls.

## Module 05 — Social network
- Friend requests.
- Following.
- Character tagging.
- Share posts.
- Save posts.
- Polls.
- Interaction notifications.
- Block members.
- Report content.

## Module 06 — Chat system
- Main public hall.
- Eight novel-specific chat rooms.
- Faction/organization chat rooms.
- Private messages.
- Send images, videos, files, and voice messages.
- Reply, reactions, forward, pin.
- Message search.
- Online status.
- Custom chat wallpaper.
- Sync wallpaper between two users when configured.
- Reporting and moderation.

## Module 07 — Moments
A quick photo-sharing feature inspired by Locket:
- Capture and send quickly.
- Share with close friends or groups.
- Photo reactions/replies.
- Reactions.
- 24-hour timeline.
- Archive.
- Privacy controls.
- Mobile home-screen widget is a later mobile-phase feature.

## Module 08 — Confession and private hall
- Confession area.
- Private halls.
- Anonymous confession submission.
- Admin moderation before publication.
- Comments and reactions.
- Separate community rules.
- Members cannot freely change group background or group character settings.
- Report violations.

# III. LỤC PHONG THIÊN VŨ WORLD

## Module 09 — Sơn Hà Đồ
- Interactive map for the eight novel universes.
- Factions and organizations.
- Characters belonging to factions/organizations.
- Relationships: master/disciple, fellow sect members, allies, enemies.
- Zoom and pan.
- Animated clouds, rivers, lighting, and atmosphere.
- Select a faction to see its details.
- Select a character to open the character profile.
- Clearly distinguish canon relationships from community-created relationships.

## Module 10 — Eight novel library
Each novel has:
- Introduction page.
- Character directory.
- Factions and organizations.
- Members currently assigned to characters.
- Dedicated chat room.
- Activity board.
- Events and missions.

# IV. ENTERTAINMENT AND GAMES

## Module 11 — Du Ngoạn
Games specified:
| Game | Players |
|---|---:|
| Tiến lên miền Nam | 2–4 |
| Phỏm | 2–4 |
| Mậu binh | 2–4 |
| Cờ cá ngựa | 2–4 |
| Cờ tỷ phú | 2–6 |
| Domino | 2–4 |

Room features:
- Create room with code.
- Join by room code.
- Invite friends.
- Room owner manages players.
- Spectator mode.
- In-room chat.
- Match history.

Two modes:
1. Free play.
2. Play using Du Ngoạn points.

Betting rules:
- User enters a point wager, subject to balance and system limits.
- All players confirm before the match starts.
- Points are held in an escrow/pot.
- Server verifies the result before payout.
- Valid cancellation refunds the points.
- No real money, deposits, or withdrawals.

## Module 12 — Lục Phong Ỷ Lâu
- Sudoku.
- Chess against AI.
- Chess against another person.
- Chinese chess.
- Flashcards.
- Upload PDF vocabulary material.
- Matching.
- Quizzes.
- Fill-in-the-blank.
- Logic games.
- Daily challenges.

## Module 13 — Ấn Ký Thiên Vũ
- Daily streak badges.
- Intelligence badges.
- Learning badges.
- Community badges.
- Roleplay badges.
- Special badges.
- XP.
- Activity statistics.
- Leaderboards.

Different point categories must remain separate. Betting points must not affect achievement/XP points.

# V. PERSONALIZATION AND UI

## Module 14 — Theme library
Initial theme concepts:
- **Vân Mặc:** ink, antique paper, pale gold.
- **Nguyệt Khuyết:** night blue, moonlight, cold silver.
- **Xích Vũ:** deep red, amber, aged bronze.
- **Thanh Sơn:** landscape, pale jade, moss green.

Users can:
- Customize colors.
- Select backgrounds.
- Adjust opacity.
- Select frames.
- Switch light/dark mode.
- Apply a system-wide theme.
- Override theme separately for chat and OC Wall.

## Module 15 — Image management
- Reuse suitable assets from the old Git reference where licensing/rights permit.
- Find additional landscape, texture, and background images from appropriate sources.
- Track copyright and source.
- Upload avatars and cover images.
- Generate thumbnails.
- Synchronize avatars throughout the system.
- Customize chat and profile backgrounds.

# VI. ADMIN AND SAFETY

## Module 16 — Admin console
- Two equal Super Admins.
- Regular Admins.
- Moderators.
- Approve members.
- Approve/assign characters.
- Lock/unlock accounts.
- Manage chat rooms.
- Manage games.
- Manage points.
- Manage badges.
- Manage data.
- Export Excel/CSV.
- Audit logs.
- Public Admin contact information.

## Module 17 — Anonymous violation reports
- Report members.
- Report posts.
- Report comments.
- Report messages.
- Report game cheating.
- Report rule violations.
- Attach image evidence.
- Track processing status.
- Admin receives and assigns cases.
- Reporter identity is hidden from the reported person and community.

## Module 18 — Visitor account
- Visitor character: **Thịnh Linh Uyên**.
- View the eight novels.
- View factions.
- View Sơn Hà Đồ.
- View public chat rooms.
- View games.
- No admin rights.
- Cannot modify real data.
- Cannot read members' private messages.
- This is a separate visitor identity; it must not occupy a real member character assignment.

# VII. PLATFORM AND DELIVERY

## Module 19 — Infrastructure
| Component | Planned technology |
|---|---|
| Website | Next.js |
| UI/application language | TypeScript |
| Database | Supabase PostgreSQL |
| Authentication | Supabase Auth |
| Realtime chat | Supabase Realtime |
| Images/files | Supabase Storage |
| Map | SVG + D3.js |
| Chess engine | Stockfish |
| Initial deployment | Vercel |
| Source control | GitHub |

## Module 20 — Mobile application
- Responsive website.
- PWA.
- iOS app.
- Android app.
- Test APK.
- Push notifications.
- Moments.
- Chat.
- Data synchronization.

# VIII. Suggested delivery phases
1. **Foundation:** Modules 01, 02, 03, 19.
2. **Community:** Modules 04, 05, 06, 08.
3. **World:** Modules 09, 10, 14, 15.
4. **Entertainment:** Modules 11, 12, 13.
5. **Completion:** Modules 07, 16, 17, 18.
6. **Release:** Module 20.

# IX. Acceptance standards for every module
- Beautiful, coherent, non-cluttered UI.
- Vietnamese language.
- Every button has a real, clear response.
- Prevent duplicate actions.
- No data loss on recoverable failures.
- Server-side authorization; never rely only on frontend.
- Responsive mobile layout.
- Smooth animation with reduced-motion support.
- Error-path testing.
- Backup and recovery strategy.

A module is not complete just because its UI renders. Verify actions, persistence, permissions, and failure cases.
