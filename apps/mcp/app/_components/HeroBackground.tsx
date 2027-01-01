'use client';

import Image from 'next/image';
import { useEffect, useState } from 'react';

export function HeroBackground() {
  const [allowVideo, setAllowVideo] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setAllowVideo(!mq.matches);
    const onChange = (e: MediaQueryListEvent) => setAllowVideo(!e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return (
    <div className="hero-bg" aria-hidden="true">
      <Image
        src="/images/hero-custom.webp"
        alt=""
        fill
        priority
        sizes="100vw"
        style={{ objectFit: 'cover', objectPosition: 'center 35%' }}
      />
      {allowVideo && (
        <video
          autoPlay
          muted
          loop
          playsInline
          preload="metadata"
          poster="/images/hero-custom.webp"
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            objectPosition: 'center 35%',
          }}
        >
          <source src="/video/hero-loop.mp4" type="video/mp4" />
        </video>
      )}
    </div>
  );
}
