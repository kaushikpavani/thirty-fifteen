export interface DigestItem {
  category: 'training' | 'nutrition' | 'gear' | 'watch';
  title: string;
  summary: string;
}

/** Curated weekly cycling digest fallback (always accurate, zero hallucinated links). */
export function getWeeklyCyclingDigest(): DigestItem[] {
  return [
    {
      category: 'training',
      title: 'Keep easy days genuinely easy',
      summary: 'Two focused hard sessions a week paired with conversational Zone 2 rides beat five medium-hard days for aerobic growth.',
    },
    {
      category: 'nutrition',
      title: 'Fuel the ride, not just after',
      summary: 'Aiming for 50–70 g of carbs per hour on rides over 90 minutes keeps late-ride power and mood steady and speeds recovery.',
    },
    {
      category: 'training',
      title: 'Short micro-intervals (30/15s) for VO2max',
      summary: 'Rønnestad 30s hard / 15s easy blocks accumulate more time near VO2max with less leg burn than long steady efforts.',
    },
  ];
}
