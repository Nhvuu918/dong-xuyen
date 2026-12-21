import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (p) => readFile(new URL(p, import.meta.url), 'utf8');

test('application, health and database readiness share one release identity', async () => {
  const pkg = JSON.parse(await read('../package.json'));
  const release = await read('../lib/release.ts');
  const health = await read('../app/api/health/route.ts');
  const ready = await read('../app/api/ready/route.ts');
  const migration = await read('../supabase/migrations/202612170026_chat_read_cursor_fk.sql');
  assert.ok(release.includes(`RELEASE_VERSION = '${pkg.version}'`));
  assert.match(health, /RELEASE_VERSION/);
  assert.match(ready, /data\?\.version === RELEASE_VERSION/);
  assert.match(ready, /data\?\.migration_level === RELEASE_MIGRATION_LEVEL/);
  assert.match(migration, /to_jsonb\('3\.0\.0-alpha\.39'::text\)/);
  assert.match(migration, /to_jsonb\(26\)/);
});

test('release contract audits SECURITY DEFINER search_path settings', async () => {
  const migration = await read('../supabase/migrations/202612170017_private_schema_readiness.sql');
  assert.match(migration, /pg_catalog\.pg_proc/);
  assert.match(migration, /p\.prosecdef/);
  assert.match(migration, /search_path=""/);
  assert.match(migration, /security_definer_search_path/);
});

test('Iteration 22 has a reversible release-contract migration and SQL acceptance test', async () => {
  const migration = await read('../supabase/migrations/202612170015_release_contract_v2.sql');
  const rollback = await read('../supabase/rollback/202612170015_release_contract_v2.rollback.sql');
  const sqlTest = await read('../supabase/tests/release_candidate.sql');
  assert.match(rollback, /'version','3\.0\.0-alpha\.23'/);
  assert.match(rollback, /'migration_level',14/);
  assert.match(rollback, /commit;\s*$/i);
  assert.match(migration, /'version','3\.0\.0-alpha\.24'/);
  assert.match(migration, /'migration_level',15/);
  assert.match(sqlTest, /3\.0\.0-alpha\.63/);
  assert.match(sqlTest, /security_definer_search_path/);
  assert.match(sqlTest, /migration_level.*52/);
  assert.match(sqlTest, /rollback;/i);
});

test('Iteration 23 fixes the forced-RLS inventory for private CMS tables', async () => {
  const migration = await read('../supabase/migrations/202612170016_release_contract_v3.sql');
  const sqlTest = await read('../supabase/tests/release_candidate.sql');
  const rollback = await read('../supabase/rollback/202612170016_release_contract_v3.rollback.sql');
  assert.match(migration, /'dx_private\.cms_drafts'/);
  assert.match(migration, /'dx_private\.media_assets'/);
  assert.doesNotMatch(migration, /'public\.cms_drafts'|'public\.media_assets'/);
  assert.match(migration, /'version','3\.0\.0-alpha\.25'/);
  assert.match(migration, /'migration_level',16/);
  assert.match(sqlTest, /forced_rls/);
  assert.match(sqlTest, /Admin seats are provisioned/);
  assert.match(rollback, /'version','3\.0\.0-alpha\.24'/);
  assert.match(rollback, /'migration_level',15/);
  assert.match(rollback, /commit;\s*$/i);
});

