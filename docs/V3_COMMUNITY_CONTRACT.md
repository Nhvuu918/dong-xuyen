# Đông Xuyên V3.0 — Community Platform Contract (Iteration 15)

## Scope

Iteration 15 adds the first integrated community layer on top of the 14E Core/CMS release. It is a fresh V3 schema extension, not a migration for the legacy LPTV database.

## User lifecycle and system hall

- A user becomes a community member only after Supabase Auth confirms the email and the account is not banned.
- Migration backfill provisions profiles and membership for already-verified accounts.
- An `auth.users` trigger provisions a profile and adds newly verified accounts to the single `system_key='main'` conversation.
- The system hall cannot be left through the member RPC.
- System-hall notifications default to muted to avoid generating an unbounded notification fan-out; members can opt in per conversation.

## Conversation model

- `direct`: exactly one stable conversation key per unordered user pair. Starting the conversation reactivates the two memberships if one side previously left.
- `group`: private group, owner/admin/member roles, maximum 50 active members, member invitations/removal, owner-managed admin roles, mute/unmute, leave flow, owner transfer on owner departure.
- `system`: one mandatory community hall.
- Messages are text-only in this release, up to 4,000 Unicode characters. Message editing/recall is limited to the sender's own message within 15 minutes; Admin recall is limited to conversations the Admin belongs to. Attachments, voice/video, and message search are future work.

## Social graph and safety

- Friend requests are pair-unique and can be accepted/rejected by the recipient.
- Blocking is bilateral for search/direct messaging and removes an existing friendship; it does not silently remove users from shared groups.
- Community reports support user, message, and conversation targets. Admin review status is recorded with reviewer and timestamp.
- Presence is a best-effort heartbeat (60 seconds) and visible only to accepted friends or members sharing a conversation.
- Member profile fields exposed to active users are display name, quote, bio, avatar and cover paths. Email and Auth metadata are never exposed by community RPCs.

## Security

- Community tables use RLS and FORCE RLS.
- Direct client writes to conversations, memberships, messages, friendships, notifications, reports and presence are denied. Mutations go through narrowly scoped security-definer RPCs with `search_path=''` and active-session checks.
- Realtime message events are added to `supabase_realtime`; the same message SELECT policy governs event visibility.
- Member image uploads pass through a same-origin server route, verify JPEG/PNG/WebP signatures, enforce a 5 MiB limit and a 30-per-hour per-user reservation quota. The service-role key is server-only.
- `dx-member-media` is a public bucket intended only for profile pictures/covers, not private documents.

## Routes

- `/community`: conversation list, member search, friends, friend requests, group creation.
- `/community/[id]`: member-only chat, realtime refresh, read state, group settings/member management, leave, mute/unmute, report.
- `/members/[id]`: public-to-members profile view, direct message, friend request, block and report.
- `/studio/community`: Admin moderation queue.
- `/account`: profile details, avatar and cover upload.

## Migration order

Apply migrations 001–007, then `202612170008_community_platform.sql` to a disposable fresh V3 Supabase project. Do not apply to legacy LPTV without schema reconciliation and rehearsed data migration.
