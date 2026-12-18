'use client';
import { useEffect, useState } from 'react';
import config from '../lib/appearance.json';
import type { Content } from '../lib/content-schema';
const key = 'dong-xuyen.appearance.v1';
const names = ['Lê Hoa', 'Thanh Mặc', 'Hồng Yên', 'Trà Noãn', 'Tử Vân', 'Bạch Mặc'];
const valid = (x: unknown): x is { palette: string; mode: string; font: string } => {
  if (!x || typeof x !== 'object') return false;
  const p = x as { palette: string; mode: string; font: string };
  return config.palettes.includes(p.palette) && config.modes.includes(p.mode) && Object.hasOwn(config.fonts, p.font);
};
export default function Home({ content }: { content: Content }) {
  const [pref, setPref] = useState({ palette: content.appearance.defaultPalette, mode: content.appearance.defaultMode, font: content.appearance.defaultFont });
  const [ready, setReady] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => { try { const p = JSON.parse(localStorage.getItem(key) || 'null'); if (valid(p)) setPref(p); } catch { /* Ignore invalid local preference. */ } setReady(true); }, []);
  useEffect(() => {
    if (!ready) return;
    const media = matchMedia('(prefers-color-scheme: dark)');
    const apply = () => { const root = document.documentElement; root.dataset.palette = pref.palette; root.dataset.font = pref.font; root.dataset.theme = pref.mode === 'system' ? (media.matches ? 'dark' : 'light') : pref.mode; };
    apply(); media.addEventListener('change', apply);
    try { localStorage.setItem(key, JSON.stringify(pref)); } catch { /* Preference remains active for this page. */ }
    return () => media.removeEventListener('change', apply);
  }, [pref, ready]);
  const appearanceDefaults = { palette: content.appearance.defaultPalette, font: content.appearance.defaultFont, mode: content.appearance.defaultMode };
  return <div className="dx-home">
    <header className="dx-header">
      <a className="dx-brand" href="/" aria-label="Đông Xuyên - Trang chủ">
        <span className="dx-brand-mark">{content.brandAvatar ? <img src={content.brandAvatar} alt="" /> : <img src={content.logo} alt="" />}</span>
        <span className="dx-brand-name"><strong>{content.name}</strong><small>{content.han} · PEAR BLOSSOM COMMUNITY</small></span>
      </a>
      <nav className="dx-nav" aria-label="Điều hướng chính">
        <a href="/map">Bản đồ</a><a href="/community">Cộng đồng</a><a href="/games">Trò chơi</a><a href="/store">Cửa hàng</a><a href="/notifications">Thông báo</a>
      </nav>
      <div className="dx-header-actions">
        <button className="dx-appearance-trigger" aria-expanded={open} aria-label="Diện mạo" aria-controls="appearance" onClick={() => setOpen(!open)}>◐ <span>Diện mạo</span></button>
        <a className="dx-account-link" href="/login">Tài khoản <Arrow /></a>
      </div>
    </header>
    <main className="dx-main">
      {open && <section id="appearance" className="dx-appearance panel">
        <div><p className="dx-kicker">PERSONAL SPACE</p><h2>Diện mạo của bạn</h2><p>Khách vãng lai cũng có thể tùy chỉnh và lưu lựa chọn trên thiết bị này.</p></div>
        <div className="settings">
          <label>Tông màu<select value={pref.palette} onChange={e => setPref({ ...pref, palette: e.target.value })}>{config.palettes.map((p, i) => <option key={p} value={p}>{names[i]}</option>)}</select></label>
          <label>Kiểu chữ<select value={pref.font} onChange={e => setPref({ ...pref, font: e.target.value })}>{Object.entries(config.fonts).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label>Chế độ<select value={pref.mode} onChange={e => setPref({ ...pref, mode: e.target.value })}><option value="system">Theo thiết bị</option><option value="light">Sáng</option><option value="dark">Tối</option></select></label>
        </div>
        <button type="button" className="dx-reset" onClick={() => setPref(appearanceDefaults)}>Khôi phục mặc định</button>
      </section>}
      <section className="dx-hero" style={content.backgroundImage ? {backgroundImage: `linear-gradient(110deg,var(--surface),color-mix(in srgb,var(--surface) 82%,transparent)),url("${content.backgroundImage}")`,backgroundSize:"cover",backgroundPosition:"center"} : undefined}>
        <div className="dx-hero-copy">
          <p className="dx-kicker">{content.eyebrow} <span>·</span> {content.name}</p>
          <p className="dx-han" lang="zh-Hans">{content.han}</p>
          <h1>{content.name}</h1>
          <p className="dx-slogan">{content.slogan}</p>
          <div className="dx-hero-actions"><a className="dx-primary-cta" href="/community">{content.discover} <Arrow /></a><a className="dx-secondary-cta" href="/games">Khám phá trò chơi</a></div>
          <div className="dx-hero-note"><span className="dx-note-flower">✿</span><span>一花一世界 · Một đóa hoa, một thế giới</span></div>
        </div>
        <div className="dx-hero-art" aria-label="Hình ảnh nhận diện Đông Xuyên">
          {content.heroImage ? <img className="dx-hero-image" src={content.heroImage} alt="" /> : <img className="dx-hero-image dx-logo-art" src={content.logo} alt="" />}
          <span className="dx-art-seal" lang="zh-Hans">梨花<br/>东川</span>
          <span className="dx-art-caption">梨花 · 春日序</span>
        </div>
      </section>
      <section className="dx-intro">
        <p className="dx-kicker">A PLACE TO CONNECT</p>
        <h2>{content.quote}</h2>
        <p>Nơi những cuộc trò chuyện, sở thích và khoảnh khắc gặp nhau trong một không gian chung.</p>
      </section>
      <section id="discover" className="dx-discover">
        <div className="dx-section-heading"><div><p className="dx-kicker">EXPLORE DONG XUYEN</p><h2>{content.sectionHeading}</h2></div><span>梨花 · 01 — 06</span></div>
        <div className="dx-feature-grid">{content.sections.map((item, i) => {
          const links = ['/community','/games','/map','/store','/notifications','/account'];
          const symbols = ['✿','棋','⌖','◇','✉','☯'];
          return <a className={`dx-feature-card dx-feature-${i+1}`} href={links[i] ?? '/community'} key={i}>
            <span className="dx-feature-index">0{i+1}</span><span className="dx-feature-symbol" aria-hidden="true">{symbols[i] ?? '✿'}</span>
            <span className="dx-feature-text"><strong>{item.title}</strong><small>{item.description}</small><em>Khám phá <Arrow /></em></span>
          </a>;
        })}</div>
      </section>
      <section className="dx-closing">
        <span lang="zh-Hans">东川</span><div><p className="dx-kicker">WELCOME TO OUR WORLD</p><h2>Một không gian, nhiều câu chuyện.</h2><p>Ghé thăm cộng đồng và bắt đầu hành trình của bạn.</p></div><a href="/community" className="dx-primary-cta">Vào cộng đồng <Arrow /></a>
      </section>
    </main>
    <footer className="dx-footer"><a className="dx-footer-brand" href="/">{content.name} <span>• {content.han}</span></a><span>{content.footer}</span><span>梨花 · EST. 东川</span></footer>
  </div>;
}

function Arrow() {
  return <svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M3 13 13 3M4 3h9v9"/></svg>;
}
