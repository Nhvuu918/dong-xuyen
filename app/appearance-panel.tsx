'use client';
import { useEffect, useRef, useState } from 'react';
import config from '../lib/appearance.json';
import type { Content } from '../lib/content-schema';
import NavIcon from './frontend-icons';

const key = 'dong-xuyen.appearance.v1';

const themes: ReadonlyArray<
  readonly [viName: string, han: string, lightBg: string, lightPrimary: string, darkBg: string, darkPrimary: string]
> = [
  ['Lê Hoa', '梨花', '#F8F7F2', '#243F3A', '#172520', '#B8D6C3'],
  ['Thanh Mặc', '青墨', '#F3F5F8', '#30465E', '#182334', '#B9CDE5'],
  ['Hồng Yên', '红烟', '#FFF5F5', '#793F50', '#2E1C25', '#F0B9CB'],
  ['Trà Noãn', '茶暖', '#FAF3E7', '#694B2D', '#292017', '#E8C79F'],
  ['Tử Vân', '紫云', '#F7F4FC', '#594575', '#231C35', '#D8C5F2'],
  ['Bạch Mặc', '白墨', '#F5F5F5', '#333333', '#1F1F1F', '#DDDDDD'],
];

export default function AppearancePanel({ defaults }: { defaults: Content['appearance'] }) {
  const initial = {
    palette: defaults.defaultPalette,
    mode: defaults.defaultMode,
    font: defaults.defaultFont,
  };
  const [pref, setPref] = useState(initial);
  const [isDarkPreview, setIsDarkPreview] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  function read() {
    try {
      const p = JSON.parse(localStorage.getItem(key) || 'null');
      if (
        p &&
        typeof p === 'object' &&
        config.palettes.includes(p.palette) &&
        config.modes.includes(p.mode) &&
        Object.hasOwn(config.fonts, p.font)
      ) {
        return p;
      }
    } catch {
      /* Ignore unreadable local storage. */
    }
    return initial;
  }

  useEffect(() => {
    const current = read();
    setPref(current);
    const dark =
      current.mode === 'system'
        ? matchMedia('(prefers-color-scheme: dark)').matches
        : current.mode === 'dark';
    setIsDarkPreview(dark);
  }, [defaults.defaultPalette, defaults.defaultMode, defaults.defaultFont]);

  useEffect(() => {
    if (pref.mode !== 'system') return;
    const media = matchMedia('(prefers-color-scheme: dark)');
    const syncPreview = () => setIsDarkPreview(media.matches);
    syncPreview();
    media.addEventListener('change', syncPreview);
    return () => media.removeEventListener('change', syncPreview);
  }, [pref.mode]);

  function apply(p: typeof initial) {
    setPref(p);
    try {
      localStorage.setItem(key, JSON.stringify(p));
    } catch {
      /* Keep preference active for current session. */
    }
    const resolvedDark =
      p.mode === 'system' ? matchMedia('(prefers-color-scheme: dark)').matches : p.mode === 'dark';
    setIsDarkPreview(resolvedDark);
    const root = document.documentElement;
    root.dataset.palette = p.palette;
    root.dataset.font = p.font;
    root.dataset.theme = resolvedDark ? 'dark' : 'light';
    window.dispatchEvent(new Event('dx-appearance-change'));
  }

  function openDialog() {
    const current = read();
    setPref(current);
    const resolvedDark =
      current.mode === 'system'
        ? matchMedia('(prefers-color-scheme: dark)').matches
        : current.mode === 'dark';
    setIsDarkPreview(resolvedDark);
    dialog.current?.showModal();
  }

  function closeDialog() {
    dialog.current?.close();
    trigger.current?.focus();
  }

  return (
    <>
      <button
        ref={trigger}
        type="button"
        className="dx-theme-button"
        aria-label="Diện mạo"
        aria-haspopup="dialog"
        title="Tùy chỉnh diện mạo"
        onClick={openDialog}
      >
        <span aria-hidden="true">
          <NavIcon name="palette" size={18} />
        </span>
        <span>Diện mạo</span>
      </button>
      <dialog
        ref={dialog}
        className="dx-theme-dialog"
        aria-labelledby="dx-theme-title"
        onClose={() => trigger.current?.focus()}
      >
        <div className="dx-theme-head">
          <div>
            <p className="dx-kicker">东川 · KHÔNG GIAN RIÊNG</p>
            <h2 id="dx-theme-title">Diện mạo của bạn</h2>
          </div>
          <button type="button" aria-label="Đóng bảng diện mạo" onClick={closeDialog}>
            ×
          </button>
        </div>
        <p>Chọn tông màu, kiểu chữ tiếng Việt và chế độ hiển thị cho thiết bị này.</p>
        <div className="dx-theme-grid" role="group" aria-label="Bảng màu">
          {config.palettes.map((id, i) => {
            const swatchBg = isDarkPreview ? themes[i][4] : themes[i][2];
            const swatchFg = isDarkPreview ? themes[i][5] : themes[i][3];
            return (
              <button
                type="button"
                key={id}
                aria-pressed={pref.palette === id}
                onClick={() => apply({ ...pref, palette: id })}
              >
                <span
                  className="dx-theme-swatch"
                  style={{ background: swatchBg, color: swatchFg }}
                  aria-hidden="true"
                >
                  <span lang="zh-Hans">{themes[i][1]}</span>
                </span>
                <span>{themes[i][0]}</span>
              </button>
            );
          })}
        </div>
        <div className="dx-theme-fields">
          <label>
            Kiểu chữ
            <select
              value={pref.font}
              onChange={(e) => apply({ ...pref, font: e.target.value })}
            >
              {Object.entries(config.fonts).map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Chế độ
            <select
              value={pref.mode}
              onChange={(e) => apply({ ...pref, mode: e.target.value })}
            >
              <option value="system">Theo thiết bị</option>
              <option value="light">Sáng</option>
              <option value="dark">Tối</option>
            </select>
          </label>
        </div>
        <p className="dx-font-preview" aria-live="polite">
          Đông Xuyên • <span lang="zh-Hans">东川</span> — Hoa lê nở bên dòng sông.
        </p>
        <div className="dx-theme-actions">
          <button type="button" onClick={() => apply(initial)}>
            Khôi phục mặc định
          </button>
        </div>
      </dialog>
    </>
  );
}
