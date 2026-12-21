import assert from 'node:assert/strict';
import sharp from 'sharp';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { createClient } from '@supabase/supabase-js';
import { testAccounts } from './browser-accounts.mjs';

async function eventually(check) {
  const until = Date.now() + 15000;
  while (!(await check())) {
    assert.ok(Date.now() < until);
    await delay(150);
  }
}

async function confirmInMailpit(email) {
  const mail = async path => {
    const response = await fetch('http://127.0.0.1:54324/api/v1/' + path, { redirect: 'error', signal: AbortSignal.timeout(5000) });
    assert.ok(response.ok);
    return response.json();
  };
  let message;
  await eventually(async () => {
    message = (await mail('messages')).messages.find(item => item.To.some(to => to.Address === email));
    return message;
  });
  const { HTML } = await mail('message/' + encodeURIComponent(message.ID));
  const link = new URL(HTML.match(/href="([^"]+\/auth\/v1\/verify\?[^"]+)"/)[1].replaceAll('&amp;', '&'));
  assert.ok(['http://127.0.0.1:54321', 'http://localhost:54321'].includes(link.origin));
  assert.equal(link.pathname, '/auth/v1/verify');
  const response = await fetch(link, { redirect: 'manual', signal: AbortSignal.timeout(5000) });
  assert.ok([302, 303].includes(response.status));
  assert.ok(!response.headers.get('location')?.includes('error='));
}

async function rpc(client, name, args) {
  const { data, error } = await client.rpc(name, args);
  if (error) throw error;
  return data;
}

// Exercise the actual Server Action from the second browser, then verify the persisted value by RPC.
async function setDirectAlerts(page, client, enabled) {
  await page.goto('/notifications/settings');
  const checkbox = page.locator('input[name="direct_messages"]');
  assert.equal(await checkbox.isChecked(), !enabled);
  await checkbox.setChecked(enabled);
  await page.getByRole('button', { name: 'Lưu cài đặt' }).click();
  await page.waitForURL('**/notifications/settings?status=saved');
  assert.equal((await rpc(client, 'dx_notification_preferences_get')).direct_messages, enabled);
}

// Run only on the disposable stack. No uploaded media or messages are persisted.
async function checkDraft(page, member, dm) {
  await page.goto('/community/' + dm);
  const editor = page.locator('textarea[name="body"]:not([readonly])');
  await editor.fill('QA pending edit');
  const saved = await page.evaluate(({ member, dm }) => {
    window.dispatchEvent(new Event('pagehide'));
    const tab = sessionStorage.getItem('dx.chat.draft.tab.v1');
    const key = 'dx.chat.draft.v1.' + member + '.' + dm + '.' + tab;
    const draft = JSON.parse(localStorage.getItem(key) || 'null');
    const id = document.querySelector('input[name="client_message_id"]').value;
    return Boolean(id && draft?.clientMessageId === id && draft.body === 'QA pending edit');
  }, { member, dm });
  assert.ok(saved, 'pagehide must save the latest edit and its retry id');
  await editor.fill('');
  console.log('PASS draft and retry id survive pagehide');
}

async function checkUpload(page) {
  await page.goto('/account', { waitUntil: 'networkidle' });
  const picker = page.locator('.profile-media-picker');
  const previous = await picker.locator('[name="avatar_path"]').inputValue();
  const save = page.getByRole('button', { name: 'Lưu hồ sơ', exact: true });
  const endpoint = '**/api/profile/media';
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  await page.route(endpoint, async route => {
    await pending;
    await route.fulfill({ status: 201, json: {} });
  });
  try {
    const input = await sharp({ create: { width: 900, height: 600, channels: 3, background: '#acf' } }).png().toBuffer();
    await picker.locator('input[type=file]').first().setInputFiles({
      name: 'fixture.png', mimeType: 'image/png', buffer: input,
    });
    const editor = picker.getByRole('dialog');
    await editor.locator('.crop-frame').waitFor();
    await editor.getByRole('button', { name: 'Phóng to' }).click();
    await editor.locator('.crop-frame').press('ArrowRight');
    await editor.getByRole('button', { name: 'Xoay 90°' }).click();
    const request = page.waitForRequest(endpoint);
    await editor.getByRole('button', { name: 'Dùng ảnh này' }).click();
    const posted = await request;
    const data = await new Response(posted.postDataBuffer(), {
      headers: { 'content-type': posted.headers()['content-type'] },
    }).formData();
    const photo = await sharp(Buffer.from(await data.get('file').arrayBuffer())).metadata();
    assert.equal(photo.format, 'webp');
    assert.equal(photo.width, 500);
    assert.equal(photo.height, 500);
    assert.ok(await save.isDisabled(), 'cannot submit the old path during upload');
  } finally {
    release();
  }
  await picker.getByRole('status').filter({ hasText: 'Chưa xác nhận' }).waitFor();
  assert.equal(await picker.locator('[name="avatar_path"]').inputValue(), previous);
  await picker.getByRole('button', { name: 'Hủy', exact: true }).click();
  assert.ok(await save.isEnabled());
  await page.unroute(endpoint);
  console.log('PASS pending profile upload blocks save, invalid result preserves previous media');
}

