// A phone takes the graphics context away when memory is tight or the tab sat in the background. three.js
// rebuilds everything when the browser hands it back, so the game carries on; if it does not come back within
// a few seconds the player gets a friendly way out instead of a frozen or black picture.
import type { Game } from '../../core/game';
import { html } from './dom';

export function watchContext(game: Game, root: HTMLElement): void {
  const canvas = game.canvas;
  let el: HTMLElement | null = null;
  let timer = 0;
  const hide = (): void => {
    clearTimeout(timer);
    el?.remove();
    el = null;
  };
  const show = (): void => {
    if (el) return;
    el = html(`<section class="bu-lost" role="alertdialog" aria-label="Picture lost"><div class="bu-panel">
      <h2>The picture went away</h2><p>Your phone took the graphics memory back. Your places and album are saved.</p>
      <button type="button" class="bu-btn big">Tap to reload</button></div></section>`);
    el.querySelector('button')!.addEventListener('click', () => location.reload());
    root.appendChild(el);
  };
  canvas.addEventListener('webglcontextlost', (e) => {
    // (three.js also does this: without it the browser never gives the context back)
    e.preventDefault();
    clearTimeout(timer);
    timer = window.setTimeout(show, 2500);
  });
  canvas.addEventListener('webglcontextrestored', () => {
    hide();
    // sizes and the shadow map are rebuilt by three.js; the drawing buffer wants its size again
    requestAnimationFrame(() => game.resize());
  });
}
