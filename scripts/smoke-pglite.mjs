import {SQL_ACCEPTANCE_FILES} from './run-sql-acceptance.mjs';
import {PGlite} from '@electric-sql/pglite'
import fs from 'node:fs'
// Optional isolated SQL smoke test. No remote connection or credentials.
// Install @electric-sql/pglite@0.6.3 separately and run from project root.
const db=new PGlite()
await db.exec(`create role authenticated; create role anon; create role service_role; create role supabase_auth_admin;
create schema auth; create schema storage;
grant usage on schema auth,storage to authenticated,anon;
create table auth.users(id uuid primary key,email text,encrypted_password text,phone text,deleted_at timestamptz,updated_at timestamptz,raw_app_meta_data jsonb,email_confirmed_at timestamptz,banned_until timestamptz,raw_user_meta_data jsonb,created_at timestamptz default now());
create table auth.refresh_tokens(user_id varchar);
create table auth.one_time_tokens(user_id uuid);
create table auth.mfa_factors(user_id uuid);
create table auth.identities(user_id uuid);
create table auth.sessions(id uuid primary key,user_id uuid,created_at timestamptz default now(),not_after timestamptz);
create function auth.jwt() returns jsonb language sql stable as $$select nullif(current_setting('request.jwt.claims',true),'')::jsonb$$;
create function auth.uid() returns uuid language sql stable as $$select (auth.jwt()->>'sub')::uuid$$;
create table storage.objects(id uuid primary key,bucket_id text,name text,owner uuid,owner_id text,metadata jsonb);
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create function storage.foldername(text) returns text[] language sql as $$select string_to_array($1,'/')$$;
create publication supabase_realtime;`)
async function run(f){let sql=fs.readFileSync('supabase/'+f,'utf8').replace(/^\\set.*$/gm,'');try{await db.exec(sql)}catch(e){process.exitCode=1;console.log(f,e.message,e.detail,e.where,sql.slice(+e.position-50,+e.position+80));await db.exec('rollback');return false}return true}
for(let f of fs.readdirSync('supabase/migrations').sort())if(!await run('migrations/'+f))process.exit(1)
console.log('Ordered migrations applied')
let status=(await db.query('select public.dx_platform_release_status() as s')).rows[0].s;console.log(status.version,Object.entries(status.checks).filter(x=>!x[1]))
if(status.version!=='3.0.0-alpha.63'||status.migration_level!==53||status.checks.account_lifecycle!==true||status.checks.checkout_pricing_integrity!==true||status.checks.lint_security_hardening!==true||status.checks.data_contract_access!==true||status.checks.profile_cosmetic_access!==true||status.checks.registration_hook_grants!==true||status.checks.store_admin_seller_access!==true||Object.entries(status.checks).some(([name,ok])=>!ok&&name!=='admin_slots')) throw Error('Readiness failed before seat assignment')
for(let f of SQL_ACCEPTANCE_FILES)if(await run('tests/'+f))console.log('ok',f)
if(!await run('rollback/202612170053_account_lifecycle.rollback.sql')) process.exit(1)
if(!await run('rollback/202612170052_checkout_pricing_integrity.rollback.sql')) process.exit(1)
if(!await run('rollback/202612170051_lint_and_security_hardening.rollback.sql')) process.exit(1)
const before051=(await db.query('select public.dx_platform_release_status() as s')).rows[0].s
if(before051.version!=='3.0.0-alpha.63'||before051.migration_level!==50||'lint_security_hardening' in before051.checks) throw Error('051 rollback mismatch')
console.log('051 rollback ok')
if(!await run('rollback/202612170050_data_contracts.rollback.sql')) process.exit(1)
const before050=(await db.query('select public.dx_platform_release_status() as s')).rows[0].s
if(before050.version!=='3.0.0-alpha.62'||before050.migration_level!==49||'data_contract_access' in before050.checks) throw Error('050 rollback mismatch')
console.log('050 rollback ok')
if(!await run('rollback/202612170049_profile_cosmetic_access.rollback.sql')) process.exit(1)
const before049=(await db.query('select public.dx_platform_release_status() as s')).rows[0].s
if(before049.version!=='3.0.0-alpha.61'||before049.migration_level!==48||'profile_cosmetic_access' in before049.checks) throw Error('049 rollback mismatch')
console.log('049 rollback ok')
if(!await run('rollback/202612170048_registration_hook.rollback.sql')) process.exit(1)
const baseline=(await db.query('select public.dx_platform_release_status() as s')).rows[0].s
if(baseline.version!=='3.0.0-alpha.60'||baseline.migration_level!==47||'registration_hook_grants' in baseline.checks) throw Error('048 rollback mismatch')
console.log('048 rollback ok')
if(!await run('rollback/202612170047_store_admin_sellers_list.rollback.sql')) process.exit(1)
const previous=(await db.query('select public.dx_platform_release_status() as s')).rows[0].s
if(previous.version!=='3.0.0-alpha.59'||previous.migration_level!==46||'store_admin_seller_access' in previous.checks) throw Error('047 rollback mismatch')
console.log('047 rollback ok')
for(let f of fs.readdirSync('supabase/rollback').filter(x=>x.includes('0046')))if(await run('rollback/'+f))console.log('rollback ok')
// 045 has a broken readiness call. Compare definitions before reapplying 046.
const old = (await db.query("select pg_get_functiondef('public.dx_platform_release_status()'::regprocedure) as body")).rows[0].body
if(!old.includes('3.0.0-alpha.58') || !old.includes('to_jsonb(45)')) throw Error('Rollback identity mismatch')
if(!await run('migrations/202612170046_wall_release_gate.sql')) process.exit(1)
const reapplied=(await db.query('select public.dx_platform_release_status() as s')).rows[0].s
if(JSON.stringify(previous)!==JSON.stringify(reapplied)) throw Error('Reapply mismatch')
console.log('046 reapply ok')
if(!await run('migrations/202612170047_store_admin_sellers_list.sql')) process.exit(1)
const current=(await db.query('select public.dx_platform_release_status() as s')).rows[0].s
if(JSON.stringify(baseline)!==JSON.stringify(current)||!await run('tests/actor_matrix.sql')) throw Error('047 reapply mismatch')
console.log('047 reapply and actor matrix ok')
if(!await run('migrations/202612170048_registration_hook.sql')) process.exit(1)
const restored=(await db.query('select public.dx_platform_release_status() as s')).rows[0].s
if(JSON.stringify(before049)!==JSON.stringify(restored)||!await run('tests/registration_hook.sql')) throw Error('048 reapply mismatch')
console.log('048 reapply and registration hook ok')
if(!await run('migrations/202612170049_profile_cosmetic_access.sql')) process.exit(1)
const hardened=(await db.query('select public.dx_platform_release_status() as s')).rows[0].s
if(JSON.stringify(before050)!==JSON.stringify(hardened)||!await run('tests/profile_cosmetic_access.sql')) throw Error('049 reapply mismatch')
console.log('049 reapply and profile cosmetics ok')
if(!await run('migrations/202612170050_data_contracts.sql')) process.exit(1)
const contracts=(await db.query('select public.dx_platform_release_status() as s')).rows[0].s
if(JSON.stringify(before051)!==JSON.stringify(contracts)||!await run('tests/data_contracts.sql')) throw Error('050 reapply mismatch')
console.log('050 reapply and contracts ok')
if(!await run('migrations/202612170051_lint_and_security_hardening.sql')) process.exit(1)
if(!await run('migrations/202612170052_checkout_pricing_integrity.sql')) process.exit(1)
if(!await run('migrations/202612170053_account_lifecycle.sql')) process.exit(1)
const linted=(await db.query('select public.dx_platform_release_status() as s')).rows[0].s
if(JSON.stringify(status)!==JSON.stringify(linted)||!await run('tests/lint_and_security_hardening.sql')) throw Error('051 reapply mismatch')
console.log('051 reapply and lint/security hardening ok')
await db.close()
