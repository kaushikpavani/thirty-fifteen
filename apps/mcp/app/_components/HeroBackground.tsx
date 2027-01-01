'use client';

import Image from 'next/image';
import { useEffect, useState } from 'react';

type NetworkInformationLike = {
  saveData?: boolean;
  effectiveType?: string;
};

export function HeroBackground() {
  const [allowVideo, setAllowVideo] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const conn = (navigator as Navigator & { connection?: NetworkInformationLike }).connection;
    const lowBandwidth = Boolean(conn?.saveData || conn?.effectiveType === '2g' || conn?.effectiveType === 'slow-2g');

    const update = () => {
      setAllowVideo(!mq.matches && !lowBandwidth);
    };
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  return (
    <div className="hero-bg" aria-hidden="true">
      <Image
        src="/images/hero-custom.webp"
        alt=""
        fill
        priority
        sizes="100vw"
        className="hero-media"
      />
      {allowVideo && (
        <video
          autoPlay
          muted
          loop
          playsInline
          preload="metadata"
          poster="/images/hero-custom.webp"
          className="hero-media hero-video"
        >
          <source src="/video/hero-loop.mp4" type="video/mp4" />
        </video>
      )}
    </div>
  );
}
