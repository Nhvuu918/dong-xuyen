'use client';
import { useRef, useState, type ReactNode } from 'react';
import { artUrl, artwork, type ArtItem } from '../../lib/cosmetics';
import { ArtLabel, Artwork, type Viewer } from './art';

export function Preview({item,viewer,owned=false,children,caption='Xem thử'}:{
  item:ArtItem & {description?:string}; viewer?:Viewer; owned?:boolean; children?:ReactNode; caption?:string;
}){
  const [open,setOpen]=useState(false);
  const dialog=useRef<HTMLDialogElement>(null);
  const c=artwork(item);
  const type=item.product_type;
  const files=type==='sticker_pack'?[1,2,3]:[1];
  return <>
    <button type="button" className="shop-preview" aria-label={caption+' '+item.title} onClick={()=>setOpen(true)}>
      <Artwork item={item} viewer={viewer}/><span>{caption}</span>
    </button>
    <dialog ref={element=>{
      dialog.current=element;
      if(element && open && !element.open)element.showModal();
    }} aria-label={item.title} className="shop-dialog" onClose={()=>setOpen(false)}
      onClick={e=>{if(e.target instanceof Element && e.target.closest('a[href^="#"]'))dialog.current?.close()}}>
      {open && <>
      <div className="shop-row"><ArtLabel item={item}/><button type="button" className="button-subtle" onClick={()=>dialog.current?.close()} aria-label="Đóng xem thử">×</button></div>
      <h2>{item.title}</h2>
      <div className="shop-try">
        {files.map(n=><Artwork key={n} item={item} viewer={viewer} index={n}/>)}
      </div>
      {item.description && <p>{item.description}</p>}
      {type==='profile_frame' && <p>{viewer?'Xem thử trên ảnh đại diện hiện tại.':'Đăng nhập để thử trên ảnh của bạn.'}</p>}
      {type==='profile_theme' && <p>Tranh trang trí hồ sơ, giữ nguyên ảnh bìa của bạn.</p>}
      {type==='badge' && <p>Huy hiệu trang trí hiển thị cạnh tên vật phẩm trên hồ sơ.</p>}
      {(type==='sticker_pack'||type==='gift') && (c?<>
        <p>{type==='gift'?'Kỷ vật số có thể lưu về máy.':'Ba sticker nền trong suốt để tải về. Chat Đông Xuyên hiện chỉ hỗ trợ văn bản.'}</p>
        {owned && <div className="shop-actions">{files.map(n=><a key={n} href={artUrl(type,c,n)!} download>Tải {type==='gift'?'kỷ vật':'sticker '+n}</a>)}</div>}
      </>:<p>Chưa có bộ ảnh tương ứng cho vật phẩm này.</p>)}
      {children}
      </>}
    </dialog>
  </>;
}
