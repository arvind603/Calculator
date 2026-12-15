# RCB vs CSK

A 3D cricket game for the browser. You play as Royal Challengers Bengaluru. The computer plays as Chennai Super Kings.
It works with touch (phone) and with mouse and keyboard (desktop). There is no backend.

Built with Vite, TypeScript and Three.js.

## Run

```
npm install
npm run dev        # open the URL that Vite prints (use the Network URL on a phone)
npm run build      # production build in dist/
npm run preview    # serve the production build
```

## Tests

```
npm test           # unit tests for the simulation (90 tests)
npm run balance    # balance check: a bot plays many matches and prints runs per over
npm run e2e        # headless browser tests: full matches, a super over, DRS reviews, scenarios, nets, resume, layouts
npm run screenshots  # saves screenshots at 390 x 780, 844 x 390 (phone landscape) and 1280 x 720 in e2e/out
```

The browser tests need Playwright with Chromium (`npx playwright install chromium`).

## Controls

Batting
- Tap when the ball is in the lit zone on the pitch (after the bounce, about 2 m in front of the bat).
- The place you tap around the batter is the direction. For a right-hander: left = off side, right = leg side,
  below = straight, above = behind. This is mirrored for a left-hander. You can also put a finger on the batter and swipe.
- Select Defend, Ground or Loft before the ball. A tap on the batter is a defensive block.
- Early timing sends the ball to the leg side. Late timing sends it to the off side.
- Press RUN to run. Green = safe, amber = tight, red = danger.
- Keyboard: arrows aim, Space swings, Z / X / C select the shot type, R runs.

Bowling
- Select the bowler for each over.
- Select a variation, tap the pitch for line and length (or use the arrows), press BOWL, then stop the meter.
- The dark red end of the meter is a no-ball.
- Select the field: Attack, Balanced or Defend. The fielders move at once.

Reviews: D = review, A = accept.

Other: P or Esc = pause, M = sound.

## Features

- **Nets.** Five short lessons teach batting: timing, off side, leg side, lofted shots and running. The coach card shows the next step. Slow motion is on for new players. Pace or spin.
- **Continue a match.** The game saves the match after each ball. After a reload, or if the phone closes the tab, the menu shows "Continue your match".
- **Faster play.** Tap the screen after a ball to go on at once, or tap during a replay to end it. Settings: replays (all, wickets only, off), game speed (normal, fast), sound, vibration, field map.
- **Aiming.** The length areas (yorker to bouncer) show on the pitch, and the target shows in words ("Good length · off stump"). Drag your finger to move the target. The camera keeps the whole pitch clear of the controls, also on a phone held sideways.
- **Play again** starts a new match with the same settings.

- **Grounds.** Bengaluru has short boundaries and a flat pitch: high scores. Chennai has a big ground and a slow, dry pitch: spin turns more, the ball comes on slower and lower. Each ground has its own crowd colours.
- **Dew.** With dew on, the ball gets wet in the second innings. Spin and swing drop, the bowlers lose some control, and the ball runs faster on the grass. Chasing is easier, so the choice to bat or bowl first matters.
- **LBW from the ball path.** The game finds where the ball hits the pad and where it would go. The on-field umpire makes a decision with a small error.
- **DRS reviews.** After an appeal for LBW or a catch behind, the team that the decision goes against can review it. Each team has 2 reviews in each innings (1 in a super over). LBW reviews show ball tracking (pitching, impact, wickets, with umpire's call). Catch-behind reviews show a slow replay with edge detection. The computer captain also reviews.
- **Scenarios.** 7 short challenges from real match positions (last-over finish, two-over chase, tail-end hero, super over, defend 12, death overs, spin squeeze). A win gives one star, and each extra goal gives one more. Your best stars are saved.

- Field map (top right): fielders, batters and the ball. Use it to find the gaps.
- Field settings for your bowling. The computer's captain also changes the field with the match situation.
- A tied match goes to a super over (one over each, two wickets).
- Milestone notices: fifty, hundred, hat-trick.
- Your settings, your XI, your records and your scenario stars stay in the browser (local storage).

## Structure

```
src/sim/     Match simulation. No rendering or DOM code. Fully unit-tested.
  match.ts     T20 rules: scoring, overs, strike, quotas, free hits, chase
  delivery.ts  Ball flight
  shot.ts      Timing, direction, edges, misses
  fielding.ts  Ball path after the bat, fielders, catches, throws
  ballsim.ts   Real-time simulation of one ball (also running and run outs)
  ai.ts        Computer batting, bowling and captaincy
  field.ts     Ground geometry and field settings
  squads.ts    IPL 2026 squads
  venue.ts     Grounds and conditions (dew)
  drs.ts       LBW criteria, on-field umpire, reviews
  scenarios.ts Scenario mode
  autoplay.ts  Bot player for tests and the balance check
src/render/  Three.js scene: stadium, player figures, poses, effects, cameras, replays
src/game/    Game flow, input, sound and saved records
src/ui/      HUD, menus, scorecards, wagon wheel
tests/       Unit tests
e2e/         Headless browser test and screenshot script
```

## Notes

- Player ratings are for game balance only.
- Kits use team colours only. There are no logos, sponsor marks or brand names.
