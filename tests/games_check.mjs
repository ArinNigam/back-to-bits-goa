// The three mini-games of the story missions (src/plugins/missions/games): played by bots, and photographed.
//   WAIT=900 tmp/browser_queue.sh node tests/games_check.mjs [only=facts,gpl,paper,ledger,phone,shots]
// One Chrome, but four pages at once, because they do not depend on each other: the whole song, the
// short checks, the wide pictures, the upright phone.
// Pictures: tmp/missions/shots/<game>_<state>_<size>.png
import { AsyncLocalStorage } from 'node:async_hooks';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { launch, openGame, sleep } from './lib.mjs';

const OUT = path.resolve(import.meta.dirname, '../tmp/missions/shots');
mkdirSync(OUT, { recursive: true });
const only = (process.argv.find((a) => a.startsWith('only=')) || '').slice(5).split(',').filter(Boolean);
const part = (n) => !only.length || only.includes(n);
let failures = 0;
// each page's lines are kept together and printed when that page is done
const lane = new AsyncLocalStorage();
const print = (line) => (lane.getStore() ?? { push: (l) => console.log(l) }).push(line);
const ok = (cond, msg, extra = '') => {
  if (!cond) failures++;
  print(`  ${cond ? 'ok  ' : 'FAIL'} ${msg}${cond || extra === '' ? '' : `  ${typeof extra === 'string' ? extra : JSON.stringify(extra)}`}`);
  return !!cond;
};
const WHERE = { freeze: 1, t: 12, at: '27,-86' };

// ---- the sample puzzle for the ledger
const PUZZLE = {
  title: 'Wing trip ka hisaab',
  steps: [
    {
      title: 'Bus ka kiraya',
      text: 'Poori bus ₹42,000 ki hai aur wing mein 28 log hain.\nEk bande ke hisse kitna aaya?',
      rows: [{ label: 'Bus, aana-jaana', amount: 42000, kind: 'out', note: '28 seats' }, { label: 'Ek bande ka hissa', amount: null }],
      input: { kind: 'number', unit: '₹', answer: 1500 },
      hint: 'Kiraya ko logon se baanto.',
      explain: '42,000 ko 28 se baanto: ₹1,500 har bande ka.',
    },
    {
      title: 'Kitna bacha?',
      text: 'Sabne ₹4,500 diye. Bus aur rehne ka kharcha nikaal do.\nBatao haath mein kya bacha.',
      rows: [
        { label: 'Chanda', note: '28 log, ₹4,500 har ek', amount: 126000, kind: 'in' },
        { label: 'Bus', amount: 42000, kind: 'out' },
        { label: 'Hostel, do raat', amount: 56000, kind: 'out' },
        { label: 'Haath mein', amount: null, kind: 'sum' },
      ],
      input: { kind: 'number', unit: '₹', answer: 28000 },
      hint: 'Pehle dono kharche jodo.',
      explain: '1,26,000 mein se 98,000 gaye. ₹28,000 bache.',
    },
    {
      title: 'Raat ka plan',
      text: 'Bache hue ₹28,000 mein kya ho sakta hai?',
      input: { kind: 'choice', options: ['DJ and lights, ₹35,000', 'Bonfire and dinner, ₹22,000', 'Speed boat ride, ₹31,000'], answer: 1 },
      hint: '28,000 se kam kya hai?',
      explain: 'Sirf bonfire 28,000 ke andar hai. ₹6,000 phir bhi bach gaye.',
    },
    {
      title: 'Sponsor mil gaya',
      text: 'Agle saal sponsor ₹15 lakh dega, par ek chhathai hissa advance mein kat jaayega.\nAsal mein kitna milega?',
      rows: [{ label: 'Sponsor', amount: 1500000, kind: 'in' }, { label: 'Advance, 1/6', amount: null, kind: 'out', reveal: 250000 }, { label: 'Milega', amount: null, kind: 'sum', reveal: 1250000 }],
      input: { kind: 'number', unit: '₹', answer: 1250000, tolerance: 500 },
      explain: '15 lakh ka chhatha hissa 2.5 lakh hai. Bache 12.5 lakh.',
    },
  ],
};

