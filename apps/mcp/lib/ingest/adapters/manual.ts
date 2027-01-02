import { genericAdapter } from './generic';
import type { ObservationAdapter } from './types';

export const manualAdapter: ObservationAdapter = {
  source: 'manual',
  normalize(payload, ctx) {
    return genericAdapter.normalize(
      {
        ...payload,
        source: 'manual',
        confidence: payload.confidence ?? 0.5,
      },
      { ...ctx, actor: ctx.actor ?? 'rider' }
    );
  },
};
