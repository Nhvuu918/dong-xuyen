# LỤC PHONG THIÊN VŨ — Patch 02
## Image Integrity & Live Image

**Version:** v0.3-WORKING-P02  
**Status:** Design complete draft; NOT implemented; NOT PostgreSQL-tested; NOT accepted.  
**Scope:** R2 image version tables, profile pointers, character portrait pointer, identity snapshots and Storage contract.  
**No change:** V2.7, 20 modules, All Consent, Dual Approval, Pending Character, Exact Gmail, Live Image.

## 1. Canonical objects retained
Do not create duplicate tables or enums. Retain exactly one canonical definition each:
- `profile_image_versions`
- `character_image_versions`
- `profile_public`
- `characters`
- `content_identity_snapshots`

The R2 main body and Appendix A5 both define `content_identity_snapshots`; Patch 03 must consolidate to one DDL definition and preserve the same composite FKs.

## 2. Image version state machine
| Current | Allowed next state | Meaning |
|---|---|---|
| `staged` | `active` | trusted validation passed and object promoted |
| `staged` | `quarantined` | validation failed or suspicious content |
| `active` | `archived` | no longer current; retained for historical fallback |
| `active` | `quarantined` | security/integrity issue; deny serving |
| `archived` | none | terminal retained historical version |
| `quarantined` | none | terminal deny-serve state |

`archived` and `quarantined` are terminal in this patch. Reinstatement must create a new version and object path, never reactivate a suspect or archived object.

## 3. Pointer integrity
### Profile
- Avatar pointer must reference same `account_id`, `image_kind='avatar'`, `status='active'`.
- Cover pointer must reference same `account_id`, `image_kind='cover'`, `status='active'`.
- Existing composite FKs enforce ownership; trigger enforces semantic kind and state.

### Character
- `characters.current_portrait_version_id` must reference same `character_id`, status `active`.
- Existing composite FK enforces ownership; trigger enforces state.

### Race prevention
The trigger pair must be exercised under concurrent sessions. Pointer-setting and version-state transitions need a common lock protocol in RPC:
1. Lock owning profile/character row.
2. Lock image-version row.
3. Re-read pointer/status after locks.
4. Update pointer/status.
5. Commit both changes in one transaction.

A trigger that checks `EXISTS` without a common lock protocol is not sufficient to prove race freedom. Patch 04 must implement this protocol and concurrency tests must verify it.

## 4. Metadata immutability
After insert, these fields are immutable:
- IDs and owner (`account_id` / `character_id`)
- image kind
- version number
- bucket and object path
- MIME, size and checksum
- creator and creation timestamp

Only `status` may transition according to the state machine. A version currently referenced by a live pointer cannot be archived or quarantined. Physical DELETE is denied; cleanup is a separately audited Storage operation after proving no snapshot or legal retention reference exists.

## 5. Trusted upload pipeline
1. Authenticated RPC reserves an upload intent and unique version number.
2. Upload goes to a private staging location with `upsert=false`.
3. Trusted worker reads actual bytes; does MIME sniffing, decode validation, dimension checks, size checks and SHA-256.
4. Worker copies/promotes to a fresh immutable final path; it never overwrites.
5. Database row is created/activated through a server-only RPC after validation.
6. Pointer is switched transactionally.
7. Old image may be archived only after pointer is moved and all retention constraints are checked.
8. Failed/abandoned staging objects are removed by a separate cleanup worker after a grace period and audit.

Browser-supplied MIME, size and checksum are hints only, not proof.

## 6. Storage and privacy
- Member-controlled avatar/cover: private bucket even if currently public. Current profile visibility is checked before minting each signed URL.
- Character catalog portrait: public bucket may be used if the catalog asset is intended for everyone.
- Signed URL is a bearer credential until expiry. Proposed TTL: 60–300 seconds. This is a design target, not an instantaneous revocation guarantee.
- Do not store signed URLs in PostgreSQL; store `bucket_id` + `object_path`.
- Public bucket reads bypass Storage RLS. Changing a profile from public to private does not revoke already distributed public object URLs.
- For highly sensitive images, use a session-aware proxy that checks current account/session/visibility on each request.
- Cache immutable public catalog objects for long periods. Do not cache private signed URLs beyond their TTL; use conservative private response cache headers.

## 7. Live Image semantics
Identity remains immutable:
`account_id + assignment_id + character_id + account_display_name_snapshot + character_name_snapshot`.

