import { Game } from './game/game';
import './ui/styles.css';

const canvas = document.getElementById('scene') as HTMLCanvasElement;
const ui = document.getElementById('ui') as HTMLElement;

const boot = document.getElementById('boot');

try {
  const game = new Game(canvas, ui);
  // Used by the headless browser test.
  (window as unknown as { __game: Game }).__game = game;
  // Remove the loading screen after the first frames.
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      boot?.classList.add('gone');
      setTimeout(() => boot?.remove(), 400);
    }),
  );
} catch (err) {
  boot?.remove();
  ui.innerHTML = `<div class="screen solid"><div class="inner"><h2 class="head">This device cannot show the 3D game</h2><p class="sub">The browser could not start WebGL. Try another browser, or turn on hardware acceleration in the browser settings.</p></div></div>`;
  throw err;
}
