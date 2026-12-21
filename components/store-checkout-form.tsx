'use client';

import { useEffect, useRef, useState } from 'react';
import { checkoutStoreCart, quoteStoreCheckout } from '../app/store/actions';
import { StoreFriendPicker } from './store-friend-picker';
import { retryIdentity } from '../lib/store-integrity';

const STORAGE_KEY = 'dx:store:checkout:v1';
type Pending = {key:string;fingerprint:string};
type Quoted = {quote:string;subtotal:number;discount:number;total:number;promoCode:string};
type Friend = {user_id:string;display_name:string};
const messages:Record<string,string>={
  invalid:'Kiểm tra tài khoản, mã khuyến mãi và người nhận trước khi tiếp tục.',
  changed:'Giỏ hàng hoặc giá đã thay đổi. Hãy xem đơn hàng và tải lại giỏ trước khi xác nhận.',
  price_changed:'Giá sản phẩm hoặc khuyến mãi vừa thay đổi. Không có Coin nào bị trừ. Hãy tải lại giỏ và xác nhận giá mới.',
  cart_changed:'Giỏ hàng vừa thay đổi. Không có Coin nào bị trừ. Hãy tải lại giỏ và xác nhận lại.',
  unconfirmed:'Chưa xác nhận được giao dịch. Kiểm tra lịch sử đơn. Nếu chưa có đơn, thử lại với cùng mã giao dịch.',
  key_conflict:'Mã này đã gắn với một đơn khác. Kiểm tra lịch sử đơn trước khi tiếp tục.',
  promotion:'Mã không hợp lệ, đã hết hạn hoặc đã hết lượt dùng.',
  recipient:'Người nhận không khả dụng. Chỉ có thể tặng cho bạn bè đã xác nhận.',
  unavailable:'Có vật phẩm đã ngừng bán, hết hàng, không thể tặng hoặc người nhận đã sở hữu.',
  insufficient:'Ví chưa đủ Coin để thanh toán.',
};

function restore():Pending|null {
  try {
    const p=JSON.parse(sessionStorage.getItem(STORAGE_KEY)??'null');
    if(typeof p?.key==='string' && /^[\da-f-]{36}$/i.test(p.key) && typeof p.fingerprint==='string')return p;
  } catch { /* Session storage is optional. */ }
  return null;
}

