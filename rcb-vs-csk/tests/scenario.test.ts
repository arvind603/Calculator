import { describe, expect, it } from 'vitest';
import { GOOD_PLAYER, playBall } from '../src/sim/autoplay';
import { maxOversPerBowler, Match } from '../src/sim/match';
import { Rng } from '../src/sim/rng';
import { SCENARIOS, goalText, scenarioConfig, scoreScenario } from '../src/sim/scenarios';

describe('scenarios', () => {
  it('builds every scenario with a valid state', () => {
    for (const sc of SCENARIOS) {
      const m = new Match(scenarioConfig(sc, 'normal'));
      const inn = m.current;
      const st = sc.start;
      expect(inn.battingTeam, sc.id).toBe(sc.role === 'bat' ? 'RCB' : 'CSK');
      expect(inn.score).toBe(st.score);
      expect(inn.wickets).toBe(st.wickets);
      expect(inn.legalBalls).toBe(st.balls);
      expect(inn.target).toBe(st.target);
      expect(inn.strikerId).toBe(st.strikerId);
      expect(inn.nonStrikerId).toBe(st.nonStrikerId);
      expect(inn.bat.filter((b) => b.out)).toHaveLength(st.wickets);
      expect(inn.bowl.reduce((s, b) => s + b.balls, 0), sc.id).toBe(st.balls);
      const quota = maxOversPerBowler(sc.overs) * 6;
      for (const b of inn.bowl) expect(b.balls).toBeLessThanOrEqual(quota);
      const el = m.eligibleBowlers();
      expect(el.length, sc.id).toBeGreaterThan(0);
      expect(el.some((p) => p.id === st.lastOverBowlerId)).toBe(false);
      expect(m.complete).toBe(false);
      expect(m.conditions().venue).toBe(sc.venue);
      expect(m.conditions().dew).toBe(sc.dew);
      for (const g of sc.goals) expect(goalText(g).length).toBeGreaterThan(5);
    }
  });

  it('ends when the target is reached and gives stars', () => {
    const sc = SCENARIOS.find((s) => s.id === 'last-over')!;
    const m = new Match(scenarioConfig(sc, 'normal'));
    m.setBowler(m.eligibleBowlers()[0].id);
    for (let i = 0; i < 3; i++) m.applyBall({ runsBat: 6, boundary: 6 });
    expect(m.complete).toBe(true);
    expect(m.result()).toMatchObject({ winner: 'RCB', text: 'RCB won by 5 wickets (3 balls left)' });
    expect(scoreScenario(sc, m)).toEqual({ won: true, goals: [true, true], stars: 3 });
  });

  it('gives no stars for a loss or a tie', () => {
    const sc = SCENARIOS.find((s) => s.id === 'last-over')!;
    const m = new Match(scenarioConfig(sc, 'normal'));
    m.setBowler(m.eligibleBowlers()[0].id);
    for (let i = 0; i < 6; i++) m.applyBall({ runsBat: 2 });
    expect(m.result()).toMatchObject({ winner: 'CSK', text: 'CSK won by 3 runs' });
    expect(scoreScenario(sc, m).stars).toBe(0);
    const m2 = new Match(scenarioConfig(sc, 'normal'));
    m2.setBowler(m2.eligibleBowlers()[0].id);
    for (let i = 0; i < 5; i++) m2.applyBall({ runsBat: 3 });
    m2.applyBall({ runsBat: 0 });
    expect(m2.result()?.winner).toBe('tie');
    expect(scoreScenario(sc, m2).stars).toBe(0);
  });

  it('scores a bowling scenario from the runs and wickets', () => {
    const sc = SCENARIOS.find((s) => s.id === 'defend-12')!;
    const m = new Match(scenarioConfig(sc, 'normal'));
    m.setBowler(m.eligibleBowlers()[0].id);
    m.applyBall({ runsBat: 0, wicket: { kind: 'bowled', batterId: m.current.strikerId! } });
    for (let i = 0; i < 5; i++) m.applyBall({ runsBat: 1 });
    expect(m.complete).toBe(true);
    expect(scoreScenario(sc, m)).toEqual({ won: true, goals: [true, true], stars: 3 });
  });

  it('puts the third batter in after the first wicket of the super over, and ends after two', () => {
    const sc = SCENARIOS.find((s) => s.id === 'super-over')!;
    const m = new Match(scenarioConfig(sc, 'normal'));
    m.setBowler(m.eligibleBowlers()[0].id);
    m.applyBall({ runsBat: 0, wicket: { kind: 'bowled', batterId: 'tim-david' } });
    expect(m.current.strikerId).toBe('rajat-patidar');
    const s = m.applyBall({ runsBat: 0, wicket: { kind: 'bowled', batterId: 'rajat-patidar' } });
    expect(s.matchComplete).toBe(true);
  });

  it('plays every scenario to the end with the bot', () => {
    for (const sc of SCENARIOS) {
      for (let seed = 1; seed <= 3; seed++) {
        const m = new Match(scenarioConfig(sc, 'normal'));
        const rng = new Rng(seed * 17);
        let guard = 0;
        while (!m.complete && guard++ < 200) playBall(m, 'RCB', GOOD_PLAYER, rng);
        expect(m.complete, sc.id).toBe(true);
        const r = scoreScenario(sc, m);
        expect(r.stars).toBeGreaterThanOrEqual(0);
        expect(r.stars).toBeLessThanOrEqual(3);
      }
    }
  });
});
