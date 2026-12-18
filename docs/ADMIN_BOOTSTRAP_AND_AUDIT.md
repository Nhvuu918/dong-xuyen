# Two-Admin bootstrap and audit trail

## Equal Admin model

ĐÔNG XUYÊN has exactly two equal Admin seats (`slot=1` and `slot=2`). Neither seat is a Super Admin, and neither Admin can grant themselves or another account additional seats through the application. Both seats receive the same Studio permissions through the same `dx_is_admin()` check.

## One-time bootstrap

1. Create the two intended accounts through the normal registration flow.
2. Confirm both email addresses using Supabase Auth.
3. Open `supabase/bootstrap/assign_two_admins.sql` and replace the two email placeholders with the exact, distinct addresses.
4. Review the two addresses with the project owner, then run the script as the database operator (`postgres`) in the SQL Editor for the correct project.
5. Confirm the script reports both seats assigned and that `/api/ready` reports the exact current release as ready.

The bootstrap script is deliberately idempotent for the exact existing pair. It refuses to overwrite any different existing assignment. It never asks for passwords, service-role keys, or browser tokens. Do not turn this script into a public RPC or ship actual Admin email addresses in the repository.

If an Admin account must be replaced, use a separately reviewed operator-only change with a backup and an explicit maintenance window. Do not clear or reassign seats casually: existing audit rows preserve the actor UUID and the slot number held at the time of the action.

## Audit trail

`dx_private.dx_admin_audit_events` records Admin-originated inserts, updates and deletes on the homepage publication, CMS drafts, Media Library registry, map places/events, game catalog, store categories/products/promotions, community report moderation and notification campaigns.

The audit log intentionally stores only actor UUID, seat number, operation, target table, a stable target key, transaction ID and timestamp. It does not copy message bodies, report details, email addresses, product descriptions, coin amounts or other row contents.

Both Admin seats can read the same paginated history through `public.dx_admin_audit_list`. The audit table has FORCE RLS, no direct client grants, and database triggers that reject UPDATE, DELETE and TRUNCATE. The application exposes it at `/studio/audit`.

## Retention and rollback

Audit events are append-only during normal application operation. Define a retention/export policy before production launch. The Iteration 51 rollback drops the audit table; export and verify any required audit history before executing that rollback. Rollback never changes Admin seat assignments.
