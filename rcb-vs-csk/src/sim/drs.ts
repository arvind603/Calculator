import type { Delivery } from './delivery';
import { BALL_R, STRIKER_CREASE_Z, STRIKER_STUMPS_Z, STUMP_H, STUMP_HALF_W, legSign } from './field';
import type { Rng } from './rng';
import type { Hand, Vec3, Wicket } from './types';

// Leg before wicket from the ball path, the on-field umpire, and the Decision Review System (DRS).
// All positions are world metres. "Leg-side x" is side * x, so it is positive on the leg side for both hands.

export type PitchVerdict = 'inLine' | 'outsideOff' | 'outsideLeg' | 'fullToss';
export type ImpactVerdict = 'inLine' | 'umpiresCall' | 'outsideOff' | 'outsideLeg';
export type WicketsVerdict = 'hitting' | 'umpiresCall' | 'missing';

/** Batter's leg (with pad) as a vertical slab across the line of the ball. */
export interface Leg {
  x: number;
  z: number;
  halfW: number;
  top: number;
}

export interface LbwCheck {
  /** Where the ball pitched, or null if it hit the pad on the full. */
  pitch: Vec3 | null;
  impact: Vec3;
  /** Flight time (game s) from the release to the impact. */
  tImpact: number;
  /** Where the ball would pass the plane of the stumps. */
  stumps: Vec3;
  shotOffered: boolean;
  hand: Hand;
  pitchVerdict: PitchVerdict;
  impactVerdict: ImpactVerdict;
  wicketsVerdict: WicketsVerdict;
}

const IN_LINE = STUMP_HALF_W + BALL_R;
/** Leg-side x of the middle of the legs in the stance. */
export const STANCE_LEGS_X = 0.24;

/**
 * Where the batter's legs are when the ball arrives. A batter who plays a shot moves the
 * front leg toward the line of the ball. A defensive shot gets most in line; a big hit clears the front leg.
 */
export function legsFor(delivery: Delivery, hand: Hand, played: 'defend' | 'ground' | 'loft' | 'leave', footwork: 'front' | 'back', rng: Rng): Leg[] {
  const side = legSign(hand);
  const lineAt = (z: number) => delivery.pos(delivery.timeAtZ(z)).x;
  const toward = (z: number, k: number, noise: number) => {
    const lx = STANCE_LEGS_X + (side * lineAt(z) - STANCE_LEGS_X) * k + rng.gauss() * noise;
    return side * Math.max(-0.42, Math.min(0.5, lx));
  };
  if (played === 'leave') {
    const fz = STRIKER_CREASE_Z + 0.45;
    return [
      { x: toward(fz, 0.25, 0.04), z: fz, halfW: 0.085, top: 0.92 },
      { x: side * 0.3, z: STRIKER_CREASE_Z - 0.05, halfW: 0.085, top: 0.92 },
    ];
  }
  const k = played === 'defend' ? 0.85 : played === 'ground' ? 0.6 : 0.3;
  if (footwork === 'front') {
    const fz = STRIKER_CREASE_Z + 0.72;
    return [
      { x: toward(fz, k, 0.09), z: fz, halfW: 0.085, top: 0.92 },
      { x: side * 0.3, z: STRIKER_CREASE_Z - 0.1, halfW: 0.085, top: 0.92 },
    ];
  }
  const bz = STRIKER_CREASE_Z + 0.15;
  return [{ x: toward(bz, k * 0.8, 0.08), z: bz, halfW: 0.13, top: 0.95 }];
}

/** Returns the LBW data if the ball hits a leg first, else null. */
export function padImpact(delivery: Delivery, hand: Hand, legs: Leg[], shotOffered: boolean): LbwCheck | null {
  const sorted = [...legs].sort((a, b) => b.z - a.z);
  for (const leg of sorted) {
    const t = delivery.timeAtZ(leg.z);
    const p = delivery.pos(t);
    if (Math.abs(p.x - leg.x) <= leg.halfW + BALL_R && p.y <= leg.top) return lbwCheck(delivery, hand, p, t, shotOffered);
  }
  return null;
}

export function lbwCheck(delivery: Delivery, hand: Hand, impact: Vec3, tImpact: number, shotOffered: boolean): LbwCheck {
  const side = legSign(hand);
  const pitched = delivery.pitch.z > impact.z;
  const pitch = pitched ? { ...delivery.pitch } : null;
  const stumps = delivery.pos(delivery.timeAtZ(STRIKER_STUMPS_Z));
  return {
    pitch,
    impact: { ...impact },
    tImpact,
    stumps,
    shotOffered,
    hand,
    pitchVerdict: pitchVerdict(pitch ? side * pitch.x : null),
    impactVerdict: impactVerdict(side * impact.x),
    wicketsVerdict: wicketsVerdict(stumps.x, stumps.y),
  };
}

export function pitchVerdict(legX: number | null): PitchVerdict {
  if (legX === null) return 'fullToss';
  if (legX > IN_LINE) return 'outsideLeg';
  if (legX < -IN_LINE) return 'outsideOff';
  return 'inLine';
}

/** Less than half of the ball in line is "umpire's call". */
export function impactVerdict(legX: number): ImpactVerdict {
  const a = Math.abs(legX);
  if (a <= STUMP_HALF_W) return 'inLine';
  if (a <= IN_LINE) return 'umpiresCall';
  return legX > 0 ? 'outsideLeg' : 'outsideOff';
}