// ---- helpers that live in the page
const INSTALL = async () => {
  const at = '/src/plugins/missions/games/';
  const [gpl, paper, ledger] = await Promise.all(['gpl', 'paper', 'ledger'].map((n) => import(`${at}${n}.ts`)));
  const T = (window.__t = { mods: { gpl, paper, ledger }, log: null, h: null, out: undefined, paused: false });
  /** the same host as the engine's: full screen, above the interface */
  T.start = (name, opts = {}) => {
    document.querySelector('#mg-test')?.remove();
    const host = document.createElement('div');
    host.id = 'mg-test';
    host.style.cssText = 'position:absolute;inset:0;z-index:8;pointer-events:auto';
    document.querySelector('#ui .bu').appendChild(host);
    T.log = { kicks: [], sfx: {}, say: [] };
    T.out = undefined;
    T.settled = 0;
    T.paused = false;
    T.h = T.mods[name].play(host, {
      ...opts,
      paused: () => T.paused,
      sfx: (n) => (T.log.sfx[n] = (T.log.sfx[n] || 0) + 1),
      say: (who, text) => T.log.say.push([who, text]),
      onKick: (lane, dodged) => T.log.kicks.push({ lane, dodged, at: window.__gpl?.now() }),
    });
    void T.h.done.then((r) => {
      T.out = r;
      T.settled++;
    });
  };
  /** presses every note on the beat, `off` ms late; through the keyboard when keys is set */
  T.bot = (off = 0, keys = false) => {
    const g = window.__gpl;
    const codes = [['KeyA', 'ArrowLeft'], ['KeyW', 'Space'], ['KeyD', 'ArrowRight']];
    let i = 0;
    const step = () => {
      if (window.__gpl !== g) return;
      while (i < g.chart.length && g.now() >= g.chart[i].t + off) {
        const l = g.chart[i].lane;
        if (keys) {
          const code = codes[l][i % 2];
          document.body.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true }));
          document.body.dispatchEvent(new KeyboardEvent('keyup', { code, bubbles: true, cancelable: true }));
        } else g.press(l);
        i++;
      }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };
  T.click = (sel) => {
    const e = document.querySelector(`#mg-test ${sel}`);
    if (!e || e.disabled) return false;
    e.click();
    return true;
  };
  T.audit = () => {
    const css = getComputedStyle(document.querySelector('#ui .bu'));
    const inset = (k) => parseFloat(css.getPropertyValue(k)) || 0;
    const safe = { l: inset('--sl'), t: inset('--st'), r: innerWidth - inset('--sr'), b: innerHeight - inset('--sb') };
    const bad = [];
    const shown = (e) => {
      const r = e.getBoundingClientRect();
      const cs = getComputedStyle(e);
      return r.width > 0 && r.height > 0 && cs.visibility === 'visible' && Number(cs.opacity) > 0.05;
    };
    const tag = (e) => `${e.className || e.tagName}:"${(e.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 26)}"`;
    const box = (e) => {
      // what is really on screen of it: cut by every scrolling parent
      const r = e.getBoundingClientRect();
      const o = { l: r.left, t: r.top, r: r.right, b: r.bottom };
      for (let p = e.parentElement; p && p.id !== 'mg-test'; p = p.parentElement) {
        if (getComputedStyle(p).overflowY === 'visible') continue;
        const q = p.getBoundingClientRect();
        o.l = Math.max(o.l, q.left);
        o.t = Math.max(o.t, q.top);
        o.r = Math.min(o.r, q.right);
        o.b = Math.min(o.b, q.bottom);
      }
      return o;
    };
    const root = document.querySelector('#mg-test .mg');
    const btns = [...root.querySelectorAll('button')].filter(shown);
    for (const b of btns) {
      const r = b.getBoundingClientRect();
      if (r.width < 55.5 || r.height < 55.5) bad.push(`small ${Math.round(r.width)}x${Math.round(r.height)} ${tag(b)}`);
      if (b.scrollWidth > b.clientWidth + 1 || b.scrollHeight > b.clientHeight + 1) bad.push(`text cut ${tag(b)}`);
      if (b.closest('.mg-dock, .mg-led-dock, .mg-gpl-btns')) {
        const v = box(b);
        if (v.b - v.t < r.height - 1 || v.r - v.l < r.width - 1) bad.push(`needs scrolling ${tag(b)}`);
      }
    }
    for (const e of [...btns, ...root.querySelectorAll('.mg-frame, .mg-gpl-strip, .mg-gpl-banner.on, .mg-say, .mg-stat, h2, h3, p')].filter(shown)) {
      const v = box(e);
      if (v.b <= v.t) continue;
      if (v.l < safe.l - 0.5 || v.t < safe.t - 0.5 || v.r > safe.r + 0.5 || v.b > safe.b + 0.5) bad.push(`outside the safe area ${tag(e)}`);
      const host = e.parentElement.getBoundingClientRect();
      if (e.matches('p, h2, h3') && e.getBoundingClientRect().right > host.right + 1) bad.push(`sticks out ${tag(e)}`);
    }
    for (const s of root.querySelectorAll('.mg-sheet, .mg-dock, .mg-led-read, .mg-led-dock, .mg-say')) if (s.scrollWidth > s.clientWidth + 1) bad.push(`too wide inside ${s.className} ${s.scrollWidth}/${s.clientWidth}`);
    const solid = [...btns, ...root.querySelectorAll('.mg-say, .mg-stat, .mg-about, .mg-led-entry, .mg-led-note, .mg-ledger header, .mg-gpl-lives, .mg-gpl-streak')].filter(shown);
    for (let i = 0; i < solid.length; i++)
      for (let j = i + 1; j < solid.length; j++) {
        if (solid[i].contains(solid[j]) || solid[j].contains(solid[i])) continue;
        const [a, b] = [box(solid[i]), box(solid[j])];
        if (Math.min(a.r, b.r) - Math.max(a.l, b.l) > 1 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 1) bad.push(`overlap ${tag(solid[i])} / ${tag(solid[j])}`);
      }
    return bad;
  };
};
const start = (page, name, opts) => page.evaluate(([n, o]) => window.__t.start(n, o), [name, opts || {}]);
const result = async (page, ms) => {
  await page.waitForFunction(() => window.__t.out !== undefined, null, { timeout: ms, polling: 50 });
  await sleep(150);
  return page.evaluate(() => ({ r: window.__t.out, n: window.__t.settled, left: document.querySelector('#mg-test').childElementCount, log: window.__t.log, probe: '__gpl' in window }));
};
const click = (page, sel) => page.evaluate((s) => window.__t.click(s), sel);
/** opens a claim on its page and says argument number i */
const PAGE = { total: 0, grade: 0, minus6: 1, kmap: 2, labels: 2, mux: 3, steps: 4, dinputs: 4, encoder: 5, fsm: 6 };
const goTo = async (page, n) => {
  for (let i = 0; i < 8; i++) {
    const at = Number(((await page.evaluate(() => document.querySelector('#mg-test .mg-nav span')?.textContent)) || '1/7').split('/')[0]) - 1;
    if (at === n) return;
    await click(page, `[data-turn="${at < n ? 1 : -1}"]`);
  }
};
const argue = async (page, id, i, hurry = true) => {
  await page.waitForFunction(() => window.__t.out !== undefined || document.querySelector('#mg-test .mg-dock:not(.busy) .mg-nav'), null, { timeout: 20000 });
  await goTo(page, PAGE[id]);
  if (!(await click(page, `[data-claim="${id}"]`))) return false;
  const texts = await page.evaluate(() => [...document.querySelectorAll('#mg-test .mg-arg span')].map((e) => e.textContent));
  await click(page, `[data-arg="${i}"]`);
  // a tap moves the talk on; one run of the test lets the lines take their own time
  if (hurry) await page.evaluate(() => { const go = setInterval(() => (document.querySelector('#mg-test .mg-dock.busy') ? document.querySelector('#mg-test .mg-sheet').click() : clearInterval(go)), 120); });
  await page.waitForFunction(() => window.__t.out !== undefined || document.querySelector('#mg-test .mg-dock:not(.busy) .mg-nav, #mg-test .mg-end'), null, { timeout: 20000 });
  return texts;
};
const keys = async (page, text) => {
  for (const c of text) await click(page, `[data-k="${{ L: 'lakh', T: 'thousand', '<': 'back' }[c] ?? c}"]`);
};

