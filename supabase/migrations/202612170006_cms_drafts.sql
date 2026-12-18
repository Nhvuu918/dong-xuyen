-- Iteration 14D.3: durable per-admin home drafts. Fresh V3 schema only.
begin;
create table dx_private.cms_drafts (
 actor_id uuid not null references auth.users(id) on delete cascade,
 content_key text not null check (content_key = 'home'),
 payload jsonb not null check (jsonb_typeof(payload) = 'object'),
 base_revision bigint,
 updated_at timestamptz not null default now(),
 primary key (actor_id, content_key),
 check (octet_length(payload::text) <= 32768)
);
alter table dx_private.cms_drafts enable row level security;
alter table dx_private.cms_drafts force row level security;
revoke all on dx_private.cms_drafts from public, anon, authenticated;

create function public.dx_save_home_draft(p_payload jsonb, p_base_revision bigint)
returns timestamptz language plpgsql security definer set search_path = '' as $$
declare v_updated timestamptz;
begin
 if auth.uid() is null or not dx_private.dx_actor_active()
    or not exists(select 1 from dx_private.admin_slots where user_id = auth.uid()) then
   raise exception 'forbidden' using errcode='42501';
 end if;
 if p_payload is null or jsonb_typeof(p_payload) <> 'object' or octet_length(p_payload::text) > 32768 then
   raise exception 'invalid payload' using errcode='22023';
 end if;
 if exists(
   select 1 from unnest(array['name','han','slogan','quote','logo','eyebrow','discover','sectionHeading','footer']) as k
   where jsonb_typeof(p_payload->k) is distinct from 'string'
      or length(btrim(p_payload->>k)) = 0
      or length(p_payload->>k) > case when k='quote' then 1000 when k='logo' then 2048 else 200 end
 ) then raise exception 'invalid text' using errcode='22023'; end if;
 if p_payload->>'logo' <> '/pear-blossom.svg' then raise exception 'media upload not enabled' using errcode='22023'; end if;
 if jsonb_typeof(p_payload->'sections') is distinct from 'array' then
   raise exception 'invalid sections' using errcode='22023';
 end if;
 if jsonb_array_length(p_payload->'sections') > 12 then
   raise exception 'invalid sections' using errcode='22023';
 end if;
 if exists(select 1 from jsonb_array_elements(p_payload->'sections') s
      where jsonb_typeof(s->'title') is distinct from 'string'
         or jsonb_typeof(s->'description') is distinct from 'string'
         or length(btrim(s->>'title')) not between 1 and 100
         or length(btrim(s->>'description')) not between 1 and 500) then
   raise exception 'invalid sections' using errcode='22023';
 end if;
 insert into dx_private.cms_drafts(actor_id,content_key,payload,base_revision,updated_at)
 values(auth.uid(),'home',p_payload,p_base_revision,now())
 on conflict(actor_id,content_key) do update set payload=excluded.payload,base_revision=excluded.base_revision,updated_at=excluded.updated_at
 returning updated_at into v_updated;
 return v_updated;
end $$;

create function public.dx_get_home_draft()
returns table(payload jsonb, base_revision bigint, updated_at timestamptz)
language plpgsql security definer set search_path = '' as $$
begin
 if auth.uid() is null or not dx_private.dx_actor_active()
    or not exists(select 1 from dx_private.admin_slots where user_id=auth.uid()) then
   raise exception 'forbidden' using errcode='42501';
 end if;
 return query select d.payload,d.base_revision,d.updated_at from dx_private.cms_drafts d
  where d.actor_id=auth.uid() and d.content_key='home';
end $$;

create function public.dx_delete_home_draft()
returns void language plpgsql security definer set search_path = '' as $$
begin
 if auth.uid() is null or not dx_private.dx_actor_active()
    or not exists(select 1 from dx_private.admin_slots where user_id=auth.uid()) then
   raise exception 'forbidden' using errcode='42501';
 end if;
 delete from dx_private.cms_drafts where actor_id=auth.uid() and content_key='home';
end $$;

-- Successful publication consumes only the publishing Admin's own draft.
create or replace function public.dx_publish_home(p_payload jsonb,p_expected_revision bigint)
returns bigint language plpgsql security definer set search_path='' as $$
declare v_revision bigint;
begin
 if not dx_private.dx_actor_active()
    or not exists(select 1 from dx_private.admin_slots where user_id=auth.uid()) then
   raise exception 'forbidden' using errcode='42501';
 end if;
 v_revision := dx_private.dx_publish_home_internal(p_payload,p_expected_revision);
 delete from dx_private.cms_drafts where actor_id=auth.uid() and content_key='home';
 return v_revision;
end $$;

revoke all on function public.dx_save_home_draft(jsonb,bigint) from public,anon,authenticated;
revoke all on function public.dx_get_home_draft() from public,anon,authenticated;
revoke all on function public.dx_delete_home_draft() from public,anon,authenticated;
revoke all on function public.dx_publish_home(jsonb,bigint) from public,anon,authenticated;
grant execute on function public.dx_save_home_draft(jsonb,bigint) to authenticated;
grant execute on function public.dx_get_home_draft() to authenticated;
grant execute on function public.dx_delete_home_draft() to authenticated;
grant execute on function public.dx_publish_home(jsonb,bigint) to authenticated;
commit;
