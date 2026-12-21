'use client';
import {useState,type ReactNode} from 'react';
import { artwork, matching, type ArtItem } from '../../lib/cosmetics';
import { Filters } from './market';
import { Preview } from './preview';
import { ArtLabel, type Viewer } from './art';
export type Owned = ArtItem & {entitlement_id:string;product_id:string;is_equipped:boolean;acquired_at:string};
export function Inventory({items,viewer,actions}:{items:Owned[];viewer:Viewer;actions:ReactNode[]}){
  const [type,setType]=useState('all');
  const [search,setSearch]=useState('');
  const [worn,setWorn]=useState(false);
  const visible=items.map((item,i)=>({item,action:actions[i]})).filter(({item})=>
    (type==='all'||item.product_type===type) && matching(item,search) && (!worn||item.is_equipped));
  return <>
    <div className="shop-filters">
      <Filters {...{type,setType,search,setSearch}}/>
      <label className="shop-worn"><input type="checkbox" checked={worn} onChange={()=>setWorn(!worn)}/> Đang trang bị</label>
      <span role="status">{visible.length} vật phẩm</span>
    </div>
    {!visible.length && <p>Không tìm thấy vật phẩm phù hợp.</p>}
    <div className="shop-cards">{visible.map(({item,action})=>
      <article key={item.entitlement_id} className="shop-card">
        <Preview viewer={viewer} item={item} owned caption={artwork(item) && ['sticker_pack','gift'].includes(item.product_type)?'Xem và tải':'Xem thử'}/>
        <div className="shop-meta"><ArtLabel item={item}/><h3>{item.title}</h3>
          <small>Nhận ngày {new Date(item.acquired_at).toLocaleDateString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'})}</small>
          {item.is_equipped && <strong>Đang trang bị</strong>}{action}
        </div>
      </article>)}</div>
  </>;
}
