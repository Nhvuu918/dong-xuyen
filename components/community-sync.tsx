'use client';
import { useEffect, useState } from 'react';
import { syncLabel, createChatLink } from '../lib/chat-sync';
import { useRouter } from 'next/navigation';
import { communityBrowserClient } from '../lib/supabase-browser';

export default function CommunitySync({ userId, conversationId }: { userId: string; conversationId?: string }) {
  const router = useRouter();
  const [status, setStatus] = useState('Đang kết nối');
  const [online,setOnline]=useState(true);
  useEffect(() => {
    let stopped = false;
    let live = false;
    let pending: number | undefined;

    const refresh = () => {
      if (stopped || pending !== undefined || document.hidden || !navigator.onLine) return;
      pending = window.setTimeout(() => {
        pending = undefined;
        if (!stopped && !document.hidden && navigator.onLine) router.refresh();
      }, 250);
    };
    const update = () => {
      if (stopped) return;
      setOnline(navigator.onLine);
      setStatus(syncLabel(navigator.onLine,live));
      refresh();
    };
    const link=createChatLink(signal=>{
      const client=communityBrowserClient();
      const channel=client.channel('dx-sync-'+userId+'-'+(conversationId ?? 'inbox')+'-'+crypto.randomUUID());
      let active=true;
      const changed=()=>{ if(active) refresh(); };
      const release=()=>{
        active=false;
        void client.removeChannel(channel).catch(()=>{});
      };
      try {
        if(conversationId) {
          channel.on('postgres_changes',{event:'*',schema:'public',table:'dx_messages',
            filter:'conversation_id=eq.'+conversationId},changed);
        } else {
          channel.on('postgres_changes',{event:'*',schema:'public',table:'dx_notifications',
            filter:'user_id=eq.'+userId},changed);
        }
        channel.subscribe(state=>signal(state==='SUBSCRIBED'));
        return release;
      } catch(error) { release(); throw error; }
    },(work,delay)=>{
      const id=window.setTimeout(work,delay);
      return ()=>window.clearTimeout(id);
    },connected=>{live=connected;update();});
    const network=()=>{
      live=false;
      if(navigator.onLine) link.connect();
      else link.stop();
      update();
    };
    network();
    // Reconcile recalls filtered by RLS and missed events after sleep.
    let ticks = 0;
    const timer = window.setInterval(() => {
      ticks++;
      if (!live || ticks % 3 === 0) refresh();
    }, 15000);
    window.addEventListener('pageshow', refresh);
    window.addEventListener('focus', refresh);
    window.addEventListener('online', network);
    window.addEventListener('offline', network);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      window.clearTimeout(pending);
      window.removeEventListener('pageshow', refresh);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('online', network);
      window.removeEventListener('offline', network);
      document.removeEventListener('visibilitychange', refresh);
      link.stop();
    };
  }, [conversationId, userId, router]);
  return <div className="chat-connection" ><span role="status">{status}</span>
    <button type="button" className="sync-now" aria-label="Đồng bộ tin nhắn" title="Đồng bộ tin nhắn"
      disabled={!online} onClick={()=>router.refresh()}>↻</button>
  </div>;
}
