'use client';
import {useEffect,useRef} from 'react';
import {markReadThrough} from '../app/community/actions';
import {mayAcknowledge} from '../lib/chat-sync';

export function useReadThrough(viewer:string,room:string,last:string|undefined,historyOpen:boolean) {
  const end = useRef<HTMLDivElement>(null);
  const confirmed = useRef('');
  useEffect(()=>{
    const node=end.current;
    if (!node || !last || historyOpen || confirmed.current===last) return;
    const container=node.parentElement;
    if(!container) return;
    let stopped=false, sending=false;
    const inView=()=>{
      const rect=node.getBoundingClientRect();
      const bounds=container.getBoundingClientRect();
      const viewport=window.visualViewport;
      const top=viewport?.offsetTop ?? 0;
      const bottom=top+(viewport?.height ?? window.innerHeight);
      return rect.height>0 && rect.top>=Math.max(top,bounds.top) && rect.bottom<=Math.min(bottom,bounds.bottom);
    };
    let timer:number|undefined;
    const eligible=()=>!stopped && confirmed.current!==last && mayAcknowledge({
      online:navigator.onLine,visible:!document.hidden,focused:document.hasFocus(),atEnd:inView(),historyOpen
    });
    const schedule=(delay=600)=>{
      window.clearTimeout(timer);
      if(!eligible() || sending) return;
      timer=window.setTimeout(async()=>{
        if(!eligible()) return;
        sending=true;
        try {
          if(await markReadThrough(room,last,viewer) && !stopped) confirmed.current=last;
        } catch { /* Retry only while the same message is still visible. */ }
        finally { sending=false; if(eligible()) schedule(10000); }
      },delay);
    };
    const update=()=>schedule();
    // A jump can change both the scroll container and the viewport in one frame.
    // Check final geometry again after scrolling stops, including on mobile keyboards.
    const observer=new IntersectionObserver(update,{root:container});
    observer.observe(node);
    container.addEventListener('scroll',update,{passive:true});
    window.visualViewport?.addEventListener('resize',update,{passive:true});
    window.visualViewport?.addEventListener('scroll',update,{passive:true});
    update();
    const events=['online','offline','focus','blur','pageshow','scroll','resize'] as const;
    events.forEach(event=>window.addEventListener(event,update,event==='scroll'||event==='resize'?{passive:true}:undefined));
    document.addEventListener('visibilitychange',update);
    return ()=>{
      stopped=true;
      observer.disconnect();
      container.removeEventListener('scroll',update);
      window.visualViewport?.removeEventListener('resize',update);
      window.visualViewport?.removeEventListener('scroll',update);
      window.clearTimeout(timer);
      events.forEach(event=>window.removeEventListener(event,update));
      document.removeEventListener('visibilitychange',update);
    };
  },[viewer,room,last,historyOpen]);
  return end;
}
