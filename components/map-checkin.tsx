'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { checkinAtPlace } from '../app/map/actions';

function formatCheckinMessage(raw: string): string {
  if (raw.includes('giới hạn 3 địa điểm')) {
    return 'Bạn đã đạt giới hạn 3 địa điểm có thưởng mỗi ngày (+0 XP · +0 Coin; lượt check-in vẫn được ghi nhận).';
  }
  if (raw.includes('+0 XP · +0 Coin')) {
    return `${raw} (đã chạm giới hạn thưởng trong ngày)`;
  }
  return raw;
}

export default function MapCheckin({ placeId }: { placeId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [tone, setTone] = useState<'info' | 'ok' | 'error'>('info');

  const checkin = () => {
    if (!navigator.geolocation) {
      setTone('error');
      setMessage('Trình duyệt không hỗ trợ định vị.');
      return;
    }
    setBusy(true);
    setTone('info');
    setMessage('Đang xác định vị trí…');
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        try {
          if (position.coords.accuracy > 150) {
            setTone('error');
            setMessage('Tín hiệu vị trí chưa đủ chính xác. Hãy thử lại ở nơi thoáng hơn.');
            return;
          }
          const result = await checkinAtPlace(placeId, position.coords.latitude, position.coords.longitude, crypto.randomUUID());
          setTone(result.ok ? 'ok' : 'error');
          setMessage(formatCheckinMessage(result.message));
          if (result.ok) router.refresh();
        } catch {
          setTone('error');
          setMessage('Không thể hoàn tất check-in. Vui lòng thử lại.');
        } finally {
          setBusy(false);
        }
      },
      (error) => {
        setBusy(false);
        setTone('error');
        setMessage(
          error.code === 1
            ? 'Bạn chưa cấp quyền vị trí. Hãy cho phép định vị nếu muốn check-in.'
            : 'Không lấy được vị trí hiện tại. Vui lòng thử lại ở nơi có tín hiệu GPS.',
        );
      },
      { enableHighAccuracy: false, timeout: 12000, maximumAge: 0 },
    );
  };

  return (
    <div className="map-checkin">
      <button type="button" onClick={checkin} disabled={busy}>
        {busy ? 'Đang xử lý…' : 'Check-in tại địa điểm'}
      </button>
      <small>Chỉ lấy tọa độ khi bạn bấm nút. Tọa độ không được lưu vào hệ thống.</small>
      {message && <p role="status" className={`dx-status-banner is-${tone}`}>{message}</p>}
    </div>
  );
}
