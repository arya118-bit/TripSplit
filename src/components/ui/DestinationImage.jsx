'use client';

import { useState } from 'react';
import { Compass } from 'lucide-react';

export default function DestinationImage({
  src,
  alt,
  className = '',
  imgClassName = '',
  children,
}) {
  const [failed, setFailed] = useState(false);

  return (
    <div
      className={`relative overflow-hidden bg-gradient-to-br from-[#173D32] via-[#275647] to-[#3B6B5A] ${className}`}
    >
      {src && !failed ? (
        <img
          src={src}
          alt={alt}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className={
            imgClassName ? `h-full w-full object-cover ${imgClassName}` : 'h-full w-full object-cover'
          }
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center text-[#D5E4D4]/70">
          <Compass className="h-8 w-8" />
        </div>
      )}
      {children}
    </div>
  );
}
