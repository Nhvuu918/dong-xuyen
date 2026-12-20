import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { registerHooks } from 'node:module';
import test from 'node:test';

const auth = 'data:text/javascript,' + encodeURIComponent(`
  export const client = { auth: { getUser: async () => ({data:{user:{email_confirmed_at:'verified'}}}) } };
  export const authClient = () => client;
`);
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier.endsWith('/lib/auth')) return { url: auth, shortCircuit: true };
    if (specifier.endsWith('/lib/community-security')) return next(specifier + '.ts', context);
    if (specifier === 'next/navigation') return { url: 'data:text/javascript,export function redirect(url){throw new Error(url)}', shortCircuit: true };
    if (specifier === 'next/cache') return { url: 'data:text/javascript,export function revalidatePath(){}', shortCircuit: true };
    return next(specifier, context);
  },
});
const { client } = await import(auth);
const { sendStoreCoins } = await import('../app/store/actions.ts');
hooks.deregister();

function transfer(result, active = true) {
  const form = new FormData();
  form.set('recipient_id', randomUUID());
  form.set('amount', '10');
  form.set('idempotency_key', randomUUID());
  client.rpc = async (name, args) => {
    if (name === 'dx_session_active') return { data: active };
    assert.equal(name, 'dx_store_coin_transfer');
    return result(args);
  };
  return () => sendStoreCoins(form);
}

test('an ambiguous Coin transfer response must not redirect and discard the pending key', async () => {
  const keys = [];
  const retry = transfer(args => {
    keys.push(args.p_idempotency_key);
    return keys.length === 1 ? { status: 0, error: { code: '', message: 'fetch failed' }, data: null } : { data: randomUUID() };
  });
  assert.deepEqual(await retry(), { status: 'unconfirmed' });
  assert.equal(keys.length, 1);
  await assert.rejects(retry(), { message: '/store/wallet?status=sent' });
  assert.deepEqual(keys, [keys[0], keys[0]]);
});

test('only a transfer receipt can confirm a gift, including on retry', async () => {
  for (const data of [null, undefined, false, '', {}, 'not-a-receipt']) {
    assert.deepEqual(await transfer(() => ({ data, error: null }))(), { status: 'unconfirmed' });
  }
  for (const error of [{ code: 'P0001', message: 'insufficient coins' }, { code: '22023', message: 'transfer key conflict' },
    { code: '42501', message: 'recipient unavailable' }, { code: '54000', message: 'daily gift limit' }]) {
    const status = error.code === 'P0001' ? 'insufficient' : error.code === '22023' ? 'key_conflict' : 'transfer_failed';
    await assert.rejects(transfer(() => ({ error })), { message: '/store/wallet?status=' + status });
  }
  await assert.rejects(transfer(() => assert.fail('inactive sender'), false), { message: '/login?status=session' });
});
