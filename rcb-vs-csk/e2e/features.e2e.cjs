// Headless browser test for venues, DRS reviews and scenarios.
// Run with: npm run e2e
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { startServer, GL_ARGS } = require('./server.cjs');

const OUT = process.env.OUT || path.join(__dirname, 'out');
let failed = false;
function fail(msg) {
  console.error('FAIL: ' + msg);
  failed = true;
}

async function newPage(browser, url) {
  const page = await browser.newPage({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 1, hasTouch: true });
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push('page error: ' + e.message));
  await page.goto(url);
  await page.waitForFunction(() => window.__game && window.__game.info().state === 'menu');
  return { page, errors };
}

const info = (page) => page.evaluate(() => window.__game.info());
const until = (page, fn, arg, timeout = 180000) => page.waitForFunction(fn, arg, { timeout, polling: 50 });

/** Bats with a very early tap (a sure miss) so that the ball can hit the pad. */
async function batUntilOffer(page, maxBalls) {
  await page.evaluate(() => {
    const g = window.__game;
    window.__tapped = -1;
    g.onStep = () => {
      const i = g.info();
      if (i.state === 'ball' && i.canSwing && i.ballDist !== null && i.ballDist < 7.5 && window.__tapped !== i.ballsBowled) {
        window.__tapped = i.ballsBowled;
        const c = document.getElementById('scene');
        c.dispatchEvent(new PointerEvent('pointerdown', { clientX: i.batter.x, clientY: i.batter.y + i.labelRadius, pointerId: 1, bubbles: true }));
      }
    };
  });
  for (let n = 0; n < 400; n++) {
    const i = await info(page);
    if (i.state === 'reviewOffer' && i.offer && i.offer.userDecides) return i;
    if (i.state === 'end' || i.state === 'break' || i.ballsBowled > maxBalls) return null;
    await page.waitForTimeout(100);
  }
  return null;
}

async function bowlUntilOffer(page, maxBalls) {
  for (let n = 0; n < 1500; n++) {
    const i = await info(page);
    if (i.state === 'reviewOffer' && i.offer && i.offer.userDecides) return i;
    if (i.state === 'end' || i.ballsBowled > maxBalls) return null;
    if (i.state === 'pickBowler') await page.click('[data-bowler]:not([disabled])');
    else if (i.state === 'bowlAim' || i.state === 'bowlMeter') await page.click('[data-act="bowl"]');
    else await page.waitForTimeout(80);
  }
  return null;
}

