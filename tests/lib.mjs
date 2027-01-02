// Shared Playwright helpers: launch system Chrome headless with the GPU on, open the game, wait for boot.
import { chromium } from 'playwright-core';

export const BASE = process.env.GAME_URL || 'http://127.0.0.1:5173/';

export async function launch({ width = 1600, height = 900, headless = true, touch = false } = {}) {
  const browser = await chromium.launch({
    channel: 'chrome',
    headless,
    args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-webgl', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--autoplay-policy=no-user-gesture-required'],
  });
  const ctx = await browser.newContext(
    touch
      ? { viewport: { width, height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' }
      : { viewport: { width, height }, deviceScaleFactor: 1 },
  );
  const page = await ctx.newPage();
  // Several builders save files while tests run. The dev server would tell this page to reload in the middle
  // of a test, so the page's hot-reload socket is replaced by a silent one: a test sees one consistent game.
  await page.routeWebSocket(/.*/, () => {});
  const logs = [];
  page.on('console', (m) => {
    const t = m.type();
    if (t === 'error' || t === 'warning') logs.push(`[${t}] ${m.text()}`);
  });
  page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
  return { browser, page, logs };
}

/** Open the game with query params and wait until it has booted. */
export async function openGame(page, params = {}, timeout = 90000) {
  // tests and screenshots want the whole campus in place, not models still arriving (the real game loads far ones in the background)
  if (!('load' in params)) params = { ...params, load: 'all' };
  const qs = new URLSearchParams(params).toString();
  await page.goto(BASE + (qs ? '?' + qs : ''), { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__ready === true || window.__error, null, { timeout });
  const err = await page.evaluate(() => window.__error || null);
  if (err) throw new Error('game failed to boot: ' + err);
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
