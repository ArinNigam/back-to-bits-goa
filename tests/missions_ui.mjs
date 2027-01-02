// Pictures of the story's own screens: the start marker, the Story list, the call card. node tests/missions_ui.mjs [phone]
import { launch, openGame, sleep } from './lib.mjs';
const PHONE = process.argv.includes('phone');
const { browser, page, logs } = await launch(PHONE ? { width: 844, height: 390 } : { width: 1280, height: 800 });
const ev = (fn, arg) => page.evaluate(fn, arg);
const shot = (n) => page.screenshot({ path: `tmp/missions/shots/ui_${n}${PHONE ? '_phone' : ''}.jpg`, type: 'jpeg', quality: 75 });
let bad = 0;
const ok = (c, t) => { console.log((c ? 'ok   ' : 'FAIL ') + t); if (!c) bad++; };
try {
  await openGame(page, { freeze: 1, missions: 1, t: 7.6, w: 'clear', q: PHONE ? 'low' : 'medium' });
  await ev(() => window.__game.service('missions').reset());
  await sleep(1500);
  const m = await ev(() => { const g = window.__game, h = g.heroes.get('ah_hostel'); if (!h) return null; const e = h.root.matrixWorld.elements; const X = -0.75, Y = 3.62, Z = -11.9; return { x: e[0] * X + e[4] * Y + e[8] * Z + e[12], y: e[1] * X + e[5] * Y + e[9] * Z + e[13], z: e[2] * X + e[6] * Y + e[10] * Z + e[14] }; });
  ok(!!m, 'hostel loaded');
  await ev((m) => window.__game.bot.teleport(m.x + 2.5, m.z, m.y, -1.57), m);
  await sleep(1200); await shot('marker');
  await ev((m) => window.__game.bot.teleport(m.x + 0.4, m.z, m.y, -1.57), m);
  await sleep(700);
  const p = await ev(() => window.__game.interact.current?.id);
  ok(p === 'missions:start', `the start prompt shows at the marker (${p})`);
  await shot('prompt');
  await ev(() => { const m = window.__game.service('missions'); ['tut', 'fk', 'paper', 'budget'].forEach((id) => m.unlock(id)); });
  await ev(() => window.__game.service('ui').open('missions'));
  await sleep(900); await shot('story');
  ok(await ev(() => !!document.querySelector('.ms-list, .ms-story, #missions, [data-modal="missions"]')), 'the Story list opens');
  console.log(await ev(() => [...document.querySelectorAll('.bu-modal:not([hidden]) li, .bu-modal:not([hidden]) .ms-row')].slice(0, 12).map((e) => e.textContent.replace(/\s+/g, ' ').slice(0, 90))));
  const errs = logs.filter((l) => /pageerror|\[error\]/.test(l) && !/favicon|404/.test(l));
  ok(!errs.length, `no errors ${errs.slice(0, 3).join(' | ')}`);
} finally { await browser.close(); }
console.log(bad ? `${bad} FAILED` : 'ALL PASSED');
