'use client';

import { useEffect, useRef, useState } from 'react';

const NAV_ITEMS = [
  { id: 'journey', label: 'The Journey' },
  { id: 'built-for-riders', label: 'Why Pedal Crew' },
  { id: 'snapshots', label: 'Inside Chat' },
  { id: 'your-accounts', label: 'Ride Accounts' },
  { id: 'connect', label: 'Connect' },
] as const;

type SectionId = (typeof NAV_ITEMS)[number]['id'];

export function MobileSectionNav() {
  const [activeId, setActiveId] = useState<SectionId | null>(null);
  const linkRefs = useRef<Partial<Record<SectionId, HTMLAnchorElement | null>>>({});

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const sections = NAV_ITEMS.map((item) => document.getElementById(item.id)).filter(
      (el): el is HTMLElement => Boolean(el)
    );
    if (sections.length === 0) return;

    const visibleRatios = new Map<SectionId, number>();

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const id = entry.target.id as SectionId;
          if (entry.isIntersecting) {
            visibleRatios.set(id, entry.intersectionRatio);
          } else {
            visibleRatios.delete(id);
          }
        }

        if (window.scrollY < 140) {
          setActiveId(null);
          return;
        }

        if (visibleRatios.size > 0) {
          let bestId: SectionId | null = null;
          let bestRatio = -1;
          for (const item of NAV_ITEMS) {
            const ratio = visibleRatios.get(item.id);
            if (ratio !== undefined && ratio > bestRatio) {
              bestRatio = ratio;
              bestId = item.id;
            }
          }
          if (bestId) setActiveId(bestId);
        }
      },
      {
        rootMargin: '-110px 0px -50% 0px',
        threshold: [0, 0.15, 0.35, 0.6],
      }
    );

    for (const sec of sections) observer.observe(sec);

    const onScroll = () => {
      if (window.scrollY < 140) {
        setActiveId(null);
      }
    };
    window.addEventListener('scroll', onScroll, { passive: true });

    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', onScroll);
    };
  }, []);

  useEffect(() => {
    if (!activeId) return;
    const el = linkRefs.current[activeId];
    if (!el) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({
      behavior: reduced ? 'auto' : 'smooth',
      inline: 'center',
      block: 'nearest',
    });
  }, [activeId]);

  return (
    <div className="mobile-subnav-wrap">
      <nav className="mobile-subnav" aria-label="Page sections">
        {NAV_ITEMS.map((item) => {
          const isActive = activeId === item.id;
          return (
            <a
              key={item.id}
              ref={(node) => {
                linkRefs.current[item.id] = node;
              }}
              href={`#${item.id}`}
              aria-current={isActive ? 'true' : undefined}
              className={`mobile-subnav-link ${isActive ? 'mobile-subnav-link-active' : ''}`}
              onClick={() => setActiveId(item.id)}
            >
              {item.label}
            </a>
          );
        })}
      </nav>
    </div>
  );
}
