// Are the scene lines of a mission spoken? Plays an opening scene in full and listens.  node tests/missions_voice.mjs [id]
import { launch, openGame, sleep } from './lib.mjs';
const id = process.argv[2] ?? 'fk';
const { browser, page, logs } = await launch({ width: 900, height: 600 });
let bad = 0;
const ok = (c, t) => { console.log((c ? 'ok   ' : 'FAIL ') + t); if (!c) bad++; };
try {
  await openGame(page, { freeze: 1, missions: 1, start: 1, touch: 1, t: 12, w: 'clear', q: 'low', at: '27,-86' });
  await sleep(1200);
  await page.locator('[data-skip], [data-go]').first().click();
  await page.waitForFunction(() => window.__game.service('audio')?.context?.state === 'running' && window.__game.service('voice').count > 0, null, { timeout: 20000 });
  console.log('clips:', await page.evaluate(() => window.__game.service('voice').count));
  await page.evaluate((id) => { const m = window.__game.service('missions'); m.reset(); m.unlock(id); void m.start(id); window.__subs = []; window.__game.events.on('say', (s) => window.__subs.push(s.who + ': ' + s.text)); }, id);
  const heard = new Map();
  for (let i = 0; i < 240; i++) {
    const s = await page.evaluate(() => ({ sp: window.__game.service('voice').speaking, st: window.__game.service('missions').state }));
    if (s.sp) heard.set(s.sp.text, `${s.sp.who} [${s.sp.voice}]`);
    if (s.st === 'play') break;
    await sleep(250);
  }
  const subs = await page.evaluate(() => window.__subs);
  for (const line of subs) { const t = line.slice(line.indexOf(': ') + 2); console.log(heard.has(t) ? ' spoken ' : ' SILENT ', line.slice(0, 90)); }
  ok(subs.length > 3, `${subs.length} lines in the scene`);
  ok(heard.size >= subs.length - 2, `${heard.size} of ${subs.length} were heard`);
  const errs = logs.filter((l) => /pageerror|\[error\]/.test(l) && !/favicon|404/.test(l));
  ok(!errs.length, `no errors ${errs.slice(0, 3).join(' | ')}`);
} finally { await browser.close(); }
console.log(bad ? `${bad} FAILED` : 'ALL PASSED');
process.exit(bad ? 1 : 0);
