'use client';

import { useState } from 'react';
import { artwork, categoryFor, slots } from '../../lib/cosmetics';
import { safeCosmeticColor, cosmeticTypeLabel } from '../cosmetic-helpers';
import { Artwork } from './art';

export function DesignPicker({type='profile_frame',category='profile-style',metadata,platform=false}:{
  type?:string;category?:string;metadata?:Record<string,unknown>;platform?:boolean
}){
  const [kind,choose]=useState(type);
  const [accent,setAccent]=useState(safeCosmeticColor(metadata)??'#b88438');
  const slot=slots.some(s=>s===kind);
  const art=kind===type && artwork({product_type:kind,title:'',metadata});
  const preview={title:'',product_type:kind,metadata:platform?{}:{...(art?{design:art[0]}:{}),accent}};
  return <>
    <label>Loại vật phẩm
      <select name="product_type" value={kind} onChange={e=>choose(e.target.value)}>
        {slots.map(t=><option key={t} value={t}>{cosmeticTypeLabel(t)}</option>)}
        {!slots.some(s=>s===type) && <option value={type}>{cosmeticTypeLabel(type)}</option>}
      </select>
    </label>
    <input type="hidden" name="category_slug" value={type===kind?category:categoryFor(kind)}/>
    {!platform && slot && <label>Màu trang trí
      <input name="accent" type="color" value={accent.length===4?'#'+Array.from(accent.slice(1),c=>c+c).join(''):accent}
        onChange={e=>setAccent(e.target.value)}/></label>}
    <div className="is-full">
      {slot || art?<><p>Xem trước · {cosmeticTypeLabel(kind)}</p>
        <Artwork item={preview} viewer={{name:'Thành viên',avatar:null}}/></>:
        <p>Vật phẩm này cần được đối chiếu với bộ ảnh trước khi chỉnh sửa.</p>}
      <small>Sticker và kỷ vật cần bộ ảnh được duyệt riêng trong danh mục.</small>
    </div>
  </>;
}
