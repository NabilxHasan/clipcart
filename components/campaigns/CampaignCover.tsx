'use client';

import { useState } from 'react';

const FALLBACK_COVER_URL = '/campaign-cover.webp';

export function CampaignCover({ imageUrl, className, priority = false }: {
  imageUrl?: string;
  className?: string;
  priority?: boolean;
}) {
  const [failedImageUrl, setFailedImageUrl] = useState<string>();
  const useCustomImage = Boolean(imageUrl && imageUrl !== failedImageUrl);
  const src = useCustomImage ? imageUrl : FALLBACK_COVER_URL;

  return (
    <div className={`relative overflow-hidden bg-zinc-900 ${className ?? ''}`}>
      {/* eslint-disable-next-line @next/next/no-img-element -- Load admin-configured HTTPS images directly in the browser. */}
      <img
        key={src}
        src={src}
        alt=""
        loading={priority ? 'eager' : 'lazy'}
        fetchPriority={priority ? 'high' : undefined}
        referrerPolicy="no-referrer"
        className={`absolute inset-0 h-full w-full ${useCustomImage ? 'object-contain' : 'object-cover'}`}
        ref={(image) => {
          // The image can finish loading before React attaches the error handler.
          if (useCustomImage && image?.complete && image.naturalWidth === 0) setFailedImageUrl(imageUrl);
        }}
        onError={useCustomImage ? () => setFailedImageUrl(imageUrl) : undefined}
      />
    </div>
  );
}
