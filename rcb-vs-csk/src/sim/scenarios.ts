import type { Match, MatchConfig, ScenarioStart } from './match';
import { defaultXi, makeTeam } from './squads';
import type { Difficulty, TeamId } from './types';
import type { VenueId } from './venue';

// Short challenges that start in the middle of a chase. "bat" = you chase as RCB; "bowl" = you defend as RCB.

export type GoalKind = 'ballsLeft' | 'wicketsLost' | 'runsConceded' | 'wicketsTaken' | 'boundaries';

export interface Goal {
  kind: GoalKind;
  n: number;
}

export interface Scenario {
  id: string;
  title: string;
  /** The situation, in one or two sentences. */
  brief: string;
  role: 'bat' | 'bowl';
  venue: VenueId;
  dew: boolean;
  /** Overs per side of the match (20, or 1 for a super over). */
  overs: number;
  maxWickets?: number;
  start: ScenarioStart;
  /** Batting order of the batting team, if it is not the default XI order. */
  battingOrder?: string[];
  /** Two extra goals. Each one gives a star after a win. */
  goals: [Goal, Goal];
}

export const SCENARIOS: Scenario[] = [
  {
    id: 'last-over',
    title: 'Last-over finish',
    brief: 'RCB need 16 off the last over. Tim David is on strike.',
    role: 'bat',
    venue: 'chennai',
    dew: true,
    overs: 20,
    start: {
      target: 181,
      score: 165,
      wickets: 5,
      balls: 114,
      strikerId: 'tim-david',
      nonStrikerId: 'krunal-pandya',
      strikerScore: [22, 11],
      nonStrikerScore: [9, 7],
      bowlerBalls: { 'matt-henry': 24, 'khaleel-ahmed': 24, 'noor-ahmad': 24, 'jamie-overton': 18, 'prashant-veer': 12, 'shivam-dube': 12 },
      lastOverBowlerId: 'khaleel-ahmed',
    },
    goals: [
      { kind: 'ballsLeft', n: 2 },
      { kind: 'wicketsLost', n: 0 },
    ],
  },
  {
    id: 'two-overs',
    title: 'Two-over chase',
    brief: 'RCB need 28 off 12 balls. Rajat Patidar and Jitesh Sharma are set.',
    role: 'bat',
    venue: 'bengaluru',
    dew: true,
    overs: 20,
    start: {
      target: 200,
      score: 172,
      wickets: 4,
      balls: 108,
      strikerId: 'rajat-patidar',
      nonStrikerId: 'jitesh-sharma',
      strikerScore: [31, 22],
      nonStrikerScore: [12, 8],
      bowlerBalls: { 'matt-henry': 18, 'khaleel-ahmed': 18, 'noor-ahmad': 24, 'jamie-overton': 18, 'prashant-veer': 18, 'shivam-dube': 12 },
      lastOverBowlerId: 'noor-ahmad',
    },
    goals: [
      { kind: 'ballsLeft', n: 3 },
      { kind: 'wicketsLost', n: 1 },
    ],
  },
  {
    id: 'tail-end',
    title: 'Tail-end hero',
    brief: 'RCB need 7 off the last over with one wicket left. Bhuvneshwar Kumar must do it.',
    role: 'bat',
    venue: 'bengaluru',
    dew: false,
    overs: 20,
    start: {
      target: 158,
      score: 151,
      wickets: 9,
      balls: 114,
      strikerId: 'bhuvneshwar-kumar',
      nonStrikerId: 'josh-hazlewood',
      strikerScore: [4, 5],
      nonStrikerScore: [0, 0],
      bowlerBalls: { 'matt-henry': 24, 'khaleel-ahmed': 18, 'noor-ahmad': 24, 'jamie-overton': 24, 'prashant-veer': 12, 'shivam-dube': 12 },
      lastOverBowlerId: 'matt-henry',
    },
    goals: [
      { kind: 'ballsLeft', n: 2 },
      { kind: 'boundaries', n: 1 },
    ],
  },
  {
    id: 'super-over',
    title: 'Super over',
    brief: 'CSK made 15 in the super over. RCB need 16 from one over, with two wickets.',
    role: 'bat',
    venue: 'chennai',
    dew: true,
    overs: 1,
    maxWickets: 2,
    battingOrder: ['tim-david', 'phil-salt', 'rajat-patidar'],
    start: { target: 16, score: 0, wickets: 0, balls: 0, strikerId: 'tim-david', nonStrikerId: 'phil-salt' },
    goals: [
      { kind: 'ballsLeft', n: 1 },
      { kind: 'wicketsLost', n: 0 },
    ],
  },
  {
    id: 'defend-12',
    title: 'Defend 12',
    brief: 'CSK need 12 off the last over. MS Dhoni is on strike. Select your bowler.',
    role: 'bowl',
    venue: 'chennai',
    dew: true,
    overs: 20,
    start: {
      target: 177,
      score: 165,
      wickets: 6,
      balls: 114,
      strikerId: 'ms-dhoni',
      nonStrikerId: 'jamie-overton',
      strikerScore: [18, 9],
      nonStrikerScore: [4, 3],
      bowlerBalls: { 'josh-hazlewood': 18, 'bhuvneshwar-kumar': 24, 'yash-dayal': 24, 'suyash-sharma': 24, 'krunal-pandya': 18, 'venkatesh-iyer': 6 },
      lastOverBowlerId: 'yash-dayal',
    },
    goals: [
      { kind: 'runsConceded', n: 6 },
      { kind: 'wicketsTaken', n: 1 },
    ],
  },
  {
    id: 'death-overs',
    title: 'Death overs',
    brief: 'CSK need 24 off 12 balls on a small ground. Dewald Brevis and Shivam Dube are hitting well.',
    role: 'bowl',
    venue: 'bengaluru',
    dew: true,
    overs: 20,
    start: {
      target: 196,
      score: 172,
      wickets: 4,
      balls: 108,
      strikerId: 'dewald-brevis',
      nonStrikerId: 'shivam-dube',
      strikerScore: [38, 20],
      nonStrikerScore: [21, 12],
      bowlerBalls: { 'josh-hazlewood': 18, 'bhuvneshwar-kumar': 18, 'yash-dayal': 24, 'suyash-sharma': 24, 'krunal-pandya': 18, 'venkatesh-iyer': 6 },
      lastOverBowlerId: 'suyash-sharma',
    },
    goals: [
      { kind: 'runsConceded', n: 15 },
      { kind: 'wicketsTaken', n: 2 },
    ],
  },
  {
    id: 'spin-squeeze',
    title: 'Spin squeeze',
    brief: 'CSK need 34 off 18 balls on a turning pitch. Use Suyash Sharma and Krunal Pandya.',
    role: 'bowl',
    venue: 'chennai',
    dew: false,
    overs: 20,
    start: {
      target: 180,
      score: 146,
      wickets: 3,
      balls: 102,
      strikerId: 'ruturaj-gaikwad',
      nonStrikerId: 'shivam-dube',
      strikerScore: [44, 33],
      nonStrikerScore: [8, 6],
      bowlerBalls: { 'josh-hazlewood': 24, 'bhuvneshwar-kumar': 24, 'yash-dayal': 18, 'suyash-sharma': 12, 'krunal-pandya': 12, 'venkatesh-iyer': 12 },
      lastOverBowlerId: 'yash-dayal',
    },
    goals: [
      { kind: 'runsConceded', n: 22 },
      { kind: 'wicketsTaken', n: 1 },
    ],
  },
];

