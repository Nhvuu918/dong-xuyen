'use client';

import { useEffect, useRef, useState } from 'react';
import type { PointerEvent } from 'react';
import { centered, cropGeometry, type Crop } from '../lib/square-crop';
import { detectRasterImage } from '../lib/media-security';
import { uploadFeedback } from '../lib/upload-feedback';
import './square-image-editor.css';

type Props = {
  file: File; busy: boolean; feedback: string;
  cancel: () => void; confirm: (image: File) => Promise<void>;
};
type Point = { x: number; y: number };

function gesture(points: Map<number, Point>) {
  const [a, b] = [...points.values()];
  return b ? { x: (a.x+b.x)/2, y: (a.y+b.y)/2, distance: Math.hypot(a.x-b.x,a.y-b.y) }
    : { ...a, distance: 0 };
}

export default function SquareImageEditor({ file, busy, feedback, cancel, confirm }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const preview = useRef<HTMLCanvasElement>(null);
  const points = useRef(new Map<number, Point>());
  const [source, setSource] = useState<HTMLImageElement | null>(null);
  const [crop, setCrop] = useState(centered);
  const [error, setError] = useState('');
  const [encoding, setEncoding] = useState(false);
  const locked = busy || encoding;

  useEffect(() => {
    const modal = dialog.current!;
    modal.showModal();
    let disposed = false;
    let url: string | undefined;
    async function decode() {
      const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
      if (disposed) return;
      if (detectRasterImage(header)?.contentType !== file.type) throw new Error();
      // HTMLImageElement decodes with EXIF orientation. Canvas exports only pixels.
      const img = new Image();
      img.src = url = URL.createObjectURL(file);
      await img.decode();
      const { naturalWidth: w, naturalHeight: h } = img;
      if (!w || !h || Math.max(w,h) > 8192 || w*h > 32_000_000) throw new Error();
      if (!disposed) setSource(img);
    }
    decode().catch(() => { if (!disposed) setError(uploadFeedback('invalid_image')); });
    return () => {
      disposed = true;
      if (url) URL.revokeObjectURL(url);
      modal.close();
    };
  }, [file]);

  useEffect(() => {
    if (!source) return;
    const square = canvas.current!;
    const ctx = square.getContext('2d');
    const round = preview.current!.getContext('2d');
    if (!ctx || !round) { setError('Thiết bị không hỗ trợ chỉnh ảnh.'); return; }
    const { naturalWidth: w, naturalHeight: h } = source;
    const { scale, turns, x, y } = cropGeometry(w, h, crop);
    const size = Math.min(768, Math.round(1 / scale));
    square.width = square.height = Math.max(1, size);
    ctx.imageSmoothingQuality = 'high';
    ctx.translate((.5+x)*square.width, (.5+y)*square.width);
    ctx.rotate(turns * Math.PI/2);
    ctx.scale(scale*square.width, scale*square.width);
    ctx.drawImage(source, -w/2, -h/2);
    round.clearRect(0,0,160,160);
    round.drawImage(square,0,0,160,160);
  }, [source, crop]);

  function adjust(update: (value: Crop) => Crop) {
    if (source && !locked) setCrop(prev => cropGeometry(source.naturalWidth, source.naturalHeight, update(prev)));
  }
  function drag(event: PointerEvent<HTMLCanvasElement>) {
    const active = points.current;
    if (!active.has(event.pointerId)) return;
    const before = gesture(active);
    active.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const after = gesture(active);
    const box = event.currentTarget.getBoundingClientRect();
    adjust(prev => {
      const zoom = before.distance ? Math.max(1, Math.min(4, prev.zoom * after.distance / before.distance)) : prev.zoom;
      const ratio = zoom / prev.zoom;
      return { ...prev, zoom,
        x: (after.x-before.x)/box.width + prev.x*ratio + ((before.x-box.left)/box.width-.5)*(1-ratio),
        y: (after.y-before.y)/box.height + prev.y*ratio + ((before.y-box.top)/box.height-.5)*(1-ratio) };
    });
  }

  async function save() {
    if (!source || locked || !canvas.current) return;
    setEncoding(true);
    try {
      const blob = await new Promise<Blob | null>(resolve => canvas.current!.toBlob(resolve, 'image/webp', .92));
      if (!dialog.current?.open) return;
      if (!blob || !blob.size || blob.size > 5 * 1024 * 1024) throw new Error();
      await confirm(new File([blob], blob.type === 'image/webp' ? 'avatar.webp' : 'avatar.png', { type: blob.type }));
    } catch {
      setError('Không thể tạo ảnh. Hãy thử chọn ảnh khác.');
    } finally {
      setEncoding(false);
    }
  }

  return <dialog className="square-editor" ref={dialog} aria-labelledby="crop-heading"
    onCancel={event => { event.preventDefault(); if (!locked) cancel(); }}>
    <h2 id="crop-heading">Chỉnh ảnh đại diện</h2>
    {!source && !error && <p>Đang đọc ảnh…</p>}
    {source && <>
      <div className="crop-samples">
        <img alt="Ảnh gốc" src={source.src} />Ảnh gốc
        <span>Xem trước</span><canvas ref={preview} width={160} height={160} aria-label="Ảnh sau khi cắt" />
      </div>
      <canvas className="crop-frame" ref={canvas} tabIndex={0} aria-label="Kéo hoặc dùng phím mũi tên để căn ảnh"
        onPointerDown={e => {
          if (locked || points.current.size >= 2) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          points.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        }} onPointerMove={drag}
        onLostPointerCapture={e => { points.current.delete(e.pointerId); }}
        onKeyDown={e => {
          const direction: Record<string, [number,number]> = { ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1] };
          const delta = direction[e.key];
          if (!delta) return;
          e.preventDefault();
          adjust(c => ({ ...c, x:c.x+delta[0]*.025, y:c.y+delta[1]*.025 }));
        }} />
      <p>Kéo để căn ảnh · Chụm hai ngón để thu nhỏ</p>
      <div className="crop-controls">
        <button type="button" className="button-subtle" disabled={locked || crop.zoom <= 1} aria-label="Thu nhỏ" onClick={() => adjust(c => ({ ...c, zoom:c.zoom-.2 }))}>−</button>
        <input type="range" aria-label="Độ phóng đại" min="1" max="4" step=".01" value={crop.zoom} disabled={locked}
          onChange={e => { const zoom = e.target.valueAsNumber; adjust(c => ({ ...c, zoom })); }} />
        <output>{Math.round(crop.zoom*100)}%</output>
        <button type="button" className="button-subtle" disabled={locked || crop.zoom >= 4} aria-label="Phóng to" onClick={() => adjust(c => ({ ...c, zoom:c.zoom+.2 }))}>+</button>
      </div>
      <div className="crop-controls">
        <button type="button" className="button-subtle" disabled={locked} onClick={() => adjust(c => ({ ...c, turns:c.turns+1, x:-c.y, y:c.x }))}>Xoay 90°</button>
        <button type="button" className="button-subtle" disabled={locked} onClick={() => setCrop(centered)}>Đặt lại</button>
      </div>
    </>}
    {(error || feedback) && <p role="status">{error || feedback}</p>}
    <div className="crop-controls">
      <button type="button" className="button-subtle" disabled={locked} onClick={cancel}>Hủy</button>
      <button type="button" disabled={!source || locked || !!error} onClick={save}>{locked ? 'Đang xử lý…' : 'Dùng ảnh này'}</button>
    </div>
  </dialog>;
}
