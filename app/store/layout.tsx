'use client';

import { useEffect } from 'react';
import './shop.css';

export default function StoreLayout({children}:{children:React.ReactNode}) {
  useEffect(()=>{
    const tab=document.querySelector<HTMLElement>('.dx-rail a[href="/store"]');
    const rail=tab?.parentElement;
    if(!tab || !rail)return;
    const reveal=()=>{
      if(rail.scrollWidth<=rail.clientWidth)return;
      const bounds=rail.getBoundingClientRect(),target=tab.getBoundingClientRect();
      if(target.right>bounds.right || target.left<bounds.left){
        rail.scrollLeft+=target.left-bounds.left-(bounds.width-target.width)/2;
      }
    };
    const observer=new ResizeObserver(reveal);
    observer.observe(rail);
    observer.observe(tab);
    return ()=>observer.disconnect();
  },[]);
  return children;
}
