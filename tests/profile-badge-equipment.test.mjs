import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const read=(p)=>readFile(new URL(p,import.meta.url),'utf8');

test('Iteration 48 adds entitlement-backed badge equipment and preserves frame/theme slots',async()=>{
 const migration=await read('../supabase/migrations/202612170034_profile_badge_equipment.sql');
 assert.match(migration,/add column equipped_badge_product_id uuid references public\.dx_store_products/);
 assert.match(migration,/for share of e/);
 assert.match(migration,/for update/);
 assert.match(migration,/equipped_badge_product_id=p\.id/);
 assert.match(migration,/p_product_type='badge'/);
 assert.match(migration,/p_product_type is null or p_product_type not in/);
 assert.match(migration,/item cannot be equipped/);
});

test('member profile exposes only an active owned badge and retains blocked-member privacy',async()=>{
 const migration=await read('../supabase/migrations/202612170034_profile_badge_equipment.sql');
 assert.match(migration,/equipped_badge_title text,equipped_badge_metadata jsonb/);
 assert.match(migration,/badge_entitlement\.status='active'/);
 assert.match(migration,/dx_private\.dx_are_blocked\(auth\.uid\(\),p_user_id\)/);
});

test('inventory, unequip action and UI support all three equipment slots',async()=>{
 const migration=await read('../supabase/migrations/202612170034_profile_badge_equipment.sql');
 const actions=await read('../app/store/actions.ts');
 const orders=await read('../app/store/orders/page.tsx');
 assert.match(migration,/create or replace function public\.dx_store_unequip_item\(p_product_type text\)/);
 assert.match(actions,/export async function unequipStoreItem/);
 assert.match(actions,/dx_store_unequip_item/);
 assert.match(orders,/\['profile_frame','profile_theme','badge'\]/);
 assert.match(orders,/unequipStoreItem/);
});

test('account and public member profile show the equipped badge',async()=>{
 const account=await read('../app/account/page.tsx');
 const member=await read('../app/members/[id]/page.tsx');
 assert.match(account,/dx_store_my_items/);
 assert.match(account,/Huy hiệu đang dùng/);
 assert.match(member,/equipped_badge_title/);
});

test('release gate and rollback cover badge equipment without deleting owned entitlements',async()=>{
 const migration=await read('../supabase/migrations/202612170034_profile_badge_equipment.sql');
 const rollback=await read('../supabase/rollback/202612170034_profile_badge_equipment.rollback.sql');
 const sql=await read('../supabase/tests/profile_badge_equipment.sql');
 assert.match(migration,/store_badge_equipment/);
 assert.match(migration,/3\.0\.0-alpha\.47/);
 assert.match(migration,/to_jsonb\(34\)/);
 assert.match(rollback,/drop column equipped_badge_product_id/);
 assert.doesNotMatch(rollback,/delete from public\.dx_store_entitlements|truncate public\.dx_store_entitlements/i);
 assert.match(sql,/store badge equipment readiness contract failed/);
});
