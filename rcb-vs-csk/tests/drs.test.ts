import { describe, expect, it } from 'vitest';
import { aimAtStumps } from '../src/sim/ai';
import type { BallOutcome } from '../src/sim/ballsim';
import { Delivery, type DeliverySpec } from '../src/sim/delivery';
import {
  impactVerdict,
  lbwCheck,
  legsFor,
  padImpact,
  pitchVerdict,
  reviewResult,
  umpireLbw,
  wicketsVerdict,
  type LbwCheck,
  type ReviewInfo,
} from '../src/sim/drs';
import { BALL_R, STRIKER_STUMPS_Z, STUMP_HALF_W, STUMP_H } from '../src/sim/field';
import { finalEvent, reviewOffer, settleBall } from '../src/sim/flow';
import { Match } from '../src/sim/match';
import { Rng } from '../src/sim/rng';
import { defaultXi, makeTeam } from '../src/sim/squads';

const spec = (o: Partial<DeliverySpec> = {}): DeliverySpec => ({
  kind: 'pace',
  arm: 'R',
  variation: 'stock',
  speedKmh: 136,
  pitchX: 0,
  length: 5,
  swing: 0,
  cut: 0,
  noBall: false,
  ...o,
});

function check(o: Partial<LbwCheck>): LbwCheck {
  const base: LbwCheck = {
    pitch: { x: 0, y: 0, z: -6 },
    impact: { x: 0, y: 0.4, z: -8.2 },
    tImpact: 0.5,
    stumps: { x: 0, y: 0.4, z: STRIKER_STUMPS_Z },
    shotOffered: true,
    hand: 'R',
    pitchVerdict: 'inLine',
    impactVerdict: 'inLine',
    wicketsVerdict: 'hitting',
  };
  return { ...base, ...o };
}

const lbw = (c: LbwCheck, onFieldOut: boolean): ReviewInfo => ({
  kind: 'lbw',
  onFieldOut,
  lbw: c,
  edge: false,
  wicket: { kind: 'lbw', batterId: 'x' },
});

describe('LBW criteria', () => {
  it('classifies the pitching point', () => {
    expect(pitchVerdict(null)).toBe('fullToss');
    expect(pitchVerdict(0)).toBe('inLine');
    expect(pitchVerdict(STUMP_HALF_W + BALL_R - 0.001)).toBe('inLine');
    expect(pitchVerdict(STUMP_HALF_W + BALL_R + 0.001)).toBe('outsideLeg');
    expect(pitchVerdict(-0.3)).toBe('outsideOff');
  });

  it("uses umpire's call when less than half of the ball is in line", () => {
    expect(impactVerdict(0.1)).toBe('inLine');
    expect(impactVerdict(STUMP_HALF_W + 0.01)).toBe('umpiresCall');
    expect(impactVerdict(-(STUMP_HALF_W + 0.01))).toBe('umpiresCall');
    expect(impactVerdict(0.3)).toBe('outsideLeg');
    expect(impactVerdict(-0.3)).toBe('outsideOff');
    expect(wicketsVerdict(0, 0.5)).toBe('hitting');
    expect(wicketsVerdict(STUMP_HALF_W + 0.02, 0.5)).toBe('umpiresCall');
    expect(wicketsVerdict(0, STUMP_H + 0.02)).toBe('umpiresCall');
    expect(wicketsVerdict(0, STUMP_H + 0.1)).toBe('missing');
    expect(wicketsVerdict(0.4, 0.3)).toBe('missing');
  });
});

