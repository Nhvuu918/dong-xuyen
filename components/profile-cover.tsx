'use client';

import { useState } from 'react';

export default function ProfileCover({ coverUrl }: { coverUrl: string | null }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const usable = Boolean(coverUrl && failedSrc !== coverUrl);

  return (
    <div
      className="member-cover"
      style={usable ? { backgroundImage: `url(${JSON.stringify(coverUrl)})` } : undefined}
    >
      {usable && coverUrl ? (
        <img
          src={coverUrl}
          alt=""
          width={1}
          height={1}
          decoding="async"
          style={{ position: 'absolute', width: 1, height: 1, opacity: 0, pointerEvents: 'none' }}
          onError={() => setFailedSrc(coverUrl)}
        />
      ) : null}
      <span>梨花 · 东川</span>
    </div>
  );
}
