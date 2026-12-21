'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import config from '../lib/appearance.json';
import type { Content } from '../lib/content-schema';
import NavIcon, { type NavIconName } from './frontend-icons';

const key = 'dong-xuyen.appearance.v1';
const names = ['Lê Hoa', 'Thanh Mặc', 'Hồng Yên', 'Trà Noãn', 'Tử Vân', 'Bạch Mặc'];
const discoverLinks = [
  '/community',
  '/games',
  '/map',
  '/store',
  '/notifications',
  '/account',
];
const discoverIcons: NavIconName[] = [
  'community',
  'games',
  'map',
  'store',
  'notifications',
  'account',
  'blossom',
  'river',
  'bamboo',
  'mountain',
  'seal',
  'scroll',
];

type AppearancePref = { palette: string; mode: string; font: string };

const valid = (x: unknown): x is AppearancePref => {
  if (!x || typeof x !== 'object') return false;
  const p = x as AppearancePref;
  return (
    config.palettes.includes(p.palette) &&
    config.modes.includes(p.mode) &&
    Object.hasOwn(config.fonts, p.font)
  );
};

function readStoredAppearance(): AppearancePref | null {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || 'null');
    return valid(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export default function Home({
  content,
  authenticated = false,
}: {
  content: Content;
  authenticated?: boolean;
}) {
  const appearanceDefaults: AppearancePref = {
    palette: content.appearance.defaultPalette,
    font: content.appearance.defaultFont,
    mode: content.appearance.defaultMode,
  };
  const [pref, setPref] = useState<AppearancePref>(appearanceDefaults);
  const [ready, setReady] = useState(false);
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const stored = readStoredAppearance();
    if (stored) setPref(stored);
    setReady(true);

    const onStorage = (event: StorageEvent) => {
      if (event.key !== null && event.key !== key) return;
      const next = readStoredAppearance();
      if (next) setPref(next);
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  useEffect(() => {
    if (!ready) return;
    const media = matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const root = document.documentElement;
      root.dataset.palette = pref.palette;
      root.dataset.font = pref.font;
      root.dataset.theme =
        pref.mode === 'system' ? (media.matches ? 'dark' : 'light') : pref.mode;
    };
    apply();
    media.addEventListener('change', apply);
    try {
      localStorage.setItem(key, JSON.stringify(pref));
    } catch {
      /* Preference remains active for this page. */
    }
    return () => media.removeEventListener('change', apply);
  }, [pref, ready]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      const focusInsidePanel =
        panelRef.current &&
        document.activeElement instanceof Node &&
        panelRef.current.contains(document.activeElement);
      setOpen(false);
      if (focusInsidePanel) triggerRef.current?.focus();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  const sections = content.sections;

  return (
    <div className="dx-home">
      <a className="dx-skip" href="#dx-home-main">
        Chuyển đến nội dung
      </a>

      <header className="dx-header">
        <Link className="dx-brand" href="/" aria-label="Đông Xuyên - Trang chủ">
          <span className="dx-brand-mark">
            {content.brandAvatar ? (
              <img src={content.brandAvatar} alt="" width={30} height={30} decoding="async" />
            ) : (
              <img src={content.logo} alt="" width={30} height={30} decoding="async" />
            )}
          </span>
          <span className="dx-brand-name">
            <strong>{content.name}</strong>
            <small>
              <span lang="zh-Hans">{content.han}</span> · CỘNG ĐỒNG HOA LÊ
            </small>
          </span>
        </Link>

        <nav className="dx-nav" aria-label="Điều hướng chính">
          <Link href="/map" prefetch={false}>Sơn Hà Đồ</Link>
          <Link href="/community">Cộng đồng</Link>
          <Link href="/games">Trò chơi</Link>
          <Link href="/store">Cửa hàng</Link>
          <Link href="/notifications">Thông báo</Link>
        </nav>

        <div className="dx-header-actions">
          <button
            ref={triggerRef}
            type="button"
            className="dx-appearance-trigger"
            aria-expanded={open}
            aria-label="Diện mạo"
            aria-controls="appearance"
            onClick={() => setOpen((prev) => !prev)}
          >
            <NavIcon name="palette" size={16} /> <span>Diện mạo</span>
          </button>
          <Link
            className="dx-account-link"
            href={authenticated ? '/account' : '/login'}
          >
            {authenticated ? 'Tài khoản' : 'Đăng nhập'}{' '}
            <NavIcon name="arrow" size={14} />
          </Link>
        </div>
      </header>

      <main id="dx-home-main" className="dx-main" tabIndex={-1}>
        {open && (
          <section
            id="appearance"
            ref={panelRef}
            className="dx-appearance panel"
            aria-label="Tùy chỉnh diện mạo"
          >
            <div>
              <p className="dx-kicker">KHÔNG GIAN RIÊNG</p>
              <h2>Diện mạo của bạn</h2>
              <p>
                Khách vãng lai cũng có thể tùy chỉnh và lưu lựa chọn trên thiết bị
                này.
              </p>
              <p className="dx-appearance-preview">
                Đông Xuyên • <span lang="zh-Hans">东川</span> — Hoa lê nở bên dòng sông.
              </p>
            </div>
            <div className="settings">
              <label>
                Tông màu
                <select
                  value={pref.palette}
                  onChange={(e) => setPref({ ...pref, palette: e.target.value })}
                >
                  {config.palettes.map((p, i) => (
                    <option key={p} value={p}>
                      {names[i]}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Kiểu chữ
                <select
                  value={pref.font}
                  onChange={(e) => setPref({ ...pref, font: e.target.value })}
                >
                  {Object.entries(config.fonts).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Chế độ
                <select
                  value={pref.mode}
                  onChange={(e) => setPref({ ...pref, mode: e.target.value })}
                >
                  <option value="system">Theo thiết bị</option>
                  <option value="light">Sáng</option>
                  <option value="dark">Tối</option>
                </select>
              </label>
            </div>
            <div className="dx-appearance-actions">
              <button
                type="button"
                className="dx-reset"
                onClick={() => setPref(appearanceDefaults)}
              >
                Khôi phục mặc định
              </button>
              <button
                type="button"
                className="dx-appearance-close"
                aria-label="Đóng bảng tùy chỉnh diện mạo"
                onClick={() => {
                  setOpen(false);
                  triggerRef.current?.focus();
                }}
              >
                Đóng
              </button>
            </div>
          </section>
        )}

        <section
          className="dx-hero"
          style={
            content.backgroundImage
              ? {
                  backgroundImage: `linear-gradient(110deg,var(--surface),color-mix(in srgb,var(--surface) 82%,transparent)),url("${content.backgroundImage}")`,
                  backgroundSize: 'cover',
                  backgroundPosition: 'center',
                }
              : undefined
          }
        >
          <div className="dx-hero-copy">
            <p className="dx-kicker">
              {content.eyebrow} <span>·</span> {content.name}
            </p>
            <p className="dx-han" lang="zh-Hans">
              {content.han}
            </p>
            <h1>{content.name}</h1>
            <p className="dx-slogan">{content.slogan}</p>
            <div className="dx-hero-actions">
              <Link className="dx-primary-cta" href="/community">
                {content.discover} <NavIcon name="arrow" size={14} />
              </Link>
              <Link className="dx-secondary-cta" href="/games">
                Khám phá trò chơi
              </Link>
            </div>
            <div className="dx-hero-note">
              <span className="dx-note-flower" aria-hidden="true">
                <NavIcon name="blossom" size={16} />
              </span>
              <span>
                <span lang="zh-Hans">一花一世界</span> · Một đóa hoa, một thế giới
              </span>
            </div>
          </div>
          <div className="dx-hero-art" aria-label="Hình ảnh nhận diện Đông Xuyên">
            {content.heroImage ? (
              <img
                className="dx-hero-image"
                src={content.heroImage}
                alt=""
                width={440}
                height={390}
                decoding="async"
                fetchPriority="high"
              />
            ) : (
              <img
                className="dx-hero-image dx-logo-art"
                src={content.logo}
                alt=""
                width={440}
                height={390}
                decoding="async"
                fetchPriority="high"
              />
            )}
            <span className="dx-art-seal" lang="zh-Hans" aria-hidden="true">
              梨花
              <br />
              东川
            </span>
            <span className="dx-art-caption" lang="zh-Hans" aria-hidden="true">
              梨花 · 春日序
            </span>
          </div>
        </section>

        <div className="dx-river-rule" aria-hidden="true" />

        <section className="dx-intro">
          <p className="dx-kicker">NƠI GẶP GỠ</p>
          <h2>{content.quote}</h2>
          <p>
            Nơi những cuộc trò chuyện, sở thích và khoảnh khắc gặp nhau trong một
            không gian chung.
          </p>
        </section>

        <div className="dx-river-rule" aria-hidden="true" />

        <section id="discover" className="dx-discover">
          <div className="dx-section-heading">
            <div>
              <p className="dx-kicker">KHÁM PHÁ ĐÔNG XUYÊN</p>
              <h2>{content.sectionHeading}</h2>
            </div>
            <span aria-hidden="true">
              <span lang="zh-Hans">梨花</span> ·{' '}
              {sections.length > 0
                ? `01 — ${String(sections.length).padStart(2, '0')}`
                : 'ĐÔNG XUYÊN'}
            </span>
          </div>

          {sections.length === 0 ? (
            <div className="dx-empty-discover">
              <p>
                Chưa có chuyên mục nổi bật được xuất bản. Bạn có thể ghé thăm trực
                tiếp các không gian chính:
              </p>
              <div className="dx-empty-links">
                <Link href="/community">
                  <NavIcon name="community" size={18} /> Cộng đồng
                </Link>
                <Link href="/games">
                  <NavIcon name="games" size={18} /> Trò chơi
                </Link>
                <Link href="/map" prefetch={false}>
                  <NavIcon name="map" size={18} /> Sơn Hà Đồ
                </Link>
                <Link href="/store">
                  <NavIcon name="store" size={18} /> Cửa hàng
                </Link>
              </div>
            </div>
          ) : (
            <div className="dx-feature-grid" data-count={sections.length}>
              {sections.map((item, i) => (
                <Link
                  className={`dx-feature-card dx-feature-${i + 1}`}
                  href={discoverLinks[i] ?? '/community'}
                  key={`${item.title}-${i}`}
                >
                  <span className="dx-feature-index">
                    {String(i + 1).padStart(2, '0')}
                  </span>
                  <span className="dx-feature-symbol" aria-hidden="true">
                    <NavIcon name={discoverIcons[i] ?? 'blossom'} size={26} />
                  </span>
                  <span className="dx-feature-text">
                    <strong>{item.title}</strong>
                    <small>{item.description}</small>
                    <em>
                      Khám phá <NavIcon name="arrow" size={14} />
                    </em>
                  </span>
                </Link>
              ))}
            </div>
          )}
        </section>

        <div className="dx-river-rule" aria-hidden="true" />

        <section className="dx-closing">
          <span lang="zh-Hans" aria-hidden="true">
            东川
          </span>
          <div>
            <p className="dx-kicker">CHÀO MỪNG ĐẾN ĐÔNG XUYÊN</p>
            <h2>Một không gian, nhiều câu chuyện.</h2>
            <p>Ghé thăm cộng đồng và bắt đầu hành trình của bạn.</p>
          </div>
          <Link href="/community" className="dx-primary-cta">
            Vào cộng đồng <NavIcon name="arrow" size={14} />
          </Link>
        </section>
      </main>

      <footer className="dx-footer">
        <Link className="dx-footer-brand" href="/">
          {content.name} <span lang="zh-Hans">• {content.han}</span>
        </Link>
        <span>{content.footer}</span>
        <span aria-hidden="true">
          <span lang="zh-Hans">梨花</span> · ĐÔNG XUYÊN
        </span>
      </footer>
    </div>
  );
}
