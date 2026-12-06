// Venues and match conditions. No rendering code.

export type VenueId = 'bengaluru' | 'chennai';

export interface Venue {
  id: VenueId;
  name: string;
  /** Home team. The crowd cheers loudest for this team. */
  home: 'RCB' | 'CSK';
  /** One line for the menu. */
  note: string;
  /** Boundary radius from the centre of the pitch (m). */
  boundary: number;
  /** Speed after the bounce, as a multiplier (lower = slower pitch). */
  pace: number;
  /** Bounce height, as a multiplier on the restitution. */
  bounce: number;
  /** Turn for spin bowlers, as a multiplier. */
  turn: number;
  /** Air drag, as a multiplier (lower at altitude). */
  drag: number;
  /** Rolling friction on the outfield, as a multiplier (lower = faster outfield). */
  roll: number;
}

export const VENUES: Record<VenueId, Venue> = {
  bengaluru: {
    id: 'bengaluru',
    name: 'Bengaluru',
    home: 'RCB',
    note: 'Short boundaries and a flat pitch. The ball carries well in the thin air. High scores.',
    boundary: 62,
    pace: 1.03,
    bounce: 1.04,
    turn: 0.8,
    drag: 0.93,
    roll: 0.95,
  },
  chennai: {
    id: 'chennai',
    name: 'Chennai',
    home: 'CSK',
    note: 'A big ground and a slow, dry pitch. Spin grips and turns. Low scores.',
    boundary: 68,
    pace: 0.93,
    bounce: 0.9,
    turn: 1.4,
    drag: 1.0,
    roll: 1.12,
  },
};

/** The conditions for one innings. Neutral values are 1 (boundary 66). */
export interface Conditions {
  venue: VenueId;
  boundary: number;
  pace: number;
  bounce: number;
  turn: number;
  swing: number;
  drag: number;
  roll: number;
  /** Multiplier on the bowling error (higher = less accurate). */
  accuracy: number;
  /** Multiplier on the catch probability. */
  catchSkill: number;
  dew: boolean;
}

export const NEUTRAL: Conditions = {
  venue: 'bengaluru',
  boundary: 66,
  pace: 1,
  bounce: 1,
  turn: 1,
  swing: 1,
  drag: 1,
  roll: 1,
  accuracy: 1,
  catchSkill: 1,
  dew: false,
};

/**
 * Conditions for an innings. Dew comes in the second innings of a night match:
 * the wet ball grips less (less turn and swing, less accurate), skids on and runs faster on the grass.
 */
export function conditionsFor(venueId: VenueId | undefined, dew: boolean, inningsIndex: number): Conditions {
  if (!venueId) return { ...NEUTRAL, dew: false };
  const v = VENUES[venueId];
  const wet = dew && inningsIndex >= 1;
  return {
    venue: v.id,
    boundary: v.boundary,
    pace: v.pace * (wet ? 1.03 : 1),
    bounce: v.bounce * (wet ? 0.96 : 1),
    turn: v.turn * (wet ? 0.72 : 1),
    swing: wet ? 0.75 : 1,
    drag: v.drag,
    roll: v.roll * (wet ? 0.9 : 1),
    accuracy: wet ? 1.18 : 1,
    catchSkill: wet ? 0.96 : 1,
    dew: wet,
  };
}
