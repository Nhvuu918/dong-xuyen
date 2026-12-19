import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { randomUUID } from 'node:crypto';

// Execute the real actions with only the Next request boundary and Supabase replaced.
const auth = 'data:text/javascript,' + encodeURIComponent(`
  export const client = { auth: { getUser: async () => ({data:{user:{email_confirmed_at:'verified'}}}) } };
  export const authClient = () => client;
`);
const redirects = 'data:text/javascript,' + encodeURIComponent('export function redirect(url) { throw new Error(url) }');
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier.endsWith('/lib/auth')) return { url: auth, shortCircuit: true };
    if (specifier === 'next/navigation') return { url: redirects, shortCircuit: true };
    if (specifier === 'next/cache') return { url: 'data:text/javascript,export function revalidatePath() {}', shortCircuit: true };
    if (specifier.endsWith('/lib/community-security')) return next(specifier + '.ts', context);
    return next(specifier, context);
  },
});
const { client } = await import(auth);
const { reviewSeller, reviewStoreProduct } = await import('../app/store/actions.ts');
const { updateGameConfig, updateQuestConfig, updateAchievementConfig } = await import('../app/studio/games/actions.ts');
hooks.deregister();

async function submit(action, fields, destination, { active = true, admin = true, result = true } = {}) {
  const writes = [];
  client.rpc = async (name, args) => {
    if (name === 'dx_session_active') return { data: active };
    if (name === 'dx_is_admin') return { data: admin };
    writes.push({ name, args });
    return { data: result };
  };
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    for (const entry of [value].flat()) if (entry !== undefined) form.append(key, entry);
  }
  await assert.rejects(action(form), { message: destination });
  return writes;
}

const product_id = randomUUID();
test('a missing, invalid or duplicated product decision cannot reject a product', async () => {
  for (const approve of [undefined, '', 'yes', ['true', 'false']]) {
    assert.deepEqual(await submit(reviewStoreProduct, { product_id, approve }, '/studio/store?status=invalid'), []);
  }
});

test('a stale product or seller review cannot report a successful update', async () => {
  for (const [action, fields] of [[reviewStoreProduct, { product_id, approve: 'true' }],
    [reviewSeller, { user_id: randomUUID(), status: 'approved' }]]) {
    for (const result of [false, null]) await submit(action, fields, '/studio/store?status=review_failed', { result });
  }
});

test('only explicit decisions reach the product RPC as booleans, after session and Admin checks', async () => {
  const fields = { product_id, approve: 'true' };
  assert.deepEqual(await submit(reviewStoreProduct, fields, '/account', { admin: false }), []);
  assert.deepEqual(await submit(reviewStoreProduct, fields, '/login?status=session', { active: false }), []);
  for (const approve of ['true', 'false']) {
    const writes = await submit(reviewStoreProduct, { product_id, approve }, '/studio/store?status=reviewed');
    assert.deepEqual(writes, [{ name: 'dx_store_admin_product_review', args: { p_product_id: product_id, p_approve: approve === 'true' } }]);
  }
});

for (const [action, identity] of [[updateGameConfig, { game_key: 'tic-tac-toe' }],
  [updateQuestConfig, { quest_key: 'daily', target: '1' }],
  [updateAchievementConfig, { achievement_key: 'winner', target: '100000' }]]) {
  test(action.name + ' requires explicit, in-range reward integers and preserves intentional zero', async () => {
    const fields = { ...identity, reward_xp: '0', reward_coins: '0' };
    for (const invalid of [undefined, '', ' ', '1.1', '101', ['0', '1']]) {
      assert.deepEqual(await submit(action, { ...fields, reward_xp: invalid }, '/studio/games?status=invalid'), []);
    }
    for (const invalid of [undefined, '', '-1', '51']) {
      assert.deepEqual(await submit(action, { ...fields, reward_coins: invalid }, '/studio/games?status=invalid'), []);
    }
    const [write] = await submit(action, fields, '/studio/games?status=saved');
    assert.equal(write.args.p_reward_xp, 0);
    assert.equal(write.args.p_reward_coins, 0);
  });
}
