// Statistics for appeals and reviews. Run with: npx vitest run --config vitest.balance.config.ts scripts/drs.bench.ts
import { describe, it } from 'vitest';
import { GOOD_PLAYER, playBall } from '../src/sim/autoplay';
import { Match } from '../src/sim/match';
import { Rng } from '../src/sim/rng';
import { defaultXi, makeTeam } from '../src/sim/squads';
import { reviewResult } from '../src/sim/drs';
import type { VenueId } from '../src/sim/venue';

describe('drs stats', () => {
  it('prints appeal and review rates', () => {
    for (const venue of ['bengaluru', 'chennai'] as VenueId[]) {
      const c: Record<string, number> = {};
      const inc = (k: string) => (c[k] = (c[k] ?? 0) + 1);
      let balls = 0;
      for (let seed = 1; seed <= 60; seed++) {
        const rng = new Rng(seed * 101);
        for (const first of ['RCB', 'CSK'] as const) {
          const m = new Match({ overs: 20, difficulty: 'normal', battingFirst: first, venue, dew: true, teams: { RCB: makeTeam('RCB', defaultXi('RCB')), CSK: makeTeam('CSK', defaultXi('CSK')) } });
          while (!m.current.complete) {
            const who = m.current.battingTeam === 'RCB' ? 'user' : 'ai';
            const o = playBall(m, 'RCB', GOOD_PLAYER, rng);
            balls++;
            if (o.review) {
              const r = reviewResult(o.review);
              inc(`${who}:${o.review.kind}:appeal`);
              if (o.review.onFieldOut) inc(`${who}:${o.review.kind}:givenOut`);
              if (r.out !== o.review.onFieldOut) inc(`${who}:${o.review.kind}:wrongIfReviewed`);
              if (r.umpiresCall) inc(`${who}:${o.review.kind}:umpiresCall`);
            }
            if (o.wicket) inc(`${who}:w:${o.wicket.kind}`);
          }
        }
      }
      console.log(`\n${venue}: ${balls} balls`);
      console.log(Object.entries(c).sort().map(([k, v]) => `${k} ${v}`).join('\n'));
    }
  });
});