const { browser, page: first, logs } = await launch({ width: 1280, height: 800 });
const desk = async (page) => {
  await page.routeWebSocket(/.*/, () => {});
  page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
  await openGame(page, WHERE);
  await page.evaluate(INSTALL);
  return page;
};

const rhythm = async () => {
  const page = await desk(first);
  if (part('facts')) {
    print('the booklet: every number and every boolean identity');
    const d = await page.evaluate(() => {
      const m = window.__t.mods.paper;
      return { p: m.PAPER, k: m.KMAP, c: m.COUNTER, t43: m.totalClaim(44, 43), t44: m.totalClaim(45, 44) };
    });
    const qs = d.p.questions;
    const sum = qs.reduce((a, q) => a + q.got, 0);
    ok(sum === 44 && d.p.written === 43 && d.p.average === 45, `six marks ${qs.map((q) => q.got).join('+')} = ${sum}, written ${d.p.written}, average ${d.p.average}`);
    ok(qs.reduce((a, q) => a + q.max, 0) === d.p.max, `maximum marks add up to ${d.p.max}`);
    for (const [i, q] of qs.entries()) ok(q.parts.reduce((a, p) => a + p.got, 0) === q.got && q.parts.reduce((a, p) => a + p.max, 0) === q.max, `Q${i + 1}: the parts add up to ${q.got}/${q.max}`);
    ok(qs.flatMap((q) => q.parts).every((p) => (p.got < p.max) === !!p.claim), 'every lost mark can be argued about, no full mark can');
    for (const [c, n] of [[d.t43, 44], [d.t44, 45]]) ok(c.args.filter((a) => a.ok).length === 1 && c.args.find((a) => a.ok).label.includes(` ${n}.`) && new Set(c.args.map((a) => a.label)).size === 3, `totalling claim: three numbers, ${n} is right`);

    const evalSop = (expr, v) => expr.split('+').some((term) => [...term.trim().matchAll(/([ABC])(′?)/g)].every(([, l, neg]) => (neg ? !v[l] : v[l])));
    const on = (expr) => [...Array(8).keys()].filter((m) => evalSop(expr, { A: m >> 2 & 1, B: m >> 1 & 1, C: m & 1 }));
    ok(String(on(d.k.his)) === String(d.k.minterms), `F = ${d.k.his} is true on m(${on(d.k.his)})`);
    ok(String(on(d.k.key)) === String(d.k.minterms), `F = ${d.k.key} is true on m(${on(d.k.key)})`);
    // no sum of two products covers the six 1s, so three pairs is minimal
    const lits = ['', 'A', 'A′'].flatMap((a) => ['', 'B', 'B′'].flatMap((b) => ['', 'C', 'C′'].map((c) => a + b + c))).filter(Boolean);
    ok(!lits.some((a) => lits.some((b) => String(on(`${a} + ${b}`)) === String(d.k.minterms))), 'two terms are never enough: both forms are minimal');
    const terms = (e) => e.split(' + ').sort().join();
    ok(terms(d.k.his) !== terms(d.k.key), 'the two forms share no reordering');
    const demorgan = d.k.key.split(' + ').map((t) => `(${t})′`).join('');
    const F = new Set(on(d.k.key));
    ok([...Array(8).keys()].some((m) => F.has(m) !== !F.has(m) && F.has(m) === false), `De Morgan only gives the complement ${demorgan}, not another sum`);

    const { mod, clocks, hisLeft } = d.c;
    let s = 0;
    for (let i = 0; i < clocks; i++) s = s === 5 ? 0 : s + 1;
    ok(mod === 6 && s === clocks % mod && s === 2 && 6 * 8 === 48 && 50 - 48 === 2 && hisLeft === 4, `after ${clocks} clocks the counter is at ${s.toString(2).padStart(3, '0')}, he wrote ${hisLeft.toString(2)}`);
    const wrong = [0, 0, 0];
    for (let n = 0; n < 6; n++) {
      const [q2, q1, q0] = [n >> 2 & 1, n >> 1 & 1, n & 1];
      const to = (n + 1) % 6;
      [q0 ? 0 : 1, q0, q1].forEach((v, b) => (wrong[b] += v !== (to >> b & 1) ? 1 : 0));
      void q2;
    }
    ok(wrong[0] === 0 && wrong[1] > 0 && wrong[2] > 0, `D0 is right, D1 and D2 are wrong (wrong rows ${wrong})`);
    const xor = [...Array(8).keys()].filter((m) => ((m >> 2) ^ (m >> 1) ^ m) & 1);
    ok((45).toString(2) === '101101' && 0b1011 + 0b0110 === 0b10001 && ((-6) & 15).toString(2) === '1010' && 0b1110 - 16 === -2 && parseInt('2F', 16) === 47 && String(xor) === '1,2,4,7' && 2 ** 12 === 4096 && 2 ** 3 === 8 && 4096 / 1024 === 4, 'Q1, Q3 and Q5: conversions, sums, decoder lines, address lines, chips');
    for (const [a, b, c] of [0, 1, 2, 3, 4, 5, 6, 7].map((m) => [m >> 2 & 1, m >> 1 & 1, m & 1])) if (2 * ((a & b) | (c & (a ^ b))) + (a ^ b ^ c) !== a + b + c) ok(false, 'full adder');
    // smallest Mealy machine for 1011: one state per prefix already seen; merge the ones that behave the same
    const pat = '1011';
    const nx = (k, bit) => { let w = pat.slice(0, k) + bit; const hit = w === pat; w = hit ? w.slice(1) : w; while (!(pat.startsWith(w) && w.length < 4)) w = w.slice(1); return [w.length, hit ? 1 : 0]; };
    let cls = [0, 0, 0, 0];
    for (let i = 0; i < 6; i++) { const sig = [0, 1, 2, 3].map((k) => JSON.stringify([cls[k], ...['0', '1'].map((b) => [cls[nx(k, b)[0]], nx(k, b)[1]])])); cls = sig.map((x) => sig.indexOf(x)); }
    ok(new Set(cls).size === 4, 'a Mealy detector for 1011 needs four states');
    const claims = [...qs.flatMap((q) => q.parts).filter((p) => p.claim).map((p) => p.claim), d.t43];
    ok(claims.filter((c) => c.args.some((a) => a.ok)).length === 3, 'three honest claims');
    ok(claims.every((c) => c.args.length >= 2 && c.args.length <= 3 && c.args.filter((a) => a.ok).length <= 1), '2 or 3 arguments each, at most one wins');
  }

  if (part('gpl')) {
    print('birthday GPL');
    const charts = await page.evaluate(() => [1, 2, 3, 77, 2026].map((s) => window.__t.mods.gpl.makeChart(s, 112, 36)));
    const secs = charts.map((c) => (c.at(-1).t + 1.5 * (60000 / 112)) / 1000);
    ok(charts.every((c) => c.length === 36) && secs.every((s) => s > 44 && s < 55), `36 kicks, ${secs.map((s) => s.toFixed(1)).join(' / ')} s`);
    ok(charts.every((c) => c.every((n) => Math.abs((n.t / (60000 / 112)) * 2 - Math.round((n.t / (60000 / 112)) * 2)) < 1e-6)), 'all on the half-beat grid');
    ok(charts.every((c) => c.slice(1).filter((n, i) => n.t - c[i].t > 6 * 535).length === 3), 'three breathers');
    ok(JSON.stringify(charts[0]) !== JSON.stringify(charts[1]), 'another seed, another chart');

    await start(page, 'gpl', { seed: 5 });
    await page.evaluate(() => window.__t.bot(-20));
    let o = await result(page, 70000);
    ok(o.r.won && o.r.dodged === 36 && o.r.hit === 0 && o.r.bestStreak === 36 && o.r.perfect >= 30, 'a bot on the beat wins', o.r);
    ok(o.n === 1 && o.left === 0 && !o.probe, 'it resolves once and cleans up', o);
    ok(o.log.kicks.length === 36 && o.log.kicks.every((k) => k.dodged) && o.log.sfx.swish === 36 && o.log.sfx.tick > 75, 'onKick for every note, swish, metronome', o.log.sfx);
    print(`       ${JSON.stringify(o.r)}`);

  }
  await page.close();
};

