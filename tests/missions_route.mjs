// Walks the stealth routes of the missions on foot (guards off), to prove a player can get there.
import { launch, openGame, sleep } from './lib.mjs';
const { browser, page } = await launch({ width: 1000, height: 640 });
let bad = 0;
const ok = (c, t) => { console.log((c ? 'ok   ' : 'FAIL ') + t); if (!c) bad++; };
const ev = (fn, arg) => page.evaluate(fn, arg);
const W = (hero, x, y, z) => ev(([hero, x, y, z]) => { const e = window.__game.heroes.get(hero).root.matrixWorld.elements; const X = x, Y = z, Z = -y; return { x: e[0] * X + e[4] * Y + e[8] * Z + e[12], y: e[1] * X + e[5] * Y + e[9] * Z + e[13], z: e[2] * X + e[6] * Y + e[10] * Z + e[14] }; }, [hero, x, y, z]);
const pos = () => ev(() => { const p = window.__game.player.body.position; return { x: p.x, y: p.y, z: p.z }; });
const local = (hero) => ev((hero) => { const g = window.__game, m = g.heroes.get(hero).root.matrixWorld.clone().invert().elements, p = g.player.body.position; const x = m[0] * p.x + m[4] * p.y + m[8] * p.z + m[12], y = m[1] * p.x + m[5] * p.y + m[9] * p.z + m[13], z = m[2] * p.x + m[6] * p.y + m[10] * p.z + m[14]; return [+x.toFixed(1), +(-z).toFixed(1), +y.toFixed(2)]; }, hero);
const go = async (hero, pts, run = false) => { for (const [x, y, z] of pts) { const w = await W(hero, x, y, z ?? 0); await ev(([x, z, run]) => window.__game.bot.walkTo(x, z, { run, timeout: 25, tol: 0.45 }), [w.x, w.z, run]); console.log('   at', JSON.stringify(await local(hero)), 'wanted', x, y); } };
const start = (id) => ev((id) => { const m = window.__game.service('missions'); m.stop(); m.unlock(id); void m.start(id, { skip: true }); }, id);
const state = () => ev(() => { const m = window.__game.service('missions'); return { s: m.state, goal: m.ctx?.goal?.label ?? null, prompt: window.__game.interact.current?.id ?? null }; });
const until = async (f, secs) => { for (let i = 0; i < secs * 5; i++) { const s = await state(); if (f(s)) return s; await sleep(200); } return null; };
try {
  await openGame(page, { freeze: 1, missions: 1, t: 12, w: 'clear', q: 'low', at: '27,-86' });
  const which = process.argv[2] ?? 'paper,rounds';
  if (which.includes('paper')) {
    await start('paper');
    await until((s) => s.s === 'play', 30);
    await ev(() => (window.__game.service('missions').ctx.data.watch.on = false));
    const t0 = Date.now();
    await go('nab', [[-11.6, 14], [-11.6, 18.4], [-11.6, 21], [-12.2, 21], [-12.2, 27.8], [-6.5, 27.8], [-6.5, 21], [-9, 20.6], [-14.4, 20.6], [-14.4, 39.4], [-16.6, 39.4]]);
    const l = await local('nab');
    ok(l[2] > 3.5, `paper: the stairs lead to the upper floor (${l})`);
    const r = await until((s) => s.goal === 'Desk', 6);
    ok(!!r, `paper: the chamber door is reached on foot in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
    await go('nab', [[-18.6, 39.0]]);
    const q = await until((s) => s.prompt?.startsWith('ms:'), 5);
    ok(!!q, `paper: the desk prompt shows (${JSON.stringify(await state())})`);
    await page.screenshot({ path: 'tmp/missions/shots/route_paper_desk.jpg', type: 'jpeg', quality: 70 });
  }
  if (which.includes('rounds')) {
    await start('rounds');
    await until((s) => s.s === 'play', 30);
    await ev(() => (window.__game.service('missions').ctx.timeLeft = 0.5));
    const b = await until((s) => s.goal === 'Desk' || s.goal === 'Washroom', 20);
    ok(!!b, `rounds: phase B (${b?.goal})`);
    await ev(() => (window.__game.service('missions').ctx.data.watch.on = false));
    console.log('   start', JSON.stringify(await local('ah_hostel')));
    await go('ah_hostel', [[-0.75, 13.8], [-0.75, 12.0], [-26.5, 11.9], [-27.9, 12.4], [-28.3, 17.2]], true);
    await page.screenshot({ path: 'tmp/missions/shots/route_rounds_wash.jpg', type: 'jpeg', quality: 70 });
    const l = await local('ah_hostel');
    ok(l[0] < -27 && l[1] > 15, `rounds: the washroom is reached on foot (${l}) ${JSON.stringify(await state())}`);
  }
} finally { await browser.close(); }
console.log(bad ? `${bad} FAILED` : 'ALL PASSED');
process.exit(bad ? 1 : 0);
