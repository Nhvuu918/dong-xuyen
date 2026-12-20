'use client';

import { profileUploadResult, uploadFeedback } from '../lib/upload-feedback';
import { useState } from 'react';
import { useFormStatus } from 'react-dom';
import { SubmitButton } from './submit-button';

type Props = {
  userId: string;
  initialAvatarPath: string | null;
  initialCoverPath: string | null;
  initialAvatarUrl: string | null;
  initialCoverUrl: string | null;
};

export default function ProfileMediaPicker({
  userId,
  initialAvatarPath,
  initialCoverPath,
  initialAvatarUrl,
  initialCoverUrl,
}: Props) {
  const [avatarPath, setAvatarPath] = useState(initialAvatarPath ?? '');
  const [coverPath, setCoverPath] = useState(initialCoverPath ?? '');
  const [avatarUrl, setAvatarUrl] = useState(initialAvatarUrl ?? '');
  const [coverUrl, setCoverUrl] = useState(initialCoverUrl ?? '');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const { pending } = useFormStatus();
  const locked = busy || pending;

  async function upload(file: File, kind: 'avatar' | 'cover') {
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
        const payload = (await response.json().catch(() => ({}))) as { error?: string };
        setStatus(uploadFeedback(payload?.error));
        return;
      }
      const uploaded = profileUploadResult(await response.json().catch(() => null), userId);
      if (!uploaded) {
        setStatus('Chưa xác nhận được ảnh đã tải lên. Ảnh cũ vẫn được giữ. Vui lòng thử lại.');
        return;
      }
      if (kind === 'avatar') {
        setAvatarPath(uploaded.path);
        setAvatarUrl(uploaded.publicUrl);
      } else {
        setCoverPath(uploaded.path);
        setCoverUrl(uploaded.publicUrl);
      }
      setStatus('Ảnh đã tải lên. Nhấn “Lưu hồ sơ” để áp dụng.');
    } catch {
      setStatus('Không thể tải ảnh. Hãy kiểm tra kết nối và thử lại.');
    } finally {
      setBusy(false);
    }
  }

  const picker = (
    <div className="profile-media-picker">
      <input type="hidden" name="avatar_path" value={avatarPath} />
      <input type="hidden" name="cover_path" value={coverPath} />
      <div style={{ display: 'grid', gap: 8 }}>
        <label className="profile-upload">
          <span>Ảnh đại diện</span>
          {avatarUrl ? (
            <img
              src={avatarUrl}
              alt="Xem trước ảnh đại diện"
              width={96}
              height={96}
              loading="lazy"
              decoding="async"
              onError={() => {
                setAvatarUrl('');
                setStatus('Không thể tải ảnh đại diện hiện tại. Bạn có thể chọn ảnh mới hoặc thử lại sau.');
              }}
            />
          ) : (
            <span className="profile-placeholder" aria-hidden="true">
              梨
            </span>
          )}
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            disabled={locked}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void upload(f, 'avatar');
              e.currentTarget.value = '';
            }}
          />
        </label>
        {(avatarPath || avatarUrl) && (
          <button
            type="button"
            className="button-subtle"
            disabled={locked}
            onClick={() => {
              setAvatarPath('');
              setAvatarUrl('');
              setStatus('Đã xóa ảnh đại diện. Nhấn “Lưu hồ sơ” để áp dụng.');
            }}
          >
            Xóa ảnh đại diện
          </button>
        )}
      </div>
      <div style={{ display: 'grid', gap: 8 }}>
        <label className="profile-upload">
          <span>Ảnh bìa</span>
          {coverUrl ? (
            <img
              className="cover-preview"
              src={coverUrl}
              alt="Xem trước ảnh bìa"
              width={320}
              height={140}
              loading="lazy"
              decoding="async"
              onError={() => {
                setCoverUrl('');
                setStatus('Không thể tải ảnh bìa hiện tại. Bạn có thể chọn ảnh mới hoặc thử lại sau.');
              }}
            />
          ) : (
            <span className="cover-placeholder">Ảnh bìa Đông Xuyên</span>
          )}
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            disabled={locked}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void upload(f, 'cover');
              e.currentTarget.value = '';
            }}
          />
        </label>
        {(coverPath || coverUrl) && (
          <button
            type="button"
            className="button-subtle"
            disabled={locked}
            onClick={() => {
              setCoverPath('');
              setCoverUrl('');
              setStatus('Đã xóa ảnh bìa. Nhấn “Lưu hồ sơ” để áp dụng.');
            }}
          >
            Xóa ảnh bìa
          </button>
        )}
      </div>
      {status && (
        <p role="status" className="muted">
          {status}
        </p>
      )}
    </div>
  );
  return (
    <>
      {picker}
      <SubmitButton disabled={busy} pendingText="Đang lưu…">Lưu hồ sơ</SubmitButton>
    </>
  );
}
