'use client';

import { useEffect, useRef, useState } from 'react';
import { useFormStatus } from 'react-dom';

export default function WallButton({
  label,
  value,
  selected,
  pendingText,
  requireBodyOrMedia = false,
  defaultHasContent = true,
}: {
  label: string;
  value?: string;
  selected?: boolean;
  pendingText?: string;
  requireBodyOrMedia?: boolean;
  defaultHasContent?: boolean;
}) {
  const { pending } = useFormStatus();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [contentReady, setContentReady] = useState(
    requireBodyOrMedia ? defaultHasContent : true,
  );

  useEffect(() => {
    if (!requireBodyOrMedia) return;
    const form = buttonRef.current?.form;
    if (!form) return;

    const evaluate = () => {
      const bodyEl = form.elements.namedItem('body') as HTMLTextAreaElement | null;
      const mediaEl = form.elements.namedItem('media_path') as HTMLInputElement | null;
      const uploadBusy = mediaEl?.dataset.busy === 'true';
      const hasBody = Boolean(bodyEl?.value.trim());
      const hasMedia = Boolean(mediaEl?.value.trim());
      setContentReady(!uploadBusy && (hasBody || hasMedia));
    };

    evaluate();
    form.addEventListener('input', evaluate);
    form.addEventListener('dx-wall-media-change', evaluate);
    return () => {
      form.removeEventListener('input', evaluate);
      form.removeEventListener('dx-wall-media-change', evaluate);
    };
  }, [requireBodyOrMedia]);

  const disabled = pending || (requireBodyOrMedia && !contentReady);

  return (
    <button
      ref={buttonRef}
      type="submit"
      disabled={disabled}
      aria-busy={pending || undefined}
      aria-pressed={selected}
      name={value ? 'value' : undefined}
      value={value}
    >
      {pending ? (pendingText ?? label) : label}
    </button>
  );
}