describe('review result', () => {
  it('overturns an out decision when the ball pitched outside leg', () => {
    const r = reviewResult(lbw(check({ pitchVerdict: 'outsideLeg' }), true));
    expect(r).toMatchObject({ out: false, overturned: true, retained: true, reason: 'Pitched outside leg' });
  });

  it("keeps the on-field decision on umpire's call and the team keeps its review", () => {
    const c = check({ wicketsVerdict: 'umpiresCall' });
    expect(reviewResult(lbw(c, true))).toMatchObject({ out: true, overturned: false, umpiresCall: true, retained: true });
    expect(reviewResult(lbw(c, false))).toMatchObject({ out: false, overturned: false, umpiresCall: true, retained: true });
  });

  it('overturns a not-out decision on three reds and loses the review when the decision stands', () => {
    expect(reviewResult(lbw(check({}), false))).toMatchObject({ out: true, overturned: true, retained: true });
    expect(reviewResult(lbw(check({}), true))).toMatchObject({ out: true, overturned: false, retained: false });
    expect(reviewResult(lbw(check({ wicketsVerdict: 'missing' }), false))).toMatchObject({ out: false, overturned: false, retained: false });
  });

  it('allows an impact outside off only when the batter offered no shot', () => {
    const c = { impactVerdict: 'outsideOff' as const, impact: { x: -0.3, y: 0.4, z: -8.2 } };
    expect(reviewResult(lbw(check({ ...c, shotOffered: true }), true)).out).toBe(false);
    expect(reviewResult(lbw(check({ ...c, shotOffered: false }), true)).out).toBe(true);
    // Left-hander: the off side is +x.
    const l = { hand: 'L' as const, impactVerdict: 'outsideOff' as const, impact: { x: 0.3, y: 0.4, z: -8.2 } };
    expect(reviewResult(lbw(check({ ...l, shotOffered: false }), true)).out).toBe(true);
  });

  it('decides a caught-behind review from the edge', () => {
    const info = (edge: boolean, onFieldOut: boolean): ReviewInfo => ({
      kind: 'caughtBehind',
      onFieldOut,
      lbw: null,
      edge,
      wicket: { kind: 'caughtBehind', batterId: 'x' },
    });
    expect(reviewResult(info(false, true))).toMatchObject({ out: false, overturned: true, retained: true });
    expect(reviewResult(info(true, false))).toMatchObject({ out: true, overturned: true, retained: true });
    expect(reviewResult(info(true, true))).toMatchObject({ out: true, overturned: false, retained: false });
  });
});

describe('ball on the pad', () => {
  it('a straight full ball hits the front pad of a batter who defends, and it is out', () => {
    let out = 0;
    for (let seed = 1; seed <= 50; seed++) {
      const s = spec({ length: 4.2 });
      aimAtStumps(s, 0);
      const d = new Delivery(s, 0.6);
      const legs = legsFor(d, 'R', 'defend', 'front', new Rng(seed));
      const c = padImpact(d, 'R', legs, true);
      if (c && reviewResult(lbw(c, false)).out) out++;
    }
    expect(out).toBeGreaterThan(35);
  });

  it('a batter who leaves a straight ball is bowled, because the legs are on the leg side', () => {
    const s = spec({ length: 6 });
    aimAtStumps(s, 0);
    const d = new Delivery(s, 0.6);
    expect(padImpact(d, 'R', legsFor(d, 'R', 'leave', 'front', new Rng(3)), false)).toBeNull();
  });

  it('a ball that pitches outside leg is not out', () => {
    const d = new Delivery(spec({ pitchX: 0.35, length: 5, cut: -0.9 }), 0.6);
    const t = d.timeAtZ(-8.2);
    const c = lbwCheck(d, 'R', d.pos(t), t, true);
    expect(c.pitchVerdict).toBe('outsideLeg');
    expect(reviewResult(lbw(c, true)).out).toBe(false);
  });

  it('a yorker that hits the toe before it pitches is a full toss for the pitching rule', () => {
    const s = spec({ length: 1.2 });
    aimAtStumps(s, 0);
    const d = new Delivery(s, 0.6);
    const t = d.timeAtZ(-8.1);
    expect(lbwCheck(d, 'R', d.pos(t), t, true).pitchVerdict).toBe('fullToss');
  });

  it('the on-field umpire is right most of the time', () => {
    const rng = new Rng(9);
    let n = 0;
    let right = 0;
    for (let i = 0; i < 600; i++) {
      const s = spec({ length: rng.range(2.5, 7), pitchX: rng.range(-0.3, 0.3), cut: rng.gauss() * 0.4 });
      const d = new Delivery(s, 0.6);
      const c = padImpact(d, 'R', legsFor(d, 'R', 'defend', 'front', rng), true);
      if (!c) continue;
      const call = umpireLbw(c, rng);
      const truth = reviewResult(lbw(c, call.out));
      if (!call.appeal || truth.umpiresCall) continue;
      n++;
      if (truth.out === call.out) right++;
    }
    expect(n).toBeGreaterThan(80);
    expect(right / n).toBeGreaterThan(0.8);
    expect(right / n).toBeLessThan(0.99);
  });
});

