'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { checkinAtPlace } from '../app/map/actions';

type GeoPermissionState = 'unknown' | 'granted' | 'prompt' | 'denied';

function formatCheckinMessage(raw: string): string {
  if (raw.includes('giới hạn 3 địa điểm')) {
    return 'Bạn đã đạt giới hạn 3 địa điểm có thưởng mỗi ngày (+0 XP · +0 Coin; lượt check-in vẫn được ghi nhận).';
  }
  if (raw.includes('+0 XP · +0 Coin')) {
    return `${raw} (đã chạm giới hạn thưởng trong ngày)`;
  }
  return raw;
}

export default function MapCheckin({ placeId, checkinRadiusM }: { placeId: string; checkinRadiusM?: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [tone, setTone] = useState<'info' | 'ok' | 'error'>('info');
  const [permState, setPermState] = useState<GeoPermissionState>('unknown');

  useEffect(() => {
    let cancelled = false;
    let permissionStatus: PermissionStatus | null = null;
    const onPermissionChange = () => {
      if (!cancelled && permissionStatus) {
        setPermState(permissionStatus.state as GeoPermissionState);
      }
    };
    try {
      if (navigator.permissions?.query) {
        void navigator.permissions
          .query({ name: 'geolocation' })
          .then((status) => {
            if (cancelled) return;
            permissionStatus = status;
            setPermState(status.state as GeoPermissionState);
            status.addEventListener?.('change', onPermissionChange);
          })
          .catch(() => {
            /* Permissions API may be unavailable or unsupported for geolocation. */
          });
      }
    } catch {
      /* Permissions API is optional; geolocation prompt still works on click. */
    }
    return () => {
      cancelled = true;
      permissionStatus?.removeEventListener?.('change', onPermissionChange);
    };
  }, []);

  const checkin = () => {
    if (!navigator.geolocation) {
      setTone('error');
      setMessage('Trình duyệt không hỗ trợ định vị.');
      return;
    }
    setBusy(true);
    setTone('info');
    setMessage(
      checkinRadiusM
        ? `Đang xác định vị trí (phạm vi check-in ${checkinRadiusM.toLocaleString('vi-VN')} m)…`
        : 'Đang xác định vị trí…',
    );
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        try {
          const accuracyM = Math.round(position.coords.accuracy);
          if (position.coords.accuracy > 150) {
            setTone('error');
            setMessage(
              `Tín hiệu vị trí chưa đủ chính xác (sai số ~${accuracyM.toLocaleString('vi-VN')} m). Hãy thử lại ở nơi thoáng hơn.`,
            );
            return;
          }
          setMessage(
            checkinRadiusM
              ? `Đang xác thực check-in (sai số ~${accuracyM.toLocaleString('vi-VN')} m · bán kính ${checkinRadiusM.toLocaleString('vi-VN')} m)…`
              : `Đang xác thực check-in (sai số ~${accuracyM.toLocaleString('vi-VN')} m)…`,
          );
          const result = await checkinAtPlace(placeId, position.coords.latitude, position.coords.longitude, crypto.randomUUID());
          setTone(result.ok ? 'ok' : 'error');
          if (!result.ok && result.message.includes('ngoài phạm vi')) {
            const detail = checkinRadiusM
              ? `bán kính ${checkinRadiusM.toLocaleString('vi-VN')} m, sai số vị trí ~${accuracyM.toLocaleString('vi-VN')} m`
              : `sai số vị trí ~${accuracyM.toLocaleString('vi-VN')} m`;
            setMessage(`Bạn đang ở ngoài phạm vi check-in của địa điểm (${detail}).`);
          } else {
            setMessage(formatCheckinMessage(result.message));
          }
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
        if (error.code === error.PERMISSION_DENIED || error.code === 1) {
          setPermState('denied');
          setMessage('Quyền vị trí đang bị chặn. Hãy cho phép định vị nếu muốn check-in.');
        } else if (error.code === error.POSITION_UNAVAILABLE || error.code === 2) {
          setMessage('Không có tín hiệu vị trí khả dụng. Hãy bật GPS hoặc thử ở nơi thoáng hơn.');
        } else if (error.code === error.TIMEOUT || error.code === 3) {
          setMessage('Hết thời gian chờ lấy vị trí. Vui lòng thử lại để nhận tọa độ chính xác hơn.');
        } else {
          setMessage('Không lấy được vị trí hiện tại. Vui lòng thử lại ở nơi có tín hiệu GPS.');
        }
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 },
    );
  };

  const permissionLabel =
    permState === 'granted'
      ? 'Sẵn sàng định vị'
      : permState === 'denied'
        ? 'Quyền vị trí đang bị chặn'
        : permState === 'prompt'
          ? 'Sẽ hỏi quyền vị trí khi check-in'
          : null;

  return (
    <div className="map-checkin">
      <button type="button" onClick={checkin} disabled={busy}>
        {busy ? 'Đang xử lý…' : 'Check-in tại địa điểm'}
      </button>
      <small>
        Chỉ lấy tọa độ khi bạn bấm nút. Tọa độ không được lưu vào hệ thống.
        {permissionLabel ? ` · Trạng thái: ${permissionLabel}.` : ''}
      </small>
      {message && <p role="status" className={`dx-status-banner is-${tone}`}>{message}</p>}
    </div>
  );
}