Image resolution:
- Account avatar: current `profile_public.avatar_image_version_id` if it exists and remains active.
- Character portrait: current `characters.current_portrait_version_id` for the snapshot's `character_id`.
- Historical author identity must never be resolved through the character's current owner.
- If a user deliberately clears the current avatar pointer (`NULL`), show default avatar; do not restore captured avatar.
- If a non-null pointer's object is unavailable/corrupt, fallback to captured snapshot image only if that version is not quarantined and policy allows it; otherwise default.
- Quarantined images must never be served.
- Archived images may be served only as an explicitly allowed historical fallback; never as current pointers.

## 8. Snapshot capture and immutability
`content_identity_snapshots` is append-only:
- INSERT only through a server-side capture RPC.
- `account_id` is derived from `auth.uid()`, never trusted from browser.
- RPC validates current active session and account state.
- RPC locks profile + current assignment + character in the global lock order.
- It captures account display name, character name, `assignment_id`, `character_id`, current avatar version and current portrait version from database rows.
- Composite FKs tie snapshot to the exact assignment/account/character and exact image owner.
- UPDATE/DELETE prohibited. Content records reference snapshot using `(snapshot_id, account_id)` composite FK.

Historical snapshots can reference archived image versions for fallback. A quarantined version is not served. Physical object deletion requires a retention-aware cleanup workflow; FK `ON DELETE RESTRICT` is necessary but not sufficient if object deletion is performed directly in Storage.

## 9. SQL design artifact
See `PATCH02_Image_Integrity_Live_Image_DESIGN_ONLY.sql` in the source project history.
Important limitations:
- This is a trigger/guard design fragment, not a complete migration.
- Existing R2 table/type names and enum labels must be confirmed against canonical DDL.
- The pointer/status concurrency protocol is assigned to Patch 04.
- Grants and Storage policies are coordinated with Patch 05.
- No SQL was executed against PostgreSQL; no tests are marked PASS.

## 10. QA matrix
| ID | Test | Expected result | Status |
|---|---|---|---|
| P02-01 | Avatar points to image belonging to another account | FK/trigger rejects | NOT TESTED |
| P02-02 | Avatar points to `image_kind='cover'` | Reject | NOT TESTED |
| P02-03 | Cover points to `image_kind='avatar'` | Reject | NOT TESTED |
| P02-04 | Avatar/cover pointer selects staged image | Reject | NOT TESTED |
| P02-05 | Character points to portrait of another character | FK rejects | NOT TESTED |
| P02-06 | Character pointer selects staged image | Reject | NOT TESTED |
| P02-07 | Archive currently referenced profile image | Reject | NOT TESTED |
| P02-08 | Quarantine currently referenced character portrait | Reject | NOT TESTED |
| P02-09 | Change image owner/kind/path/checksum after insert | Reject | NOT TESTED |
| P02-10 | Reactivate archived/quarantined image | Reject | NOT TESTED |
| P02-11 | Delete image-version metadata row | Reject | NOT TESTED |
| P02-12 | Update/delete identity snapshot | Reject | NOT TESTED |
| P02-13 | Insert snapshot with mismatched assignment/account/character | Composite FK/trigger rejects | NOT TESTED |
| P02-14 | Client attempts direct snapshot INSERT | Permission denied | NOT TESTED |
| P02-15 | Clear avatar pointer intentionally | Default avatar; no resurrection | NOT TESTED |
| P02-16 | Profile visibility changes to private | New signed URL denied; old URL expires by TTL | NOT TESTED |
| P02-17 | Quarantined fallback image requested | Deny; default placeholder | NOT TESTED |
| P02-18 | Concurrent pointer switch vs archive/quarantine | Exactly one safe serialized outcome | NOT TESTED |

## 11. Open integration items
- Patch 04: implement common lock protocol for pointer switch and image state transitions.
- Patch 05: exact grants, RLS, Storage policies, RPC EXECUTE grants, role ownership.
- Patch 03: canonical one-time DDL and remove duplicate snapshot definition.
- Staging: verify enum labels, trigger compilation, Supabase Storage semantics, signed URL TTL and cache behavior.

## 12. Patch 02 conclusion
**DESIGN COMPLETE – DRAFT. NOT IMPLEMENTED. NOT TESTED. NOT ACCEPTED.**
