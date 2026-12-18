# Business decisions and invariants — immutable baseline

## 1. Five binding decisions
| Decision | Required behavior |
|---|---|
| **All Consent** | Every account affected by a transfer must consent to the same exact proposal version and hash. No partial transfer. |
| **Dual Approval** | Two distinct Super Admins, occupying the two fixed slots, must approve privileged Super Admin changes. |
| **Pending Character** | Unlocking an account without a character leaves it in `pending_character` until Admin assigns an available character. |
| **Exact Gmail / Exact Address** | Normalize case/whitespace as specified, but do not merge Gmail dot aliases, `+tag` aliases, or other distinct addresses automatically. |
| **Live Image** | Old content can display the current image according to policy, but historical author identity must remain fixed. |

## 2. Account-centric architecture
- `account_id` is the persistent human/member identity.
- `character_id` is the roleplay identity and may be transferred.
- `assignment_id` identifies one specific ownership period.
- Posts, comments, messages, points, badges, achievements, and personal history belong to the account.
- A snapshot preserves account display name, character name, and assignment at content creation time.
- Never move private/personal data from one account to another when a character changes owner.

## 3. Ownership invariants
1. A member account has at most one current character assignment.
2. A character has at most one current owner.
3. Every active member account must have exactly one current character assignment.
4. A non-active member account must have no current character assignment.
5. Historical assignments are append-only/immutable except for the one-time closure of an open assignment.
6. Do not physically delete assignment history.
7. Do not permit partial multi-account transfer.
8. All transfers execute atomically.
9. Use deterministic lock ordering for transactions touching multiple accounts/characters.
10. Database constraints/triggers/RPCs enforce invariants; frontend validation is not sufficient.

## 4. Lock/unlock invariants
- Locking releases the character but preserves account data.
- The old character may be assigned to someone else.
- Unlocking must not reclaim a character that is no longer available.
- If no new character is assigned, account state is `pending_character`.
- App authorization must be blocked immediately in the application/database layer.
- Supabase Auth refresh-token/session revocation behavior must be implemented only according to verified provider capabilities; never claim full revocation without proof.

## 5. All Consent / proposal versioning
- Proposal payload is canonicalized on the server.
- SHA-256 proposal hash is calculated server-side.
- Consent records are tied to proposal ID, version, and hash.
- Any proposal change creates a new version and hash.
- Consent from a superseded proposal cannot approve the new proposal.
- Consent events are auditable; do not erase prior decisions.
- A missing consent, rejected consent, revoked consent, stale hash, or changed participant set prevents execution.

## 6. Dual Approval
- Exactly two fixed slots: slot 1 and slot 2.
- Both approvals must be from distinct authorized Super Admin accounts.
- A single Super Admin cannot fill both slots.
- Approval must bind to the exact request/proposal hash.
- One Super Admin cannot unilaterally remove or demote the other.
- Recovery must preserve dual-control protections; do not invent a single-operator bypass.

## 7. Exact Gmail / OAuth
- Normalize casing as explicitly defined.
- Do not automatically merge aliases or identities based solely on matching email strings.
- Verify provider identity and ownership before linking OAuth identities.
- Never trust browser-supplied account IDs, actor IDs, or character IDs for authorization.

## 8. Live Image / historical identity
- Historical author identity resolves through stored `account_id + assignment_id + character_id + name snapshots`, not current character owner.
- Image version pointers must be owner- and kind-correct and active.
- Quarantined images must never be served.
- Archived image fallback is permitted only under explicit retention/policy rules.
- Clearing a current avatar pointer intentionally should show the default avatar; do not resurrect a captured old avatar.
- Do not store signed URLs in PostgreSQL; store bucket and object path.

## 9. Audit and concurrency
- Important admin/security operations require append-only audit logs.
- Transactions must be safe under concurrent requests.
- Use idempotency keys for retryable business commands.
- Outbox events require leases, retry, worker fencing, idempotent handling, and dead-letter/reconciliation behavior.
- Never mark a background task complete if the worker's lease/fencing token is stale.
