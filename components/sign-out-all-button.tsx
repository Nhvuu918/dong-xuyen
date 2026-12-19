'use client';

import { useEffect, useRef, useState } from 'react';
import { notifySessionEnded } from '../lib/client-privacy';
import { communityBrowserClient } from '../lib/supabase-browser';

function removeBrowserChannelsSafely() {
  try {
    const client = communityBrowserClient();
    void client.removeAllChannels().catch(() => {});
  } catch {
    // Ignore when public Supabase env is absent or channel teardown is unavailable.
  }
}

export function ClearPrivateStateOnMount() {
  useEffect(() => {
    notifySessionEnded();
    removeBrowserChannelsSafely();
  }, []);
  return null;
}

export function SignOutAllControl() {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [blockedByOrigin, setBlockedByOrigin] = useState(false);
  const [needsSessionCheck, setNeedsSessionCheck] = useState(false);
  const [message, setMessage] = useState<{ text: string; tone: 'error' | 'info' } | null>(null);
  const busyRef = useRef(false);

  async function handleConfirmSignOutAll() {
    if (busyRef.current || needsSessionCheck || blockedByOrigin) return;
    busyRef.current = true;
    setSubmitting(true);
    setMessage(null);

    try {
      const response = await fetch('/api/account/sign-out-all', {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
      });

      if (response.status === 204) {
        // HTTP 204 returns an empty body; do not parse JSON.
        notifySessionEnded();
        removeBrowserChannelsSafely();
        window.location.assign('/login');
        return;
      }

      if (response.status === 401) {
        notifySessionEnded();
        removeBrowserChannelsSafely();
        window.location.assign('/login?status=session');
        return;
      }

      if (response.status === 403) {
        setBlockedByOrigin(true);
        setMessage({
          text: 'Nguồn gửi yêu cầu không hợp lệ (HTTP 403). Đã dừng thao tác để đảm bảo an toàn.',
          tone: 'error',
        });
        return;
      }

      if (response.status === 503) {
        setNeedsSessionCheck(true);
        setMessage({
          text: 'Chưa xác nhận được kết quả đăng xuất mọi thiết bị (HTTP 503). Vui lòng kiểm tra lại trạng thái phiên trước khi thử lại.',
          tone: 'info',
        });
        return;
      }

      setNeedsSessionCheck(true);
      setMessage({
        text: `Không xác nhận được kết quả (HTTP ${response.status}). Vui lòng kiểm tra lại trạng thái phiên trước khi thử lại.`,
        tone: 'info',
      });
    } catch {
      setNeedsSessionCheck(true);
      setMessage({
        text: 'Mất kết nối khi đăng xuất mọi thiết bị. Chưa xác nhận được kết quả; vui lòng kiểm tra lại trạng thái phiên trước khi thử lại.',
        tone: 'info',
      });
    } finally {
      busyRef.current = false;
      setSubmitting(false);
    }
  }

  return (
    <div style={{ display: 'grid', gap: 10 }}>
      {message && (
        <p
          role={message.tone === 'error' ? 'alert' : 'status'}
          className={`dx-status-banner ${message.tone === 'error' ? 'is-error' : 'is-info'}`}
        >
          {message.text}
        </p>
      )}
      {needsSessionCheck ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          <button
            type="button"
            className="button-subtle"
            onClick={() => window.location.assign('/account')}
          >
            Kiểm tra lại trạng thái phiên
          </button>
        </div>
      ) : (
        <details
          className="dx-inline-confirm"
          open={confirmOpen}
          onToggle={(event) => setConfirmOpen(event.currentTarget.open)}
        >
          <summary className="button-subtle">Đăng xuất mọi thiết bị</summary>
          <p className="muted" style={{ margin: 0 }}>
            Thao tác này sẽ thu hồi mọi phiên đăng nhập của tài khoản trên tất cả thiết bị và xóa dữ liệu tạm trên trình duyệt này.
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <button
              type="button"
              disabled={submitting || blockedByOrigin}
              onClick={() => void handleConfirmSignOutAll()}
            >
              {submitting ? 'Đang đăng xuất mọi thiết bị…' : 'Xác nhận đăng xuất mọi thiết bị'}
            </button>
            <button
              type="button"
              className="button-subtle"
              disabled={submitting}
              onClick={() => setConfirmOpen(false)}
            >
              Hủy
            </button>
          </div>
        </details>
      )}
    </div>
  );
}
