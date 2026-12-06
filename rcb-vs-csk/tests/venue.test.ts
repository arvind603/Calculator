import { describe, expect, it } from 'vitest';
import { Delivery, type DeliverySpec } from '../src/sim/delivery';
import { ALL_FIELD_KEYS, checkField, getField, maxOutsideRing, type FieldPlan } from '../src/sim/field';
import { simulatePath } from '../src/sim/fielding';
import type { BowlKind, Hand, Phase } from '../src/sim/types';
import { VENUES, conditionsFor } from '../src/sim/venue';
import { GOOD_PLAYER, playMatch } from '../src/sim/autoplay';
import { defaultXi, makeTeam } from '../src/sim/squads';

const spin = (o: Partial<DeliverySpec> = {}): DeliverySpec => ({
  kind: 'spin',
  arm: 'R',
  variation: 'stock',
  speedKmh: 90,
  pitchX: 0,
  length: 4.8,
  swing: 0,
  cut: 1.8,
  noBall: false,
  ...o,
});

describe('venues and conditions', () => {
  it('adds dew in the second innings only', () => {
    expect(conditionsFor('chennai', true, 0).dew).toBe(false);
    expect(conditionsFor('chennai', true, 1).dew).toBe(true);
    expect(conditionsFor('chennai', false, 1).dew).toBe(false);
    const dry = conditionsFor('chennai', true, 0);
    const wet = conditionsFor('chennai', true, 1);
    expect(wet.turn).toBeLessThan(dry.turn);
    expect(wet.accuracy).toBeGreaterThan(dry.accuracy);
    expect(wet.roll).toBeLessThan(dry.roll);
  });

  it('turns the ball more in Chennai than in Bengaluru, and less with dew', () => {
    const turn = (c: ReturnType<typeof conditionsFor>) => new Delivery(spin(), 0.8, c).atStumps().x;
    const blr = turn(conditionsFor('bengaluru', false, 0));
    const chn = turn(conditionsFor('chennai', false, 0));
    const chnWet = turn(conditionsFor('chennai', true, 1));
    expect(chn).toBeGreaterThan(blr + 0.1);
    expect(chnWet).toBeLessThan(chn);
  });

  it('makes the Chennai pitch slower and lower after the bounce', () => {
    const pace: DeliverySpec = { ...spin(), kind: 'pace', speedKmh: 138, cut: 0, length: 6 };
    const b = new Delivery(pace, 0.6, conditionsFor('bengaluru', false, 0));
    const c = new Delivery(pace, 0.6, conditionsFor('chennai', false, 0));
    expect(c.v1).toBeLessThan(b.v1);
    expect(c.atBat().y).toBeLessThan(b.atBat().y);
  });

  it('gives a six in Bengaluru for a hit that is caught inside the rope in Chennai', () => {
    const start = { x: 0, y: 0.6, z: -8.34 };
    const env = (id: 'bengaluru' | 'chennai') => {
      const c = conditionsFor(id, false, 0);
      return { boundary: c.boundary, drag: c.drag, roll: c.roll };
    };
    const hit = (id: 'bengaluru' | 'chennai') => simulatePath(start, 34, 0.2, 0.55, 14, env(id)).boundary;
    expect(hit('bengaluru')).toBe(6);
    expect(hit('chennai')).not.toBe(6);
  });

  it('keeps every field inside the rope and inside the fielding limits at each venue', () => {
    for (const v of Object.values(VENUES)) {
      for (const key of ALL_FIELD_KEYS) {
        const [plan, phase, kind] = key.split('-') as [FieldPlan, Phase, BowlKind];
        for (const hand of ['R', 'L'] as Hand[]) {
          const f = getField(phase, kind, hand, plan, v.boundary);
          const c = checkField(f, hand, v.boundary);
          expect(c.insideBoundary, `${v.id} ${key}`).toBe(true);
          expect(c.outsideRing, `${v.id} ${key}`).toBeLessThanOrEqual(maxOutsideRing(phase));
          for (const s of f) if (Math.hypot(s.x, s.z) > 40) expect(Math.hypot(s.x, s.z)).toBeGreaterThan(v.boundary - 9);
        }
      }
    }
  });

  it('plays full matches at both venues with consistent scorecards', () => {
    for (const venue of ['bengaluru', 'chennai'] as const) {
      for (let seed = 1; seed <= 4; seed++) {
        const m = playMatch(
          { overs: 5, difficulty: 'normal', battingFirst: seed % 2 ? 'RCB' : 'CSK', venue, dew: true, teams: { RCB: makeTeam('RCB', defaultXi('RCB')), CSK: makeTeam('CSK', defaultXi('CSK')) } },
          'RCB',
          GOOD_PLAYER,
          seed,
        );
        expect(m.complete).toBe(true);
        for (const inn of m.innings) {
          const bat = inn.bat.reduce((s, b) => s + b.runs, 0);
          const ex = inn.extras.wides + inn.extras.noBalls + inn.extras.byes + inn.extras.legByes;
          expect(bat + ex).toBe(inn.score);
          expect(inn.reviews.RCB).toBeGreaterThanOrEqual(0);
          expect(inn.reviews.CSK).toBeGreaterThanOrEqual(0);
        }
      }
    }
  });
});
