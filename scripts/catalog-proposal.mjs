// Offline only. Print a reviewable manifest or a rollback-only SQL dry run. No DB connection.
import {designs,categoryFor} from '../lib/cosmetics.ts';
const existing = new Map([
  ['dx-pear-profile-frame','pear-blossom-frame'],['dx-pear-sticker-pack','pear-sticker-pack'],
  ['dx-jade-profile-theme','jade-river-theme'],['dx-dawn-badge','first-light-badge'],
]);
const price={profile_frame:120,profile_theme:180,badge:60,sticker_pack:90,gift:100};
const rows=designs.map(d=>({...d,category_slug:categoryFor(d.product_type),
  ...(existing.has(d.slug)?{slug:existing.get(d.slug),action:'reference-only'}:
    {action:'proposed',suggested_coins:price[d.product_type],suggested_giftable:true})}));
if(!process.argv.includes('--sql')) console.log(JSON.stringify({status:'pending-review',items:rows},null,2));
else {
  const q=value=>"'"+String(value).replaceAll("'","''")+"'";
  console.log('-- Offline review only. No updates to existing rows or published products.\nbegin;');
  for(const d of rows.filter(row=>row.action==='proposed')){
    console.log('insert into public.dx_store_products (seller_id,category_id,slug,title,description,product_type,price_coins,giftable,status,metadata)\n'+
      'select null,id,'+[d.slug,d.title,d.collection,d.product_type].map(q).join(',')+','+d.suggested_coins+
      ",true,'archived',"+q(JSON.stringify(d.metadata))+'::jsonb from public.dx_store_categories where slug='+q(d.category_slug)+
      ' on conflict (slug) do nothing;');
  }
  console.log('rollback;');
}
