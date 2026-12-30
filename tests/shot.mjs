// Take screenshots of the running game.
//   node tests/shot.mjs out.png "at=-40,20&t=9&yaw=30&pitch=15&dist=8&q=high" [waitMs] [WxH]
import { launch, openGame, sleep } from './lib.mjs';

const [out = 'screenshots/shot.png', query = '', waitMs = '2500', size = '1600x900'] = process.argv.slice(2);
const [width, height] = size.split('x').map(Number);
const { browser, page, logs } = await launch({ width, height });
try {
  const params = Object.fromEntries(new URLSearchParams(query));
  if (!('freeze' in params)) params.freeze = '1';
  await openGame(page, params);
  await sleep(Number(waitMs));
  const info = await page.evaluate(() => {
    const g = window.__game;
    const r = g.renderer.info;
    const p = g.player.body.position;
    return { fps: Math.round(g.fps), calls: r.render.calls, tris: r.render.triangles, pos: [p.x, p.y, p.z].map((v) => +v.toFixed(2)), grounded: g.player.body.grounded, tier: g.quality.tier };
  });
  await page.screenshot({ path: out });
  console.log(JSON.stringify(info));
} finally {
  if (logs.length) console.log('console:\n' + [...new Set(logs)].slice(0, 30).join('\n'));
  await browser.close();
}
