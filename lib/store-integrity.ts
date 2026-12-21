export type CartLine = {product_id:string; price_coins:number; giftable:boolean; title:string; product_type:string};
export function cartSnapshot(lines:CartLine[]) {
  return JSON.stringify(lines.map(p=>[p.product_id,p.price_coins,p.giftable,p.product_type,p.title])
    .sort((a,b)=>String(a[0]).localeCompare(String(b[0]))));
}
export function retryIdentity(userId:string,snapshot:string,promo:string,recipient:string,expectedTotal?:number) {
  const base=[userId,snapshot,promo.trim().toUpperCase(),recipient.trim().toLowerCase()];
  if(expectedTotal!==undefined && Number.isSafeInteger(expectedTotal) && expectedTotal>=0) base.push(String(expectedTotal));
  return JSON.stringify(base);
}
export function matchesQuote(lines:CartLine[], expected:string, gifting:boolean) {
  return lines.length>0 && lines.length<=20 && lines.every(row=>Number.isSafeInteger(row.price_coins) &&
    row.price_coins>0 && (!gifting || row.giftable===true)) && cartSnapshot(lines)===expected;
}
export function paymentError(message?:string) {
  switch(message) {
    case 'checkout key conflict': return 'key_conflict';
    case 'checkout_quote_required': return 'invalid';
    case 'price_changed': return 'price_changed';
    case 'cart_changed': return 'cart_changed';
    case 'insufficient coins': return 'insufficient';
    case 'promotion unavailable': return 'promotion';
    case 'recipient unavailable': return 'recipient';
    case 'cart contains unavailable items': return 'unavailable';
    default: return 'unconfirmed';
  }
}
export function trustedReceipt(value:unknown):value is {id:string;recipient_id:string|null;subtotal_coins:number;total_coins:number;discount_coins:number;items:Record<string,unknown>[]} {
  if(!value || typeof value!=='object') return false;
  const r=value as Record<string,unknown>;
  if(r.status!=='paid' || typeof r.id!=='string' || !r.id ||
    !(typeof r.recipient_id==='string' || r.recipient_id===null) || !Array.isArray(r.items) || !r.items.length ||
    ![r.total_coins,r.discount_coins,r.subtotal_coins].every(n=>typeof n==='number' && Number.isSafeInteger(n) && n>=0)) return false;
  let sum=0,discount=0;
  for(const line of r.items){
    if(!line || typeof line.title!=='string' || !line.title.trim() || typeof line.product_type!=='string' || line.quantity!==1 || !Number.isSafeInteger(line.unit_price_coins)
      || line.unit_price_coins<=0 || !Number.isSafeInteger(line.discount_coins) || line.discount_coins<0 ||
      line.discount_coins>line.unit_price_coins) return false;
    sum+=line.unit_price_coins;
    discount+=line.discount_coins;
  }
  return sum===r.subtotal_coins && discount===r.discount_coins && sum-discount===r.total_coins;
}

// An idempotent response can refer to an earlier order. The detail RPC omits
// product IDs, so compare the full multiset of immutable line snapshots it exposes.
export function samePurchase(lines:CartLine[], items:Record<string,unknown>[]) {
  const expected=lines.map(p=>JSON.stringify([p.title,p.product_type,p.price_coins])).sort();
  const actual=items.map(p=>JSON.stringify([p.title,p.product_type,p.unit_price_coins])).sort();
  return expected.length===actual.length && expected.every((value,index)=>value===actual[index]);
}
