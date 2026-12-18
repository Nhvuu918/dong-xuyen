'use client';
import { useState } from 'react';
import { rsvpMapEvent } from '../app/map/actions';
export default function MapEventRsvp({ eventId, initialStatus }: { eventId: string; initialStatus: string | null }) {
  const [going,setGoing] = useState(initialStatus==='going'); const [busy,setBusy] = useState(false); const [message,setMessage] = useState('');
  const update = async () => { setBusy(true); const result = await rsvpMapEvent(eventId,!going); setBusy(false); setMessage(result.message); if(result.ok)setGoing(!going); };
  return <div className="map-rsvp"><button type="button" className={going?'button-subtle':''} disabled={busy} onClick={update}>{busy?'Đang lưu…':going?'Hủy tham gia':'Tham gia'}</button>{message&&<small role="status">{message}</small>}</div>;
}
