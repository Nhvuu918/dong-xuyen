begin;
lock table dx_private.wall_posts in access exclusive mode;
do $$ begin
 if exists(select 1 from dx_private.wall_posts) then raise exception 'Wall data present. Use a forward fix.'; end if;
end $$;
drop function public.dx_platform_release_status();
alter function dx_private.dx_platform_release_status_v53() rename to dx_platform_release_status;
alter function dx_private.dx_platform_release_status() set schema public;
grant execute on function public.dx_platform_release_status() to anon,authenticated;
drop function public.dx_wall_feed(uuid,bigint), public.dx_wall_thread(bigint,bigint), public.dx_wall_write(text,bigint,bigint,text,text,integer);
drop function dx_private.wall_visible(uuid,text);
drop table dx_private.wall_comments,dx_private.wall_reactions,dx_private.wall_posts;
commit;
