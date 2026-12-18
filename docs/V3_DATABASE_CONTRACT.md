# Đông Xuyên • 东川 — Iteration 12
Status: logical database design, not executable migration. V3 overrides V2.7 where explicitly changed.

## Identity and migration mapping
| Existing entity | V3 treatment |
|---|---|
| auth.users / profiles | Retain canonical UUID; verified email activates new account |
| profile_public | Independent display name, bio, avatar, cover; explicit visibility |
| account_sessions | Retain session-to-user binding and revocation |
| account_status_events / account_approval_events | Preserve history; stop new approval events |
| characters / assignments / transfer tables | Archive read-only after dependency audit; no new assignments |
| content_identity_snapshots | Preserve historical references; new snapshots account-centric, assignment nullable or separate versioned schema |
| super_admin_slots / RBAC | Preserve two equal seats and dual approval for seat changes |
| image versions / intents / outbox / audit | Retain security contracts |

Legacy pending_approval and pending_character: verified accounts may transition to active after inventory and explicit migration review; locked/rejected accounts must not be silently reactivated. Unverified accounts remain restricted. Existing active accounts preserve UUID and history. No DROP or CASCADE before dependency inventory.

## Logical relations (proposed names, not confirmed physical schema)
- chat_groups(id UUID PK, kind system/user, owner_id FK profiles nullable only for system, title, created_at). Unique partial index on kind for system group. System group cannot be deleted or renamed by members.
- chat_group_members(group_id FK, account_id FK, role, joined_at, left_at); composite PK. System membership provisioned idempotently upon activation; no voluntary exit. Lock does not erase membership.
- chat_threads(id, kind direct/group, group_id unique nullable); direct pair canonicalized by sorted account UUIDs and unique pair; group thread references group. Direct pair creation server-side only.
- chat_messages(id, thread_id FK, sender_id FK, client_nonce, body, created_at, deleted_at); unique(sender_id, client_nonce); index(thread_id, created_at, id). Server derives sender. No public reads.
- game_matches(id, game_key, mode, state, rules_version, finalized_at); game_participants(match_id, account_id, result); server finalizes once. Guest solo play has no persistent wallet rewards.
- reward_ledger(id, account_id, asset XP/coin, delta bigint, source_type, source_id, created_at); unique(account_id, asset, source_type, source_id); append-only. Wallet balance maintained transactionally, nonnegative coins; leaderboard derived from validated XP. No real-money conversion.
- Commerce and map schema deferred pending scope; no coupling to game wallet.

## Authorization contract
Anonymous: public content and eligible local solo games only. Authenticated but unverified or locked: no member actions. Active member: own profile changes via allowlisted fields, thread reads only for participants, send only to authorized thread, group creation via RPC. Admin: same ordinary permissions across both seats; moderation via audited scoped RPC, not blanket private chat reads. No direct client writes to role, status, ledger, membership or audit. Enable RLS on exposed tables; revoke default grants; SECURITY DEFINER functions use fixed search_path, qualified names, explicit grants and actor from auth.uid(). Realtime must enforce equivalent access; existing subscriptions require revocation testing.

## Atomic operations
Activation: verify trusted Auth email state, lock account, reject locked/rejected transition, upsert profile and system membership, append status event/outbox once, commit. Lock: lock account, update status, revoke app sessions, append audit/outbox; Auth revocation asynchronous and separately verified. Group creation: lock active actor, create group/thread/owner membership atomically. Reward: lock match then wallet rows in sorted account order, verify result and rules, insert unique ledger events, update balances, finalize once. Retry returns existing result; conflicting idempotency payload rejected.

## Migration sequence and rollback
1. Obtain actual cumulative SQL and staging database; inventory columns, constraints, triggers, functions, policies, grants, publications and dependent views.
2. Backup and restore rehearsal; capture counts and identity references.
3. Add compatible structures and RPCs; backfill in batches; verify membership uniqueness and snapshot integrity.
4. Switch account authorization and UI together behind release gate; stop legacy approval/assignment writers; reconcile pending accounts explicitly.
5. Archive legacy tables only after dependency and retention checks. Rollback before cutover by disabling new paths; after new writes, prefer forward fix or tested reconciliation, never blindly restore over user data.

## Iteration 14E additions

- `dx_private.media_assets`: private registry for public brand image objects. RLS + FORCE RLS; no direct `anon`/`authenticated` table grants.
- `dx-site-media`: public-read bucket for public brand imagery only; upload is performed by a server route after verifying the current Admin, not by direct browser Storage writes.
- `public.dx_register_media_asset`, `public.dx_list_media_assets`, `public.dx_archive_media_asset`: narrow Admin-only RPCs.
- `dx_private.dx_normalize_home_payload`: validates and normalizes media references, homepage fields, sections, and default appearance values before draft persistence/publication.
- Advisory transaction lock `78120315` serializes draft saves, publication, and media archive to prevent reference/archive races.
- Migration 007 is additive only for a fresh V3 chain. Do not apply to the legacy database without reconciliation and rehearsal.
