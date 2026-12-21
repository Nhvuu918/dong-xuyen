// Called only on the disposable database after the browser suite.
// The writer commits. Roll back the synthetic Admin and the erasure after inspection.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';

export async function testLifecycleRaces(connect) {
  const db = await connect(),
    admin = await connect(),
    writer = await connect();
  const actor = randomUUID(),
    victim = randomUUID();
  const create = (client, id) =>
    client.query(
      `insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data)
    values($1,$1::uuid::text||'@example.invalid',now(),'{}')`,
      [id],
    );
  async function login(client, sub) {
    const session = randomUUID();
    await client.query('reset role');
    await client.query('insert into auth.sessions(id,user_id,created_at) values($1,$2,clock_timestamp())', [
      session,
      sub,
    ]);
    await client.query('set local role authenticated');
    await client.query(
      `select set_config('request.jwt.claims',jsonb_build_object('sub',$1::uuid,
      'session_id',$2::uuid,'role','authenticated','amr',jsonb_build_array(jsonb_build_object(
      'method','password','timestamp',floor(extract(epoch from clock_timestamp())))))::text,true)`,
      [sub, session],
    );
  }
  try {
    await admin.query("set statement_timeout='12s'; begin");
    await writer.query("set statement_timeout='8s'");
    await create(db, victim);
    await db.query("set app.dx_wallet_entry_type='admin_adjustment'");
    await db.query('insert into public.dx_game_wallets(user_id,coins) values ($1,200)', [victim]);
    await create(db, actor);
    await admin.query('insert into dx_private.admin_slots(slot,user_id) values(2,$1)', [actor]);
    const system = (await db.query("select id from public.dx_conversations where kind='system'")).rows[0].id;
    for (const op of ['profile', 'message', 'checkout']) {
      await admin.query('savepoint scenario');
      await login(admin, actor);
      const ticket = randomUUID();
      await admin.query(`select public.dx_admin_begin_deletion($1,0,$2,'XÓA '||right($1::uuid::text,8))`, [
        victim,
        ticket,
      ]);
      await login(admin, actor);
      await writer.query('begin');
      await login(writer, victim);
      if (op === 'profile') await writer.query("select public.dx_save_profile('Race53','disposable')");
      if (op === 'message')
        await writer.query("select public.dx_send_message_idempotent($1,'Race53',null,$2)", [
          system,
          randomUUID(),
        ]);
      if (op === 'checkout') {
        await writer.query(
          "select public.dx_store_cart_add((select product_id from public.dx_store_catalog_list() where slug='first-light-badge'))",
        );
        const { q } = (await writer.query('select public.dx_store_checkout_quote(null,null) q')).rows[0];
        await writer.query('select public.dx_store_checkout($1,null,null,$2::jsonb,$3,$4)', [
          randomUUID(),
          JSON.stringify(q.items),
          q.subtotal_coins,
          q.total_coins,
        ]);
      }
      const erased = admin
        .query("select public.dx_admin_delete_member($1,$2,'Race53') ok", [victim, ticket])
        .catch((error) => ({ error }));
      const until = Date.now() + 5000;
      while (
        !(
          await db.query('select $1::int=any(pg_blocking_pids($2)) blocked', [
            writer.processID,
            admin.processID,
          ])
        ).rows[0].blocked
      ) {
        assert.ok(Date.now() < until, op);
        await delay(15);
      }
      await writer.query('commit');
      const result = await erased;
      if (result.error) throw result.error;
      assert.equal(result.rows[0].ok, true);
      await admin.query('reset role');
      const {
        rows: [outcome],
      } = await admin.query(
        `select
        exists(select from public.dx_profiles where user_id=$1) profile,
        exists(select from public.dx_messages where sender_id=$1 and body='Race53') content,
        (select count(*)::int from public.dx_store_orders where buyer_id=$1) orders,
        (select sum(delta_coins)::int from public.dx_coin_ledger where user_id=$1) ledger,
        (select coins::int from public.dx_game_wallets where user_id=$1) balance`,
        [victim],
      );
      assert.deepEqual(outcome, {
        profile: false,
        content: false,
        orders: Number(op === 'checkout'),
        ledger: op === 'checkout' ? 140 : 200,
        balance: op === 'checkout' ? 140 : 200,
      });
      await admin.query('rollback to savepoint scenario');
      console.log('PASS concurrent erasure and', op);
    }
  } finally {
    await writer.query('rollback').catch(() => {});
    await admin.query('rollback').catch(() => {});
    await Promise.all([db.end(), admin.end(), writer.end()]);
  }
}