/** Presses REVIEW and waits for the result. Checks the review count. */
async function review(page, label, shot) {
  const before = await info(page);
  const team = before.offer.team;
  const left = before.reviews[team];
  await page.click('[data-act="reviewYes"]');
  await until(page, () => window.__game.info().state === 'review');
  if (shot) {
    await until(page, (t) => window.__game.info().trackingTime >= t || window.__game.info().state !== 'review', shot.at);
    await page.evaluate(() => (window.__game.timeScale = 0));
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(OUT, shot.name) });
    await page.evaluate(() => (window.__game.timeScale = 3));
  }
  await until(page, () => ['result', 'replay', 'prepare', 'bowlAim', 'pickBowler', 'break', 'end'].includes(window.__game.info().state));
  const after = await info(page);
  const r = after.lastReview;
  if (!r) return fail(`${label}: no review result`);
  const expected = left - (r.overturned || r.umpiresCall ? 0 : 1);
  if (after.reviews && after.innings === before.innings && after.reviews[team] !== expected) fail(`${label}: reviews left ${after.reviews[team]}, expected ${expected}`);
  const panelGone = await page.evaluate(() => document.querySelector('[data-q="drs"]').classList.contains('hidden'));
  if (!panelGone) fail(`${label}: DRS panel still shows`);
  console.log(`${label}: on-field ${before.offer.onFieldOut ? 'out' : 'not out'} -> ${r.out ? 'OUT' : 'NOT OUT'}${r.overturned ? ' (changed)' : r.umpiresCall ? " (umpire's call)" : ' (stays)'}, ${team} reviews ${left} -> ${after.reviews ? after.reviews[team] : '-'}`);
  return r;
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const server = await startServer();
  const browser = await chromium.launch({ args: GL_ARGS });
  try {
    // ---------- 1. LBW review with ball tracking (you bat, Chennai, dew) ----------
    {
      const { page, errors } = await newPage(browser, server.url + '?test=1');
      await page.click('[data-opt="overs:5"]');
      await page.click('[data-opt="first:bat"]');
      await page.click('[data-opt="venue:chennai"]');
      await page.click('[data-opt="dew:on"]');
      await page.click('[data-act="start"]');
      await page.click('[data-shot="defend"]');
      await page.evaluate(() => {
        const g = window.__game;
        g.timeScale = 4;
        g.debugUmpire = 'out';
        g.debugSpec = { kind: 'pace', variation: 'stock', length: 4.2, aimX: 0, swing: 0, cut: 0, noBall: false };
      });
      const i = await batUntilOffer(page, 12);
      if (!i) fail('LBW: no review offer while batting');
      else {
        if (i.venue !== 'chennai') fail('venue is not Chennai');
        if (i.offer.kind !== 'lbw' || !i.offer.onFieldOut || i.offer.team !== 'RCB') fail(`LBW: wrong offer ${JSON.stringify(i.offer)}`);
        await page.screenshot({ path: path.join(OUT, 'phone-drs-offer.png') });
        await review(page, 'LBW review (RCB bat)', { at: 4.6, name: 'phone-drs-tracking.png' });
      }
      // Caught-behind review: a ball just outside off, a sure miss, and a forced "out".
      await page.click('[data-shot="ground"]');
      await page.evaluate(() => {
        const g = window.__game;
        g.debugSpec = { kind: 'pace', variation: 'stock', length: 5.5, aimOff: 0.33, swing: 0, cut: 0, noBall: false };
      });
      let cb = null;
      for (let k = 0; k < 4 && !cb; k++) {
        const j = await batUntilOffer(page, 29);
        if (!j) break;
        if (j.offer.kind === 'caughtBehind') {
          cb = j;
          await review(page, 'Caught-behind review (RCB bat)', null);
        } else await page.click('[data-act="reviewNo"]');
      }
      if (!cb) console.log('Note: no caught-behind appeal while batting (the ball hit the pad each time)');
      // Finish the innings fast and check dew in the second innings.
      await page.evaluate(() => {
        const g = window.__game;
        g.debugUmpire = null;
        g.debugSpec = null;
        g.timeScale = 10;
      });
      await until(page, () => ['break', 'end'].includes(window.__game.info().state), 400000);
      const brk = await page.evaluate(() => document.querySelector('.dewnote')?.textContent ?? '');
      if (!/Dew/.test(brk)) fail('innings break has no dew note');
      await page.click('[data-act="next"]');
      await until(page, () => window.__game.info().innings === 2);
      const i2 = await info(page);
      if (!i2.dew) fail('no dew in the second innings');
      const tag = await page.evaluate(() => !!document.querySelector('.tag.dew'));
      if (!tag) fail('no DEW tag on the scoreboard');
      if (errors.length) fail('console errors:\n  ' + errors.join('\n  '));
      await page.close();
    }

    // ---------- 2. Reviews when you bowl (forced not-out decisions) ----------
    {
      const { page, errors } = await newPage(browser, server.url + '?test=1');
      await page.click('[data-opt="overs:5"]');
      await page.click('[data-opt="first:bowl"]');
      await page.click('[data-opt="venue:bengaluru"]');
      await page.click('[data-act="start"]');
      await page.evaluate(() => {
        const g = window.__game;
        g.timeScale = 4;
        g.debugUmpire = 'notOut';
        g.debugAiTiming = 6;
        g.debugSpec = { length: 4.2, aimX: 0, noBall: false, swing: 0 };
      });
      let done = 0;
      for (let k = 0; k < 2; k++) {
        const i = await bowlUntilOffer(page, 30);
        if (!i) break;
        if (i.offer.onFieldOut || i.offer.team !== 'RCB') fail(`bowling: wrong offer ${JSON.stringify(i.offer)}`);
        const shot = i.offer.kind === 'caughtBehind' ? null : { at: 4.6, name: 'phone-drs-tracking-bowl.png' };
        await review(page, `${i.offer.kind} review (RCB bowl)`, shot);
        done++;
      }
      if (!done) fail('no review offer while bowling');
      if (errors.length) fail('console errors:\n  ' + errors.join('\n  '));
      await page.close();
    }

    // ---------- 3. Scenarios ----------
    {
      const { page, errors } = await newPage(browser, server.url + '?test=1');
      await page.click('[data-act="scenarios"]');
      const cards = await page.evaluate(() => document.querySelectorAll('[data-scenario]').length);
      if (cards !== 7) fail(`expected 7 scenario cards, got ${cards}`);
      await page.screenshot({ path: path.join(OUT, 'phone-scenarios.png') });
      for (const id of ['last-over', 'defend-12']) {
        await page.click(`[data-scenario="${id}"]`);
        await until(page, (x) => window.__game.info().scenario === x, id);
        const s0 = await info(page);
        await page.evaluate(() => {
          const g = window.__game;
          g.timeScale = 6;
          let n = 0;
          g.onStep = () => {
            const i = g.info();
            if (!i.userBats) return;
            if (i.canSwing && i.inZone) g.sim.swing('loft', [0, 0.5, -0.5, 1.0][n++ % 4]);
            if (i.canRun && i.runHint === 'safe') g.sim.callRun();
          };
        });
        for (let n = 0; n < 2000; n++) {
          const i = await info(page);
          if (i.state === 'end') break;
          if (i.state === 'pickBowler') await page.click('[data-bowler]:not([disabled])');
          else if (i.state === 'bowlAim' || i.state === 'bowlMeter') await page.click('[data-act="bowl"]');
          else if (i.state === 'reviewOffer' && i.offer && i.offer.userDecides) await page.click('[data-act="reviewNo"]');
          else await page.waitForTimeout(100);
        }
        const end = await info(page);
        const shown = await page.evaluate(() => ({ head: document.querySelector('.screen .head')?.textContent ?? '', stars: document.querySelector('.big-stars') !== null }));
        if (end.state !== 'end' || !shown.stars) fail(`${id}: no scenario result screen`);
        if (!(id in end.stars)) fail(`${id}: stars not saved`);
        if (s0.legalBalls < 100) fail(`${id}: scenario did not start at the right ball (${s0.legalBalls})`);
        console.log(`Scenario ${id}: ${end.result} -> ${end.stars[id]} stars (${shown.head})`);
        await page.screenshot({ path: path.join(OUT, `phone-scenario-${id}.png`) });
        await page.evaluate(() => (window.__game.onStep = null));
        await page.click('[data-act="scenarios"]');
      }
      await page.reload();
      await page.waitForFunction(() => window.__game && window.__game.info().state === 'menu');
      const kept = await page.evaluate(() => window.__game.info().stars);
      if (!('last-over' in kept) || !('defend-12' in kept)) fail('scenario stars were not kept after a reload');
      if (errors.length) fail('console errors:\n  ' + errors.join('\n  '));
      await page.close();
    }
    if (!failed) console.log('PASS');
    else process.exitCode = 1;
  } catch (e) {
    fail(e.stack || String(e));
    process.exitCode = 1;
  } finally {
    await browser.close();
    server.stop();
  }
})();
