'use client';
import { useState } from 'react';
import { artwork, collections, designs, fold, matching } from '../../lib/cosmetics';
import { cosmeticTypeLabel } from '../cosmetic-helpers';
import { Preview } from './preview';
import { ArtLabel, type Viewer } from './art';
import { SubmitButton } from '../submit-button';
import { addStoreItem } from '../../app/store/actions';

export type Product={product_id:string;title:string;description:string;product_type:string;price_coins:number;
  giftable:boolean;seller_name:string;seller_id?:string|null;metadata:Record<string,unknown>};
export const types=['all','profile_frame','profile_theme','badge','sticker_pack','gift'];
export function Filters({type,setType,search,setSearch}:{type:string;setType:(v:string)=>void;search:string;setSearch:(v:string)=>void}) {
  return <>
    <div className="shop-tabs" role="group" aria-label="Loại vật phẩm">
      {types.map(t=><button key={t} type="button" aria-pressed={t===type} onClick={()=>setType(t)}>{t==='all'?'Tất cả':cosmeticTypeLabel(t)}</button>)}
    </div>
    <label className="shop-search">Tìm vật phẩm<input type="search" value={search} placeholder="Tên hoặc bộ sưu tập" maxLength={80} onChange={e=>setSearch(e.target.value)}/></label>
  </>;
}
export function CollectionGallery({viewer}:{viewer?:Viewer}){
  const [selected,select]=useState('pear');
  const current=collections.find(c=>c[0]===selected)!;
  return <section className="shop-gallery" id="bo-suu-tap">
    <div className="shop-row"><h2>Bộ sưu tập</h2>
      <select aria-label="Chọn bộ sưu tập" value={selected} onChange={e=>select(e.target.value)}>
        {collections.map(c=><option key={c[0]} value={c[0]}>{c[1]}</option>)}
      </select>
    </div>
    <p>Phòng trưng bày · Xem thử thiết kế. Chỉ vật phẩm trong gian hàng đã mở bán mới có thể mua.</p>
    <div className="shop-showcase">{designs.filter(d=>d.collection===current[1]).map(d=>
      <article key={d.slug}><Preview item={d} viewer={viewer}><small>Trưng bày · {d.collection}</small></Preview>
        <strong>{d.title}</strong><small>{cosmeticTypeLabel(d.product_type)}</small></article>)}</div>
  </section>;
}
export function Market({products,initial,viewer,userId,owned,cart,coins,error}:{
  products:Product[];initial?:string;viewer?:Viewer;userId:string|null;owned:Record<string,boolean>|null;
  cart:string[]|null;coins:number|null;error:boolean;
}){
  const [type,setType]=useState(initial && types.includes(initial)?initial:'all');
  const [search,setSearch]=useState('');
  const [sort,setSort]=useState('default');
  const [filter,setFilter]=useState('all');
  function changeType(t:string) {
    setType(t);
    const url=new URL(location.href);
    url.searchParams.delete('status');
    if(t==='all')url.searchParams.delete('type');else url.searchParams.set('type',t);
    history.replaceState(null,'',url);
  }
  const visible=products.filter(p=>(type==='all'||p.product_type===type) &&
    (matching(p,search)||fold(p.seller_name).includes(fold(search))) &&
    (filter==='all'||(filter==='gift'&&p.giftable)||(filter==='budget'&&coins!==null&&p.price_coins<=coins)||
      (filter==='owned' && owned && Object.hasOwn(owned,p.product_id))||
      (filter==='new' && owned && !Object.hasOwn(owned,p.product_id))));
  if(sort==='name')visible.sort((a,b)=>a.title.localeCompare(b.title,'vi'));
  else if(sort!=='default')visible.sort((a,b)=>(a.price_coins-b.price_coins)*(sort==='up'?1:-1));
  function buy(p:Product){
    if((p.product_type==='sticker_pack'||p.product_type==='gift')&&!artwork(p))return <small>Chưa hỗ trợ bộ ảnh này</small>;
    if(!userId)return <a href="/login">Đăng nhập để mua</a>;
    if(p.seller_id===userId)return <a href="/store/seller">Sản phẩm của bạn</a>;
    if(!owned||!cart)return <a href="/store">Tải lại kho và giỏ</a>;
    if(Object.hasOwn(owned,p.product_id))return <a href="/store/orders#kho-do">{owned[p.product_id]?'Đang trang bị':'Đã sở hữu'} ↗</a>;
    if(cart.includes(p.product_id))return <a href="#gio-hang">Trong giỏ ↓</a>;
    return <form action={addStoreItem}><input type="hidden" name="product_id" value={p.product_id}/>
      <SubmitButton pendingText="Đang thêm…" aria-label={'Thêm vào giỏ '+p.title}>Thêm vào giỏ</SubmitButton></form>
  }
  return <section className="shop-market" id="gian-hang">
    <div className="shop-row"><h2>Gian hàng</h2>{!error && <span role="status">{visible.length} vật phẩm</span>}</div>
    {error?<div className="shop-state" role="alert"><strong>Chưa tải được danh mục.</strong> Hãy kiểm tra kết nối và <a href="/store">thử lại</a>.</div>:
    !products.length?<p className="shop-state">Chưa có vật phẩm mở bán. Bạn có thể xem thử các bộ sưu tập bên dưới.</p>:<>
    <div className="shop-filters">
      <Filters type={type} setType={changeType} search={search} setSearch={setSearch}/>
      <label>Lọc theo<select value={filter} onChange={e=>setFilter(e.target.value)}>
        <option value="all">Mọi vật phẩm</option><option value="gift">Có thể tặng</option>
        {coins!==null && <option value="budget">Vừa túi tiền</option>}
        {owned && <><option value="new">Chưa sở hữu</option><option value="owned">Đã sở hữu</option></>}
      </select></label>
      <label>Sắp xếp<select value={sort} onChange={e=>setSort(e.target.value)}>
        <option value="default">Mặc định</option><option value="up">Giá tăng dần</option><option value="down">Giá giảm dần</option><option value="name">Tên A–Z</option>
      </select></label>
    </div>
    {!visible.length && <p className="shop-state">Không có vật phẩm phù hợp. <button className="button-subtle" onClick={()=>{changeType('all');setSearch('');setFilter('all')}}>Xóa bộ lọc</button></p>}
    <div className="shop-cards">{visible.map(p=>{
      const price=<strong className="shop-price">{p.price_coins.toLocaleString('vi-VN')} Coin</strong>;
      return <article className="shop-card" key={p.product_id}>
        <Preview viewer={viewer} item={p}><div className="shop-row">{price}{buy(p)}</div></Preview>
        <div className="shop-meta">
          <ArtLabel item={p}/><h3>{p.title}</h3><small>{p.seller_name} · {p.giftable?'Có thể tặng':'Dùng riêng'}</small>
          <div className="shop-row">{price}{coins!==null && p.price_coins>coins && !Object.hasOwn(owned??{},p.product_id) && <small>Thiếu {(p.price_coins-coins).toLocaleString('vi-VN')} Coin</small>}</div>
          {buy(p)}
        </div></article>})}</div>
    </>}
  </section>;
}