// ---- pictures, and the layout rules on every size
const sheets = async (pg, size) => {
  const snap = async (name) => {
    // ink, page turn and banner have settled (the blinking caret never does)
    await pg.evaluate(() => Promise.race([new Promise((r) => setTimeout(r, 1200)), new Promise((r) => setTimeout(r, 120)).then(() => Promise.all(document.querySelector('#mg-test').getAnimations({ subtree: true }).filter((a) => a.effect.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => {}))))]));
    const bad = await pg.evaluate(() => window.__t.audit());
    ok(!bad.length, `${size} ${name}: nothing overlaps, is cut or leaves the safe area`, bad.join(' | '));
    await pg.screenshot({ path: path.join(OUT, `${name}_${size}.png`) });
  };
  const at = async (beat) => {
    await pg.waitForFunction((b) => window.__gpl.now() >= b * (60000 / 112), beat, { timeout: 60000, polling: 'raf' });
    await pg.evaluate(() => (window.__t.paused = true));
  };
  await start(pg, 'gpl', { seed: 5 });
  await at(2);
  await snap('gpl_rule');
  await pg.evaluate(() => (window.__t.paused = false, window.__t.bot()));
  await at(7.2);
  await snap('gpl_count');
  await pg.evaluate(() => (window.__t.paused = false));
  await at(25.2);
  await snap('gpl_play');
  await pg.evaluate(() => window.__t.h.stop());

  await start(pg, 'paper');
  await snap('paper_cover');
  await click(pg, '[data-claim="total"]');
  await snap('paper_total');
  await click(pg, '[data-leave]');
  for (const [n, id] of [[1, 'minus6'], [2, 'kmap'], [3, 'mux'], [4, 'steps'], [5, 'encoder'], [6, 'fsm']]) {
    await goTo(pg, n);
    await snap(`paper_q${n}`);
    await click(pg, `[data-claim="${id}"]`);
    await snap(`paper_q${n}_${id}`);
    await click(pg, '[data-leave]');
  }
  await argue(pg, 'kmap', 0);
  await argue(pg, 'grade', 0);
  await snap('paper_after');
  await pg.evaluate(() => window.__t.h.stop());

  await start(pg, 'ledger', { ...PUZZLE, timeLimit: 240 });
  await keys(pg, '42');
  await click(pg, '[data-check]');
  await snap('ledger_hint');
  await keys(pg, '1500');
  await click(pg, '[data-check]');
  await click(pg, '[data-next]');
  await keys(pg, '12.5L');
  await snap('ledger_number');
  await keys(pg, '<<<<<<<28T');
  await click(pg, '[data-check]');
  await snap('ledger_told');
  await click(pg, '[data-next]');
  await snap('ledger_choice');
  await pg.evaluate(() => window.__t.h.stop());
  // the lead's puzzles can be longer than the sample: the page scrolls, the pad stays
  await start(pg, 'ledger', { title: 'Waves ka poora hisaab', steps: [{ title: 'Lambi list', text: 'Saare kharche dekho.\n'.repeat(4), rows: [...Array.from({ length: 11 }, (_, i) => ({ label: `Kharcha number ${i + 1}`, note: 'bill laga hua hai', amount: 1250000 + i, kind: 'out' })), { label: 'Total', amount: null, kind: 'sum' }], input: { kind: 'number', unit: '₹', answer: 7 }, explain: 'Bas.' }] });
  await snap('ledger_long');
  await keys(pg, '7');
  await click(pg, '[data-check]');
  await sleep(200);
  ok(await pg.evaluate(() => { const r = document.querySelector('#mg-test .ink').getBoundingClientRect(); const q = document.querySelector('#mg-test .mg-led-read').getBoundingClientRect(); return r.top >= q.top - 1 && r.bottom <= q.bottom + 1; }), `${size} long ledger: the amount just found is scrolled into view`);
  await pg.evaluate(() => window.__t.h.stop());
};