test('latest release gate inventory covers every public table and every forced-RLS table', async () => {
  const { readdir } = await import('node:fs/promises');
  const names = (await readdir(new URL('../supabase/migrations/', import.meta.url)))
    .filter((name) => /^20261217(000[1-9]|001[0-2])_.*\.sql$/.test(name));
  const publicTables = new Set();
  for (const name of names) {
    const source = await read(`../supabase/migrations/${name}`);
    for (const match of source.matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?public\.([a-z0-9_]+)/ig)) publicTables.add(`public.${match[1]}`);
  }
  const gate = await read('../supabase/migrations/202612170018_realtime_readiness.sql');
  const extract = (name) => {
    const match = gate.match(new RegExp(`${name}\\s+text\\[\\]\\s*:=\\s*array\\[(.*?)\\];`, 's'));
    return new Set([...(match?.[1] ?? '').matchAll(/'([^']+)'/g)].map((entry) => entry[1]));
  };
  const required = extract('v_required_tables');
  const rls = extract('v_rls_tables');
  for (const table of publicTables) {
    assert.ok(required.has(table), `required table inventory omits ${table}`);
    assert.ok(rls.has(table), `forced-RLS inventory omits ${table}`);
  }
  for (const table of ['dx_private.cms_drafts', 'dx_private.media_assets']) assert.ok(rls.has(table), `forced-RLS inventory omits ${table}`);
  assert.equal(rls.has('public.cms_drafts'), false);
  assert.equal(rls.has('public.media_assets'), false);
});

