// Plays the story missions with a bot: each one is won, and lost the ways it can be lost, then retried.
//   WAIT=900 tmp/browser_queue.sh node tests/missions_check.mjs [ids,comma] [pics] [scenes]
// `scenes` plays the opening and ending scenes in full (slow) and takes a picture every 2.5 s of them.
import fs from 'node:fs';
import { launch, openGame, sleep } from './lib.mjs';

const args = process.argv.slice(2);
const only = args.find((a) => !['pics', 'scenes', 'phone', 'portrait'].includes(a))?.split(',') ?? null;
const PICS = args.includes('pics') || args.includes('scenes');
const SCENES = args.includes('scenes');
const PHONE = args.includes('phone');
const PORTRAIT = args.includes('portrait');
const OUT = PORTRAIT ? 'tmp/missions/shots_portrait' : PHONE ? 'tmp/missions/shots_phone' : 'tmp/missions/shots';
fs.mkdirSync(OUT, { recursive: true });
let bad = 0;
const ok = (c, t) => { console.log((c ? 'ok   ' : 'FAIL ') + t); if (!c) bad++; };
const { browser, page, logs } = await launch(PORTRAIT ? { width: 390, height: 844, touch: true } : PHONE ? { width: 844, height: 390, touch: true } : { width: 1280, height: 800 });
let shotN = 0;
const shot = async (name) => { if (PICS) await page.screenshot({ path: `${OUT}/${name}.jpg`, type: 'jpeg', quality: 72 }); };

const S = () => page.evaluate(() => {
  const m = window.__game.service('missions'), c = m.ctx, g = window.__game;
  const p = g.player.body.position;
  return { state: m.state, done: m.done, respect: m.respect, goal: c?.goal ? { x: c.goal.x, y: c.goal.y, z: c.goal.z, label: c.goal.label } : null, choice: c?.data.choice?.options ?? null, mini: !!c?.data.minigame,
    prompt: g.interact.current?.id ?? null, result: m.hud.resultOpen ? document.querySelector('.ms-res')?.className + ' | ' + document.querySelector('.ms-res p')?.textContent : null,
    obj: document.querySelector('.ms-hud > b')?.textContent, t: c?.timeLeft ?? -1, pos: [+p.x.toFixed(1), +p.y.toFixed(1), +p.z.toFixed(1)], alert: c?.data.watch?.alert ?? 0, data: Object.keys(c?.data ?? {}) };
});
const ev = (fn, arg) => page.evaluate(fn, arg);
const start = (id, skip = true) => ev(([id, skip]) => { const m = window.__game.service('missions'); m.stop(); m.unlock(id); return m.start(id, { skip }).then(() => 0) && true; }, [id, skip]);
const waitFor = async (pred, secs, what) => {
  const t0 = Date.now();
  for (;;) {
    const s = await S();
    if (pred(s)) return s;
    if (Date.now() - t0 > secs * 1000) { ok(false, `timed out waiting for ${what}: ${JSON.stringify(s)}`); return null; }
    await sleep(120);
  }
};
const tp = (x, z, y) => ev(([x, z, y]) => window.__game.bot.teleport(x, z, y), [x, z, y]);
const walk = (x, z, run = true, timeout = 40) => ev(([x, z, run, timeout]) => window.__game.bot.walkTo(x, z, { run, timeout, tol: 0.5 }), [x, z, run, timeout]);
const use = () => ev(() => window.__game.bot.press('interact'));
const pick = (i) => ev((i) => window.__game.service('missions').ctx.data.choice.pick(i), i);
const act = (a) => ev((a) => window.__game.service('missions').hud.act(a), a);
/** teleport beside the goal (a little short of it) and walk in */
const goNear = async (s, back = 1.2) => { await tp(s.goal.x + back, s.goal.z + back * 0.3, s.goal.y); await sleep(250); await walk(s.goal.x, s.goal.z, false, 8); const q = await S(); if (q.state === 'play' && q.goal?.label === s.goal.label) ok(q.pos[1] - s.goal.y < 0.5 && s.goal.y - q.pos[1] < 1.3 && Math.hypot(q.pos[0] - s.goal.x, q.pos[2] - s.goal.z) < 3.2, `the goal "${s.goal.label}" is on a floor you can stand on and walk up to (you ${q.pos}, goal ${[s.goal.x, s.goal.y, s.goal.z].map((v) => +v.toFixed(1))})`); };
const useGoal = async (what) => { const s = await waitFor((s) => s.goal, 15, what); if (!s) return; await goNear(s, 0.8); const q = await waitFor((s) => s.prompt?.startsWith('ms:'), 6, `prompt for ${what}`); if (q) await use(); await sleep(250); };
const reachGoal = async (what) => { const s = await waitFor((s) => s.goal, 15, what); if (!s) return; await goNear(s, 2.6); await sleep(300); };
const choose = async (i, what) => { const s = await waitFor((s) => s.choice, 15, `choice ${what}`); if (s) { await shot(`choice_${what}`); await pick(i); await sleep(200); } };
const sceneShots = async (name, until) => {
  for (let i = 0; i < 60; i++) {
    const s = await S();
    if (until(s)) return s;
    if (SCENES) await shot(`${name}_${String(i).padStart(2, '0')}`);
    await sleep(SCENES ? +(process.env.SHOT_MS || 2500) : 300);
    if (!SCENES) await ev(() => window.__game.service('missions').ctx?.skip());
  }
  ok(false, `scene ${name} did not end`);
};
const passed = async (id) => {
  const s = await sceneShots(`${id}_outro`, (s) => s.result || s.state === 'idle');
  ok(s?.result?.includes('pass'), `${id}: passed (${s?.result})`);
  await sleep(700);
  await shot(`${id}_passed`);
  await act('ok');
  const e = await waitFor((s) => s.state === 'idle', 5, 'idle after pass');
  ok(e?.done.includes(id), `${id}: saved as done, respect ${e?.respect}`);
};
const failed = async (id, why) => {
  const s = await sceneShots(`${id}_fail_${why}`, (s) => s.result || s.state === 'idle');
  ok(s?.result?.includes('fail'), `${id}: failed by ${why} (${s?.result})`);
  await sleep(700);
  await shot(`${id}_failed_${why}`);
  return s;
};
const begin = async (id, skip = true) => {
  await start(id, skip && !SCENES);
  const s = await sceneShots(`${id}_intro`, (s) => s.state === 'play');
  ok(s?.state === 'play', `${id}: play began (${s?.obj})`);
  await sleep(400);
  await shot(`${id}_play`);
};

