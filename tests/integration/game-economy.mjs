import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';

// Commits real transactions. The caller owns the throwaway database and destroys it after the test.
export async function testGameEconomy(connect) {
  const clients = [];
  const alice = randomUUID(), bob = randomUUID();
  try {
    for (let i = 0; i < 4; i++) {
      const client = await connect();
      clients.push(client);
      await client.query("set statement_timeout = '10s'; set idle_in_transaction_session_timeout = '15s'");
    }
    const [db, first, retry, peer] = clients;
    await db.query(`insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data)
      select id, id::text || '@example.invalid', now(), '{"display_name":"QA Player"}'::jsonb
      from unnest($1::uuid[]) as players(id)`, [[alice, bob]]);
    await db.query("set app.dx_wallet_entry_type = 'admin_adjustment'");
    await db.query('insert into public.dx_game_wallets(user_id,coins) values ($1,225)', [alice]);

    await first.query('set role anon');
    await assert.rejects(rpc(first, 'dx_game_wallet_get()'), { code: '42501' });
    await assert.rejects(rpc(first, "dx_gomoku_create_room('private')"), { code: '42501' });
    for (const [client, sub] of [[first, alice], [retry, alice], [peer, bob]]) {
      const session = randomUUID();
      await db.query("insert into auth.sessions(id,user_id,not_after) values ($1,$2,now()+interval '1 hour')", [session, sub]);
      await client.query('set role authenticated');
      await client.query("select set_config('request.jwt.claims',$1,false)", [
        JSON.stringify({ sub, session_id: session, role: 'authenticated' }),
      ]);
    }

    // Keep the first RPC uncommitted until PostgreSQL confirms that the second is waiting on it.
    async function contend(action, rival = action, expectedError) {
      await first.query('begin');
      const original = await action(first);
      const pending = Promise.allSettled([rival(retry)]);
      const deadline = performance.now() + 4000;
      while (true) {
        const { rows } = await db.query('select $1 = any(pg_blocking_pids($2)) as blocked', [first.processID, retry.processID]);
        if (rows[0].blocked) break;
        assert.ok(performance.now() < deadline, 'No concurrent lock wait observed');
        await delay(10);
      }
      await first.query('commit');
      const [outcome] = await pending;
      if (expectedError) {
        assert.equal(outcome.status, 'rejected');
        const { code, message } = outcome.reason;
        assert.deepEqual({ code, message }, expectedError);
      } else if (outcome.status === 'rejected') throw outcome.reason;
      return [original, outcome.value];
    }

    assert.equal(await rpc(first, 'dx_send_friend_request($1)', [bob]), 'pending');
    assert.equal(await rpc(peer, 'dx_respond_friend_request($1,true)', [alice]), true);
    const giftKey = randomUUID(), orderKey = randomUUID();
    const gift = (client, key = giftKey, amount = 40) =>
      rpc(client, "dx_store_coin_transfer($1,$2,'QA',$3)", [bob, amount, key]);
    const quote = async (client, recipient = null, promo = null) =>
      rpc(client, 'dx_store_checkout_quote($1,$2)', [recipient, promo]);
    const checkout = (client, key = orderKey, recipient = null, q = null, promo = null) => {
      if (!q) throw new Error('Expected quote for 052 checkout');
      return rpc(client, 'dx_store_checkout($1,$2,$3,$4::jsonb,$5,$6)',
        [key, recipient, promo, JSON.stringify(q.items), q.subtotal_coins, q.total_coins]);
    };
    const add = async slug => assert.equal(await rpc(first,
      'dx_store_cart_add((select product_id from public.dx_store_catalog_list() where slug=$1))', [slug]), true);

    await assert.rejects(rpc(peer, 'dx_store_admin_product_review($1,true)', [randomUUID()]), { code: '42501' });
    await assert.rejects(rpc(peer, "dx_store_coin_transfer($1,101,'QA',$2)", [alice, randomUUID()]), { code: '22023' });
    const [transfer, duplicate] = await contend(gift);
    assert.ok(transfer);
    assert.equal(duplicate, transfer);
    await assert.rejects(gift(retry, giftKey, 41), { code: '22023', message: 'transfer key conflict' });
    await add('first-light-badge');
    const badgeQuote = await quote(first);
    assert.equal(badgeQuote.total_coins, 60);
    // Legacy 3-arg RPC must refuse execution for authenticated users.
    await assert.rejects(rpc(first, 'dx_store_checkout($1,null,null)', [randomUUID()]), { code: '42501' });
    await assert.rejects(checkout(first,randomUUID(),randomUUID(),badgeQuote),{code:'42501',message:'recipient unavailable'});
    // Concurrent price change while holding product lock -> waiting checkout rejects with 40001 price_changed.
    await db.query('begin');
    await db.query("update public.dx_store_products set price_coins=65 where slug='first-light-badge'");
    const racingCheckout = checkout(retry, randomUUID(), null, badgeQuote).then(
      () => ({ ok: true }),
      err => ({ ok: false, code: err.code, message: err.message }),
    );
    await new Promise(r => setTimeout(r, 80));
    await db.query('commit');
    const raceResult = await racingCheckout;
    assert.deepEqual(raceResult, { ok: false, code: '40001', message: 'price_changed' });
    await db.query("update public.dx_store_products set price_coins=60 where slug='first-light-badge'");
    await db.query(`insert into public.dx_store_promotions(code,discount_bps,max_discount_coins,starts_at,ends_at)
      values ('QA-EXPIRED',1000,10,now()-interval '2 days',now()-interval '1 day')`);
    await assert.rejects(checkout(first,randomUUID(),null,badgeQuote,'QA-EXPIRED'),
      {code:'22023',message:'promotion unavailable'});
    const [order, replay] = await contend(c => checkout(c, orderKey, null, badgeQuote));
    assert.ok(order.order_id);
    assert.equal(order.status, 'paid');
    assert.equal(order.total_coins, 60);
    assert.equal(replay.order_id, order.order_id);
    assert.equal(replay.idempotent, true);
    await assert.rejects(checkout(retry, orderKey, bob, badgeQuote), { code: '22023', message: 'checkout key conflict' });

    const detail=await rpc(first,'dx_store_order_detail($1)',[order.order_id]);
    assert.equal(detail.id,order.order_id);
    assert.equal(detail.recipient_id,alice);
    assert.equal(detail.items[0].unit_price_coins,order.total_coins);
    await assert.rejects(rpc(peer,'dx_store_order_detail($1)',[order.order_id]),{code:'42501'});
    const badge=(await first.query("select product_id from public.dx_store_my_items() where product_type='badge'")).rows[0].product_id;
    await assert.rejects(rpc(peer,'dx_store_equip_item($1)',[badge]),{code:'22023'});
    await assert.rejects(add('first-light-badge'),{code:'22023',message:'product unavailable'});
    assert.equal(await rpc(first,'dx_store_equip_item($1)',[badge]),true);
    const worn=async()=> (await retry.query('select is_equipped from public.dx_store_my_items() where product_id=$1',[badge])).rows[0].is_equipped;
    assert.equal(await worn(),true);
    assert.equal(await rpc(first,"dx_store_unequip_item('badge')"),true);
    assert.equal(await worn(),false);

    // Both operations fit the remaining 125 Coin separately. Only the first may spend.
    await add('pear-sticker-pack');
    const stickerQuote = await quote(first);
    await contend(c => gift(c, randomUUID()), c => checkout(c, randomUUID(), null, stickerQuote),
      { code: 'P0001', message: 'insufficient coins' });
    const { rows: [state] } = await db.query(`select
      (select count(*)::int from public.dx_store_coin_transfers where sender_id=$1) as gifts,
      (select count(*)::int from public.dx_store_orders where buyer_id=$1) as orders,
      (select count(*)::int from public.dx_store_entitlements where owner_id=$1) as items,
      (select coins::int from public.dx_game_wallets where user_id=$1) as sender,
      (select coins::int from public.dx_game_wallets where user_id=$2) as recipient`, [alice, bob]);
    assert.deepEqual(state, { gifts: 2, orders: 1, items: 1, sender: 85, recipient: 80 });

    for (const [key, prefix, create, cells] of [
      ['tic-tac-toe', 'dx_game', "dx_game_create_room('tic-tac-toe','multiplayer','private')", [0, 3, 1, 4, 2]],
      ['gomoku', 'dx_gomoku', "dx_gomoku_create_room('private')", [0, 15, 1, 16, 2, 17, 3, 18, 4]],
    ]) {
      const id = await rpc(first, create);
      const room = await rpc(first, prefix + '_room_get($1)', [id]);
      await assert.rejects(rpc(peer, prefix + '_room_get($1)', [id]), { code: '42501' });
      assert.equal(await rpc(peer, prefix + '_join_by_code($1)', [room.room_code]), id);
      const move = (client, index) => rpc(client, prefix + '_play_move($1,$2,$3)', [id, cells[index], index + 1]);
      const opening = c => move(c, 0);
      const [initial] = await contend(opening, opening, { code: '40001', message: 'stale game state' });
      assert.equal(initial.version, 2);
      for (let i = 1; i < cells.length - 1; i++) await move(i % 2 ? peer : first, i);
      const finish = c => move(c, cells.length - 1);
      const [result] = await contend(finish, finish, { code: '55000', message: 'game is not active' });
      assert.equal(result.status, 'finished');
      assert.equal(result.winner, 'X');
      assert.equal(result.moves.length, cells.length);
      const { rows } = await peer.query(`select user_id,games_played::int,wins::int,losses::int
        from public.dx_game_leaderboard_v2($1,'wins',50) where user_id in ($2,$3) order by rank_position`, [key, alice, bob]);
      assert.deepEqual(rows, [
        { user_id: alice, games_played: 1, wins: 1, losses: 0 },
        { user_id: bob, games_played: 1, wins: 0, losses: 1 },
      ]);
    }

    // Disposable, isolated fixtures only. Never change a seeded product.
    const slug='qa-'+randomUUID();
    const {rows:[product]}=await db.query(`insert into public.dx_store_products
      (category_id,slug,title,product_type,price_coins,status)
      select id,$1,'Fixture','badge',1,'active' from public.dx_store_categories where slug='badge'
      returning id`,[slug]);
    const sticker=(await first.query("select product_id from public.dx_store_cart_get() where slug='pear-sticker-pack'")).rows[0];
    assert.equal(await rpc(first,'dx_store_cart_remove($1)',[sticker.product_id]),true);
    await add(slug);
    const giftQuote=await quote(first,bob);
    await db.query("update public.dx_store_products set status='archived' where id=$1",[product.id]);
    await assert.rejects(checkout(first,randomUUID(),bob,giftQuote),{code:'22023',message:'cart contains unavailable items'});
    await db.query("update public.dx_store_products set status='active' where id=$1",[product.id]);
    const key=randomUUID();
    const sent=await checkout(first,key,bob,giftQuote);
    assert.equal(sent.total_coins,1);
    assert.equal((await checkout(retry,key,bob,giftQuote)).order_id,sent.order_id);
    assert.equal((await rpc(peer,'dx_store_order_detail($1)',[sent.order_id])).recipient_id,bob);
    assert.equal((await peer.query('select product_id from public.dx_store_my_items() where product_id=$1',[product.id])).rowCount,1);
    const alerts=await rpc(peer,"dx_notification_center_search('economy')");
    assert.equal(alerts.items.filter(e=>e.entity_id===sent.order_id && e.payload.gifted===true).length,1);
    await add(slug);
    await assert.rejects(checkout(first,randomUUID(),bob,giftQuote),{code:'22023',message:'cart contains unavailable items'});
    const entries=await first.query("select delta_coins::int from public.dx_store_coin_ledger_get(100) where entry_type='purchase' order by id");
    assert.deepEqual(entries.rows.map(row=>row.delta_coins),[-60,-1]);
    console.log('PASS store ownership, receipt privacy, unavailable products, expired code, gifts and ledger');

    // A revoked session must not retrieve another session's cached results, even for the same user.
    const session = await rpc(retry, 'dx_session_active()');
    assert.equal(session, true);
    const { rows: [claims] } = await retry.query("select auth.jwt()->>'session_id' as id");
    const revoked = await db.query("update auth.sessions set not_after=now()-interval '1 minute' where id=$1 and user_id=$2", [claims.id, alice]);
    assert.equal(revoked.rowCount, 1);
    assert.equal(await rpc(retry, 'dx_session_active()'), false);
    await assert.rejects(gift(retry), { code: '22023' });
    await assert.rejects(checkout(retry, orderKey, null, badgeQuote), { code: '42501' });
    assert.equal((await checkout(first, orderKey, null, badgeQuote)).order_id, order.order_id);

    // A committed gift remains retryable after blocking. New gifts and peer rankings are unavailable.
    assert.equal(await rpc(peer, 'dx_block_user($1)', [alice]), true);
    assert.equal(await gift(first), transfer);
    await assert.rejects(gift(first, randomUUID()), { code: '42501' });
    for (const [member, self, other, opening] of [[first, alice, bob, 85 - sent.total_coins], [peer, bob, alice, 80]]) {
      const ranks = await member.query("select user_id from public.dx_game_leaderboard_v2(null,'xp',50)");
      assert.ok(ranks.rows.some(row => row.user_id === self));
      assert.ok(!ranks.rows.some(row => row.user_id === other));
      const { rows: [rewards] } = await db.query(`select sum(games_count)::int as games,
        sum(coins_awarded)::int as coins, sum(xp_awarded)::int as xp
        from public.dx_game_reward_daily where user_id=$1`, [self]);
      assert.equal(rewards.games, 2);
      const { rows: [wallet] } = await member.query(`select w.coins = sum(l.delta_coins) as coins,
          w.xp = sum(l.delta_xp) as xp, w.coins::int as balance, w.xp::int as experience
        from public.dx_game_wallet_get() w cross join public.dx_store_coin_ledger_get(100) l
        group by w.coins,w.xp`);
      assert.ok(rewards.coins > 0 && rewards.xp > 0);
      assert.deepEqual(wallet, { coins: true, xp: true, balance: opening + rewards.coins, experience: rewards.xp });
    }
  } finally {
    await Promise.all(clients.map(client => client.end()));
  }
}

// SQL expressions come from fixed test cases. All fixture data uses PostgreSQL parameters.
async function rpc(client, expression, params = []) {
  const { rows } = await client.query(`select public.${expression} as result`, params);
  return rows[0].result;
}
