export function JourneyIllustration() {
  return (
    <div style={{ width: '100%', overflow: 'hidden' }}>
      <svg
        viewBox="0 0 1120 310"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        aria-label="Illustration of your cycling journey from Day 1 setup through daily coaching, weekly build, and taper to reaching your goal on time."
        style={{ width: '100%', height: 'auto', display: 'block' }}
      >
        <defs>
          <linearGradient id="pc-road-glow" x1="60" y1="240" x2="1060" y2="62" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#38bdf8" />
            <stop offset="48%" stopColor="#00f19f" />
            <stop offset="100%" stopColor="#f5c451" />
          </linearGradient>
          <linearGradient id="pc-area-fill" x1="560" y1="60" x2="560" y2="275" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#00f19f" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#00f19f" stopOpacity="0" />
          </linearGradient>
          <filter id="pc-soft-glow" x="-15%" y="-15%" width="130%" height="130%">
            <feGaussianBlur stdDeviation="5" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Subtle telemetry grid */}
        {[80, 140, 200, 260].map((y) => (
          <line key={y} x1="40" y1={y} x2="1080" y2={y} stroke="rgba(255,255,255,0.06)" strokeDasharray="4 6" />
        ))}
        {[90, 340, 590, 840, 1040].map((x) => (
          <line key={x} x1={x} y1="36" x2={x} y2="266" stroke="rgba(255,255,255,0.04)" />
        ))}

        {/* Phase bands */}
        <text x="90" y="290" fill="#94a3b8" fontSize="11" fontFamily="monospace" letterSpacing="1.5">DAY 1 · SETUP</text>
        <text x="340" y="290" fill="#94a3b8" fontSize="11" fontFamily="monospace" letterSpacing="1.5">WEEKS 1–4 · BASE</text>
        <text x="590" y="290" fill="#94a3b8" fontSize="11" fontFamily="monospace" letterSpacing="1.5">WEEKS 5–9 · BUILD</text>
        <text x="840" y="290" fill="#94a3b8" fontSize="11" fontFamily="monospace" letterSpacing="1.5">WEEK 10 · TAPER</text>
        <text x="1040" y="290" fill="#f5c451" fontSize="11" fontFamily="monospace" fontWeight="700" letterSpacing="1.5" textAnchor="end">GOAL DAY</text>

        {/* Elevation / fitness area under road */}
        <path
          d="M 70 236 C 170 232, 230 198, 340 186 C 450 174, 495 142, 590 124 C 690 106, 750 86, 840 94 C 915 101, 965 74, 1040 62 L 1040 264 L 70 264 Z"
          fill="url(#pc-area-fill)"
        />

        {/* Road trajectory */}
        <path
          d="M 70 236 C 170 232, 230 198, 340 186 C 450 174, 495 142, 590 124 C 690 106, 750 86, 840 94 C 915 101, 965 74, 1040 62"
          stroke="url(#pc-road-glow)"
          strokeWidth="4.5"
          strokeLinecap="round"
          filter="url(#pc-soft-glow)"
        />

        {/* Milestone 1: Day 1 */}
        <g>
          <circle cx="90" cy="234" r="9" fill="#070a0f" stroke="#38bdf8" strokeWidth="3.5" />
          <rect x="44" y="162" width="168" height="54" rx="10" fill="#0d141f" stroke="rgba(56,189,248,0.4)" />
          <text x="58" y="183" fill="#38bdf8" fontSize="10.5" fontFamily="monospace" fontWeight="700">DAY 1 · 3 MIN</text>
          <text x="58" y="202" fill="#f8fafc" fontSize="12.5" fontWeight="600">Pick goal &amp; weekly hours</text>
        </g>

        {/* Milestone 2: Daily Brief */}
        <g>
          <circle cx="340" cy="186" r="9" fill="#070a0f" stroke="#00f19f" strokeWidth="3.5" />
          <rect x="262" y="106" width="194" height="58" rx="10" fill="#0d141f" stroke="rgba(0,241,159,0.4)" />
          <text x="276" y="127" fill="#00f19f" fontSize="10.5" fontFamily="monospace" fontWeight="700">EVERY MORNING · 7 AM</text>
          <text x="276" y="146" fill="#f8fafc" fontSize="12.5" fontWeight="600">3-line brief + day fueling</text>
        </g>

        {/* Milestone 3: Adaptive Build + Local Rides */}
        <g>
          <circle cx="590" cy="124" r="9" fill="#070a0f" stroke="#00f19f" strokeWidth="3.5" />
          <rect x="502" y="42" width="210" height="58" rx="10" fill="#0d141f" stroke="rgba(0,241,159,0.4)" />
          <text x="516" y="63" fill="#00f19f" fontSize="10.5" fontFamily="monospace" fontWeight="700">ADAPTIVE BUILD</text>
          <text x="516" y="82" fill="#f8fafc" fontSize="12.5" fontWeight="600">Intervals, group rides &amp; charts</text>
        </g>

        {/* Milestone 4: Taper & Event Brief */}
        <g>
          <circle cx="840" cy="94" r="9" fill="#070a0f" stroke="#00f19f" strokeWidth="3.5" />
          <rect x="752" y="122" width="192" height="58" rx="10" fill="#0d141f" stroke="rgba(255,255,255,0.18)" />
          <text x="766" y="143" fill="#cbd5e1" fontSize="10.5" fontFamily="monospace" fontWeight="700">FRESH LEGS · TAPER</text>
          <text x="766" y="162" fill="#f8fafc" fontSize="12.5" fontWeight="600">Day-before weather &amp; pacing</text>
        </g>

        {/* Milestone 5: Goal Day */}
        <g>
          <circle cx="1040" cy="62" r="11" fill="#f5c451" stroke="#070a0f" strokeWidth="3" filter="url(#pc-soft-glow)" />
          <rect x="886" y="14" width="188" height="36" rx="18" fill="rgba(245,196,81,0.16)" stroke="rgba(245,196,81,0.65)" />
          <text x="980" y="36" fill="#f5c451" fontSize="12" fontFamily="monospace" fontWeight="700" textAnchor="middle">GOAL HIT · ON TIME</text>
        </g>
      </svg>
    </div>
  );
}