async function checkWorldAccess(page, admin) {
  const response = await page.goto('/map',{waitUntil:'networkidle'});
  assert.equal(response.status(),200);
  const card = page.locator('#world-info');
  await page.locator('[data-place=garden]').click();
  await card.locator('a[href="/account#anh-dai-dien"]').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('[data-place=arts]').click();
  if (admin) await card.locator('a[href="/studio"]').waitFor();
  else {
    await card.getByText(/không có quyền vào Studio/).waitFor();
    assert.equal(await card.locator('a').count(),0);
  }
}

// Only in the disposable Supabase stack. Do not request GPS, embed tiles or submit a check-in.
async function checkPlaces(page, slug) {
  await page.goto('/map?q='+slug+'&country=VN');
  await page.locator('#lich-su-checkin').waitFor();
  await page.locator('#su-kien a[href="/map/'+slug+'"]').waitFor();
  await page.locator('.atlas-pin').waitFor({state:'attached'});
  await page.locator('.map-place-row').filter({hasText:slug}).click();
  await page.locator('.leaflet-popup-content a[href="/map/'+slug+'"]').waitFor();
  assert.equal(await page.locator('.world-view').count(),0);
  const detail = await page.request.get('/map/'+slug);
  assert.equal(detail.status(),200);
  assert.match(await detail.text(),/Check-in tại địa điểm/);
  console.log('PASS published place, legacy filters, pin, event, history and check-in entry');
}

async function checkSeamlessChat(sender, recipient, dm, accounts) {
  const tabs = await Promise.all([sender, recipient].map(page => page.context().newPage()));
  try {
    const [mobile, desktop] = tabs;
    await Promise.all(tabs.map(async (page, index) => {
      await page.goto('/community/' + dm);
      await page.locator('.tea-signal').getByText('Đang trực tuyến').waitFor();
      await page.locator('.chat-composer textarea:not([readonly])').waitFor();
      const wrongViewer = await page.request.get('/api/community/sync?room=' + dm + '&viewer=' + accounts[index]);
      assert.equal(wrongViewer.status(), 401);
      assert.match(wrongViewer.headers()['cache-control'], /no-store/);
      await page.evaluate(() => {
        const list = document.querySelector('.message-list');
        window.sameTimeline = () => list.isConnected && list === document.querySelector('.message-list');
      });
    }));
    const body = 'Đông 川 ' + randomUUID();
    const message = (page, value) => page.locator('.chat-row:not(.optimistic)').getByText(value, { exact: true });
    const editor = mobile.locator('.chat-composer textarea');
    await editor.fill(body);
    await editor.press('Control+Enter');
    await Promise.all(tabs.map(page => message(page, body).waitFor({ timeout: 20000 })));
    const row = mobile.locator('.chat-row.own:not(.optimistic)').filter({ hasText: body });
    assert.equal(await row.getByText('Đã gửi',{exact:true}).count(),0);
    await row.locator('.more-trigger').click();
    await row.getByText('Sửa', { exact: true }).click();
    const revised = body + ' edited';
    await row.getByLabel('Sửa tin nhắn').fill(revised);
    await row.getByRole('button', { name: 'Lưu', exact: true }).click();
    await Promise.all(tabs.map(page => message(page, revised).waitFor({ timeout: 20000 })));
    await row.locator('.more-trigger').click();
    await row.getByText('Thu hồi', { exact: true }).click();
    await row.getByRole('button', { name: 'Xác nhận thu hồi' }).click();
    await message(mobile, 'Tin nhắn đã được thu hồi').waitFor();
    // RLS can withhold the recalled UPDATE. Exercise the focus recovery path.
    await desktop.bringToFront();
    await desktop.evaluate(() => window.dispatchEvent(new Event('focus')));
    await message(desktop, 'Tin nhắn đã được thu hồi').waitFor();
    for (const page of tabs) {
      assert.ok(await page.evaluate(() => window.sameTimeline()));
      assert.equal(await page.locator('.message-list .chat-row').count(), 1);
      assert.equal(await page.locator('.message-list').getByText(revised).count(), 0);
    }
    console.log('PASS isolated two-account DM, actor mismatch, live edit, recall, stable timelines');
  } finally {
    await Promise.all(tabs.map(tab => tab.close()));
  }
}

