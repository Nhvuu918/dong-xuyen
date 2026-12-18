-- Iteration 14E: secure Admin Media Library and expanded dynamic brand content.
-- Fresh V3 database only. Review the complete migration chain before production.
-- NON-REVERSIBLE: this migration owns a public media bucket; rollback could destroy uploaded user assets.
begin;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'dx-site-media',
  'dx-site-media',
  true,
  8388608,
  array['image/jpeg', 'image/png', 'image/webp']::text[]
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create table dx_private.media_assets (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null references auth.users(id) on delete restrict,
  object_path text not null unique,
  original_name text not null check (char_length(original_name) between 1 and 180),
  content_type text not null check (content_type in ('image/jpeg','image/png','image/webp')),
  byte_size bigint not null check (byte_size between 1 and 8388608),
  alt_text text not null default '' check (char_length(alt_text) <= 160),
  kind text not null check (kind in ('brand','hero','background','avatar','banner','general')),
  created_at timestamptz not null default now(),
  archived_at timestamptz,
  check (object_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|png|webp)$')
);
alter table dx_private.media_assets enable row level security;
alter table dx_private.media_assets force row level security;
revoke all on dx_private.media_assets from public, anon, authenticated;
create index media_assets_active_created_idx on dx_private.media_assets(created_at desc) where archived_at is null;

create or replace function dx_private.dx_active_media_path(p_path text, p_allow_empty boolean default false)
returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when p_path is null then false
    when p_allow_empty and p_path = '' then true
    when p_path = '/pear-blossom.svg' and not p_allow_empty then true
    else exists (
      select 1 from dx_private.media_assets m
      where m.object_path = p_path and m.archived_at is null
    )
  end;
$$;
revoke all on function dx_private.dx_active_media_path(text,boolean) from public, anon, authenticated;

create or replace function dx_private.dx_normalize_home_payload(p_payload jsonb)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_payload jsonb;
  v_appearance jsonb;
  v_palette text;
  v_font text;
  v_mode text;
  v_field text;
begin
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' or octet_length(p_payload::text) > 32768 then
    raise exception 'invalid payload' using errcode = '22023';
  end if;

  if exists (
    select 1
    from unnest(array['name','han','slogan','quote','logo','eyebrow','discover','sectionHeading','footer']) as k
    where jsonb_typeof(p_payload->k) is distinct from 'string'
       or char_length(btrim(p_payload->>k)) = 0
       or char_length(p_payload->>k) > case when k = 'quote' then 1000 when k = 'logo' then 2048 else 200 end
  ) then
    raise exception 'invalid text fields' using errcode = '22023';
  end if;

  if not dx_private.dx_active_media_path(p_payload->>'logo', false) then
    raise exception 'invalid logo asset' using errcode = '22023';
  end if;

  for v_field in select unnest(array['heroImage','backgroundImage','brandAvatar']) loop
    if p_payload ? v_field and jsonb_typeof(p_payload->v_field) is distinct from 'string' then
      raise exception 'invalid media field' using errcode = '22023';
    end if;
    if not dx_private.dx_active_media_path(coalesce(p_payload->>v_field, ''), true) then
      raise exception 'unknown or archived media asset' using errcode = '22023';
    end if;
  end loop;

  if jsonb_typeof(p_payload->'sections') is distinct from 'array' then
    raise exception 'invalid sections' using errcode = '22023';
  end if;
  if jsonb_array_length(p_payload->'sections') > 12 then
    raise exception 'too many sections' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_payload->'sections') s
    where jsonb_typeof(s->'title') is distinct from 'string'
       or jsonb_typeof(s->'description') is distinct from 'string'
       or char_length(btrim(s->>'title')) not between 1 and 100
       or char_length(btrim(s->>'description')) not between 1 and 500
  ) then
    raise exception 'invalid sections' using errcode = '22023';
  end if;

  v_appearance := coalesce(p_payload->'appearance', '{"defaultPalette":"pear","defaultFont":"be","defaultMode":"system"}'::jsonb);
  if jsonb_typeof(v_appearance) <> 'object' then
    raise exception 'invalid appearance' using errcode = '22023';
  end if;
  v_palette := coalesce(v_appearance->>'defaultPalette', 'pear');
  v_font := coalesce(v_appearance->>'defaultFont', 'be');
  v_mode := coalesce(v_appearance->>'defaultMode', 'system');
  if not (v_palette = any(array['pear','ink','rose','tea','lavender','mono']))
     or not (v_font = any(array['be','inter','sans','serif','lora','literata']))
     or not (v_mode = any(array['light','dark','system'])) then
    raise exception 'unsupported appearance option' using errcode = '22023';
  end if;

  v_payload := jsonb_build_object(
    'name', p_payload->>'name',
    'han', p_payload->>'han',
    'slogan', p_payload->>'slogan',
    'quote', p_payload->>'quote',
    'logo', p_payload->>'logo',
    'heroImage', coalesce(p_payload->>'heroImage',''),
    'backgroundImage', coalesce(p_payload->>'backgroundImage',''),
    'brandAvatar', coalesce(p_payload->>'brandAvatar',''),
    'eyebrow', p_payload->>'eyebrow',
    'discover', p_payload->>'discover',
    'sectionHeading', p_payload->>'sectionHeading',
    'footer', p_payload->>'footer',
    'appearance', jsonb_build_object('defaultPalette',v_palette,'defaultFont',v_font,'defaultMode',v_mode),
    'sections', p_payload->'sections'
  );
  if octet_length(v_payload::text) > 32768 then
    raise exception 'normalized payload too large' using errcode = '22023';
  end if;
  return v_payload;
