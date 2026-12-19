import { pathToFileURL } from 'node:url';
import { validateStagingDispatch } from './verify-staging-dispatch.mjs';

// Only the staging environment provides these inputs. Never fall back to application settings.
export function stagingBrowserInputs(env) {
  const { projectRef } = validateStagingDispatch({
    confirmation: env.TARGET_CONFIRMATION,
    expectedProjectRef: env.EXPECTED_PROJECT_REF,
    configuredProjectRef: env.STAGING_PROJECT_REF,
  });
  const anon = env.STAGING_SUPABASE_ANON_KEY;
  const invalid = () => { throw new Error('Invalid staging browser configuration.'); };
  if (!anon || anon.length > 4096) invalid();
  if (!/^sb_publishable_[a-zA-Z0-9_-]{20,}$/.test(anon)) {
    // Reject a privileged key before passing any values to the browser. Supabase verifies the signature.
    try {
      const parts = anon.split('.');
      const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
      if (parts.length !== 3 || !parts[0] || !parts[2] || payload.role !== 'anon' || payload.ref !== projectRef) invalid();
    } catch { invalid(); }
  }
  const accounts = ['A', 'B'].map(id => {
    const email = env['STAGING_TEST_EMAIL_' + id]?.trim().toLowerCase();
    const password = env['STAGING_TEST_PASSWORD_' + id];
    if (!email || !/^[^@\s]+@gmail\.com$/.test(email) || email.length > 254 ||
        !password || password.length < 12 || password.length > 128) invalid();
    return { email, password };
  });
  if (accounts[0].email === accounts[1].email) invalid();
  return { api: 'https://' + projectRef + '.supabase.co', anon, accounts };
}

// No user credentials are sent until this deployment passes the anonymous release gate.
export async function checkStagingReadiness({ api, anon }, release, request = fetch) {
  const response = await request(api + '/rest/v1/rpc/dx_platform_release_status', {
    method: 'POST', headers: { apikey: anon, 'Content-Type': 'application/json' }, body: '{}',
    redirect: 'error', signal: AbortSignal.timeout(8000),
  });
  const status = response.ok ? await response.json() : null;
  const required = ['admin_slots', 'storage_buckets', 'realtime_publication', 'registration_hook_grants',
    'profile_cosmetic_access', 'data_contract_access', 'lint_security_hardening'];
  if (status?.ready !== true || status.version !== release.RELEASE_VERSION ||
      status.migration_level !== release.RELEASE_MIGRATION_LEVEL ||
      required.some(key => status.checks?.[key] !== true)) {
    throw new Error('Staging release checks failed.');
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const inputs = stagingBrowserInputs(process.env);
    await checkStagingReadiness(inputs, await import('../lib/release.ts'));
    console.log('PASS staging release identity and required database checks');
    const { testAccounts } = await import('../tests/integration/browser-accounts.mjs');
    await testAccounts(inputs);
  } catch {
    console.error('Staging browser checks failed. Verify the selected environment, project, database readiness and two confirmed test accounts.');
    process.exitCode = 1;
  }
}