/** Less than half of the ball inside the wicket zone is "umpire's call". */
export function wicketsVerdict(x: number, y: number): WicketsVerdict {
  const ax = Math.abs(x);
  if (ax <= STUMP_HALF_W && y <= STUMP_H) return 'hitting';
  if (ax <= IN_LINE && y <= STUMP_H + BALL_R) return 'umpiresCall';
  return 'missing';
}

type Mark = 'out' | 'notOut' | 'call';

/** How each criterion supports the decision. */
export function lbwMarks(c: Pick<LbwCheck, 'pitchVerdict' | 'impactVerdict' | 'wicketsVerdict' | 'shotOffered' | 'impact' | 'hand'>): { pitch: Mark; impact: Mark; wickets: Mark } {
  const pitch: Mark = c.pitchVerdict === 'outsideLeg' ? 'notOut' : 'out';
  let impact: Mark;
  const offSide = legSign(c.hand) * c.impact.x < 0;
  if (!c.shotOffered && offSide) impact = 'out';
  else if (c.impactVerdict === 'inLine') impact = 'out';
  else if (c.impactVerdict === 'umpiresCall') impact = 'call';
  else impact = 'notOut';
  const wickets: Mark = c.wicketsVerdict === 'hitting' ? 'out' : c.wicketsVerdict === 'umpiresCall' ? 'call' : 'notOut';
  return { pitch, impact, wickets };
}

// ---------- On-field umpire ----------

export interface UmpireCall {
  appeal: boolean;
  out: boolean;
}

/**
 * The on-field umpire sees the ball with some error. The error is larger when the impact is far
 * from the stumps. The fielding side appeals only when the ball could be close.
 */
export function umpireLbw(c: LbwCheck, rng: Rng, errorScale = 1): UmpireCall {
  const side = legSign(c.hand);
  const lxImpact = side * c.impact.x;
  const appeal = c.stumps.y < 1.05 && Math.abs(c.stumps.x) < 0.5 && lxImpact < 0.4;
  if (!appeal) return { appeal: false, out: false };
  const d = c.impact.z - STRIKER_STUMPS_Z;
  const e = errorScale;
  const pitchX = c.pitch ? side * c.pitch.x + rng.gauss() * 0.03 * e : null;
  const impX = lxImpact + rng.gauss() * 0.03 * e;
  const sx = c.stumps.x + rng.gauss() * (0.03 + 0.025 * d) * e;
  const sy = c.stumps.y + rng.gauss() * (0.04 + 0.02 * d) * e;
  const seen = {
    pitchVerdict: pitchVerdict(pitchX),
    impactVerdict: impactVerdict(impX),
    wicketsVerdict: wicketsVerdict(sx, sy),
    shotOffered: c.shotOffered,
    impact: { x: impX * side, y: c.impact.y, z: c.impact.z },
    hand: c.hand,
  };
  const m = lbwMarks(seen);
  // On the field, "umpire's call" bands count as out: the umpire sees the ball clip the stumps.
  const out = m.pitch !== 'notOut' && m.impact !== 'notOut' && m.wickets !== 'notOut';
  return { appeal: true, out };
}

// ---------- Review ----------

export type ReviewKind = 'lbw' | 'caughtBehind';

export interface ReviewInfo {
  kind: ReviewKind;
  onFieldOut: boolean;
  lbw: LbwCheck | null;
  /** Caught behind: true if the ball touched the bat. */
  edge: boolean;
  /** The dismissal if the final decision is out. */
  wicket: Wicket;
}

export interface ReviewResult {
  out: boolean;
  overturned: boolean;
  /** The decision stands because of umpire's call. The review is not lost. */
  umpiresCall: boolean;
  /** True if the team keeps its review. */
  retained: boolean;
  /** Short reason for the panel, for example "Pitched outside leg". */
  reason: string;
}

export function reviewResult(info: ReviewInfo): ReviewResult {
  if (info.kind === 'caughtBehind') {
    const out = info.edge;
    const overturned = out !== info.onFieldOut;
    return { out, overturned, umpiresCall: false, retained: overturned, reason: info.edge ? 'Bat involved' : 'No bat involved' };
  }
  const c = info.lbw!;
  const m = lbwMarks(c);
  const marks = [m.pitch, m.impact, m.wickets];
  let out: boolean;
  let umpiresCall = false;
  let reason: string;
  if (marks.includes('notOut')) {
    out = false;
    reason = m.pitch === 'notOut' ? 'Pitched outside leg' : m.impact === 'notOut' ? 'Impact outside the line' : 'Missing the stumps';
  } else if (marks.includes('call')) {
    out = info.onFieldOut;
    umpiresCall = true;
    reason = "Umpire's call";
  } else {
    out = true;
    reason = 'Three reds';
  }
  const overturned = out !== info.onFieldOut;
  return { out, overturned, umpiresCall, retained: overturned || umpiresCall, reason };
}

/**
 * The computer captain's review choice. The players see the ball less well than the cameras do.
 * A batter knows whether the ball touched the bat.
 */
export function aiWantsReview(info: ReviewInfo, rng: Rng, reviewsLeft: number): boolean {
  if (reviewsLeft <= 0) return false;
  if (info.kind === 'caughtBehind') {
    if (info.onFieldOut) return info.edge ? rng.chance(0.04) : rng.chance(0.92);
    return info.edge ? rng.chance(0.7) : rng.chance(0.12);
  }
  const c = info.lbw!;
  const guess = umpireLbw(c, rng, 1.4);
  if (info.onFieldOut) {
    if (!guess.out) return rng.chance(0.8);
    return reviewsLeft >= 2 && rng.chance(0.08);
  }
  return guess.out && rng.chance(0.75);
}