const RUN = {
  async tut() {
    await begin('tut');
    await useGoal('desk');
    const s = await waitFor((s) => s.goal?.label === 'LT-1', 8, 'LT-1 goal');
    ok(s?.t > 100, `tut: timer runs (${s?.t})`);
    await reachGoal('LT-1');
    await passed('tut');
    // too late: wait the clock out (the bot shortens it)
    await begin('tut');
    await useGoal('desk');
    await waitFor((s) => s.t > 0, 8, 'timer');
    await ev(() => (window.__game.service('missions').ctx.timeLeft = 1.5));
    await failed('tut', 'time');
    await act('retry');
    const r = await waitFor((s) => s.state === 'play', 12, 'play after retry');
    ok(!!r, 'tut: retry goes straight back to play');
    await ev(() => window.__game.service('missions').stop());
  },
  async fk() {
    const order = async (a, b) => { await reachGoal('FK'); await useGoal('counter'); await choose(a, 'dosa'); await choose(b, 'maggi'); const s = await waitFor((s) => s.goal?.label?.includes('table'), 14, 'table goal'); if (s) await goNear(s, 1.0); };
    await begin('fk');
    await order(1, 2);
    const a = await sceneShots('fk_table', (s) => s.goal?.label === 'Ice-cream parlour' || s.result);
    ok(a?.goal, 'fk: after the meal she follows to the parlour');
    { // the player must be free to walk away from the table (he once stood up inside the bench)
      const p0 = (await S()).pos;
      let best = 0;
      for (const [dx, dz] of [[4, 0], [-4, 0], [0, 4], [0, -4]]) { await walk(p0[0] + dx, p0[2] + dz, false, 3); const p1 = (await S()).pos; best = Math.max(best, Math.hypot(p1[0] - p0[0], p1[2] - p0[2])); if (best > 2) break; }
      ok(best > 2, `fk: after the meal he can walk away from the table (moved ${best.toFixed(1)} m)`);
    }
    await reachGoal('parlour'); await useGoal('parlour counter'); await choose(2, 'cone');
    await passed('fk');
    await begin('fk'); await order(0, 2); await failed('fk', 'dosa'); await act('retry');
    await waitFor((s) => s.state === 'play', 12, 'retry');
    await order(1, 2); await sceneShots('fk_table2', (s) => s.goal?.label === 'Ice-cream parlour' || s.result);
    await reachGoal('parlour'); await useGoal('parlour counter'); await choose(0, 'cone'); await failed('fk', 'cone'); await act('quit');
    const q = await waitFor((s) => s.state === 'idle', 5, 'idle after quit'); ok(!!q, 'fk: quit returns to free roam');
  },
  async paper() {
    const watch = (on) => ev((on) => (window.__game.service('missions').ctx.data.watch.on = on), on);
    await begin('paper');
    await watch(false);
    await reachGoal('E 305'); { const s = await waitFor((s) => s.goal?.label === 'Desk', 10, 'desk goal'); if (s) { await tp(s.goal.x + 0.5, s.goal.z + 0.2, s.goal.y - 1); await sleep(300); const q = await waitFor((s) => s.prompt?.startsWith('ms:'), 6, 'desk prompt'); if (q) await use(); } }
    const k = await waitFor((s) => s.goal?.label === 'Kunal', 12, 'way back');
    ok(!!k, 'paper: photographed, now back to Kunal');
    await reachGoal('Kunal');
    await passed('paper');
    // caught: stand in front of the first TA
    await begin('paper');
    await ev(() => { const g = window.__game, w = g.service('missions').ctx.data.watch.guards[0], p = w.npc.position, h = w.npc.heading; g.bot.teleport(p.x + Math.sin(h) * 3, p.z + Math.cos(h) * 3, p.y); });
    const face = setInterval(() => ev(() => { const g = window.__game, c = g.service('missions').ctx, w = c?.data.watch?.guards[0]; if (!w || g.service('missions').state !== 'play') return; const p = w.npc.position, h = w.npc.heading; g.bot.teleport(p.x + Math.sin(h) * 2.5, p.z + Math.cos(h) * 2.5, p.y); }).catch(() => {}), 350);
    const a = await waitFor((s) => s.alert > 0.2 || s.result, 8, 'alert rises');
    ok(!!a, `paper: the TA notices (${a?.alert})`);
    await shot('paper_seen');
    await waitFor((s) => s.state !== 'play', 15, 'caught'); clearInterval(face);
    await failed('paper', 'caught'); await act('quit');
  },
  async budget() {
    const answer = async (text) => {
      await waitFor((s) => s.mini, 10, 'ledger');
      await sleep(500);
      for (const ch of text) await ev((k) => document.querySelector(`.ms-host [data-k="${k}"], [data-k="${k}"]`)?.click(), ch);
      await shot(`budget_${text}`);
      await ev(() => document.querySelector('[data-check]')?.click());
      await sleep(600);
      for (let i = 0; i < 12 && (await S()).mini; i++) { await ev(() => (document.querySelector('[data-next]') ?? document.querySelector('.mg-end button, .mg [data-done]'))?.click()); await sleep(400); }
    };
    await begin('budget');
    for (const a of ['20000', '110000', '450']) { await useGoal('head'); await answer(a); const s = await S(); ok(!s.result, `budget: ${a} accepted`); }
    await passed('budget');
    await begin('budget'); await useGoal('head');
    await waitFor((s) => s.mini, 10, 'ledger'); await sleep(500);
    for (let t = 0; t < 2; t++) { await ev(() => document.querySelector('[data-k="7"]')?.click()); await ev(() => document.querySelector('[data-check]')?.click()); await sleep(900); await ev(() => document.querySelector('[data-next]')?.click()); await sleep(500); }
    for (let i = 0; i < 10 && (await S()).mini; i++) { await ev(() => document.querySelector('[data-next]')?.click()); await sleep(400); }
    await failed('budget', 'maths'); await act('quit');
  },
  async prom() {
    await begin('prom');
    for (const hint of ['Library', 'B-Dome', 'Flag Lawns']) {
      const s = await waitFor((s) => s.goal?.label === hint, 12, `stop ${hint}`);
      if (!s) break;
      await tp(s.goal.x + 1.5, s.goal.z + 1, s.goal.y); await sleep(600);
    }
    const z = await waitFor((s) => s.goal?.label === 'Zoya', 12, 'Zoya goal');
    ok(!!z, 'prom: three proofs, now to Zoya');
    await shot('prom_play');
    await useGoal('Zoya');
    await passed('prom');
    await begin('prom'); await waitFor((s) => s.t > 0, 8, 'timer');
    await ev(() => (window.__game.service('missions').ctx.timeLeft = 1.2));
    await failed('prom', 'late'); await act('quit');
  },
  async rounds() {
    const spot = (k) => ev((k) => { const s = window.__game.service('missions').ctx.data.spots; const p = typeof k === 'number' ? s.friends[k] : s[k]; return { x: p.x, y: p.y, z: p.z }; }, k);
    const feet = () => ev(() => window.__game.player.body.position.y);
    const doPoint = async (k) => { const p = await spot(k); const y = await feet(); await ev(([x, z, y]) => window.__game.bot.teleport(x, z, y), [p.x * 0.75 + (await S()).pos[0] * 0.25, p.z * 0.75 + (await S()).pos[2] * 0.25, y]); const q = await waitFor((s) => s.prompt?.startsWith('ms:'), 5, `prompt at ${k}`); if (q) await use(); await sleep(250); return !!q; };
    const room = async (skipWindow, wrongFriend) => {
      for (const k of ['bag', 'window', 'music', ...(skipWindow ? [] : ['fan'])]) await doPoint(k);
      const right = [0, 1, 2];
      for (let n = 0; n < 3; n++) {
        const i = await ev(() => { const g = window.__game, d = g.service('missions').ctx.data.rounds, k = d.friends.findIndex((f) => f.sent < 0), p = d.friends[k].npc.position; g.bot.teleport(p.x + 0.35, p.z + 0.35, g.player.body.position.y); return k; });
        const q = await waitFor((s) => s.prompt?.startsWith('ms:'), 5, `prompt at friend ${i}`); if (!q) continue;
        await use(); const s = await waitFor((s) => s.choice, 6, `where ${i}`); if (!s) continue;
        const who = await ev(() => window.__game.service('missions').ctx.data.who);
        await shot(`rounds_choice_${who}`); await pick(wrongFriend === who ? (right[who] + 1) % 3 : right[who]); await sleep(400);
      }
    };
    const phaseB = async () => {
      if (!(await waitFor((s) => s.goal?.label === 'Washroom' || s.goal?.label === 'Desk', 70, 'phase B'))) return;
      await ev(() => (window.__game.service('missions').ctx.data.watch.on = false));
      if ((await S()).goal.label === 'Washroom') { await shot('rounds_corridor'); await useGoal('washroom'); }
      await waitFor((s) => s.goal?.label === 'Desk', 8, 'desk goal');
      await useGoal('desk');
    };
    await begin('rounds');
    await shot('rounds_room');
    await room(false, -1);
    await phaseB();
    await passed('rounds');
    await begin('rounds'); await room(true, -1); await ev(() => (window.__game.service('missions').ctx.timeLeft = 1)); await phaseB();
    const f = await failed('rounds', 'window'); ok(f?.result?.includes('fan'), 'rounds: he notices the slow fan'); await act('retry');
    await waitFor((s) => s.state === 'play', 12, 'retry');
    await room(false, 0); await phaseB();
    const f2 = await failed('rounds', 'friend'); ok(f2?.result?.includes('giggling'), 'rounds: the giggling friend is found'); await act('retry');
    await waitFor((s) => s.state === 'play', 12, 'retry');
    await room(false, -1);
    await waitFor((s) => s.goal?.label === 'Washroom', 70, 'phase B');
    const face = setInterval(() => ev(() => { const g = window.__game, c = g.service('missions').ctx, w = c?.data.watch?.guards[0]; if (!w || g.service('missions').state !== 'play') return; const p = w.npc.position, h = w.npc.heading; g.bot.teleport(p.x + Math.sin(h) * 2.5, p.z + Math.cos(h) * 2.5, p.y); }).catch(() => {}), 350);
    await waitFor((s) => s.state !== 'play', 20, 'seen'); clearInterval(face);
    await failed('rounds', 'seen'); await act('quit');
  },
  async gpl() {
    const bot = (miss) => ev((miss) => { const g = window.__gpl; let i = 0; const step = () => { if (window.__gpl !== g) return; while (i < g.chart.length && g.now() >= g.chart[i].t) { if (!miss) g.press(g.chart[i].lane); i++; } requestAnimationFrame(step); }; step(); }, miss);
    await begin('gpl');
    await waitFor((s) => s.mini, 10, 'gpl game'); await sleep(1500); await shot('gpl_game');
    await bot(false);
    await waitFor((s) => !s.mini, 60, 'gpl over');
    await passed('gpl');
    await begin('gpl'); await waitFor((s) => s.mini, 10, 'gpl game'); await bot(true);
    await failed('gpl', 'kicked'); await act('quit');
  },
  async compre() {
    await begin('compre');
    const d = await ev(() => { const c = window.__game.service('missions').ctx.data.compre; return { right: c.right, spots: c.spots.map((p) => ({ x: p.x, y: p.y, z: p.z })) }; });
    const check = async (i) => { const p = d.spots[i]; await tp(p.x + 0.9, p.z + 0.3, p.y + 0.1); const q = await waitFor((s) => s.prompt?.startsWith('ms:'), 5, `table ${i}`); if (q) await use(); await sleep(300); return !!q; };
    const decoy = d.spots.findIndex((_, i) => i !== d.right && i > 2);
    await check(decoy); await sleep(500); await shot('compre_decoy');
    ok((await S()).state === 'play', 'compre: a wrong table only costs time');
    let n = 1; for (let i = 0; i < d.spots.length; i++) if (i !== d.right && i !== decoy) n += (await check(i)) ? 1 : 0;
    ok(n >= 6, `compre: every table can be checked (${n} of ${d.spots.length - 1} decoys)`);
    await check(d.right);
    await passed('compre');
    await begin('compre'); await waitFor((s) => s.t > 0, 8, 'timer');
    await ev(() => (window.__game.service('missions').ctx.timeLeft = 1.2));
    await failed('compre', 'battery'); await act('quit');
  },
  async marks() {
    const claims = await ev(async () => { const m = await import('/src/plugins/missions/games/paper.ts'); const out = []; m.PAPER.questions.forEach((q, qi) => q.parts.forEach((p) => p.claim && out.push({ id: p.claim.id, page: qi, ok: p.claim.args.findIndex((a) => a.ok) }))); return { out, pages: m.PAPER.questions.length }; });
    const click = (sel) => ev((s) => { const e = document.querySelector(s); if (e && !e.disabled) { e.click(); return true; } return false; }, sel);
    const argue = async (id, wrong) => {
      const c = claims.out.find((x) => x.id === id);
      for (let i = 0; i < 12 && !(await click(`[data-claim="${id}"]`)); i++) { if (!(await click('[data-turn="1"]'))) { for (let j = 0; j < 8; j++) await click('[data-turn="-1"]'); } await sleep(350); }
      await sleep(400);
      const n = c ? (wrong ? (c.ok + 1) % 3 : c.ok) : 0;
      await click(`[data-arg="${n}"]`);
      for (let i = 0; i < 40; i++) { if (!(await S()).mini) return; if (await ev(() => !!document.querySelector('.mg-dock:not(.busy) .mg-nav, .mg-end'))) break; await ev(() => document.querySelector('.mg-sheet')?.click()); await sleep(250); }
    };
    const finish = async () => { for (let i = 0; i < 20 && (await S()).mini; i++) { await ev(() => (document.querySelector('.mg-end button') ?? document.querySelector('.mg-sheet'))?.click()); await sleep(400); } };
    await begin('marks');
    await useGoal('E 305');
    await waitFor((s) => s.mini, 12, 'booklet'); await sleep(800); await shot('marks_paper');
    const honest = claims.out.filter((c) => c.ok >= 0).map((c) => c.id);
    ok(honest.length >= 2, `marks: the booklet has ${honest.length} honest claims (${honest})`);
    for (const id of honest.slice(0, 2)) await argue(id, false);
    await finish();
    const s = await sceneShots('marks_outro', (s) => s.result || s.state === 'idle');
    ok(s?.result?.includes('pass'), `marks: passed (${s?.result})`);
    await sleep(800); await shot('marks_passed');
    ok(await ev(() => !!document.querySelector('.ms-grades')), 'marks: the grade card of the semester is shown');
    await act('ok');
    await begin('marks'); await useGoal('E 305'); await waitFor((s) => s.mini, 12, 'booklet'); await sleep(800);
    for (const c of claims.out) { if (!(await S()).mini) break; await argue(c.id, true); }
    await finish();
    await failed('marks', 'grade'); await act('quit');
  },
};

try {
  await openGame(page, { freeze: 1, missions: 1, t: 12, w: 'clear', q: PHONE ? 'low' : 'medium', at: '27,-86' });
  await ev(() => window.__game.service('missions').reset());
  for (const id of only ?? Object.keys(RUN)) {
    if (!RUN[id]) { ok(false, `no test for ${id}`); continue; }
    console.log(`---- ${id}`);
    try { await RUN[id](); } catch (e) { ok(false, `${id}: ${e.message}`); }
    await ev(() => window.__game.service('missions').stop());
  }
  const errs = logs.filter((l) => /pageerror|\[error\]/.test(l) && !/favicon|404/.test(l));
  ok(!errs.length, `no errors in the console ${errs.slice(0, 4).join(' | ')}`);
} finally {
  await browser.close();
}
console.log(bad ? `${bad} FAILED` : 'ALL PASSED');
process.exit(bad ? 1 : 0);
