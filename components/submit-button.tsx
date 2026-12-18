'use client';

import type { ReactNode } from 'react';
import { useFormStatus } from 'react-dom';

type SubmitButtonProps = {
 children: ReactNode;
 pendingText?: string;
 className?: string;
 disabled?: boolean;
 title?: string;
 'aria-label'?: string;
};

/**
 * Submit button that disables itself and communicates pending status during Server Action submission.
 */
export function SubmitButton({
 children,
 pendingText,
 className,
 disabled = false,
 title,
 'aria-label': ariaLabel,
}: SubmitButtonProps) {
 const { pending } = useFormStatus();
 const isDisabled = disabled || pending;

 return (
  <button
   type="submit"
   className={className}
   disabled={isDisabled}
   aria-busy={pending || undefined}
   title={title}
   aria-label={ariaLabel}
  >
   {pending ? (pendingText ?? children) : children}
  </button>
 );
}
