'use client';

import { useRef } from 'react';

export default function NotificationSettingsToggle({ disabled = false }: { disabled?: boolean }) {
  const anchorRef = useRef<HTMLDivElement>(null);

  function setAll(checked: boolean) {
    const form = anchorRef.current?.closest('form');
    if (!form) return;
    const boxes = form.querySelectorAll<HTMLInputElement>('input[type="checkbox"]');
    boxes.forEach((box) => {
      box.checked = checked;
    });
  }

  return (
    <div
      ref={anchorRef}
      style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}
    >
      <button
        type="button"
        className="button-subtle"
        disabled={disabled}
        onClick={() => setAll(true)}
      >
        Chọn tất cả
      </button>
      <button
        type="button"
        className="button-subtle"
        disabled={disabled}
        onClick={() => setAll(false)}
      >
        Bỏ chọn tất cả
      </button>
    </div>
  );
}
