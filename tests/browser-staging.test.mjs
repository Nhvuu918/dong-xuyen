import test from 'node:test';
import assert from 'node:assert/strict';
import { stagingBrowserInputs, checkStagingReadiness } from '../scripts/browser-staging.mjs';

const ref = 'a'.repeat(20);
const input = {
  TARGET_CONFIRMATION: 'dong-xuyen-staging', EXPECTED_PROJECT_REF: ref, STAGING_PROJECT_REF: ref,
  STAGING_SUPABASE_ANON_KEY: 'sb_publishable_' + 'a'.repeat(30),
  STAGING_TEST_EMAIL_A: 'first@gmail.com', STAGING_TEST_EMAIL_B: 'second@gmail.com',
  STAGING_TEST_PASSWORD_A: 'x'.repeat(14), STAGING_TEST_PASSWORD_B: 'y'.repeat(14),
};
const fake = (role, project = ref) => 'test.' + Buffer.from(JSON.stringify({ role, ref: project })).toString('base64url') + '.test';

test('staging browser uses the confirmed project only and requires two distinct fixtures', () => {
  const config = stagingBrowserInputs({ ...input, SUPABASE_URL: 'https://unexpected.invalid' });
  assert.equal(config.api, 'https://' + ref + '.supabase.co');
  assert.equal(config.accounts.length, 2);
  for (const key of Object.keys(input)) assert.throws(() => stagingBrowserInputs({ ...input, [key]: undefined }));
  for (const change of [{ EXPECTED_PROJECT_REF: 'b'.repeat(20) }, { TARGET_CONFIRMATION: 'prod' },
    { STAGING_TEST_EMAIL_A: ' SECOND@GMAIL.COM ' }, { STAGING_TEST_PASSWORD_A: 'tiny' }]) {
    assert.throws(() => stagingBrowserInputs({ ...input, ...change }));
  }
});

test('staging browser rejects server keys, malformed keys and legacy keys from another project', () => {
  assert.equal(stagingBrowserInputs({ ...input, STAGING_SUPABASE_ANON_KEY: fake('anon') }).anon, fake('anon'));
  for (const key of ['sb_secret_' + 'a'.repeat(30), fake('service_role'), fake('anon', 'b'.repeat(20)), 'bad']) {
    assert.throws(() => stagingBrowserInputs({ ...input, STAGING_SUPABASE_ANON_KEY: key }), /Invalid staging browser configuration/);
  }
});

test('staging preflight checks the selected release without sending user credentials', async () => {
  const config = stagingBrowserInputs(input);
  const release = { RELEASE_VERSION: 'expected', RELEASE_MIGRATION_LEVEL: 51 };
  const checks = { admin_slots:true, storage_buckets:true, realtime_publication:true,
    registration_hook_grants:true, profile_cosmetic_access:true, data_contract_access:true,
    lint_security_hardening:true };
  const status = { ready:true, version:'expected', migration_level:51, checks };
  const check = payload => checkStagingReadiness(config, release, async (url, options) => {
    assert.equal(url, config.api + '/rest/v1/rpc/dx_platform_release_status');
    assert.equal(options.redirect, 'error');
    assert.deepEqual(options.headers, { apikey: config.anon, 'Content-Type': 'application/json' });
    assert.equal(options.body, '{}');
    return Response.json(payload);
  });
  await check(status);
  for (const change of [{ version:'old' }, { migration_level:49 }, { ready:false }, { checks:null }]) {
    await assert.rejects(check({ ...status, ...change }), /release checks failed/);
  }
  for (const key of Object.keys(checks)) {
    await assert.rejects(check({ ...status, checks:{ ...checks, [key]:false } }), /release checks failed/);
  }
});
