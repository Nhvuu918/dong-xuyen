// Non-destructive, secret-safe hosted staging verification for 052/053 contracts.
// Uses only the two existing confirmed Member staging fixtures from GitHub Environment secrets.
// Never logs emails, user IDs, tokens, balances, or provider error bodies.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import { checkStagingReadiness, stagingBrowserInputs } from './browser-staging.mjs';

const STAGING_APP_URL = 'https://dong-xuyen-staging.vercel.app';

async function checkRealtimeSubscribed(client, userId, accessToken) {
  await client.realtime.setAuth(accessToken);
  const channel = client.channel('dx-ext-e2e-' + randomUUID());
  try {
    const state = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('realtime_timeout')), 10000);
      channel
        .on('postgres_changes', {
          event: '*',
          schema: 'public',
          table: 'dx_inbox_versions',
          filter: 'user_id=eq.' + userId,
        }, () => {})
        .subscribe((status) => {
          if (status === 'SUBSCRIBED') {
            clearTimeout(timer);
            resolve(status);
          } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
            clearTimeout(timer);
            reject(new Error('realtime_' + status.toLowerCase()));
          }
        });
    });
    assert.equal(state, 'SUBSCRIBED');
  } finally {
    await client.removeChannel(channel).catch(() => {});
    await client.realtime.disconnect?.();
  }
}

async function runMemberChecks(api, anon, account, index) {
  const client = createClient(api, anon, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  let signedIn = false;
  try {
    const auth = await client.auth.signInWithPassword({
      email: account.email,
      password: account.password,
    });
    assert.ok(!auth.error && auth.data.session && auth.data.user?.id, 'sign_in_failed');
    signedIn = true;
    const userId = auth.data.user.id;
    const accessToken = auth.data.session.access_token;

    // 1. Active session check
    const active = await client.rpc('dx_session_active');
    assert.equal(active.error, null, 'session_active_error');
    assert.equal(active.data, true, 'session_inactive');

    // 2. Chat inbox 053 contract check (read-only)
    const inbox = await client.rpc('dx_chat_inbox');
    assert.equal(inbox.error, null, 'chat_inbox_error');
    assert.ok(Array.isArray(inbox.data), 'chat_inbox_shape');
    for (const room of inbox.data) {
      assert.ok(Object.hasOwn(room, 'peer_locked'), 'missing_peer_locked');
      assert.ok(Object.hasOwn(room, 'locked_member_ids'), 'missing_locked_member_ids');
      assert.ok(Object.hasOwn(room, 'lifecycle_version'), 'missing_lifecycle_version');
    }

    // 3. Realtime JWT subscription on dx_inbox_versions (052/053)
    await checkRealtimeSubscribed(client, userId, accessToken);

    // 4. Store 052 checkout integrity (read-only + verify legacy 3-arg RPC rejected)
    const catalog = await client.rpc('dx_store_catalog_list', { p_category: null });
    assert.equal(catalog.error, null, 'store_catalog_error');
    const quote = await client.rpc('dx_store_checkout_quote', { p_recipient_id: null, p_promo_code: null });
    if (quote.error) {
      // Empty cart legitimately raises cart_empty (22023/P0001); never allow forbidden/missing RPC.
      assert.notEqual(quote.error.code, '42883', 'checkout_quote_missing');
      assert.notEqual(quote.error.code, '42501', 'checkout_quote_forbidden');
    }
    const legacy = await client.rpc('dx_store_checkout', {
      p_idempotency_key: randomUUID(),
      p_recipient_id: null,
      p_promo_code: null,
    });
    assert.ok(legacy.error, 'legacy_checkout_must_be_rejected');

    // 5. Wallet / Coin / Ledger / Items read-only checks
    for (const [name, args] of [
      ['dx_game_wallet_get', undefined],
      ['dx_store_coin_ledger_get', { p_limit: 5 }],
      ['dx_store_coin_transfer_history', { p_limit: 5 }],
      ['dx_store_my_items', undefined],
      ['dx_list_friends', undefined],
    ]) {
      const res = args ? await client.rpc(name, args) : await client.rpc(name);
      assert.equal(res.error, null, name + '_error');
    }

    // 6. Profile read-only (049/050 contract)
    const profile = await client.rpc('dx_get_member_profile', { p_user_id: userId });
    assert.equal(profile.error, null, 'profile_read_error');

    // 7. Admin Studio & 053 permanent erasure boundary (non-admin fixtures must be denied)
    const isAdmin = await client.rpc('dx_is_admin');
    assert.equal(isAdmin.error, null, 'is_admin_error');
    assert.equal(isAdmin.data, false, 'fixture_must_not_be_admin');
    const adminOverview = await client.rpc('dx_admin_lifecycle_overview');
    assert.ok(adminOverview.error, 'admin_overview_must_be_denied');
    const adminMembers = await client.rpc('dx_admin_members', {
      p_query: '', p_after: null, p_locked: false, p_report: null,
    });
    assert.ok(adminMembers.error, 'admin_members_must_be_denied');
    const beginDelete = await client.rpc('dx_admin_begin_deletion', {
      p_member: randomUUID(),
      p_revision: 0,
      p_request: randomUUID(),
      p_confirmation: 'XÓA 00000000',
    });
    assert.ok(beginDelete.error, 'begin_deletion_must_be_denied');

    console.log(`PASS hosted extended E2E (session, chat 053, realtime JWT, checkout 052, wallet, profile, studio deny) for account ${index}`);
  } finally {
    if (signedIn) await client.auth.signOut({ scope: 'local' }).catch(() => {});
  }
}

async function checkHostedAppReady(release) {
  const response = await fetch(STAGING_APP_URL + '/api/ready', {
    redirect: 'error',
    signal: AbortSignal.timeout(10000),
  });
  assert.equal(response.status, 200, 'hosted_ready_status');
  const body = await response.json();
  assert.equal(body.status, 'ready', 'hosted_ready_flag');
  assert.equal(body.version, release.RELEASE_VERSION, 'hosted_version_mismatch');
  assert.equal(body.migration_level, release.RELEASE_MIGRATION_LEVEL, 'hosted_migration_mismatch');
  for (const key of ['supabase', 'storage_credentials', 'app_origin', 'database_schema', 'release_contract']) {
    assert.equal(body.checks?.[key], true, 'hosted_check_' + key);
  }
  console.log('PASS hosted staging /api/ready contract (version & migration 53)');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const inputs = stagingBrowserInputs(process.env);
    const release = await import('../lib/release.ts');
    await checkStagingReadiness(inputs, release);
    await checkHostedAppReady(release);
    for (const [idx, account] of inputs.accounts.entries()) {
      await runMemberChecks(inputs.api, inputs.anon, account, idx + 1);
    }
    console.log('PASS hosted staging extended non-destructive E2E (2 accounts)');
  } catch (error) {
    const label = /^[a-z0-9_]{3,40}$/.test(error?.message) ? error.message : 'check_failed';
    console.error('Hosted staging extended E2E failed:', label);
    process.exitCode = 1;
  }
}
