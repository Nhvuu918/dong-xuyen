'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { Content } from '../../lib/content-schema';
import { deleteDraft, publish, saveDraft } from './actions';

type Asset = { id: string; object_path: string; original_name: string; content_type: string; byte_size: number; alt_text: string; kind: string; public_url: string };
const paletteOptions = [['pear','Lê Hoa'],['ink','Thanh Mặc'],['rose','Hồng Yên'],['tea','Trà Noãn'],['lavender','Tử Vân'],['mono','Bạch Mặc']];
const fontOptions = [['be','Be Vietnam Pro'],['inter','Inter'],['sans','Noto Sans'],['serif','Noto Serif'],['lora','Lora'],['literata','Literata']];
const kindLabels: Record<string, string> = {
  brand: 'Logo / thương hiệu',
  hero: 'Ảnh giới thiệu',
  background: 'Hình nền',
  avatar: 'Avatar thương hiệu',
  banner: 'Banner',
  general: 'Khác',
};
const okStatuses = new Set(['published', 'saved', 'restored', 'discarded']);

export default function Editor({ initial, revision, savedDraft, savedDraftBaseRevision, assets }: { initial: Content; revision: string; savedDraft?: Content; savedDraftBaseRevision?: string; assets: Asset[] }) {
  const [draft, setDraft] = useState<Content>(savedDraft ?? initial);
  const [base, setBase] = useState(savedDraft ? savedDraftBaseRevision ?? revision : revision);
  const media = assets;
  const restoredConflict = Boolean(savedDraft && (savedDraftBaseRevision ?? '') !== revision);
  const [status, setStatus] = useState(savedDraft ? (restoredConflict ? 'restored_conflict' : 'restored') : '');
  const [busy, setBusy] = useState(false);
  const [stale, setStale] = useState(restoredConflict);
  const busyRef = useRef(false);
  const discardDetailsRef = useRef<HTMLDetailsElement>(null);
  const router = useRouter();
  useEffect(() => { if (status === 'published' && revision !== base) { setDraft(initial); setBase(revision); setStale(false); setStatus('published'); } }, [initial, revision, status, base]);

  async function submit(form: FormData) {
    if (busyRef.current || busy) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const result = await publish(form);
      setStatus(result.status);
      if (result.status === 'published') {
        setStale(true);
        router.refresh();
      } else if (result.status === 'conflict') {
        setStale(true);
      }
    } catch {
      setStatus('failed');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function persist() {
    if (busyRef.current || busy) return;
    busyRef.current = true;
    setBusy(true);
    const form = new FormData();
    form.set('payload', JSON.stringify(draft));
    form.set('revision', base);
    try {
      const result = await saveDraft(form);
      setStatus(result.status);
    } catch {
      setStatus('failed');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function discard() {
    if (busyRef.current || busy) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const result = await deleteDraft();
      if (result.status === 'deleted') {
        setDraft(initial);
        setBase(revision);
        setStale(false);
        setStatus('discarded');
        discardDetailsRef.current?.removeAttribute('open');
      } else {
        setStatus('failed');
      }
    } catch {
      setStatus('failed');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  function downloadDraft() {
    const blob = new Blob([JSON.stringify(draft, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'dong-xuyen-draft.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function setText(key: 'name'|'han'|'slogan'|'quote'|'eyebrow'|'discover'|'sectionHeading'|'footer', value: string) { setDraft(current => ({ ...current, [key]: value })); }
  function setMediaField(key: 'logo'|'heroImage'|'backgroundImage'|'brandAvatar', value: string) { setDraft(current => ({ ...current, [key]: value })); }
  const messages: Record<string,string> = {
    published:'Đã xuất bản nội dung. Bản nháp của Admin này đã được xóa.', conflict:'Có phiên bản mới hơn. Bản nháp vẫn được giữ; hãy đối chiếu nội dung trước khi tiếp tục.',
    invalid:'Nội dung không hợp lệ.', failed:'Không thể hoàn tất thao tác. Nội dung đang hiển thị vẫn được giữ trong trang.',
    saved:'Đã lưu bản nháp trên máy chủ.', restored:'Đã khôi phục bản nháp đã lưu.', restored_conflict:'Bản nháp được tạo từ phiên bản cũ. Hãy đối chiếu trước khi xuất bản.',
    discarded:'Đã xóa bản nháp và khôi phục nội dung đang xuất bản.',
  };
  const mediaFields: {key:'logo'|'heroImage'|'backgroundImage'|'brandAvatar';label:string;allowDefault?:boolean}[] = [
    {key:'logo',label:'Logo thương hiệu',allowDefault:true}, {key:'heroImage',label:'Ảnh giới thiệu'},
    {key:'backgroundImage',label:'Hình nền trang chủ'}, {key:'brandAvatar',label:'Avatar thương hiệu'},
  ];
  const urlFor = (path: string) => path === '/pear-blossom.svg' ? path : media.find(a => a.object_path === path)?.public_url ?? '';
  const statusBannerClass = status
    ? `dx-status-banner ${okStatuses.has(status) ? 'is-ok' : 'is-error'}`
    : undefined;

  return (
    <form action={submit} className="studio-form" aria-busy={busy || undefined}>
      <input type="hidden" name="revision" value={base} />
      <input type="hidden" name="payload" value={JSON.stringify(draft)} />
      <section className="studio-section">
        <h2>Nội dung thương hiệu</h2>
        <div className="studio-fields">
          {([
            ['name','Tên tiếng Việt'],
            ['han','Tên tiếng Trung'],
            ['slogan','Khẩu hiệu (Slogan)'],
            ['quote','Trích dẫn'],
            ['eyebrow','Nhãn thương hiệu'],
            ['discover','Nút khám phá'],
            ['sectionHeading','Tiêu đề khu vực'],
            ['footer','Chân trang'],
          ] as const).map(([key, label]) => {
            const max = key === 'quote' ? 1000 : 200;
            const len = draft[key].length;
            const nearLimit = len >= Math.floor(max * 0.85);
            return (
              <label key={key}>
                {label}
                <textarea required maxLength={max} value={draft[key]} onChange={e => setText(key, e.target.value)} />
                <span className={`dx-char-count${len >= max ? ' is-limit' : ''}`} data-near-limit={nearLimit || undefined}>
                  {len}/{max} ký tự
                </span>
              </label>
            );
          })}
        </div>
      </section>
      <section className="studio-section">
        <div className="section-heading">
          <div>
            <h2>Hình ảnh nhận diện</h2>
            <p>Ảnh phải được tải lên Thư viện ảnh trước khi chọn.</p>
          </div>
          <a className="text-link" href="/studio/media">Mở Thư viện ảnh ↗</a>
        </div>
        <div className="studio-media-fields">
          {mediaFields.map(field => (
            <label key={field.key}>
              {field.label}
              <select value={draft[field.key]} onChange={e => setMediaField(field.key, e.target.value)}>
                {field.allowDefault && <option value="/pear-blossom.svg">Hoa lê mặc định</option>}
                {field.key !== 'logo' && <option value="">Không sử dụng</option>}
                {media.map(asset => (
                  <option key={asset.id} value={asset.object_path}>
                    {asset.original_name} · {kindLabels[asset.kind] ?? asset.kind}
                  </option>
                ))}
              </select>
              {urlFor(draft[field.key]) && (
                <img
                  className="studio-media-preview"
                  src={urlFor(draft[field.key])}
                  alt={`Xem trước ${field.label}`}
                  width={320}
                  height={120}
                  loading="lazy"
                  decoding="async"
                />
              )}
            </label>
          ))}
        </div>
      </section>
      <section className="studio-section">
        <h2>Diện mạo mặc định của website</h2>
        <p>Đây là cấu hình dành cho khách mới và người chưa tự chọn giao diện. Lựa chọn cá nhân đã lưu của thành viên vẫn được ưu tiên.</p>
        <div className="studio-fields three">
          <label>
            Tông màu
            <select value={draft.appearance.defaultPalette} onChange={e => setDraft({ ...draft, appearance: { ...draft.appearance, defaultPalette: e.target.value } })}>
              {paletteOptions.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
          <label>
            Kiểu chữ mặc định
            <select value={draft.appearance.defaultFont} onChange={e => setDraft({ ...draft, appearance: { ...draft.appearance, defaultFont: e.target.value } })}>
              {fontOptions.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
          <label>
            Chế độ mặc định
            <select value={draft.appearance.defaultMode} onChange={e => setDraft({ ...draft, appearance: { ...draft.appearance, defaultMode: e.target.value } })}>
              <option value="system">Theo thiết bị</option>
              <option value="light">Sáng</option>
              <option value="dark">Tối</option>
            </select>
          </label>
        </div>
      </section>
      <section className="studio-section">
        <h2>Các khu vực trên trang chủ</h2>
        <div className="studio-fields">
          {draft.sections.map((section, index) => (
            <div className="section-editor" key={index}>
              <strong>Khu vực {index + 1}</strong>
              <label>
                Tiêu đề
                <input
                  aria-label={`Tiêu đề khu vực ${index + 1}`}
                  value={section.title}
                  maxLength={100}
                  onChange={e => setDraft({ ...draft, sections: draft.sections.map((s, i) => i === index ? { ...s, title: e.target.value } : s) })}
                />
                <span className="dx-char-count" data-near-limit={section.title.length >= 85 || undefined}>
                  {section.title.length}/100 ký tự
                </span>
              </label>
              <label>
                Mô tả
                <textarea
                  aria-label={`Mô tả khu vực ${index + 1}`}
                  value={section.description}
                  maxLength={500}
                  onChange={e => setDraft({ ...draft, sections: draft.sections.map((s, i) => i === index ? { ...s, description: e.target.value } : s) })}
                />
                <span className="dx-char-count" data-near-limit={section.description.length >= 425 || undefined}>
                  {section.description.length}/500 ký tự
                </span>
              </label>
              <button
                type="button"
                aria-label={`Xóa khu vực ${index + 1}`}
                disabled={busy}
                onClick={() => setDraft({ ...draft, sections: draft.sections.filter((_, i) => i !== index) })}
              >
                Xóa khu vực
              </button>
            </div>
          ))}
        </div>
        <button
          type="button"
          disabled={busy || draft.sections.length >= 12}
          onClick={() => setDraft({ ...draft, sections: [...draft.sections, { title: 'Khu vực mới', description: 'Mô tả khu vực' }] })}
        >
          Thêm khu vực
        </button>
      </section>
      <section className="panel studio-preview">
        <h2>Xem trước nội dung</h2>
        <p className="eyebrow">{draft.eyebrow}</p>
        <h3>{draft.name} • <span lang="zh-Hans">{draft.han}</span></h3>
        <p>{draft.slogan}</p>
        {urlFor(draft.heroImage) && (
          <img
            className="preview-hero"
            src={urlFor(draft.heroImage)}
            alt="Ảnh giới thiệu"
            width={640}
            height={220}
            loading="lazy"
            decoding="async"
          />
        )}
        {urlFor(draft.logo) && (
          <img
            className="preview-logo"
            src={urlFor(draft.logo)}
            alt="Logo"
            width={56}
            height={56}
            loading="lazy"
            decoding="async"
          />
        )}
        <blockquote>{draft.quote}</blockquote>
        <p>{draft.footer}</p>
      </section>
      {status && messages[status] ? (
        <p role={okStatuses.has(status) ? 'status' : 'alert'} aria-live="polite" className={statusBannerClass}>
          {messages[status]}
        </p>
      ) : (
        <p role="status" aria-live="polite" />
      )}
      {stale && (
        <section className="panel">
          <h3>Phiên bản đang xuất bản</h3>
          <p><strong>{initial.name} • <span lang="zh-Hans">{initial.han}</span></strong></p>
          <p>{initial.slogan}</p>
          <blockquote>{initial.quote}</blockquote>
          <p>Hãy đối chiếu bản nháp với nội dung đang xuất bản. Không thể xuất bản khi phiên bản đã cũ.</p>
        </section>
      )}
      <div className="studio-actions">
        <button type="button" disabled={busy} aria-busy={busy || undefined} onClick={persist}>
          {busy ? 'Đang lưu…' : 'Lưu bản nháp'}
        </button>
        <button type="button" disabled={busy} onClick={downloadDraft}>
          Tải bản nháp JSON
        </button>
        <button type="submit" disabled={busy || stale} aria-busy={busy || undefined}>
          {busy ? 'Đang xuất bản…' : 'Xuất bản'}
        </button>
        <details ref={discardDetailsRef} className="dx-inline-confirm">
          <summary className="button-subtle">Xóa bản nháp / khôi phục</summary>
          <p>Xóa bản nháp hiện tại trên máy chủ và khôi phục về nội dung đang xuất bản?</p>
          <div className="dx-inline-confirm-actions">
            <button type="button" disabled={busy} aria-busy={busy || undefined} onClick={discard}>
              {busy ? 'Đang xóa…' : 'Xác nhận xóa bản nháp'}
            </button>
          </div>
        </details>
      </div>
    </form>
  );
}