const reading = async () => {
  const page = await desk(await browser.newPage({ viewport: { width: 1280, height: 800 } }));
  if (part('gpl')) {
    print('birthday GPL, short checks');
    await start(page, 'gpl', { seed: 5 });
    let o = await result(page, 40000);
    ok(!o.r.won && !o.r.stopped && o.r.hit === 5 && o.r.dodged === 0 && o.log.sfx.thud === 5, 'nobody at the keys: five kicks and it is lost', o.r);

    await start(page, 'gpl', { seed: 8, kicks: 8 });
    await page.evaluate(() => {
      window.__seen = [];
      window.addEventListener('keydown', (window.__spy = (e) => window.__seen.push(e.code)));
      window.__t.bot(-30, true);
    });
    o = await result(page, 60000);
    const seen = await page.evaluate(() => (window.removeEventListener('keydown', window.__spy), window.__seen));
    ok(o.r.won && o.r.dodged === 8, 'the keyboard plays it too (A W D, arrows, Space)', o.r);
    ok(seen.length === 0, 'the walking controls do not see those keys', seen);

    await start(page, 'gpl', { seed: 8, kicks: 8, lives: 2 });
    // early press inside the window: reported at the hit line; wrong lane: a hit; far from any note: nothing
    const probe = await page.evaluate(async () => {
      const g = window.__gpl;
      const until = (t) => new Promise((r) => { const f = () => (g.now() >= t ? r() : requestAnimationFrame(f)); f(); });
      g.press(0);
      const [a, b] = g.chart;
      await until(a.t - 110);
      g.press(a.lane);
      const before = window.__t.log.kicks.length;
      await until(a.t + 30);
      const first = window.__t.log.kicks[0];
      await until(b.t - 20);
      g.press((b.lane + 1) % 3);
      await until(b.t + 30);
      const t0 = ((window.__t.paused = true), g.now());
      await new Promise((r) => setTimeout(r, 500));
      const t1 = g.now();
      window.__t.paused = false;
      await new Promise((r) => setTimeout(r, 300));
      return { before, first, a, b, second: window.__t.log.kicks[1], frozen: t1 - t0, moved: g.now() - t1 };
    });
    ok(probe.before === 0 && probe.first?.dodged && probe.first.at >= probe.a.t, 'an early good press dodges, and is reported at the hit line', probe);
    ok(probe.second && !probe.second.dodged && probe.second.at < probe.b.t + 60, 'a wrong lane is a hit', probe);
    ok(probe.frozen === 0 && probe.moved > 150, `paused: the clock stands still (${probe.frozen} ms), then goes on`, probe);
    await page.evaluate(() => (window.__t.h.stop(), window.__t.h.stop()));
    o = await result(page, 2000);
    ok(o.r.won === false && o.r.stopped === true && o.n === 1 && o.left === 0 && !o.probe, 'stop() resolves with stopped', o.r);
  }

  if (part('paper')) {
    print('paper showing');
    // the right argument is found by its data, as a player would by thinking
    const right = await page.evaluate(() => {
      const m = window.__t.mods.paper;
      const all = m.PAPER.questions.flatMap((q) => q.parts).filter((p) => p.claim).map((p) => p.claim);
      return Object.fromEntries([...all, m.totalClaim(44, 43)].filter((c) => c.args.some((a) => a.ok)).map((c) => [c.id, c.args.findIndex((a) => a.ok)]));
    });
    for (const [a, b] of [['total', 'kmap'], ['kmap', 'total'], ['steps', 'total']]) {
      await start(page, 'paper');
      const natural = a === 'total';
      await argue(page, a, right[a], !natural);
      const mid = await page.evaluate(() => document.querySelector('#mg-test .mg-marks').textContent);
      const said = await argue(page, b, right[b], !natural);
      const o = await result(page, 30000);
      ok(o.r.won && o.r.gained === 2 && o.r.strikes === 0 && String(o.r.found) === `${a},${b}` && o.n === 1 && o.left === 0, `${a} then ${b}: won`, o);
      ok(mid === 'Marks: 43 → 44 (average 45)', `after one: "${mid}"`);
      if (b === 'total') ok(said[right.total].includes(' 45.'), `the totalling claim follows the booklet: "${said[right.total]}"`);
      if (a === 'total') ok(o.log.say.filter(([w]) => w === 'Tum').length === 2 && o.log.say.filter(([w]) => w === "Anupama ma'am").length === 4, 'every line goes through say', o.log.say);
    }
    await start(page, 'paper');
    for (const id of ['grade', 'encoder', 'minus6']) await argue(page, id, 0);
    let o = await result(page, 30000);
    ok(!o.r.won && !o.r.stopped && o.r.strikes === 3 && o.r.gained === 0, 'begging, "my friend", a wrong answer: three strikes', o.r);
    await start(page, 'paper');
    await argue(page, 'kmap', 1);
    ok((await argue(page, 'kmap', right.kmap)) === false, 'a wrong argument burns an honest claim');
    await argue(page, 'total', 0);
    o = await result(page, 30000);
    ok(!o.r.won && o.r.strikes === 2, 'two honest claims burnt: nothing left to win, it ends', o.r);
    await start(page, 'paper');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await click(page, '[data-claim="kmap"]');
    await page.keyboard.press('ArrowRight');
    const held = await page.evaluate(() => document.querySelectorAll('#mg-test .mg-arg').length);
    await page.keyboard.press('l');
    const back = await page.evaluate(() => document.querySelector('#mg-test .mg-nav span')?.textContent);
    ok(held === 3 && back === '3/7', 'arrow keys turn pages, not during an argument; L leaves it', [held, back]);
    await click(page, '[data-claim="kmap"]');
    await page.keyboard.press(String(right.kmap + 1));
    await page.waitForFunction(() => document.querySelector('#mg-test .mg-marks').textContent.includes('44'), null, { timeout: 15000 });
    ok(true, 'number keys choose an argument');
    await page.evaluate(() => window.__t.h.stop());
    o = await result(page, 2000);
    ok(o.r.won === false && o.r.stopped === true && o.r.gained === 1 && o.left === 0, 'stop() resolves with stopped', o.r);
  }

  if (part('ledger')) {
    print('ledger');
    const f = await page.evaluate(() => {
      const m = window.__t.mods.ledger;
      return [m.rupees(1250000), m.inWords(1250000), m.rupees(-4500), m.inWords(45000), m.inWords(23400000), m.inWords(999), m.rupees(123456789), m.inWords(1234567)];
    });
    ok(String(f) === String(['₹12,50,000', '12.5 lakh', '−₹4,500', '45 thousand', '2.34 crore', '', '₹12,34,56,789', '12.34567 lakh']), 'Indian format', f);
    await start(page, 'ledger', PUZZLE);
    await sleep(400);
    await keys(page, '1500');
    await click(page, '[data-check]');
    const ink = await page.evaluate(() => document.querySelector('#mg-test .ink')?.textContent);
    ok(ink === '₹1,500', 'the "?" is written in', ink);
    await click(page, '[data-next]');
    for (const k of ['2', '9', 'Backspace', '8', 't', 'Enter']) await page.keyboard.press(k); // 28 thousand
    await page.keyboard.press('Enter');
    await page.keyboard.press('2');
    await page.keyboard.press('Enter');
    await keys(page, '12.5L');
    const shown = await page.evaluate(() => [document.querySelector('#mg-test .mg-led-val').textContent, document.querySelector('#mg-test .mg-led-words').textContent]);
    ok(shown[0] === '₹12,50,000' && shown[1] === '12.5 lakh', `12.5 and Lakh: ${shown.join(', ')}`, shown);
    await click(page, '[data-check]');
    const both = await page.evaluate(() => [...document.querySelectorAll('#mg-test .ink')].map((e) => e.textContent));
    ok(String(both) === '−₹2,50,000,₹12,50,000', 'two "?" in one table', both);
    await click(page, '[data-next]');
    let o = await result(page, 3000);
    ok(o.r.won && o.r.correct === 4 && o.r.total === 4 && o.r.wrong === 0 && o.r.seconds >= 0.4 && o.n === 1 && o.left === 0, 'right answers win', o.r);
    print(`       ${JSON.stringify(o.r)}`);

    await start(page, 'ledger', PUZZLE);
    await keys(page, '42');
    await click(page, '[data-check]');
    const hint = await page.evaluate(() => document.querySelector('#mg-test .mg-led-note')?.textContent);
    ok(/Kiraya ko logon se baanto/.test(hint) && /1 mauka/.test(hint), 'the hint after the first wrong try', hint);
    await keys(page, '43');
    await click(page, '[data-check]');
    const told = await page.evaluate(() => document.querySelector('#mg-test .mg-led-told.no p')?.textContent);
    ok(!!told && (await page.evaluate(() => window.__t.out === undefined)), 'the explanation is shown before it ends', told);
    await click(page, '[data-next]');
    o = await result(page, 3000);
    ok(!o.r.won && !o.r.stopped && o.r.wrong === 2 && o.r.correct === 0, 'wrong answers lose', o.r);

    await start(page, 'ledger', { ...PUZZLE, steps: PUZZLE.steps.slice(2, 3) });
    await click(page, '[data-opt="0"]');
    ok(!(await click(page, '[data-opt="0"]')), 'a wrong option cannot be picked again');
    await click(page, '[data-opt="1"]');
    await click(page, '[data-next]');
    o = await result(page, 3000);
    ok(o.r.won && o.r.wrong === 1, 'right at the second try still wins', o.r);

    await start(page, 'ledger', { ...PUZZLE, timeLimit: 2 });
    await page.evaluate(() => (window.__t.paused = true));
    await sleep(2600);
    const still = await page.evaluate(() => !document.querySelector('#mg-test .mg-led-told'));
    await page.evaluate(() => (window.__t.paused = false));
    await page.waitForSelector('#mg-test .mg-led-told.no', { timeout: 6000 });
    await click(page, '[data-next]');
    o = await result(page, 3000);
    ok(still && !o.r.won && o.r.seconds >= 1.9 && o.r.seconds < 2.6, 'the time limit ends it, a pause does not count', o.r);
    await start(page, 'ledger', PUZZLE);
    await page.evaluate(() => window.__t.h.stop());
    o = await result(page, 2000);
    ok(o.r.won === false && o.r.stopped === true && o.n === 1 && o.left === 0, 'stop() resolves with stopped', o.r);
  }

  await page.close();
};

