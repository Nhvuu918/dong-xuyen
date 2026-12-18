-- Fresh V3 prototype only; do not apply to legacy without reconciliation.
begin;
create schema if not exists dx_private;
revoke all on schema dx_private from public, anon, authenticated;
create table dx_private.admin_slots(slot smallint primary key check(slot in (1,2)), user_id uuid unique not null references auth.users(id) on delete restrict);
create table dx_private.cms_revisions(id bigint generated always as identity primary key, actor uuid not null references auth.users(id), payload jsonb not null, created_at timestamptz not null default now());
revoke all on all tables in schema dx_private from public, anon, authenticated;
alter table public.site_public_content add column revision bigint references dx_private.cms_revisions(id);
create function public.dx_publish_home(p_payload jsonb,p_expected_revision bigint) returns bigint
language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := auth.uid(); v_current bigint; v_new bigint;
begin
 if v_actor is null or not exists(select 1 from dx_private.admin_slots where user_id=v_actor) or not exists(select 1 from auth.users where id=v_actor and email_confirmed_at is not null and (banned_until is null or banned_until < now())) then raise exception 'forbidden' using errcode='42501'; end if;
 -- Serialize first publication and subsequent updates.
 perform pg_catalog.pg_advisory_xact_lock(78120314);
 select revision into v_current from public.site_public_content where id='home';
 if v_current is distinct from p_expected_revision then raise exception 'revision conflict' using errcode='40001'; end if;
 if p_payload is null or jsonb_typeof(p_payload) <> 'object' or octet_length(p_payload::text)>32768 then raise exception 'invalid payload' using errcode='22023'; end if;
 if exists(select 1 from unnest(array['name','han','slogan','quote','logo','eyebrow','discover','sectionHeading','footer']) as k where jsonb_typeof(p_payload->k) is distinct from 'string' or length(btrim(p_payload->>k))=0 or length(p_payload->>k)>case when k='quote' then 1000 when k='logo' then 2048 else 200 end) then raise exception 'invalid text' using errcode='22023'; end if;
 if jsonb_typeof(p_payload->'sections') is distinct from 'array' then raise exception 'invalid sections' using errcode='22023'; end if;
 if jsonb_array_length(p_payload->'sections')>12 or exists(select 1 from jsonb_array_elements(p_payload->'sections') s where jsonb_typeof(s->'title') is distinct from 'string' or jsonb_typeof(s->'description') is distinct from 'string' or length(btrim(s->>'title')) not between 1 and 100 or length(btrim(s->>'description')) not between 1 and 500) then raise exception 'invalid sections' using errcode='22023'; end if;
 -- Restrict logo to bundled asset until storage ownership validation exists.
 if p_payload->>'logo' <> '/pear-blossom.svg' then raise exception 'media upload not enabled' using errcode='22023'; end if;
 insert into dx_private.cms_revisions(actor,payload) values(v_actor,p_payload) returning id into v_new;
 insert into public.site_public_content(id,payload,revision,published_at) values('home',p_payload,v_new,now()) on conflict(id) do update set payload=excluded.payload,revision=excluded.revision,published_at=excluded.published_at;
 return v_new;
end $$;
revoke all on function public.dx_publish_home(jsonb,bigint) from public,anon,authenticated;
grant execute on function public.dx_publish_home(jsonb,bigint) to authenticated;
commit;
