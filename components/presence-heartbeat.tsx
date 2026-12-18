'use client';
import { useEffect } from 'react';
import { communityBrowserClient } from '../lib/supabase-browser';
export default function PresenceHeartbeat() {
  useEffect(() => {
    let active = true;
    let client: ReturnType<typeof communityBrowserClient> | null = null;
    const touch = async () => {
      if (!active || document.visibilityState !== 'visible') return;
      try { client ??= communityBrowserClient(); await client.rpc('dx_touch_presence'); } catch { /* Presence is best-effort; messaging remains available. */ }
    };
    void touch();
    const timer = window.setInterval(() => { void touch(); }, 60_000);
    document.addEventListener('visibilitychange', touch);
    return () => { active = false; window.clearInterval(timer); document.removeEventListener('visibilitychange', touch); };
  }, []);
  return null;
}