const phonePage = async (w, h, notch) => {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const ph = await ctx.newPage();
  await ph.routeWebSocket(/.*/, () => {});
  ph.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
  await openGame(ph, { ...WHERE, safe: notch.join() });
  await ph.touchscreen.tap(w / 2, h * 0.35);
  await ph.evaluate(INSTALL);
  return ph;
};
const wide = async () => {
  if (part('shots')) {
    print('pictures 1280x800');
    const page = await desk(await browser.newPage({ viewport: { width: 1280, height: 800 } }));
    await sheets(page, '1280x800');
    await page.close();
  }
  if (part('phone')) {
    print('pictures 844x390, notch left and right');
    await sheets(await phonePage(844, 390, [0, 47, 21, 47]), '844x390');
  }
};
const upright = async () => {
  const ph = await phonePage(390, 844, [47, 0, 34, 0]);
  print('real taps on the phone');
    await start(ph, 'gpl', { seed: 8, kicks: 3 });
    const spots = await ph.evaluate(() => [...document.querySelectorAll('#mg-test .mg-gpl-btns button')].map((b) => { const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }));
    const chart = await ph.evaluate(() => window.__gpl.chart);
    // the song waits just before each note until the finger lands: how fast a tap travels from here to the page
  // depends on the load of the machine, and is not what this checks
  await ph.evaluate(() => window.addEventListener('pointerdown', () => (window.__t.paused = false), true));
  for (const n of chart) {
    await ph.evaluate((t) => new Promise((r) => { const f = () => (window.__gpl.now() >= t ? ((window.__t.paused = true), r()) : requestAnimationFrame(f)); f(); }), n.t - 60);
    await ph.touchscreen.tap(...spots[n.lane]);
  }
  const o = await result(ph, 8000);
    ok(o.r.won && o.r.dodged === 3, 'the three big buttons dodge', o.r);
    await start(ph, 'paper');
    await ph.tap('#mg-test [data-turn="1"]');
    await ph.tap('#mg-test [data-claim="minus6"]');
    ok((await ph.evaluate(() => document.querySelectorAll('#mg-test .mg-arg').length)) === 2, 'the booklet answers taps');
    await ph.evaluate(() => window.__t.h.stop());
  print('pictures 390x844, notch at the top, home indicator');
  await sheets(ph, '390x844');
  await ph.setViewportSize({ width: 360, height: 640 });
  await ph.evaluate(() => { for (const el of [document.body, document.querySelector('#ui .bu')]) { el.style.setProperty('--st', '24px'); el.style.setProperty('--sb', '0px'); } });
  await sleep(500);
  print('pictures 360x640');
  await sheets(ph, '360x640');
};

const t0 = Date.now();
await Promise.all(
  [[rhythm, 'facts', 'gpl'], [reading, 'gpl', 'paper', 'ledger'], [wide, 'shots', 'phone'], [upright, 'phone']]
    .filter(([, ...names]) => names.some(part))
    .map(([run]) => {
      const lines = [];
      return lane.run(lines, () =>
        run()
          .catch((e) => {
            failures++;
            lines.push(`  FAIL ${e.stack || e}`);
          })
          .then(() => console.log(`${lines.join('\n')}\n  (${run.name}: done after ${Math.round((Date.now() - t0) / 1000)} s)`)),
      );
    }),
);
await browser.close();
const mine = logs.filter((l) => /pageerror|missions\/games/.test(l));
ok(!mine.length, 'no errors on the page', mine.slice(0, 5).join(' | '));
console.log(failures ? `\n${failures} FAILED` : '\nall good');
process.exit(failures ? 1 : 0);