end $$;
revoke all on function dx_private.dx_normalize_home_payload(jsonb) from public, anon, authenticated;

create or replace function public.dx_register_media_asset(
  p_object_path text,
  p_original_name text,
  p_content_type text,
  p_byte_size bigint,
  p_alt_text text,
  p_kind text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if auth.uid() is null or not dx_private.dx_actor_active()
     or not exists (select 1 from dx_private.admin_slots where user_id = auth.uid()) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_object_path is null or p_object_path !~ ('^' || auth.uid()::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|png|webp)$')
     or p_original_name is null or char_length(p_original_name) not between 1 and 180
     or p_content_type is null or p_content_type not in ('image/jpeg','image/png','image/webp')
     or p_byte_size is null or p_byte_size not between 1 and 8388608
     or p_alt_text is null or char_length(p_alt_text) > 160
     or p_kind is null or p_kind not in ('brand','hero','background','avatar','banner','general') then
    raise exception 'invalid media metadata' using errcode = '22023';
  end if;
  if (select count(*) from dx_private.media_assets m where m.actor_id=auth.uid() and m.created_at > now()-interval '1 hour') >= 20 then
    raise exception 'media upload rate limit' using errcode = '54000';
  end if;
  if not exists (
    select 1 from storage.objects o
    where o.bucket_id='dx-site-media' and o.name=p_object_path
      and o.metadata->>'mimetype'=p_content_type
  ) then
    raise exception 'uploaded object not found or metadata mismatch' using errcode = '22023';
  end if;
  insert into dx_private.media_assets(actor_id,object_path,original_name,content_type,byte_size,alt_text,kind)
  values(auth.uid(),p_object_path,p_original_name,p_content_type,p_byte_size,p_alt_text,p_kind)
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.dx_list_media_assets(p_limit integer default 100)
returns table(id uuid, object_path text, original_name text, content_type text, byte_size bigint, alt_text text, kind text, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not dx_private.dx_actor_active()
     or not exists (select 1 from dx_private.admin_slots where user_id=auth.uid()) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query
    select m.id,m.object_path,m.original_name,m.content_type,m.byte_size,m.alt_text,m.kind,m.created_at
    from dx_private.media_assets m
    where m.archived_at is null
    order by m.created_at desc
    limit greatest(1,least(coalesce(p_limit,100),200));
end $$;

create or replace function public.dx_archive_media_asset(p_id uuid)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_path text;
begin
  if auth.uid() is null or not dx_private.dx_actor_active()
     or not exists (select 1 from dx_private.admin_slots where user_id=auth.uid()) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(78120315);
  select object_path into v_path from dx_private.media_assets where id=p_id and archived_at is null for update;
  if v_path is null then return false; end if;
  if exists (
    select 1 from public.site_public_content c, lateral jsonb_each_text(c.payload) kv
    where kv.key in ('logo','heroImage','backgroundImage','brandAvatar') and kv.value=v_path
  ) or exists (
    select 1 from dx_private.cms_drafts d, lateral jsonb_each_text(d.payload) kv
    where kv.key in ('logo','heroImage','backgroundImage','brandAvatar') and kv.value=v_path
  ) then
    raise exception 'asset is still referenced by published content or a draft' using errcode='55000';
  end if;
  update dx_private.media_assets set archived_at=now() where id=p_id;
  return true;
end $$;

-- Revalidate and normalize the extended CMS payload before every durable draft save.
create or replace function public.dx_save_home_draft(p_payload jsonb, p_base_revision bigint)
returns timestamptz language plpgsql security definer set search_path = '' as $$
declare v_updated timestamptz; v_payload jsonb;
begin
  if auth.uid() is null or not dx_private.dx_actor_active()
     or not exists(select 1 from dx_private.admin_slots where user_id=auth.uid()) then
    raise exception 'forbidden' using errcode='42501';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(78120315);
  v_payload := dx_private.dx_normalize_home_payload(p_payload);
  insert into dx_private.cms_drafts(actor_id,content_key,payload,base_revision,updated_at)
  values(auth.uid(),'home',v_payload,p_base_revision,now())
  on conflict(actor_id,content_key) do update
    set payload=excluded.payload,base_revision=excluded.base_revision,updated_at=excluded.updated_at
  returning updated_at into v_updated;
  return v_updated;
end $$;

-- Replace the private publisher so media references and site-wide appearance are validated atomically.
create or replace function dx_private.dx_publish_home_internal(p_payload jsonb,p_expected_revision bigint)
returns bigint language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := auth.uid(); v_current bigint; v_new bigint; v_payload jsonb;
begin
  if v_actor is null or not dx_private.dx_actor_active()
     or not exists(select 1 from dx_private.admin_slots where user_id=v_actor) then
    raise exception 'forbidden' using errcode='42501';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(78120314);
  perform pg_catalog.pg_advisory_xact_lock(78120315);
  select revision into v_current from public.site_public_content where id='home';
  if v_current is distinct from p_expected_revision then
    raise exception 'revision conflict' using errcode='40001';
  end if;
  v_payload := dx_private.dx_normalize_home_payload(p_payload);
  insert into dx_private.cms_revisions(actor,payload) values(v_actor,v_payload) returning id into v_new;
  insert into public.site_public_content(id,payload,revision,published_at)
  values('home',v_payload,v_new,now())
  on conflict(id) do update set payload=excluded.payload,revision=excluded.revision,published_at=excluded.published_at;
  return v_new;
end $$;
revoke all on function dx_private.dx_publish_home_internal(jsonb,bigint) from public,anon,authenticated;

revoke all on function public.dx_register_media_asset(text,text,text,bigint,text,text) from public,anon,authenticated;
revoke all on function public.dx_list_media_assets(integer) from public,anon,authenticated;
revoke all on function public.dx_archive_media_asset(uuid) from public,anon,authenticated;
revoke all on function public.dx_save_home_draft(jsonb,bigint) from public,anon,authenticated;
grant execute on function public.dx_register_media_asset(text,text,text,bigint,text,text) to authenticated;
grant execute on function public.dx_list_media_assets(integer) to authenticated;
grant execute on function public.dx_archive_media_asset(uuid) to authenticated;
grant execute on function public.dx_save_home_draft(jsonb,bigint) to authenticated;

commit;
