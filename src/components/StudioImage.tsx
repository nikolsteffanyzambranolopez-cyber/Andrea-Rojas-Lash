import { useEffect, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { sanitizeExternalUrl } from '../utils/formatters';

interface StudioImageProps {
  src?: string;
  alt: string;
  className?: string;
  fallbackTitle?: string;
}

export function StudioImage({
  src,
  alt,
  className = 'w-full h-full object-cover',
  fallbackTitle,
}: StudioImageProps) {
  const [failed, setFailed] = useState(false);
  const safeUrl = sanitizeExternalUrl(src);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!safeUrl || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#F3EFEA] via-[#FAF8F6] to-[#EFE6E7] text-[#6E6560] p-4 text-center ${className}`}
        role="img"
        aria-label={alt}
      >
        <Sparkles className="w-5 h-5 text-[#9D5C63] mb-1.5" strokeWidth={1.5} />
        {fallbackTitle && (
          <span className="font-editorial text-base font-medium text-[#1F1B1A] line-clamp-2">
            {fallbackTitle}
          </span>
        )}
      </div>
    );
  }

  return (
    <img
      src={safeUrl}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
