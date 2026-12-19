'use client';

import { useState } from 'react';

type AvatarImageProps = {
 src?: string | null;
 alt: string;
 fallbackText: string;
 className?: string;
 fallbackClassName?: string;
 width?: number;
 height?: number;
 eager?: boolean;
};

/**
 * Avatar image with dimensions, async decoding, lazy loading, and graceful fallback on load errors.
 */
export function AvatarImage({
 src,
 alt,
 fallbackText,
 className = 'member-avatar',
 fallbackClassName,
 width = 42,
 height = 42,
 eager = false,
}: AvatarImageProps) {
 const [failedSrc, setFailedSrc] = useState<string | null>(null);
 const usable = Boolean(src && failedSrc !== src);

 if (!usable) {
  return (
   <span className={fallbackClassName ?? className} aria-hidden="true">
    {fallbackText}
   </span>
  );
 }

 return (
  <img
   src={src ?? undefined}
   alt={alt}
   className={className}
   width={width}
   height={height}
   decoding="async"
   loading={eager ? undefined : 'lazy'}
   onError={() => setFailedSrc(src ?? null)}
  />
 );
}
