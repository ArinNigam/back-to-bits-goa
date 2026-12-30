// Open the game and evaluate an expression in the page (after it is ready). Optionally take a screenshot.
//   node tests/eval.mjs "at=14,52&q=high" "Object.keys(__game.pluginStatus)" [out.png] [waitMs]
import { launch, openGame, sleep } from './lib.mjs';

const [query = '', expr = '1', out = '', waitMs = '1500'] = process.argv.slice(2);
const { browser, page, logs } = await launch({ width: 1600, height: 900 });
try {
  const params = Object.fromEntries(new URLSearchParams(query));
  if (!('freeze' in params)) params.freeze = '1';
  await openGame(page, params);
  await sleep(Number(waitMs));
  const result = await page.evaluate(`(async () => { const g = window.__game; return (${expr}); })()`);
  console.log(typeof result === 'string' ? result : JSON.stringify(result, null, 1));
  if (out) await page.screenshot({ path: out });
} finally {
  if (logs.length) console.log('console:\n' + [...new Set(logs)].slice(0, 30).join('\n'));
  await browser.close();
}