export function goalText(g: Goal): string {
  const s = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
  switch (g.kind) {
    case 'ballsLeft':
      return `Win with ${s(g.n, 'ball')} or more left`;
    case 'wicketsLost':
      return g.n === 0 ? 'Lose no wickets' : `Lose ${g.n} wicket or fewer`;
    case 'runsConceded':
      return `Give ${s(g.n, 'run')} or fewer`;
    case 'wicketsTaken':
      return `Take ${s(g.n, 'wicket')} or more`;
    case 'boundaries':
      return `Hit ${g.n === 1 ? 'a four or a six' : `${g.n} fours or sixes`}`;
  }
}

export function goalValue(g: Goal, match: Match): number {
  const inn = match.innings[0];
  const st = match.config.scenario!;
  switch (g.kind) {
    case 'ballsLeft':
      return match.ballsLeft(inn);
    case 'wicketsLost':
    case 'wicketsTaken':
      return inn.wickets - st.wickets;
    case 'runsConceded':
      return inn.score - st.score;
    case 'boundaries':
      return inn.balls.filter((b) => b.boundary > 0).length;
  }
}

export function goalMet(g: Goal, match: Match): boolean {
  const v = goalValue(g, match);
  return g.kind === 'wicketsLost' || g.kind === 'runsConceded' ? v <= g.n : v >= g.n;
}

export interface ScenarioScore {
  won: boolean;
  goals: [boolean, boolean];
  /** 0 to 3. A win gives one star, and each goal met after a win gives one more. */
  stars: number;
}

export function scoreScenario(sc: Scenario, match: Match): ScenarioScore {
  const res = match.result();
  const userTeam = 'RCB';
  const won = !!res && res.winner === userTeam;
  const goals: [boolean, boolean] = [goalMet(sc.goals[0], match), goalMet(sc.goals[1], match)];
  const stars = won ? 1 + (goals[0] ? 1 : 0) + (goals[1] ? 1 : 0) : 0;
  return { won, goals, stars };
}

/** Match settings for a scenario. Both teams use their default XI. */
export function scenarioConfig(sc: Scenario, difficulty: Difficulty): MatchConfig {
  const battingTeam: TeamId = sc.role === 'bat' ? 'RCB' : 'CSK';
  const xi = (id: TeamId) => {
    const base = defaultXi(id);
    if (id !== battingTeam || !sc.battingOrder) return base;
    const first = sc.battingOrder.map((pid) => base.find((p) => p.id === pid)!);
    return [...first, ...base.filter((p) => !sc.battingOrder!.includes(p.id))];
  };
  return {
    overs: sc.overs,
    maxWickets: sc.maxWickets,
    difficulty,
    battingFirst: battingTeam,
    teams: { RCB: makeTeam('RCB', xi('RCB')), CSK: makeTeam('CSK', xi('CSK')) },
    venue: sc.venue,
    dew: sc.dew,
    scenario: sc.start,
  };
}
