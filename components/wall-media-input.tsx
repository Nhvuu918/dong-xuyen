'use client';

import { useEffect, useRef, useState } from 'react';
import { uploadFeedback } from '../lib/upload-feedback';

type Props = {
  initialPath?: string | null;
  initialUrl?: string | null;
  label?: string;
};

export default function WallMediaInput({
  initialPath = null,
  initialUrl = null,
  label = 'Đính kèm ảnh (không bắt buộc)',
}: Props) {
  const [mediaPath, setMediaPath] = useState(initialPath ?? '');
  const [mediaUrl, setMediaUrl] = useState(initialUrl ?? '');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const hiddenInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    hiddenInputRef.current?.dispatchEvent(
      new CustomEvent('dx-wall-media-change', { bubbles: true }),
    );
  }, [busy, mediaPath]);

  useEffect(() => {
    const form = hiddenInputRef.current?.form;
    if (!form) return;
    const onReset = () => {
      setMediaPath(initialPath ?? '');
      setMediaUrl(initialUrl ?? '');
      setStatus('');
    };
    form.addEventListener('reset', onReset);
    return () => form.removeEventListener('reset', onReset);
  }, [initialPath, initialUrl]);

  async function upload(file: File) {
    if (
      !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ||
      file.size < 1 ||
      file.size > 5 * 1024 * 1024
    ) {
      setStatus('Chỉ nhận JPEG, PNG hoặc WebP tối đa 5 MB.');
      return;
    }
    setBusy(true);
    setStatus('Đang tải ảnh lên...');
    try {
      const body = new FormData();
      body.set('file', file);
      const response = await fetch('/api/profile/media', {
        method: 'POST',
        body,
        credentials: 'same-origin',
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        setStatus(uploadFeedback(payload?.error));
        return;
      }
      const uploaded = (await response.json()) as { path: string; publicUrl: string };
      setMediaPath(uploaded.path);
      setMediaUrl(uploaded.publicUrl);
      setStatus('Đã đính kèm ảnh.');
    } catch {
      setStatus('Không thể tải ảnh. Hãy kiểm tra kết nối và thử lại.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="wall-media-picker">
      <input
        ref={hiddenInputRef}
        type="hidden"
        name="media_path"
        value={mediaPath}
        data-busy={busy ? 'true' : 'false'}
      />
      <label className="wall-media-label">
        <span>{label}</span>
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          disabled={busy}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void upload(f);
            e.currentTarget.value = '';
          }}
        />
      </label>
      {mediaUrl && (
        <div className="wall-media-preview">
          <img
            src={mediaUrl}
            alt="Xem trước ảnh bài viết"
            width={180}
            height={130}
            loading="lazy"
            decoding="async"
            onError={() => setMediaUrl('')}
          />
          <button
            type="button"
            className="button-subtle"
            disabled={busy}
            onClick={() => {
              setMediaPath('');
              setMediaUrl('');
              setStatus('Đã bỏ ảnh đính kèm.');
            }}
          >
            Bỏ ảnh
          </button>
        </div>
      )}
      {status && (
        <small role="status" className="muted">
          {status}
        </small>
      )}
    </div>
  );
}
