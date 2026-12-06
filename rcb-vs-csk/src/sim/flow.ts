import { aiChooseBowler, aiDelivery, aiFieldPlan, situationOf, userDelivery, type BowlInput } from './ai';
import { BallSim, buildFielders, type BallContext, type BallOutcome } from './ballsim';
import type { DeliverySpec } from './delivery';
import type { FieldPlan } from './field';
import type { BallSummary, Match } from './match';
import type { Rng } from './rng';
import type { BallEvent, TeamId } from './types';
import { reviewResult, type ReviewInfo, type ReviewResult } from './drs';

/** Builds the context for the next ball of the match. */
export function makeBallContext(match: Match, spec: DeliverySpec, rng: Rng, userTeam: TeamId, userPlan: FieldPlan = 'balanced'): BallContext {
  const inn = match.current;
  const striker = match.player(inn.strikerId!);
  const nonStriker = match.player(inn.nonStrikerId!);
  const bowler = match.player(inn.bowlerId!);
  const sit = situationOf(match);
  const plan = inn.bowlingTeam === userTeam ? userPlan : aiFieldPlan(sit);
  const cond = match.conditions();
  const fielders = buildFielders(match.team(inn.bowlingTeam), bowler, striker, match.phase(inn), match.config.difficulty, plan, cond.boundary);
  return {
    rng,
    difficulty: match.config.difficulty,
    striker,
    nonStriker,
    bowler,
    fielders,
    spec,
    freeHit: inn.freeHit,
    userBatting: inn.battingTeam === userTeam,
    situation: sit,
    cond,
  };
}

/** Delivery of the computer's bowler for the next ball. */
export function nextAiDelivery(match: Match, rng: Rng): DeliverySpec {
  const inn = match.current;
  return aiDelivery(match.player(inn.bowlerId!), match.player(inn.strikerId!), situationOf(match), match.config.difficulty, rng, match.conditions());
}

export function nextUserDelivery(match: Match, input: BowlInput, rng: Rng): DeliverySpec {
  return userDelivery(match.player(match.current.bowlerId!), input, rng, match.conditions());
}

export function ensureAiBowler(match: Match, rng: Rng): void {
  if (match.needsBowler) match.setBowler(aiChooseBowler(match, rng).id);
}

export function applyOutcome(match: Match, outcome: BallOutcome) {
  return match.applyBall(outcome.event);
}

export interface ReviewOffer {
  /** The team that can ask for the review. */
  team: TeamId;
  info: ReviewInfo;
}

/** The team that can review the on-field decision, if any. */
export function reviewOffer(match: Match, o: BallOutcome): ReviewOffer | null {
  const info = o.review;
  if (!info) return null;
  const inn = match.current;
  const team = info.onFieldOut ? inn.battingTeam : inn.bowlingTeam;
  if (match.reviewsLeft(team) <= 0) return null;
  return { team, info };
}

/** The ball event for a final decision of out or not out. */
export function finalEvent(o: BallOutcome, out: boolean): BallEvent {
  const ev: BallEvent = { ...o.event };
  if (!o.review) return ev;
  if (out) {
    ev.wicket = o.review.wicket;
    ev.swapEnds = false;
    ev.runsBat = 0;
    ev.boundary = 0;
  } else if (ev.wicket) {
    delete ev.wicket;
    delete ev.swapEnds;
  }
  return ev;
}

/** Applies the ball to the match, with a review if the team asked for one. */
export function settleBall(match: Match, o: BallOutcome, reviewed: boolean): { summary: BallSummary; result: ReviewResult | null } {
  const offer = reviewOffer(match, o);
  let result: ReviewResult | null = null;
  let out = o.review ? o.review.onFieldOut : false;
  if (reviewed && offer) {
    result = reviewResult(offer.info);
    match.useReview(offer.team, result.retained);
    out = result.out;
  }
  const summary = match.applyBall(o.review ? finalEvent(o, out) : o.event);
  return { summary, result };
}

export { BallSim };