export function StoreCheckoutForm({userId,quote,total,coins,giftable,friends,listId}:{
  userId:string;quote:string;total:number;coins:number|null;giftable:boolean;friends:Friend[];listId:string;
}) {
  const [promo,setPromo]=useState('');
  const [recipient,setRecipient]=useState('');
  const [review,setReview]=useState(false);
  const [quoted,setQuoted]=useState<Quoted|null>(null);
  const [ready,setReady]=useState(false);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const submittingRef = useRef(false);
  const memory=useRef<Pending|null>(null);
  const friend=friends.find(f=>f.user_id===recipient);
  const effectiveTotal=quoted?quoted.total:total;
  const insufficient=coins!==null && coins<effectiveTotal && (!promo.trim() || Boolean(quoted));

  useEffect(()=>{
    const p=restore();
    if(p)try{
      const [buyer,snapshot,code,id]=JSON.parse(p.fingerprint);
      if(buyer===userId && snapshot===quote && typeof code==='string' && typeof id==='string'){
        memory.current=p;
        setPromo(code);setRecipient(id);setMessage('unconfirmed');
      }
    }catch{ /* A legacy entry is never a new order. */ }
    setReady(true);
  },[userId,quote]);

  async function requestQuote(){
    if(submittingRef.current)return;
    submittingRef.current=true;
    setBusy(true);
    setMessage('');
    const data=new FormData();
    data.set('recipient_id',recipient);
    data.set('promo_code',promo.trim());
    try{
      const result=await quoteStoreCheckout(data);
      if(result.status==='quoted'){
        if(result.quote!==quote || result.subtotal!==total){
          setMessage('price_changed');
          setQuoted(null);
          setReview(false);
        }else{
          setQuoted({quote:result.quote,subtotal:result.subtotal,discount:result.discount,total:result.total,promoCode:result.promoCode});
          setReview(true);
        }
      }else{
        setMessage(result.status || 'unconfirmed');
        setQuoted(null);
      }
    }catch{
      setMessage('unconfirmed');
    }
    submittingRef.current=false;
    setBusy(false);
  }

  async function pay(){
    if (submittingRef.current || !quoted) return;
    submittingRef.current = true;
    setBusy(true);
    const fingerprint=retryIdentity(userId,quoted.quote,promo,recipient,quoted.total);
    const prior=memory.current??restore();
    const key=prior?.fingerprint===fingerprint?prior.key:crypto.randomUUID();
    memory.current={key,fingerprint};
    try{sessionStorage.setItem(STORAGE_KEY,JSON.stringify(memory.current))}catch{ /* Keep the in-memory key. */ }
    const data=new FormData();
    for(const [name,value] of Object.entries({
      buyer:userId,
      quote:quoted.quote,
      expected_subtotal:String(quoted.subtotal),
      expected_total:String(quoted.total),
      idempotency_key:key,
      recipient_id:recipient,
      promo_code:promo.trim(),
    }))data.set(name,value);
    try {
      const result=await checkoutStoreCart(data);
      const status=result.status;
      if (status === 'paid' || status === 'key_conflict') {
        if(restore()?.key===key)try{sessionStorage.removeItem(STORAGE_KEY)}catch{ /* optional */ }
        memory.current=null;
      }
      if(status==='paid' && result.orderId) {
        location.assign('/store/orders?status=paid&order='+encodeURIComponent(result.orderId));
        return;
      }
      setMessage(status || 'unconfirmed');
      if(status!=='unconfirmed'){
        if(restore()?.key===key)try{sessionStorage.removeItem(STORAGE_KEY)}catch{ /* optional */ }
        memory.current=null;
        setReview(false);
        setQuoted(null);
      }
    }catch{setMessage('unconfirmed')}
    submittingRef.current=false;
    setBusy(false);
  }

  const staleBlocked=['changed','price_changed','cart_changed','key_conflict'].includes(message);

  return <form className="store-checkout" onSubmit={e=>{
    e.preventDefault();
    if(!ready||busy||insufficient||staleBlocked||(recipient&&!friend))return;
    if(review && quoted)void pay();else void requestQuote();
  }}>
    <fieldset disabled={busy||review} hidden={review}>
      <label>Mã khuyến mãi (nếu có)
        <input name="promo_code" autoComplete="off" pattern="[A-Za-z0-9\-]{3,24}" maxLength={24}
          value={promo} onChange={e=>{setPromo(e.target.value);setMessage('');setQuoted(null)}}/>
      </label>
      {giftable ? <StoreFriendPicker friends={friends} listId={listId} value={recipient}
        onValueChange={v=>{setRecipient(v.trim());setMessage('');setQuoted(null)}}/>:<small>Giỏ có vật phẩm chỉ dùng cho bạn.</small>}
    </fieldset>
    {recipient&&!friend && <p role="alert">Hãy chọn một người trong danh sách bạn bè.</p>}
    {insufficient && <p role="status">Còn thiếu {(effectiveTotal-coins!).toLocaleString('vi-VN')} Coin{promo.trim() && !quoted ? ' trước khuyến mãi' : ''}.</p>}
    {message && <div role="alert">{messages[message] ?? messages.unconfirmed} <a href="/store/orders#don-hang">Xem đơn hàng</a> · <a href="/store">Tải lại giỏ</a></div>}
    {review && quoted && <div className="shop-confirm" role="status">
      <strong>{friend?'Tặng toàn bộ giỏ cho '+friend.display_name:'Mua cho tài khoản của bạn'}</strong>
      {friend && <small>Mã người nhận · {friend.user_id}</small>}
      <p>Tạm tính · {quoted.subtotal.toLocaleString('vi-VN')} Coin</p>
      {quoted.discount>0 && <p>Giảm giá ({quoted.promoCode}) · −{quoted.discount.toLocaleString('vi-VN')} Coin</p>}
      <p><strong>Tổng thanh toán · {quoted.total.toLocaleString('vi-VN')} Coin</strong></p>
      <small>Giá được khóa nguyên tử khi xác nhận. Nếu giá thay đổi, giao dịch sẽ tự hủy trước khi trừ Coin.</small>
    </div>}
    {review && <button type="button" disabled={busy} className="button-subtle" onClick={()=>{setReview(false);setQuoted(null)}}>Chỉnh sửa</button>}
    <button type="submit" disabled={!ready||busy||insufficient||!!(recipient&&!friend)||staleBlocked}>
      {busy?'Đang xác nhận…':!review?'Kiểm tra đơn':message==='unconfirmed'?'Thử lại cùng mã':friend?'Xác nhận tặng':'Thanh toán bằng Coin'}
    </button>
  </form>;
}
