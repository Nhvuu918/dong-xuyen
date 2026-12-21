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
    if (specifier.endsWith('/lib/store-integrity') || specifier.endsWith('/lib/cosmetics') || specifier.endsWith('/lib/community-security')) return next(specifier + '.ts', context);
    return next(specifier, context);
  },
});
const { client } = await import(auth);
const { reviewSeller, reviewStoreProduct, saveSellerProduct, saveStorePromotion } = await import('../app/store/actions.ts');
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

test('seller preview accepts hex only and cannot set artwork paths, ownership or review status',async()=>{
  const fields={category_slug:'badge',title:'Huy hiệu',product_type:'badge',price_coins:'60',giftable:'true',accent:'#449977'};
  for(const change of [{accent:'url(https://bad.invalid)'},{title:' '},{price_coins:'1.5'},{category_slug:'gift'}]){
    assert.deepEqual(await submit(saveSellerProduct,{...fields,...change},'/store/seller?status=invalid'),[]);
  }
  const [write]=await submit(saveSellerProduct,{...fields,status:'active',design:'dawn',seller_id:randomUUID()},
    '/store/seller?status=product_pending',{result:product_id});
  assert.equal(write.name,'dx_store_seller_product_save');
  assert.deepEqual(write.args.p_metadata,{accent:fields.accent});
  assert.equal(write.args.p_status,undefined);
  assert.equal(write.args.p_seller_id,undefined);
});
test('promotion changes enforce RPC limits and administrative authorization before writing',async()=>{
  const fields={code:'DX10',discount_bps:1000,max_discount_coins:100,starts_at:'2026-12-10T12:00',
    ends_at:'2026-12-11T12:00',per_user_limit:1,enabled:'true'};
  for(const change of [{discount_bps:5001},{max_discount_coins:0},{ends_at:fields.starts_at},{max_redemptions:-1},{per_user_limit:21}]){
    assert.deepEqual(await submit(saveStorePromotion,{...fields,...change},'/studio/store?status=invalid'),[]);
  }
  assert.deepEqual(await submit(saveStorePromotion,fields,'/account',{admin:false}),[]);
});
