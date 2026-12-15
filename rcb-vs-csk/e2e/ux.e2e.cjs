// Headless browser test for the user experience: loading screen, menu layout, settings,
// nets lessons, resume after a reload, tap to go on, rematch, and aiming in landscape.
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
const info = (page) => page.evaluate(() => window.__game.info());
const until = (page, fn, arg, timeout = 240000) => page.waitForFunction(fn, arg, { timeout, polling: 50 });

async function open(browser, url, w, h) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, hasTouch: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push('page error: ' + e.message));
  await page.goto(url);
  await page.waitForFunction(() => window.__game && window.__game.info().state === 'menu');
  return { ctx, page, errors };
}

/** True if the element is fully inside the window and nothing covers its centre. */
async function visible(page, sel) {
  return page.evaluate((s) => {
    const n = document.querySelector(s);
    if (!n) return false;
    const r = n.getBoundingClientRect();
    if (r.top < 0 || r.bottom > innerHeight + 1 || r.left < 0 || r.right > innerWidth + 1) return false;
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !!hit && (hit === n || n.contains(hit));
  }, sel);
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const server = await startServer();
  const browser = await chromium.launch({ args: GL_ARGS });
  try {
    // ---------- Menu, boot screen, settings (phone portrait and landscape) ----------
    for (const [name, w, h] of [['phone', 390, 780], ['landscape', 844, 390]]) {
      const { ctx, page, errors } = await open(browser, server.url + '?test=1', w, h);
      await page.waitForTimeout(700);
      if (await page.evaluate(() => !!document.getElementById('boot'))) fail(`${name}: loading screen did not go away`);
      if (!(await visible(page, '[data-act="start"]'))) fail(`${name}: START MATCH is not visible without scrolling`);
      if (!(await visible(page, '[data-act="nets"].banner-card'))) fail(`${name}: no "learn in the nets" card for a new player`);
      await page.screenshot({ path: path.join(OUT, `ux-${name}-menu.png`) });
      if (name === 'phone') {
        await page.click('[data-act="settings"]');
        await page.click('[data-set="replays:off"]');
        await page.click('[data-set="speed:fast"]');
        await page.screenshot({ path: path.join(OUT, `ux-${name}-settings.png`) });
        await page.click('[data-act="closeSheet"]');
        await page.reload();
        await page.waitForFunction(() => window.__game && window.__game.info().state === 'menu');
        const st = (await info(page)).settings;
        if (st.replays !== 'off' || st.speed !== 'fast') fail(`settings were not kept: ${JSON.stringify(st)}`);
        await page.evaluate(() => localStorage.clear());
      }
      if (errors.length) fail(`${name} console errors:\n  ` + errors.join('\n  '));
      await ctx.close();
    }

    // ---------- Nets lessons ----------
    {
      const { ctx, page, errors } = await open(browser, server.url + '?test=1', 390, 780);
      await page.click('[data-act="nets"].banner-card');
      await until(page, () => !!window.__game.info().nets);
      await page.waitForTimeout(600);
      await page.screenshot({ path: path.join(OUT, 'ux-phone-nets.png') });
      // A player model: taps in the zone toward the side that the lesson asks for, and runs on green.
      await page.evaluate(() => {
        const g = window.__game;
        g.timeScale = 5;
        const canvas = document.getElementById('scene');
        let tapped = -1;
        g.onStep = () => {
          const i = g.info();
          if (!i.nets) return;
          if (i.state === 'ball' && i.canSwing && i.inZone && tapped !== i.nets.balls) {
            tapped = i.nets.balls;
            const leg = i.strikerHand === 'R' ? 1 : -1; // screen right is leg side for a right-hander
            const step = i.nets.step;
            const dir = step === 1 ? -leg : step === 2 ? leg : [0, 0.7, -0.7][i.nets.balls % 3];
            const r = i.labelRadius;
            canvas.dispatchEvent(new PointerEvent('pointerdown', { clientX: i.batter.x + dir * r, clientY: i.batter.y + r * 0.7, pointerId: 1, bubbles: true }));
          }
          if (i.canRun && i.runHint === 'safe') document.querySelector('[data-q="run"]').dispatchEvent(new PointerEvent('pointerdown', { pointerId: 2, bubbles: true, cancelable: true }));
        };
      });
      const t0 = Date.now();
      let last = -1;
      while (Date.now() - t0 < 6 * 60 * 1000) {
        const i = await info(page);
        if (i.nets.step !== last) {
          last = i.nets.step;
          console.log(`Nets: lesson ${i.nets.step + 1} after ${i.nets.balls} balls`);
        }
        if (i.nets.step >= 5) break;
        await page.waitForTimeout(250);
      }
      const end = await info(page);
      if (end.nets.step < 5) fail(`nets lessons not finished (step ${end.nets.step + 1} after ${end.nets.balls} balls)`);
      else {
        await page.waitForTimeout(400);
        await page.screenshot({ path: path.join(OUT, 'ux-phone-nets-done.png') });
        const coach = await page.evaluate(() => document.querySelector('.coach-title')?.textContent ?? '');
        if (!/ready/i.test(coach)) fail(`coach does not say the player is ready: "${coach}"`);
      }
      if (end.legalBalls !== 0 || end.score !== 0) fail('the nets changed the match score');
      await page.evaluate(() => (window.__game.onStep = null));
      await page.click('[data-act="pause"]');
      await page.click('[data-act="quit"]');
      const card = await page.evaluate(() => !!document.querySelector('[data-act="nets"].banner-card'));
      if (card && end.nets.step >= 5) fail('"learn in the nets" card still shows after the lessons');
      if (errors.length) fail('nets console errors:\n  ' + errors.join('\n  '));
      await ctx.close();
    }

    // ---------- Resume after a reload, tap to go on, rematch ----------
    {
      const { ctx, page, errors } = await open(browser, server.url + '?test=1', 390, 780);
      await page.click('[data-opt="overs:2"]');
      await page.click('[data-opt="first:bat"]');
      await page.click('[data-act="start"]');
      await page.evaluate(() => {
        const g = window.__game;
        g.timeScale = 3;
        g.onStep = () => {
          const i = g.info();
          if (i.canSwing && i.inZone) g.sim.swing('ground', 0.4);
        };
      });
      // Tap to go on: the result pause ends at once.
      await until(page, () => window.__game.info().state === 'result');
      await page.evaluate(() => (window.__game.timeScale = 1));
      await page.waitForTimeout(450);
      await page.mouse.click(195, 300);
      await page.waitForTimeout(150);
      const after = (await info(page)).state;
      if (after === 'result') fail('a tap did not end the pause after the ball');
      await page.evaluate(() => (window.__game.timeScale = 3));
      await until(page, () => window.__game.info().legalBalls >= 3 && window.__game.info().state === 'prepare');
      const before = await info(page);
      await page.reload();
      await page.waitForFunction(() => window.__game && window.__game.info().state === 'menu');
      if (!(await visible(page, '[data-act="resumeMatch"]'))) fail('no "Continue your match" card after a reload');
      await page.screenshot({ path: path.join(OUT, 'ux-phone-resume.png') });
      await page.click('[data-act="resumeMatch"]');
      await until(page, () => ['prepare', 'ball'].includes(window.__game.info().state));
      const res = await info(page);
      if (res.legalBalls !== before.legalBalls || res.score !== before.score || res.wickets !== before.wickets)
        fail(`resumed state is wrong: ${res.score}/${res.wickets} after ${res.legalBalls} balls, expected ${before.score}/${before.wickets} after ${before.legalBalls}`);
      else console.log(`Resume: ${res.score}/${res.wickets} after ${res.legalBalls} balls, same as before the reload`);
      // Finish the match fast, then press PLAY AGAIN.
      await page.evaluate(() => {
        const g = window.__game;
        g.timeScale = 10;
        g.onStep = () => {
          const i = g.info();
          if (i.canSwing && i.inZone) g.sim.swing('loft', 0.3);
        };
      });
      for (let n = 0; n < 3000; n++) {
        const i = await info(page);
        if (i.state === 'end') break;
        if (i.state === 'break') await page.click('[data-act="next"]');
        else if (i.state === 'pickBowler') await page.click('[data-bowler]:not([disabled])');
        else if (i.state === 'bowlAim' || i.state === 'bowlMeter') await page.click('[data-act="bowl"]');
        else if (i.state === 'reviewOffer' && i.offer && i.offer.userDecides) await page.click('[data-act="reviewNo"]');
        else if (i.state === 'tie') await page.click('[data-act="superover"]');
        else await page.waitForTimeout(80);
      }
      const resumeLeft = await page.evaluate(() => localStorage.getItem('rcb-vs-csk-resume-v1'));
      if (resumeLeft) fail('the saved match was not cleared at the end of the match');
      await page.evaluate(() => (window.__game.onStep = null));
      await page.click('[data-act="rematch"]');
      await until(page, () => window.__game.info().innings === 1 && window.__game.info().legalBalls === 0 && window.__game.info().state !== 'end');
      if (errors.length) fail('resume console errors:\n  ' + errors.join('\n  '));
      await ctx.close();
    }

    // ---------- Aiming in landscape: every length can be tapped ----------
    {
      const { ctx, page, errors } = await open(browser, server.url + '?test=1', 844, 390);
      await page.click('[data-opt="overs:2"]');
      await page.click('[data-opt="first:bowl"]');
      await page.click('[data-act="start"]');
      await until(page, () => window.__game.info().state === 'pickBowler');
      await page.click('[data-bowler]:not([disabled])');
      await until(page, () => window.__game.info().state === 'bowlAim');
      await page.waitForTimeout(1500);
      await page.screenshot({ path: path.join(OUT, 'ux-landscape-aim.png') });
      for (const [len, word] of [[1.6, 'Yorker'], [6.4, 'Good'], [11.3, 'Bouncer']]) {
        const pt = await page.evaluate((l) => window.__game.world.project(0, 0, -10.06 + l, innerWidth, innerHeight), len);
        const onCanvas = await page.evaluate((p) => document.elementFromPoint(p.x, p.y)?.id === 'scene', pt);
        if (!onCanvas) {
          fail(`landscape: the ${word} length is under a control (${Math.round(pt.x)}, ${Math.round(pt.y)})`);
          continue;
        }
        await page.mouse.click(pt.x, pt.y);
        await page.waitForTimeout(150);
        const text = await page.evaluate(() => document.querySelector('[data-q="aimText"]').textContent);
        if (!text.startsWith(word)) fail(`landscape: tap on the ${word} length gives "${text}"`);
      }
      if (errors.length) fail('aim console errors:\n  ' + errors.join('\n  '));
      await ctx.close();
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