test('CI requires the committed lockfile, protects dispatch and checks all PRs', async () => {
  const workflow = await read('../.github/workflows/quality.yml');
  assert.doesNotMatch(workflow, /npm install --package-lock-only|upload-artifact|pull_request_target|secrets\.|paths(-ignore)?:/);
  assert.match(workflow, /^  pull_request:\n  merge_group:\n  workflow_dispatch:/m);
  assert.match(workflow, /permissions:\s+contents: read\njobs:/);
  assert.match(workflow, /workflow_dispatch' && github.ref == 'refs\/heads\/main'/);
  assert.equal(workflow.match(/persist-credentials: false/g)?.length, 3);
  assert.equal(workflow.match(/cache: npm/g)?.length, 2);
  assert.match(workflow.split('  application-acceptance:')[1].split('  production-promotion-gate:')[0], /fetch-depth: 0/);
  assert.equal(workflow.match(/npm run acceptance -- --strict/g)?.length, 1);
  assert.match(workflow, /cancel-in-progress: .*pull_request/);
  assert.match(workflow, /production-promotion-gate/);
  assert.match(workflow, /git ls-files --error-unmatch package-lock\.json/);
  assert.match(workflow, /workflow_dispatch/);
  assert.match(workflow, /version: 3\.5\.0/);
  assert.match(workflow, /supabase db lint --fail-on error/);
  const staging = await read('../.github/workflows/staging-acceptance.yml');
  assert.match(staging, /workflow_dispatch/);
  assert.match(staging, /dong-xuyen-staging/);
  assert.match(staging, /supabase db push --dry-run/);
  assert.match(staging, /if: \$\{\{ inputs\.apply_migrations \}\}/);
  assert.match(staging, /TARGET_CONFIRMATION/);
  assert.doesNotMatch(staging, /working-directory: web/);
  assert.doesNotMatch(staging, /inputs\.target_confirmation \"/);
});

test('preflight checks release version, migration sequence, runtime config and lockfile policy', async () => {
  const script = await read('../scripts/preflight.mjs');
  assert.match(script, /Node\.js 22/);
  assert.match(script, /package-lock\.json/);
  assert.match(script, /readStorageServerConfig/);
  assert.match(script, /RELEASE_MIGRATION_LEVEL/);
  assert.match(script, /Migration sequence gap/);
});

test('health endpoint no longer reports an obsolete alpha release', async () => {
  const health = await read('../app/api/health/route.ts');
  assert.doesNotMatch(health, /3\.0\.0-alpha\.22|3\.0\.0-alpha\.23/);
  assert.match(health, /RELEASE_VERSION/);
});


test('direct application dependencies are pinned to exact versions pending committed lockfile', async () => {
  const pkg = JSON.parse(await read('../package.json'));
  for (const section of ['dependencies', 'devDependencies']) {
    for (const [name, version] of Object.entries(pkg[section] ?? {})) {
      assert.equal(/^[\^~]/.test(version), false, `${section}.${name} must be exact-pinned`);
    }
  }
});


test('Iteration 24 permits required authenticated RLS helper schema usage without exposing private tables', async () => {
  const migration = await read('../supabase/migrations/202612170017_private_schema_readiness.sql');
  const rollback = await read('../supabase/rollback/202612170017_private_schema_readiness.rollback.sql');
  const sqlTest = await read('../supabase/tests/platform_release_gate.sql');
  assert.match(migration, /has_schema_privilege\('authenticated','dx_private','USAGE'\)/);
  assert.match(migration, /not pg_catalog\.has_schema_privilege\('anon','dx_private','USAGE'\)/);
  assert.doesNotMatch(migration, /not pg_catalog\.has_schema_privilege\('authenticated','dx_private','USAGE'\)/);
  assert.match(migration, /has_table_privilege\('authenticated',required\.relation_name/);
  for (const helper of ['dx_actor_active()', 'dx_is_conversation_member(uuid)', 'dx_can_view_presence(uuid)']) {
    assert.ok(migration.includes(`has_function_privilege('authenticated','dx_private.${helper}','EXECUTE')`), `missing authenticated helper grant check: ${helper}`);
  }
  assert.match(migration, /'private_schema_helpers',v_private_helpers_ok/);
  assert.match(migration, /pg_catalog\.pg_proc/);
  assert.match(migration, /p\.oid not in/);
  assert.match(sqlTest, /unexpected private helper function execution grant/);
  assert.match(migration, /'version','3\.0\.0-alpha\.26'/);
  assert.match(migration, /'migration_level',17/);
  assert.match(sqlTest, /private_schema_helpers/);
  assert.match(rollback, /'version','3\.0\.0-alpha\.25'/);
  assert.match(rollback, /'migration_level',16/);
});


test('Iteration 25 readiness requires the Realtime publication used by chat and notifications', async () => {
  const { readdir } = await import('node:fs/promises');
  const release = await read('../lib/release.ts');
  const pkg = JSON.parse(await read('../package.json'));
  const migration = await read('../supabase/migrations/202612170018_realtime_readiness.sql');
  const rollback = await read('../supabase/rollback/202612170018_realtime_readiness.rollback.sql');
  const sqlTest = await read('../supabase/tests/realtime_publication_access.sql');
  const platformTest = await read('../supabase/tests/platform_release_gate.sql');
  const migrations = (await readdir(new URL('../supabase/migrations/', import.meta.url))).filter((name) => name.endsWith('.sql'));
  assert.ok(migrations.length >= 25);
  assert.match(migration, /pg_catalog\.pg_publication/);
  assert.match(migration, /pg_catalog\.pg_publication_tables/);
  assert.match(migration, /dx_messages','dx_notifications/);
  assert.match(migration, /'realtime_publication',v_realtime_publication_ok/);
  assert.match(migration, /'version','3\.0\.0-alpha\.27'/);
  assert.match(migration, /'migration_level',18/);
  assert.match(sqlTest, /realtime_publication/);
  assert.match(platformTest, /realtime_publication/);
  assert.match(rollback, /'version','3\.0\.0-alpha\.26'/);
  assert.match(rollback, /'migration_level',17/);
  assert.match(rollback, /commit;\s*$/i);
});


test('Iteration 26 uses a portable TypeScript scanner and one consolidated acceptance command', async () => {
  const pkg = JSON.parse(await read('../package.json'));
  const scanner = await read('../scripts/scan-ts-syntax.mjs');
  const runner = await read('../scripts/acceptance.mjs');
  const release = await read('../lib/release.ts');
  assert.equal(pkg.scripts['scan:syntax'], 'node scripts/scan-ts-syntax.mjs');
  assert.equal(pkg.scripts.acceptance, 'node scripts/acceptance.mjs');
  assert.match(scanner, /createRequire/);
  assert.match(scanner, /require\('typescript'\)/);
  assert.doesNotMatch(scanner, /\/opt\/nvm\/versions/);
  assert.match(scanner, /middleware\.ts/);
  assert.match(scanner, /next\.config\.ts/);
  assert.match(runner, /Unit and regression tests/);
  assert.match(runner, /Release and migration source verification/);
  assert.match(runner, /Deployment preflight/);
  assert.match(runner, /TypeScript and TSX syntax scan/);
  assert.match(runner, /Semantic TypeScript check/);
  assert.match(runner, /Next\.js production build/);
});

test('release verifier requires rollback coverage for every reversible migration through the current head', async () => {
  const verifier = await read('../scripts/verify-release.mjs');
  const migration007 = await read('../supabase/migrations/202612170007_media_library.sql');
  assert.match(verifier, /for \(const file of files\)/);
  assert.match(verifier, /202612170007/);
  assert.match(verifier, /NON-REVERSIBLE/);
  assert.match(verifier, /Missing rollback for migration/);
  assert.match(migration007, /NON-REVERSIBLE/);
  const rollback18 = await read('../supabase/rollback/202612170018_realtime_readiness.rollback.sql');
  assert.match(rollback18, /begin;/i);
  assert.match(rollback18, /commit;\s*$/i);
});

test('CI uses the repository Node version and runs the consolidated acceptance gate once', async () => {
  const workflow = await read('../.github/workflows/quality.yml');
  const nvmrc = (await read('../.nvmrc')).trim();
  assert.equal(nvmrc, '22.16.0');
  assert.match(workflow, /node-version-file: '\.nvmrc'/);
  assert.match(workflow, /npm run acceptance/);
  assert.match(workflow, /npm run acceptance -- --strict/);
  assert.match(workflow, /git ls-files --error-unmatch package-lock\.json/);
});


test('staging SQL connection is bound to the explicitly confirmed Supabase project', async () => {
  const workflow = await read('../.github/workflows/staging-acceptance.yml');
  const verifier = await read('../scripts/verify-staging-target.mjs');
  const releaseVerifier = await read('../scripts/verify-release.mjs');
  assert.match(workflow, /node scripts\/verify-staging-target\.mjs/);
  assert.match(verifier, /db\.\$\{expectedProjectRef\}\.supabase\.co/);
  assert.match(verifier, /postgres\.\$\{expectedProjectRef\}/);
  assert.match(verifier, /sslmode/);
  assert.match(verifier, /does not identify the confirmed STAGING_PROJECT_REF/);
  assert.match(releaseVerifier, /staging SQL target identity verifier/);
  assert.match(releaseVerifier, /verify:staging-target/);
});


test('current release identity and staging SQL target gate remain consistent', async () => {
  const release = await read('../lib/release.ts');
  const pkg = JSON.parse(await read('../package.json'));
  const migrationFiles = (await (await import('node:fs/promises')).readdir(new URL('../supabase/migrations/', import.meta.url)))
    .filter((name) => name.endsWith('.sql'));
  const workflow = await read('../.github/workflows/staging-acceptance.yml');
  assert.match(release, /RELEASE_ITERATION = 62/);
  assert.equal(pkg.version, '3.0.0-alpha.63');
  assert.match(release, /RELEASE_MIGRATION_LEVEL = 52/);
  assert.equal(migrationFiles.length, 52);
  assert.match(workflow, /node scripts\/verify-staging-target\.mjs/);
  assert.equal(pkg.scripts['verify:staging-target'], 'node scripts/verify-staging-target.mjs');
});


test('Iteration 28 fails closed on a wrong staging confirmation instead of silently skipping the job', async () => {
  const staging = await read('../.github/workflows/staging-acceptance.yml');
  assert.match(staging, /Validate dispatch confirmation and staging identity before database access/);
  assert.match(staging, /TARGET_CONFIRMATION.*inputs\.target_confirmation/);
  assert.match(staging, /node scripts\/verify-staging-dispatch\.mjs/);
  assert.doesNotMatch(staging, /staging-acceptance:\s*\n\s*if:/);
});

test('Iteration 28 scopes deployment credentials to only the steps that need them', async () => {
  const staging = await read('../.github/workflows/staging-acceptance.yml');
  const jobHeader = staging.match(/staging-acceptance:\s*([\s\S]*?)\n\s*steps:/)?.[1] ?? '';
  assert.doesNotMatch(jobHeader, /\$\{\{\s*secrets\./, 'job-level environment must not expose deployment secrets to every step');
  assert.match(staging, /name: Require reviewed dependency lockfile[\s\S]*?npm ci[\s\S]*?name: Link only the confirmed staging project/);
  assert.match(staging, /name: Link only the confirmed staging project\s+env:\s+SUPABASE_ACCESS_TOKEN:/);
  assert.match(staging, /name: Run ordered SQL acceptance and report sanitized readiness\s+if:[\s\S]*?env:\s+STAGING_PROJECT_REF:[\s\S]*?STAGING_DATABASE_URL:[\s\S]*?node scripts\/run-sql-acceptance\.mjs/);
  assert.doesNotMatch(staging, /psql\s+\"\$STAGING_DATABASE_URL\"/);
});

test('Iteration 28 staging workflow validates identity before linking or executing SQL', async () => {
  const staging = await read('../.github/workflows/staging-acceptance.yml');
  const confirmation = staging.indexOf('name: Validate dispatch confirmation');
  const targetGuard = staging.indexOf('name: Verify SQL connection string belongs to the same staging project');
  const install = staging.indexOf('name: Require reviewed dependency lockfile');
  const link = staging.indexOf('name: Link only the confirmed staging project');
  const dryRun = staging.indexOf('name: Show migration plan');
  const apply = staging.indexOf('name: Apply migrations to staging only');
  const sql = staging.indexOf('name: Run ordered SQL acceptance and report sanitized readiness');
  assert.ok(confirmation >= 0 && targetGuard > confirmation);
  assert.ok(install > targetGuard && link > install && dryRun > link && apply > dryRun && sql > apply);
  assert.match(staging, /timeout-minutes: 35/);
  assert.match(staging, /node scripts\/verify-staging-dispatch\.mjs/);
});


const { validateStagingDispatch } = await import('../scripts/verify-staging-dispatch.mjs');

test('staging dispatch accepts the exact confirmation and configured project ref', () => {
  const ref = 'abcdefghijklmnopqrst';
  assert.deepEqual(validateStagingDispatch({
    confirmation: 'dong-xuyen-staging', expectedProjectRef: ref, configuredProjectRef: ref,
  }), { accepted: true, projectRef: ref });
});

test('staging dispatch rejects an incorrect confirmation phrase', () => {
  assert.throws(() => validateStagingDispatch({
    confirmation: 'production', expectedProjectRef: 'abcdefghijklmnopqrst', configuredProjectRef: 'abcdefghijklmnopqrst',
  }), /confirmation phrase is incorrect/);
});

test('staging dispatch rejects malformed or missing project refs', () => {
  assert.throws(() => validateStagingDispatch({
    confirmation: 'dong-xuyen-staging', expectedProjectRef: 'short', configuredProjectRef: 'abcdefghijklmnopqrst',
  }), /Expected staging project ref/);
  assert.throws(() => validateStagingDispatch({
    confirmation: 'dong-xuyen-staging', expectedProjectRef: 'abcdefghijklmnopqrst', configuredProjectRef: '',
  }), /Configured STAGING_PROJECT_REF/);
});

test('staging dispatch rejects a project ref that differs from the protected environment secret', () => {
  assert.throws(() => validateStagingDispatch({
    confirmation: 'dong-xuyen-staging', expectedProjectRef: 'abcdefghijklmnopqrst', configuredProjectRef: 'ponmlkjihgfedcbaqrst',
  }), /does not match the configured staging project/);
});


test('Iteration 36 persists local chat drafts safely without changing server message storage', async () => {
  const drafts = await read('../lib/chat-drafts.ts');
  const component = await read('../components/community-chat.tsx');
  const migration = await read('../supabase/migrations/202612170023_release_identity_36.sql');
  const rollback = await read('../supabase/rollback/202612170023_release_identity_36.rollback.sql');
  const draftTests = await read('./chat-drafts.test.mjs');
  assert.match(drafts, /CHAT_DRAFT_TTL_MS = 7 \* 24 \* 60 \* 60 \* 1000/);
  assert.match(drafts, /CHAT_DRAFT_MAX_PER_CONVERSATION = 5/);
  assert.match(drafts, /chatDraftKey\(record\.userId,record\.conversationId,record\.tabId\)/);
  assert.match(drafts, /current\.updatedAt !== source\.updatedAt/);
  assert.match(drafts, /claimChatDraftTabIdentity/);
  assert.match(drafts, /CHAT_DRAFT_TAB_CHANNEL/);
  assert.match(component, /claimChatDraftTabIdentity/);
  assert.match(component, /restoreChatDraft\(localStorage,record,draftKey,draftTabId\)/);
  assert.match(component, /localStorage\.removeItem\(draftKey\)/);
  assert.match(migration, /'version','3\.0\.0-alpha\.36'/);
  assert.match(migration, /'migration_level',23/);
  assert.match(rollback, /'version','3\.0\.0-alpha\.35'/);
  assert.match(rollback, /'migration_level',22/);
  assert.match(draftTests, /stale recovery selection cannot overwrite a newer draft/);
});

test('Iteration 37 acceptance fails fast on partial dependencies and offers an explicit source-only lane', async () => {
  const pkg = JSON.parse(await read('../package.json'));
  const acceptance = await read('../scripts/acceptance.mjs');
  const checker = await read('../scripts/check-dependencies.mjs');
  const contract = await read('../lib/dependency-contract.mjs');
  const sourceRunner = await read('../scripts/run-source-tests.mjs');
  assert.equal(pkg.scripts['verify:dependencies'], 'node scripts/check-dependencies.mjs');
  assert.equal(pkg.scripts['test:source'], 'node scripts/run-source-tests.mjs');
  assert.match(acceptance, /Local dependency and lockfile integrity/);
  assert.match(acceptance, /Source-only regression tests/);
  assert.match(contract, /resolved outside project node_modules/);
  assert.match(contract, /lockfileVersion/);
  assert.match(sourceRunner, /image-processor\.test\.mjs/);
  assert.match(sourceRunner, /rpc-bindings\.test\.mjs/);
});


test('Iteration 38 separates duplicated chat tabs and advances the release identity', async () => {
  const drafts = await read('../lib/chat-drafts.ts');
  const component = await read('../components/community-chat.tsx');
  const migration = await read('../supabase/migrations/202612170024_release_identity_37.sql');
  const rollback = await read('../supabase/rollback/202612170024_release_identity_37.rollback.sql');
  assert.match(drafts, /BroadcastChannel handshake detects another live page/);
  assert.match(drafts, /Unable to separate duplicated chat draft tabs/);
  assert.match(drafts, /Keep draft recovery available in browsers where BroadcastChannel is blocked/);
  assert.match(component, /claimChatDraftTabIdentity/);
  assert.match(migration, /'version','3\.0\.0-alpha\.37'/);
  assert.match(migration, /'migration_level',24/);
  assert.match(rollback, /'version','3\.0\.0-alpha\.36'/);
  assert.match(rollback, /'migration_level',23/);
});


test('Iteration 39 retires timestamp-only read RPC and safely advances legacy NULL cursors', async () => {
  const migration = await read('../supabase/migrations/202612170025_chat_read_cursor_hardening.sql');
  const rollback = await read('../supabase/rollback/202612170025_chat_read_cursor_hardening.rollback.sql');
  const communitySql = await read('../supabase/tests/community_access.sql');
  assert.match(migration, /revoke all on function public\.dx_mark_conversation_read\(uuid\) from public, anon, authenticated/i);
  assert.match(migration, /last_read_message_id is null or cm\.last_read_message_id<p_message/i);
  assert.match(migration, /cm\.last_read_message_id is null or m\.id>cm\.last_read_message_id/i);
  assert.match(migration, /set last_read_message_id = \(/);
  assert.match(migration, /'legacy_read_rpc_disabled',v_legacy_read_rpc_disabled/);
  const verifier = await read('../scripts/verify-release.mjs');
  assert.match(verifier, /Legacy timestamp-only chat read RPC must be revoked/);
  assert.match(verifier, /Unread count must conservatively handle NULL message cursors/);
  assert.match(communitySql, /legacy timestamp-only receipt RPC still executable/);
  assert.match(communitySql, /NULL cursor hid equal-timestamp unread messages/);
  assert.doesNotMatch(rollback, /grant execute on function public\.dx_mark_conversation_read\(uuid\) to authenticated/i);
  assert.match(rollback, /Keep the deprecated\s+-- timestamp-only read RPC revoked/);
  assert.match(rollback, /'version','3\.0\.0-alpha\.37'/);
  assert.match(migration, /'version','3\.0\.0-alpha\.38'/);
  assert.match(migration, /'migration_level',25/);
});


test('Iteration 40 enforces same-conversation read cursor references and advances release identity', async () => {
  const migration = await read('../supabase/migrations/202612170026_chat_read_cursor_fk.sql');
  const rollback = await read('../supabase/rollback/202612170026_chat_read_cursor_fk.rollback.sql');
  const communitySql = await read('../supabase/tests/community_access.sql');
  const release = await read('../lib/release.ts');
  const pkg = JSON.parse(await read('../package.json'));
  assert.match(migration, /foreign key \(conversation_id,last_read_message_id\)/i);
  assert.match(migration, /references public\.dx_messages\(conversation_id,id\)/i);
  assert.match(migration, /validate constraint dx_conversation_members_read_cursor_fk/i);
  assert.match(migration, /read_cursor_foreign_key/);
  assert.match(migration, /dx_platform_release_status_v38/);
  assert.match(rollback, /drop constraint dx_conversation_members_read_cursor_fk/i);
  assert.match(rollback, /drop index public\.dx_messages_conversation_id_id_uidx/i);
  assert.match(communitySql, /cross-conversation read cursor was accepted/);
  assert.match(migration, /'3\.0\.0-alpha\.39'::text/);
});


test('Iteration 41 persists actor-scoped chat idempotency and rejects key payload conflicts', async () => {
  const migration = await read('../supabase/migrations/202612170027_chat_message_idempotency.sql');
  const rollback = await read('../supabase/rollback/202612170027_chat_message_idempotency.rollback.sql');
  const communitySql = await read('../supabase/tests/community_access.sql');
  const release = await read('../lib/release.ts');
  const pkg = JSON.parse(await read('../package.json'));
  const actions = await read('../app/community/actions.ts');
  const chat = await read('../components/community-chat.tsx');
  assert.match(migration, /client_message_id uuid not null default pg_catalog\.gen_random_uuid\(\)/i);
  assert.match(migration, /unique index dx_messages_sender_client_message_uidx/i);
  assert.match(migration, /pg_advisory_xact_lock/);
  assert.match(migration, /idempotency key reused with different message content/i);
  assert.match(migration, /revoke all on function public\.dx_send_message\(uuid,text,uuid\)/i);
  assert.match(migration, /message_idempotency/);
  assert.match(rollback, /drop function if exists public\.dx_send_message_idempotent/i);
  assert.match(rollback, /grant execute on function public\.dx_send_message\(uuid,text,uuid\)/i);
  assert.match(communitySql, /message retry duplicated the stored message/);
  assert.match(communitySql, /message retry duplicated notifications/);
  assert.match(actions, /dx_send_message_idempotent/);
  assert.match(chat, /name="client_message_id"/);
  assert.match(migration, /'3\.0\.0-alpha\.40'::text/);
  assert.match(migration, /to_jsonb\(27\)/);
});


test('Iteration 42 serializes chat authorization against membership and block mutations', async () => {
  const migration = await read('../supabase/migrations/202612170028_chat_authorization_locking.sql');
  const rollback = await read('../supabase/rollback/202612170028_chat_authorization_locking.rollback.sql');
  const communitySql = await read('../supabase/tests/community_access.sql');
  assert.match(migration, /for update/i);
  assert.match(migration, /for share/i);
  assert.match(migration, /dx:block:/);
  assert.match(migration, /chat_send_authorization_locking/);
  assert.match(rollback, /dx_platform_release_status_v40/);
  assert.match(communitySql, /message was accepted in an archived conversation/);
});


test('Iteration 43 serializes block checks with direct conversation creation and group invitations', async () => {
  const migration = await read('../supabase/migrations/202612170029_chat_creation_block_locking.sql');
  const rollback = await read('../supabase/rollback/202612170029_chat_creation_block_locking.rollback.sql');
  const community = await read('../supabase/tests/community_access.sql');
  assert.match(migration, /dx_platform_release_status_v42/);
  assert.match(migration, /chat_creation_block_locking/);
  assert.match(migration, /'3\.0\.0-alpha\.42'::text/);
  assert.match(migration, /to_jsonb\(29\)/);
  assert.match(rollback, /dx_platform_release_status_v42/);
  assert.match(community, /direct conversation creation is not serialized with block\/unblock/);
  assert.match(community, /group invitation is not serialized with block\/unblock/);
});

test('staging CLI 3.5 plans and applies only to the verified linked project', async () => {
  const workflow = await read('../.github/workflows/staging-acceptance.yml');
  const steps = workflow.split(/^      - name: /m);
  const index = phrase => steps.findIndex(step => step.includes(phrase));
  const link = index('supabase link --project-ref "$SUPABASE_PROJECT_REF"');
  const pushes = steps.filter(step => step.includes('supabase db push'));
  assert.ok(index('node scripts/verify-staging-dispatch.mjs') >= 0);
  assert.ok(index('node scripts/verify-staging-target.mjs') > index('node scripts/verify-staging-dispatch.mjs'));
  assert.ok(link > index('node scripts/verify-staging-target.mjs') && link < steps.indexOf(pushes[0]));
  assert.ok(steps[link].includes('SUPABASE_PROJECT_REF: ${{ secrets.STAGING_PROJECT_REF }}'));
  assert.doesNotMatch(steps[link], /--password|SUPABASE_DB_PASSWORD/);
  assert.equal(pushes.length, 2);
  for (const step of pushes) {
    assert.ok(step.includes('SUPABASE_DB_PASSWORD: ${{ secrets.SUPABASE_DB_PASSWORD }}'));
    assert.ok(step.includes('SUPABASE_ACCESS_TOKEN: ${{ secrets.SUPABASE_ACCESS_TOKEN }}'));
    assert.doesNotMatch(step, /--password|--db-url|--remote=/);
  }
  assert.match(pushes[0], /supabase db push --dry-run --remote --skip-vault\s*$/);
  assert.ok(pushes[1].includes('if: ${{ inputs.apply_migrations }}'));
  assert.match(pushes[1], /supabase db push --remote --skip-vault --yes\s*$/);
  assert.ok(index('node scripts/run-sql-acceptance.mjs --report-readiness') > steps.indexOf(pushes[1]));
});
