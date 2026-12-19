import test from 'node:test';
import assert from 'node:assert/strict';
import { stagingBrowserInputs } from '../scripts/browser-staging.mjs';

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
