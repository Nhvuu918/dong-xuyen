-- Additive prototype for a fresh V3 database. Review against legacy schema before applying.
begin;
create table public.site_public_content (
 id text primary key check (id = 'home'),
 payload jsonb not null check (jsonb_typeof(payload) = 'object'),
 published_at timestamptz not null default now()
);
alter table public.site_public_content enable row level security;
alter table public.site_public_content force row level security;
revoke all on public.site_public_content from public, anon, authenticated;
grant select on public.site_public_content to anon, authenticated;
create policy published_read on public.site_public_content for select to anon, authenticated using (true);
-- No client write policy. Future Studio publishes via audited privileged RPC.
commit;