async function checkRevocation([a, b], member, page, admin, ids) {
  const dm = await rpc(a, 'dx_start_direct', { p_other_user: member });
  await checkSeamlessChat(page, admin, dm, ids);
  // Leave the original notification session untouched.
  for (const check of [checkDraft, checkUpload]) {
    const tab = await page.context().newPage();
    try {
      await check(tab, member, dm);
    } finally {
      await tab.close();
    }
  }
  const received = [new Set(), new Set()];
  const notices = new Set();
  const live = [false, false, false];
  await Promise.all([a, b].map(async (client, index) => {
    // The SDK may defer its first token update until after the join acknowledgement.
    await client.realtime.setAuth();
    const subscribe = (slot, table, filter, receive) => {
      client.channel('qa-' + randomUUID())
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table, filter }, receive)
        .subscribe(status => {
          live[slot] = status === 'SUBSCRIBED';
          console.log('Realtime channel', slot, status);
        });
    };
    subscribe(index, 'dx_messages', 'conversation_id=eq.' + dm, ({ new: row }) => received[index].add(row.id));
    if (index === 1) subscribe(2, 'dx_notifications', 'user_id=eq.' + member, ({ new: row }) => {
      notices.add(row.payload?.message_id);
    });
  }));
  await eventually(() => live.every(Boolean));
  console.log('PASS all Realtime subscriptions connected');
  const send = () => rpc(a, 'dx_send_message_idempotent', {
    p_conversation_id: dm, p_body: 'QA ' + randomUUID(), p_reply_to: null, p_client_message_id: randomUUID(),
  });
  await setDirectAlerts(page, b, false);
  const muted = await send();
  await eventually(() => received.every(set => set.has(muted)));
  const feed = await rpc(b, 'dx_notification_center_search', { p_category: 'messages' });
  assert.ok(!feed.items.some(row => row.payload.message_id === muted));
  assert.equal((await rpc(a, 'dx_notification_preferences_get')).direct_messages, true);
  await setDirectAlerts(page, b, true);
  console.log('PASS muted DM delivered without notification and preferences isolated per account');
  await page.goto('/notifications');
  await page.getByRole('status').filter({ hasText: 'Đang trực tuyến' }).waitFor();
  const before = await send();
  try {
    await eventually(() => received.every(set => set.has(before)) && notices.has(before));
  } finally {
    console.log('Pre-revocation events (sender, recipient, notification)',
      received[0].has(before), received[1].has(before), notices.has(before));
  }
  assert.ok(!notices.has(muted));
  const inbox = await rpc(b, 'dx_notification_center_search', { p_category: 'messages' });
  const notice = inbox.items.find(row => row.payload.message_id === before);
  assert.ok(notice?.id && !notice.read_at);
  // Even the sending Admin cannot acknowledge the recipient's notification.
  assert.equal(await rpc(a, 'dx_mark_notification_read', { p_id: notice.id }), false);
  const item = page.locator('article').filter({ has: page.locator('a[href="/community/' + dm + '"]') });
  await item.getByRole('button', { name: 'Đánh dấu đã đọc', exact: true }).click();
  await eventually(async () => {
    const current = await rpc(b, 'dx_notification_center_search', { p_category: 'messages' });
    return current.items.some(row => row.payload.message_id === before && row.read_at);
  });
  console.log('PASS Realtime DM, browser notification link and mark-read Server Action');
  assert.equal(await rpc(a, 'dx_admin_moderate', {
    p_member: member, p_revision: 0, p_action: 'revoke', p_reason: 'QA isolated session', p_report: null,
  }), 1);
  assert.equal(await rpc(b, 'dx_session_active'), false);
  await assert.rejects(rpc(b, 'dx_mark_notification_read', { p_id: notice.id }), { code: '42501' });
  await assert.rejects(rpc(b, 'dx_send_message_idempotent', {
    p_conversation_id: dm, p_body: 'Revoked QA', p_reply_to: null, p_client_message_id: randomUUID(),
  }), { code: '22023' });
  console.log('PASS notification ownership and revoked DM and notification writes');
  const after = await send();
  await eventually(() => received[0].has(after));
  await delay(2000);
  assert.ok(live.every(Boolean));
  assert.ok(!received[1].has(after) && !notices.has(after));
  console.log('PASS no new DM or notification on revoked subscription with positive DM control');
  return after;
}

