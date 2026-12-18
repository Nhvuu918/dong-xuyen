'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { Content } from '../../lib/content-schema';
import { deleteDraft, publish, saveDraft } from './actions';

type Asset = { id: string; object_path: string; original_name: string; content_type: string; byte_size: number; alt_text: string; kind: string; public_url: string };
const paletteOptions = [['pear','Lê Hoa'],['ink','Thanh Mặc'],['rose','Hồng Yên'],['tea','Trà Noãn'],['lavender','Tử Vân'],['mono','Bạch Mặc']];
const fontOptions = [['be','Be Vietnam Pro'],['inter','Inter'],['sans','Noto Sans'],['serif','Noto Serif'],['lora','Lora'],['literata','Literata']];
export default function Editor({ initial, revision, savedDraft, savedDraftBaseRevision, assets }: { initial: Content; revision: string; savedDraft?: Content; savedDraftBaseRevision?: string; assets: Asset[] }) {
  const [draft, setDraft] = useState<Content>(savedDraft ?? initial);
  const [base, setBase] = useState(savedDraft ? savedDraftBaseRevision ?? revision : revision);
  const media = assets;
  const restoredConflict = Boolean(savedDraft && (savedDraftBaseRevision ?? '') !== revision);
  const [status, setStatus] = useState(savedDraft ? (restoredConflict ? 'restored_conflict' : 'restored') : '');
  const [busy, setBusy] = useState(false);
  const [stale, setStale] = useState(restoredConflict);
  const router = useRouter();
  useEffect(() => { if (status === 'published' && revision !== base) { setDraft(initial); setBase(revision); setStale(false); setStatus('published'); } }, [initial, revision, status, base]);
  async function submit(form: FormData) {
    setBusy(true);
    try { const result = await publish(form); setStatus(result.status); if (result.status === 'published') { setStale(true); router.refresh(); } else if (result.status === 'conflict') setStale(true); }
    catch { setStatus('failed'); } finally { setBusy(false); }
  }
  async function persist() {
    setBusy(true); const form = new FormData(); form.set('payload', JSON.stringify(draft)); form.set('revision', base);
    try { const result = await saveDraft(form); setStatus(result.status); } catch { setStatus('failed'); } finally { setBusy(false); }
  }
  async function discard() {
    setBusy(true);
    try { const result = await deleteDraft(); if (result.status === 'deleted') { setDraft(initial); setBase(revision); setStale(false); setStatus('discarded'); } else setStatus('failed'); }
    catch { setStatus('failed'); } finally { setBusy(false); }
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
  return <form action={submit} className="studio-form">
    <input type="hidden" name="revision" value={base} /><input type="hidden" name="payload" value={JSON.stringify(draft)} />
    <section className="studio-section"><h2>Nội dung thương hiệu</h2><div className="studio-fields">
      {([['name','Tên tiếng Việt'],['han','Tên tiếng Trung'],['slogan','Slogan'],['quote','Quote'],['eyebrow','Nhãn thương hiệu'],['discover','Nút khám phá'],['sectionHeading','Tiêu đề khu vực'],['footer','Chân trang']] as const).map(([key,label]) => <label key={key}>{label}<textarea required maxLength={key==='quote'?1000:200} value={draft[key]} onChange={e=>setText(key,e.target.value)} /></label>)}
    </div></section>
    <section className="studio-section"><div className="section-heading"><div><h2>Hình ảnh nhận diện</h2><p>Ảnh phải được tải lên Media Library trước khi chọn.</p></div><a className="text-link" href="/studio/media">Mở Media Library ↗</a></div>
      <div className="studio-media-fields">{mediaFields.map(field => <label key={field.key}>{field.label}<select value={draft[field.key]} onChange={e=>setMediaField(field.key,e.target.value)}>{field.allowDefault && <option value="/pear-blossom.svg">Hoa lê mặc định</option>}{field.key!=='logo' && <option value="">Không sử dụng</option>}{media.map(asset=><option key={asset.id} value={asset.object_path}>{asset.original_name} · {asset.kind}</option>)}</select>{urlFor(draft[field.key]) && <img className="studio-media-preview" src={urlFor(draft[field.key])} alt="Xem trước tài nguyên" />}</label>)}</div>
    </section>
    <section className="studio-section"><h2>Diện mạo mặc định của website</h2><p>Đây là cấu hình dành cho khách mới và người chưa tự chọn giao diện. Lựa chọn cá nhân đã lưu của thành viên vẫn được ưu tiên.</p><div className="studio-fields three">
      <label>Tông màu<select value={draft.appearance.defaultPalette} onChange={e=>setDraft({...draft,appearance:{...draft.appearance,defaultPalette:e.target.value}})}>{paletteOptions.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
      <label>Font mặc định<select value={draft.appearance.defaultFont} onChange={e=>setDraft({...draft,appearance:{...draft.appearance,defaultFont:e.target.value}})}>{fontOptions.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
      <label>Chế độ mặc định<select value={draft.appearance.defaultMode} onChange={e=>setDraft({...draft,appearance:{...draft.appearance,defaultMode:e.target.value}})}><option value="system">Theo thiết bị</option><option value="light">Sáng</option><option value="dark">Tối</option></select></label>
    </div></section>
    <section className="studio-section"><h2>Các khu vực trên trang chủ</h2><div className="studio-fields">{draft.sections.map((section,index)=><div className="section-editor" key={index}><strong>Khu vực {index+1}</strong><label>Tiêu đề<input value={section.title} maxLength={100} onChange={e=>setDraft({...draft,sections:draft.sections.map((s,i)=>i===index?{...s,title:e.target.value}:s)})}/></label><label>Mô tả<textarea value={section.description} maxLength={500} onChange={e=>setDraft({...draft,sections:draft.sections.map((s,i)=>i===index?{...s,description:e.target.value}:s)})}/></label><button type="button" disabled={busy} onClick={()=>setDraft({...draft,sections:draft.sections.filter((_,i)=>i!==index)})}>Xóa khu vực</button></div>)}</div><button type="button" disabled={busy||draft.sections.length>=12} onClick={()=>setDraft({...draft,sections:[...draft.sections,{title:'Khu vực mới',description:'Mô tả khu vực'}]})}>Thêm khu vực</button></section>
    <section className="panel studio-preview"><h2>Xem trước nội dung</h2><p className="eyebrow">{draft.eyebrow}</p><h3>{draft.name} • {draft.han}</h3><p>{draft.slogan}</p>{urlFor(draft.heroImage) && <img className="preview-hero" src={urlFor(draft.heroImage)} alt="Ảnh giới thiệu" />}{urlFor(draft.logo) && <img className="preview-logo" src={urlFor(draft.logo)} alt="Logo" />}<blockquote>{draft.quote}</blockquote><p>{draft.footer}</p></section>
    <p role="status" aria-live="polite">{messages[status] ?? ''}</p>
    {stale && <section className="panel"><h3>Phiên bản đang xuất bản</h3><p><strong>{initial.name} • {initial.han}</strong></p><p>{initial.slogan}</p><blockquote>{initial.quote}</blockquote><p>Hãy đối chiếu bản nháp với nội dung đang xuất bản. Không thể xuất bản khi revision đã cũ.</p></section>}
    <div className="studio-actions"><button type="button" disabled={busy} onClick={persist}>Lưu bản nháp</button><button type="button" disabled={busy} onClick={()=>{const blob=new Blob([JSON.stringify(draft,null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='dong-xuyen-draft.json';a.click();URL.revokeObjectURL(url);}}>Tải bản nháp JSON</button><button type="submit" disabled={busy||stale}>Xuất bản</button><button type="button" disabled={busy} onClick={discard}>Xóa bản nháp / khôi phục</button></div>
  </form>;
}
