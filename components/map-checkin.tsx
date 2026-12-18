'use client';
import { useState } from 'react';
import { checkinAtPlace } from '../app/map/actions';
export default function MapCheckin({ placeId }: { placeId: string }) {
  const [busy,setBusy] = useState(false); const [message,setMessage] = useState('');
  const checkin = () => {
    if (!navigator.geolocation) { setMessage('Trình duyệt không hỗ trợ định vị.'); return; }
    setBusy(true); setMessage('Đang xác định vị trí…');
    navigator.geolocation.getCurrentPosition(async position => {
      try {
        if (position.coords.accuracy > 150) { setMessage('Tín hiệu vị trí chưa đủ chính xác. Hãy thử lại ở nơi thoáng hơn.'); return; }
        const result = await checkinAtPlace(placeId,position.coords.latitude,position.coords.longitude,crypto.randomUUID());
        setMessage(result.message);
      } catch { setMessage('Không thể hoàn tất check-in. Vui lòng thử lại.'); }
      finally { setBusy(false); }
    }, error => {
      setBusy(false);
      setMessage(error.code===1?'Bạn chưa cấp quyền vị trí. Hãy cho phép định vị nếu muốn check-in.':'Không lấy được vị trí hiện tại. Vui lòng thử lại ở nơi có tín hiệu GPS.');
    }, { enableHighAccuracy:false, timeout:12000, maximumAge:0 });
  };
  return <div className="map-checkin"><button type="button" onClick={checkin} disabled={busy}>{busy?'Đang xử lý…':'Check-in tại địa điểm'}</button><small>Chỉ lấy tọa độ khi bạn bấm nút. Tọa độ không được lưu vào hệ thống.</small>{message&&<p role="status">{message}</p>}</div>;
}
