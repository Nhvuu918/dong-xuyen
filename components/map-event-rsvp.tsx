'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { rsvpMapEvent } from '../app/map/actions';

export default function MapEventRsvp({ eventId, initialStatus }: { eventId: string; initialStatus: string | null }) {
  const router = useRouter();
  const [going, setGoing] = useState(initialStatus === 'going');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [ok, setOk] = useState(true);

  const update = async () => {
    setBusy(true);
    const result = await rsvpMapEvent(eventId, !going);
    setBusy(false);
    setOk(result.ok);
    setMessage(result.message);
    if (result.ok) {
      setGoing(!going);
      router.refresh();
    }
  };

  return (
    <div className="map-rsvp">
      <button type="button" className={going ? 'button-subtle' : ''} disabled={busy} onClick={update}>
        {busy ? 'Đang lưu…' : going ? 'Hủy tham gia' : 'Tham gia'}
      </button>
      {message && (
        <small role="status" className={`dx-status-banner ${ok ? 'is-ok' : 'is-error'}`}>
          {message}
        </small>
      )}
    </div>
  );
}