// Only called by test-isolated after checking the fresh loopback stack. Mail stays in Mailpit.
export async function testIsolatedAuth(connect, api, anon) {
  assert.equal(api, 'http://127.0.0.1:54321');
  const accounts = [0, 1].map(() => ({ email: 'dx' + randomUUID().replaceAll('-', '') + '@gmail.com',
    password: randomUUID() + 'Aa1!' }));
  const clients = accounts.map(() => createClient(api, anon, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  }));
  const ids = [];
  try {
    const rejected = await clients[0].auth.signUp({ email: 'dx' + randomUUID() + '@example.org', password: randomUUID() });
    assert.equal(rejected.error?.status, 403);
    assert.match(rejected.error.message, /Registration requires a Gmail address/);
    console.log('PASS provider refused non-Gmail registration');
    for (const [i, credentials] of accounts.entries()) {
      const { data, error } = await clients[i].auth.signUp(credentials);
      if (error) throw error;
      assert.ok(data.user?.id && !data.session && !data.user.email_confirmed_at);
      const pending = await clients[i].auth.signInWithPassword(credentials);
      assert.equal(pending.error?.code, 'email_not_confirmed');
      await confirmInMailpit(credentials.email);
      const login = await clients[i].auth.signInWithPassword(credentials);
      assert.equal(login.data.user?.id, data.user.id);
      assert.equal(await rpc(clients[i], 'dx_session_active'), true);
      ids.push(data.user.id);
      console.log('PASS Gmail signup, unconfirmed denial, Mailpit verification and login for account', i + 1);
    }
    const place = 'qa-'+randomUUID();
    const db = await connect();
    try {
      await db.query(`with pin as (
        insert into public.dx_map_places(slug,title,category,country_code,country_name,location_label,latitude,longitude,status)
        values ($1,$1,'culture','VN','Việt Nam','Hà Nội',21.03,105.85,'published') returning id
      ) insert into public.dx_map_events(place_id,slug,title,starts_at,ends_at,status)
        select id,$1,$1,now()+interval '1 day',now()+interval '2 days','published' from pin`,[place]);
      await db.query('insert into dx_private.admin_slots(slot,user_id) values (1,$1)', [ids[0]]);
    } finally {
      await db.end();
    }
    await testAccounts({
      api, anon, accounts,
      afterLogin: async (page,admin) => {
        await checkWorldAccess(admin,true);
        await checkWorldAccess(page,false);
        await page.goto('/studio');
        await page.waitForURL('**/account');
        console.log('PASS isolated admin and member world navigation permissions');
        await checkPlaces(page,place);
        await page.goto('/store',{waitUntil:'networkidle'});
        const frame=page.locator('.shop-card').filter({hasText:'Khung Hoa Lê'});
        await frame.getByRole('button',{name:'Xem thử Khung Hoa Lê'}).click();
        await frame.locator('dialog[open] img[src="/shop/frame-pear.svg"]').evaluate(el=>el.decode());
        await page.keyboard.press('Escape');
        await frame.getByRole('button',{name:'Thêm vào giỏ Khung Hoa Lê'}).click();
        await page.waitForURL('**/store?status=added');
        await page.locator('.shop-line').filter({hasText:'Khung Hoa Lê'}).waitFor();
        await page.reload({waitUntil:'networkidle'});
        await page.getByRole('button',{name:'Xóa Khung Hoa Lê'}).click();
        await page.waitForURL('**/store?status=removed');
        assert.equal((await rpc(clients[1],'dx_store_cart_get')).length,0);
        await page.goto('/store/orders?status=paid');
        await page.getByText(/Chưa xác minh được biên nhận/).waitFor();
        assert.equal(await page.locator('.order-detail').count(),0);
        console.log('PASS mobile store preview, authenticated cart persistence, removal and forged receipt rejection');
        const messageId = await checkRevocation(clients, ids[1], page, admin, ids);
        await clients[1].removeAllChannels();
        const again = await clients[1].auth.signInWithPassword(accounts[1]);
        assert.equal(again.data.user?.id, ids[1]);
        const feed = await rpc(clients[1], 'dx_notification_center_search', { p_category: 'messages' });
        assert.ok(feed.items.some(row => row.payload.message_id === messageId));
        console.log('PASS new session can read the notification withheld from the revoked session');
        assert.equal(await rpc(clients[1], 'dx_session_active'), true);
        await checkLifecycle(connect,admin,clients[0],ids[0],accounts[0].password);
      },
      afterSignOut: async () => {
        assert.equal(await rpc(clients[0], 'dx_session_active'), false);
        assert.equal(await rpc(clients[1], 'dx_session_active'), true);
      },
    });
  } finally {
    await Promise.allSettled(clients.map(client => client.removeAllChannels()));
  }
}

