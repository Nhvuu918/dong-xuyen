import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (p) => readFile(new URL(p, import.meta.url), 'utf8');

test('migration 051 hardens linted PL/pgSQL functions, closes seller sale-state oracle, and adds verified indexes', async () => {
  const m = await read('../supabase/migrations/202612170051_lint_and_security_hardening.sql');
  const rb = await read('../supabase/rollback/202612170051_lint_and_security_hardening.rollback.sql');
  const cfg = await read('../supabase/config.toml');

  assert.match(m, /if p_mark not in \('X','O'\) then return null; end if;/);
  assert.doesNotMatch(m, /to_jsonb\(p_mark\)/);
  assert.match(m, /and p\.seller_id=v_user and p\.product_type<>p_type/);
  assert.match(m, /perform 1 from public\.dx_store_products where id=p_product_id and seller_id=v_user and status<>'archived' for update;/);
  assert.match(m, /dx_notifications_user_feed_idx/);
  assert.match(m, /drop index if exists public\.dx_notifications_user_created_idx;/);
  assert.match(m, /dx_friendships_user_high_status_idx/);
  assert.match(m, /to_jsonb\('3\.0\.0-alpha\.63'::text\)/);
  assert.match(m, /to_jsonb\(51\)/);
  assert.match(m, /checks,lint_security_hardening/);

  assert.match(rb, /drop index if exists public\.dx_notifications_user_feed_idx;/);
  assert.match(rb, /drop index if exists public\.dx_friendships_user_high_status_idx;/);
  assert.match(rb, /dx_notifications_user_created_idx/);
  assert.match(rb, /dx_platform_release_status_v62c/);

  const emailSection = cfg.match(/\[auth\.email\][\s\S]*?(?=\n\[|$)/)?.[0] ?? '';
  assert.match(emailSection, /^enabled = true$/m);
  assert.doesNotMatch(emailSection, /enable_signup/);
});
