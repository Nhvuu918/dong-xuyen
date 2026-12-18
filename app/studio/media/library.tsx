'use client';
import { uploadFeedback } from '../../../lib/upload-feedback';
import { useState } from 'react';

type Asset = { id: string; object_path: string; original_name: string; content_type: string; byte_size: number; alt_text: string; kind: string; created_at?: string; public_url: string };
const kinds = [
  ['brand', 'Logo / thương hiệu'], ['hero', 'Ảnh giới thiệu'], ['background', 'Hình nền'],
  ['avatar', 'Avatar thương hiệu'], ['banner', 'Banner'], ['general', 'Khác'],
];
export default function MediaLibrary({ initial }: { initial: Asset[] }) {
  const [assets, setAssets] = useState(initial);
  const [file, setFile] = useState<File | null>(null);
  const [alt, setAlt] = useState('');
  const [kind, setKind] = useState('general');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  async function upload() {
    if (!file) { setMessage('Hãy chọn một ảnh trước.'); return; }
    setBusy(true); setMessage('Đang tải ảnh và xác minh tài nguyên…');
    try {
      const body = new FormData(); body.set('file', file); body.set('altText', alt); body.set('kind', kind);
      const response = await fetch('/api/studio/media', { method: 'POST', body, credentials: 'same-origin' });
      const result = await response.json();
      if (!response.ok || !result.asset) throw new Error(result.error || 'upload_failed');
      setAssets(current => [result.asset as Asset, ...current]); setFile(null); setAlt('');
      const input = document.getElementById('media-file') as HTMLInputElement | null; if (input) input.value = '';
      setMessage('Đã tải ảnh lên thư viện. Có thể chọn ảnh này trong Studio.');
    } catch (error) {
      setMessage(uploadFeedback(error instanceof Error ? error.message : null));
    } finally { setBusy(false); }
  }
  return <section className="panel media-library">
    <div className="media-upload-grid">
      <label>Chọn ảnh (JPEG, PNG hoặc WebP; tối đa 8 MB)<input id="media-file" type="file" accept="image/jpeg,image/png,image/webp" onChange={e => setFile(e.target.files?.[0] ?? null)} /></label>
      <label>Mô tả ảnh (alt text)<input value={alt} maxLength={160} onChange={e => setAlt(e.target.value)} placeholder="Ví dụ: Cành hoa lê trắng" /></label>
      <label>Phân loại<select value={kind} onChange={e => setKind(e.target.value)}>{kinds.map(([v, label]) => <option key={v} value={v}>{label}</option>)}</select></label>
      <button type="button" disabled={busy || !file} onClick={upload}>{busy ? 'Đang tải…' : 'Tải ảnh lên'}</button>
    </div>
    <p role="status" aria-live="polite">{message}</p>
    <div className="media-grid">
      {assets.map(asset => <article className="media-card" key={asset.id}>
        <img src={asset.public_url} alt={asset.alt_text} loading="lazy" />
        <div><strong>{asset.original_name}</strong><small>{asset.kind} · {(asset.byte_size / 1024).toFixed(0)} KB</small><code>{asset.object_path}</code></div>
        <button type="button" onClick={() => navigator.clipboard?.writeText(asset.object_path)}>Sao chép đường dẫn</button>
      </article>)}
      {assets.length === 0 && <p>Thư viện chưa có ảnh. Tải ảnh đầu tiên để sử dụng trong nhận diện Đông Xuyên.</p>}
    </div>
  </section>;
}