describe('reviews in a match', () => {
  const teams = { RCB: makeTeam('RCB', defaultXi('RCB')), CSK: makeTeam('CSK', defaultXi('CSK')) };

  it('gives each team 2 reviews in each innings, and 1 in a super over', () => {
    const m = new Match({ overs: 2, difficulty: 'normal', battingFirst: 'RCB', teams });
    expect(m.reviewsLeft('RCB')).toBe(2);
    expect(m.reviewsLeft('CSK')).toBe(2);
    m.useReview('RCB', false);
    m.useReview('RCB', true);
    expect(m.reviewsLeft('RCB')).toBe(1);
    m.useReview('RCB', false);
    expect(m.reviewsLeft('RCB')).toBe(0);
    expect(() => m.useReview('RCB', false)).toThrow();
    const so = new Match({ overs: 1, maxWickets: 2, difficulty: 'normal', battingFirst: 'RCB', teams });
    expect(so.reviewsLeft('CSK')).toBe(1);
  });

  function outcome(review: ReviewInfo): BallOutcome {
    return {
      event: review.onFieldOut ? { runsBat: 0, wicket: review.wicket, swapEnds: false } : { runsBat: 0 },
      text: '',
      detail: '',
      shot: null,
      speedKmh: 130,
      runs: 0,
      four: false,
      six: false,
      wicket: review.onFieldOut ? review.wicket : null,
      wide: false,
      noBall: false,
      saved: false,
      review,
    };
  }

  it('applies an overturned decision and keeps the review', () => {
    const m = new Match({ overs: 2, difficulty: 'normal', battingFirst: 'RCB', teams });
    m.setBowler(m.eligibleBowlers()[0].id);
    const striker = m.current.strikerId!;
    const o = outcome({ kind: 'lbw', onFieldOut: true, lbw: check({ pitchVerdict: 'outsideLeg' }), edge: false, wicket: { kind: 'lbw', batterId: striker } });
    expect(reviewOffer(m, o)?.team).toBe('RCB');
    const { result } = settleBall(m, o, true);
    expect(result?.overturned).toBe(true);
    expect(m.current.wickets).toBe(0);
    expect(m.reviewsLeft('RCB')).toBe(2);
  });

  it('applies a not-out decision overturned by the bowling side', () => {
    const m = new Match({ overs: 2, difficulty: 'normal', battingFirst: 'CSK', teams });
    m.setBowler(m.eligibleBowlers()[0].id);
    const striker = m.current.strikerId!;
    const o = outcome({ kind: 'caughtBehind', onFieldOut: false, lbw: null, edge: true, wicket: { kind: 'caughtBehind', batterId: striker } });
    expect(reviewOffer(m, o)?.team).toBe('RCB');
    settleBall(m, o, true);
    expect(m.current.wickets).toBe(1);
    expect(m.batCard(m.current, striker).out).toBe(true);
    expect(m.reviewsLeft('RCB')).toBe(2);
  });

  it('loses the review when the decision stands, and offers no review with none left', () => {
    const m = new Match({ overs: 2, difficulty: 'normal', battingFirst: 'RCB', teams });
    m.setBowler(m.eligibleBowlers()[0].id);
    for (let i = 0; i < 2; i++) {
      const o = outcome({ kind: 'lbw', onFieldOut: true, lbw: check({}), edge: false, wicket: { kind: 'lbw', batterId: m.current.strikerId! } });
      const { result } = settleBall(m, o, true);
      expect(result?.out).toBe(true);
    }
    expect(m.reviewsLeft('RCB')).toBe(0);
    const o = outcome({ kind: 'lbw', onFieldOut: true, lbw: check({}), edge: false, wicket: { kind: 'lbw', batterId: m.current.strikerId! } });
    expect(reviewOffer(m, o)).toBeNull();
    expect(finalEvent(o, false).wicket).toBeUndefined();
  });

  it('starts the second innings with 2 reviews for each team', () => {
    const m = new Match({ overs: 1, difficulty: 'normal', battingFirst: 'RCB', teams, reviewsPerInnings: 2 });
    m.setBowler(m.eligibleBowlers()[0].id);
    m.useReview('CSK', false);
    for (let i = 0; i < 6; i++) m.applyBall({ runsBat: 1 });
    m.startSecondInnings();
    expect(m.reviewsLeft('CSK')).toBe(2);
  });
});
