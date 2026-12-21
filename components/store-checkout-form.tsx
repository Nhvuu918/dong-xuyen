'use client';

import { useEffect, useRef, useState } from 'react';
import { checkoutStoreCart } from '../app/store/actions';
import { StoreFriendPicker } from './store-friend-picker';
import { retryIdentity } from '../lib/store-integrity';

const STORAGE_KEY = 'dx:store:checkout:v1';
type Pending = {key:string;fingerprint:string};
type Friend = {user_id:string;display_name:string};
const messages:Record<string,string>={
  invalid:'Kiểm tra tài khoản, mã khuyến mãi và người nhận trước khi tiếp tục.',
  changed:'Giỏ hàng hoặc giá đã thay đổi. Hãy xem đơn hàng và tải lại giỏ trước khi xác nhận.',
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
  const [ready,setReady]=useState(false);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const submittingRef = useRef(false);
  const memory=useRef<Pending|null>(null);
  const friend=friends.find(f=>f.user_id===recipient);
  const insufficient=coins!==null && coins<total && !promo.trim();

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

  async function pay(){
    if (submittingRef.current) return;
    submittingRef.current = true;
    setBusy(true);
    const fingerprint=retryIdentity(userId,quote,promo,recipient);
    const prior=memory.current??restore();
    const key=prior?.fingerprint===fingerprint?prior.key:crypto.randomUUID();
    memory.current={key,fingerprint};
    try{sessionStorage.setItem(STORAGE_KEY,JSON.stringify(memory.current))}catch{ /* Keep the in-memory key. */ }
    const data=new FormData();
    for(const [name,value] of Object.entries({buyer:userId,quote,idempotency_key:key,recipient_id:recipient,promo_code:promo.trim()}))data.set(name,value);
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
      }
    }catch{setMessage('unconfirmed')}
    submittingRef.current=false;
    setBusy(false);
  }

  return <form className="store-checkout" onSubmit={e=>{
    e.preventDefault();
    if(!ready||busy||insufficient||(recipient&&!friend))return;
    if(review)void pay();else setReview(true);
  }}>
    <fieldset disabled={busy||review} hidden={review}>
      <label>Mã khuyến mãi (nếu có)
        <input name="promo_code" autoComplete="off" pattern="[A-Za-z0-9\-]{3,24}" maxLength={24}
          value={promo} onChange={e=>{setPromo(e.target.value);setMessage('')}}/>
      </label>
      {giftable ? <StoreFriendPicker friends={friends} listId={listId} value={recipient}
        onValueChange={v=>{setRecipient(v.trim());setMessage('')}}/>:<small>Giỏ có vật phẩm chỉ dùng cho bạn.</small>}
    </fieldset>
    {recipient&&!friend && <p role="alert">Hãy chọn một người trong danh sách bạn bè.</p>}
    {insufficient && <p role="status">Còn thiếu {(total-coins!).toLocaleString('vi-VN')} Coin trước khuyến mãi.</p>}
    {message && <div role="alert">{messages[message]} <a href="/store/orders#don-hang">Xem đơn hàng</a> · <a href="/store">Tải lại giỏ</a></div>}
    {review && <div className="shop-confirm" role="status">
      <strong>{friend?'Tặng toàn bộ giỏ cho '+friend.display_name:'Mua cho tài khoản của bạn'}</strong>
      {friend && <small>Mã người nhận · {friend.user_id}</small>}
      <p>{promo.trim()?'Tạm tính trước mã '+promo.trim().toUpperCase():'Tổng tiền'} · {total.toLocaleString('vi-VN')} Coin</p>
      <small>Kiểm tra người nhận và vật phẩm trước khi xác nhận.</small>
    </div>}
    {review && <button type="button" disabled={busy} className="button-subtle" onClick={()=>setReview(false)}>Chỉnh sửa</button>}
    <button type="submit" disabled={!ready||busy||insufficient||!!(recipient&&!friend)||message==='changed'||message==='key_conflict'}>
      {busy?'Đang xác nhận…':!review?'Kiểm tra đơn':message==='unconfirmed'?'Thử lại cùng mã':friend?'Xác nhận tặng':'Thanh toán bằng Coin'}
    </button>
  </form>;
}