// The target lives only on the disposable stack. Reauthenticate through GoTrue,
// using a separate session, then confirm the original Admin cookie survives.
async function checkLifecycle(connect, page, client, adminId, password) {
  const id=randomUUID(), name='QA'+id.slice(-8);
  const db=await connect();
  const notices=[];
  let subscribed=false;
  try {
    await db.query(`insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data)
      values($1,$1::uuid::text||'@example.invalid',now(),'{}')`,[id]);
    await db.query('update public.dx_profiles set display_name=$2 where user_id=$1',[id,name]);
    const dm=await rpc(client,'dx_start_direct',{p_other_user:id});
    await client.realtime.setAuth();
    client.channel('qa-life-'+randomUUID())
      .on('postgres_changes',{event:'*',schema:'public',table:'dx_inbox_versions'},event=>notices.push(event.new))
      .subscribe(status=>{subscribed=status==='SUBSCRIBED'});
    await eventually(()=>subscribed);
    await page.goto('/studio',{waitUntil:'networkidle'});
    const row=page.locator('.desk-row').filter({hasText:name});
    const modal=page.locator('dialog[open]');
    const button=(area,label)=>area.getByRole('button',{name:label,exact:true});
    await page.getByRole('searchbox').fill(name);
    await eventually(async()=>await page.locator('.desk-row').count()===1);
    const inbox=async()=> (await rpc(client,'dx_chat_inbox')).find(entry=>entry.conversation_id===dm);
    for(const lock of [true,false]) {
      await button(row,lock?'Khóa':'Mở khóa').click();
      await modal.locator('textarea').fill('QA synthetic 053');
      await button(modal,lock?'Khóa tài khoản':'Mở khóa').click();
      await modal.waitFor({state:'hidden',timeout:10000});
      assert.equal((await inbox()).peer_locked,lock);
      await eventually(()=>notices.length>=(lock?1:2));
    }
    await button(row,'Chi tiết '+name).click();
    await button(modal,'Xóa vĩnh viễn…').click();
    await modal.locator('textarea').fill('QA synthetic 053');
    await modal.locator('[name=confirmation]').fill('XÓA '+id.slice(-8));
    const submit=button(modal,'Xóa vĩnh viễn');
    await modal.locator('[name=password]').fill(randomUUID());
    await submit.click();
    await modal.getByRole('alert').filter({hasText:'Không thể xác thực lại'}).waitFor({timeout:10000});
    assert.ok(await inbox());
    await modal.locator('[name=password]').fill(password);
    await submit.click();
    await modal.waitFor({state:'hidden',timeout:12000});
    await row.waitFor({state:'hidden',timeout:10000});
    await eventually(()=>notices.length>=3);
    assert.ok(notices.every(n=>n.user_id===adminId&&n.version&&Object.keys(n).length===2));
    assert.equal(await inbox(),undefined);
    assert.equal((await db.query(`select * from auth.users where id=$1 and email is null and deleted_at is not null`,[id])).rowCount,1);
    assert.equal((await db.query("select 1 from dx_private.dx_admin_audit_events where target_key=$1 and action='member.delete'",[id])).rowCount,1);
    await page.reload();
    await page.getByRole('searchbox').waitFor();
    assert.equal(await row.count(),0);
    console.log('PASS Studio lock, unlock, private Realtime signals, wrong password denial, reauth and permanent deletion');
  } finally {
    await db.end();
  }
}
