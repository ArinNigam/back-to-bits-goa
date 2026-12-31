// The spoken lines: never two voices at once, the right voice, and nothing extra in the first download.
//   tmp/browser_queue.sh node tests/voice_check.mjs [only=play,crowd,built]
//   node tests/voice_check.mjs build        a production build into tmp/voices_build for the part `built` (no browser)
// What is heard is measured, not asked: every clip is replaced by a tone of its own pitch, a recorder hangs on the
// game's speech bus (and on its output), and the recording is taken apart in steps of 10 ms (each looks at 20 ms).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import { stripTypeScriptTypes } from 'node:module';
import path from 'node:path';
import { launch, openGame, sleep } from './lib.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const BUILD = path.join(ROOT, 'tmp/voices_build');
if (process.argv.includes('build')) {
  execFileSync(path.join(ROOT, 'node_modules/.bin/vite'), ['build', '--outDir', BUILD, '--emptyOutDir', '--logLevel', 'warn'], { cwd: ROOT, stdio: 'inherit' });
  process.exit(0);
}
const only = (process.argv.find((a) => a.startsWith('only=')) || '').slice(5).split(',').filter(Boolean);
const part = (n) => !only.length || only.includes(n);
process.removeAllListeners('warning').on('warning', () => {});
const { clipKey, voiceFor } = await import('data:text/javascript,' + encodeURIComponent(stripTypeScriptTypes(fs.readFileSync(path.join(ROOT, 'src/plugins/voice/cast.ts'), 'utf8'))));

let bad = 0;
const ok = (cond, what, more = '') => {
  if (!cond) bad++;
  console.log(`  ${cond ? 'ok  ' : 'FAIL'} ${what}${more === '' ? '' : `  (${more})`}`);
};
const t0 = Date.now();

// ---- the lines of the test, each with a pitch. All pitches are multiples of 100 Hz: they do not leak into each other
const SECS = 0.8;
const tones = new Map(); // key -> Hz
const tone = (voice, text) => {
  const key = clipKey(voice, text);
  if (!tones.has(key)) tones.set(key, 600 + 400 * tones.size);
  return tones.get(key);
};
const NEAR = tone('student_man', 'Paas wala.');
const FAR = tone('student_man', 'Door wala.');
const MID = tone('student_man', 'Beech mein bola.');
const REPLY = tone('student_man', 'Haan bol, tujhse baat kar raha hoon.');
const REPLY2 = tone('student_man', 'Aur ek baat.');
const HE = tone('student_man', 'Main aa raha hoon.');
const SHE = tone('student_woman', 'Main aa rahi hoon.');
const SHE_AS_HE = tone('student_man', 'Main aa rahi hoon.');
const GUARD = tone('guard_man', 'Ruko beta.');
const BHAIYA = tone('mess_bhaiya', 'Garam hai.');
const DIDI = tone('student_woman', 'Garam hai.');
const GONE = clipKey('student_man', 'Clip kho gaya.');
const wav = (hz) => {
  const n = 24000 * SECS;
  const b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(24000, 24); b.writeUInt32LE(48000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(13000 * Math.min(1, i / 480, (n - i) / 480) * Math.sin((2 * Math.PI * hz * i) / 24000)), 44 + i * 2);
  return b;
};

const { browser, page, logs } = await launch({ width: 900, height: 600 });
page.setDefaultTimeout(10000);
const asked = [];
page.on('request', (r) => /\/voices\//.test(r.url()) && asked.push(r.url().replace(/.*\/voices\//, '')));

/** Everything the game says to the page, in the page. */
const install = () =>
  page.evaluate(async () => {
    const g = window.__game;
    const a = g.service('audio');
    const c = a.context;
    const code = `registerProcessor('rec', class extends AudioWorkletProcessor {
      process([i]) { this.port.postMessage([currentFrame, i[0] ? i[0].slice() : null, i[1] ? i[1].slice() : i[0] ? i[0].slice() : null]); return true; } })`;
    await c.audioWorklet.addModule(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })));
    const tap = (node) => {
      const w = new AudioWorkletNode(c, 'rec', { channelCount: 2, channelCountMode: 'explicit' });
      const t = { on: false, blocks: [] };
      w.port.onmessage = (e) => t.on && t.blocks.push(e.data);
      node.connect(w).connect(new GainNode(c, { gain: 0 })).connect(c.destination);
      return t;
    };
    const taps = { speech: tap(a.speech), output: tap(a.output) };
    const T = (window.T = {
      say: (who, text, dx, dz = 0) => {
        const p = g.player.body.position;
        g.events.emit('say', dx === undefined ? { who, text } : { who, text, x: p.x + dx, y: p.y + 1.75, z: p.z + dz });
      },
      /** talk to somebody one metre away with the real prompt and the real key */
      talk: (who, text) => {
        const p = g.player.body.position;
        const at = { x: p.x + 1, y: p.y + 0.9, z: p.z };
        g.interact.add({ id: 'test:talk', position: at, radius: 2, priority: 9, label: 'Talk', onUse: () => { g.interact.remove('test:talk'); T.say(who, text, 1); } });
        g.input.press('interact');
      },
      record: () => { for (const t of Object.values(taps)) { t.blocks.length = 0; t.on = true; } },
      /** per 10 ms: the strength of each pitch, left and right */
      take: (list, which = 'speech') => {
        const t = taps[which];
        const L = [];
        const R = [];
        for (const [, l, r] of t.blocks) for (let i = 0; i < 128; i++) { L.push(l ? l[i] : 0); R.push(r ? r[i] : 0); }
        const n = c.sampleRate / 100;
        const goertzel = (x, from, hz) => {
          const k = 2 * Math.cos((2 * Math.PI * hz) / c.sampleRate);
          let s1 = 0;
          let s2 = 0;
          for (let i = 0; i < 2 * n; i++) { const s = x[from + i] * hann[i] + k * s1 - s2; s2 = s1; s1 = s; }
          return (Math.sqrt(Math.max(0, s1 * s1 + s2 * s2 - k * s1 * s2)) * 2) / n;
        };
        const hann = Array.from({ length: 2 * n }, (_, i) => 0.5 - 0.5 * Math.cos((Math.PI * (i + 0.5)) / n));
        const out = {};
        for (const hz of list) {
          out[hz] = { l: [], r: [] };
          for (let i = 0; i + 2 * n <= L.length; i += n) { out[hz].l.push(goertzel(L, i, hz)); out[hz].r.push(goertzel(R, i, hz)); }
        }
        return out;
      },
    });
  });

const ALL = () => [...tones.values()];
/** Run something in the page, listen for `secs`, and say how long each pitch was heard (s), how loud, and any overlap. */
async function hear(secs, fn, arg, which = 'speech') {
  await page.evaluate(() => window.T.record());
  await page.evaluate(fn, arg);
  await sleep(secs * 1000);
  const raw = await page.evaluate(([l, w]) => window.T.take(l, w), [ALL(), which]);
  const heard = {};
  const on = {};
  for (const hz of ALL()) {
    const v = raw[hz].l.map((x, i) => Math.hypot(x, raw[hz].r[i]));
    on[hz] = v.map((x) => x > 0.012);
    const n = on[hz].filter(Boolean).length;
    const peak = (a) => [...a].sort((x, y) => y - x)[Math.floor(n / 3)] ?? 0;
    if (n > 1) heard[hz] = { secs: n / 100, first: on[hz].indexOf(true) / 100, last: on[hz].lastIndexOf(true) / 100, level: peak(v), left: peak(raw[hz].l), right: peak(raw[hz].r) };
  }
  let both = 0;
  for (let i = 0; i < on[ALL()[0]].length; i++) if (ALL().filter((hz) => on[hz][i]).length > 1) both++;
  return { heard, both, names: Object.keys(heard).map(Number), whole: (hz) => Math.abs((heard[hz]?.secs ?? 0) - SECS) < 0.06 };
}
const just = (r, hz) => r.names.length === 1 && r.names[0] === hz && r.whole(hz) && r.both === 0;
const what = (r) => JSON.stringify(Object.fromEntries(Object.entries(r.heard).map(([k, v]) => [k, `${v.secs} s`])));
const errors = () => logs.filter((l) => /pageerror|\[events\]|\[plugin|unhandled/i.test(l));

try {
  if (part('play')) {
    console.log('one voice');
    await page.route(/\/voices\/index\.json/, (r) => r.fulfill({ json: { v: 'test', keys: [...tones.keys(), GONE].join('') } }));
    await page.route(/\/voices\/.*\.mp3/, (r) => {
      const hz = tones.get(/([0-9a-z]{7})\.mp3/.exec(r.request().url())[1]);
      return hz ? r.fulfill({ body: wav(hz), contentType: 'audio/mpeg' }) : r.fulfill({ status: 404, body: '' });
    });
    await openGame(page, { only: 'audio,voice,ui', heroes: 'none', start: 1, touch: 1, t: 12, w: 'clear', at: '26,36', q: 'low' });
    // the people of this test: nobody walks into it by chance
    await page.evaluate(() => {
      const g = window.__game;
      window.agents = [];
      g.services.set('npc', { crowd: { agents: window.agents }, lines: { isWoman: (n) => n === 'Rhea', data: { names: ['Kunal', 'Neel', 'Varun', 'Rhea'], friends: [] } } });
    });
    await sleep(1500);
    ok(asked.length === 0, 'title screen: nothing of the voices is downloaded', asked.join(' '));
    await page.locator('[data-skip], [data-go]').first().click();
    await page.waitForFunction(() => window.__game.service('audio')?.context?.state === 'running' && window.__game.service('voice').count > 0, null, { timeout: 15000 });
    ok(asked.length === 1 && asked[0].startsWith('index.json'), 'after the start: only the index', asked.join(' '));
    await install();
    await sleep(400);

    let r = await hear(1.3, () => { T.say('Kunal', 'Door wala.', 8); T.say('Neel', 'Paas wala.', 3); });
    ok(just(r, NEAR), 'two people at once: only the nearer one', what(r));
    ok(asked.length === 2, 'and only that clip is fetched', asked.slice(1).join(' '));
    ok(await page.evaluate(() => document.querySelectorAll('.bu-say').length === 2), 'both still have their bubble');

    r = await hear(1, async () => { T.say('Kunal', 'Door wala.', 8); await new Promise((f) => setTimeout(f, 400)); T.say('Neel', 'Paas wala.', 2); });
    ok(just(r, FAR), 'a nearer line during another: not heard, and the first one finishes', what(r));

    r = await hear(1.2, async () => {
      T.say('Kunal', 'Door wala.', 4);
      await new Promise((f) => setTimeout(f, 300));
      T.talk('Varun', 'Haan bol, tujhse baat kar raha hoon.');
      await new Promise((f) => setTimeout(f, 500));
      T.say('Neel', 'Beech mein bola.', 1.5);
      T.talk('Varun', 'Aur ek baat.');
    });
    const gap = (r.heard[REPLY]?.first ?? 0) - (r.heard[FAR]?.last ?? 9);
    ok(r.names.length === 2 && r.heard[FAR]?.secs < SECS - 0.2 && r.whole(REPLY), 'the person you talk to replaces an overheard line, and finishes', what(r));
    ok(r.both === 0 && gap >= 0 && gap < 0.1, 'without a moment of overlap', `${r.both} steps of 10 ms with both, ${Math.round(gap * 1000)} ms between them`);

    r = await hear(1.3, () => { T.say('Kunal', 'Door wala.', 3); T.talk('Varun', 'Haan bol, tujhse baat kar raha hoon.'); });
    ok(just(r, REPLY), 'both in the same moment: the person you talk to', what(r));

    console.log('distance and side');
    const near = await hear(1.2, () => T.say('Neel', 'Paas wala.', 1.5));
    const far = await hear(1.2, () => T.say('Neel', 'Paas wala.', 9));
    const out = await hear(0.9, () => T.say('Neel', 'Paas wala.', 13));
    ok(near.heard[NEAR].level > 2.2 * far.heard[NEAR]?.level && out.names.length === 0, 'quieter with distance, silent beyond 12 m', `${near.heard[NEAR].level.toFixed(3)} at 1.5 m, ${far.heard[NEAR]?.level.toFixed(3)} at 9 m`);
    const side = (k) => hear(1.2, (s) => { const c = window.__game.camera; const e = c.matrixWorld.elements; T.say('Neel', 'Paas wala.', e[0] * 5 * s, e[2] * 5 * s); }, k);
    const right = (await side(1)).heard[NEAR];
    const left = (await side(-1)).heard[NEAR];
    ok(right?.right > 1.2 * right?.left && left?.left > 1.2 * left?.right, 'heard from its side', `right ${right?.left.toFixed(2)}|${right?.right.toFixed(2)}, left ${left?.left.toFixed(2)}|${left?.right.toFixed(2)}`);
    r = await hear(1.2, () => T.say('Guard', 'Ruko beta.'));
    ok(just(r, GUARD) && Math.abs(r.heard[GUARD].left - r.heard[GUARD].right) < 0.01, 'a line without a place is heard plainly');

    console.log('who sounds like what');
    r = await hear(1.2, () => T.say('Rhea', 'Main aa {raha|rahi} hoon.', 3));
    ok(just(r, SHE), 'a woman: the woman\'s voice and "rahi"', what(r));
    r = await hear(1.2, () => T.say('Neel', 'Main aa {raha|rahi} hoon.', 3));
    ok(just(r, HE), 'a man: the man\'s voice and "raha"', what(r));
    const cast = await page.evaluate(() => {
      const v = window.__game.service('voice');
      const at = window.__game.player.body.position;
      const c = (who, text, body) => {
        window.agents.length = 0;
        if (body) window.agents.push({ alive: true, name: body.name ?? who, role: body.role, woman: !!body.woman, post: body.post ? { role: body.post } : null, position: { x: at.x + 3, y: at.y, z: at.z } });
        const r = v.cast({ who, text, ...(body || who === 'Kabir' ? { x: at.x + 3, y: at.y + 1.75, z: at.z } : {}) })?.voice ?? null;
        window.agents.length = 0;
        return r;
      };
      return [
        ['guard at the gate', c('Guard', 'Ruko beta.'), 'guard_man'],
        ['lady guard', c('Guard didi', 'Ruko beta.', { role: 'guard', woman: true }), 'student_woman'],
        ['mess', c('Mess bhaiya', 'Garam hai.', { role: 'mess' }), 'mess_bhaiya'],
        ['counter with a man', c('InS counter', 'Garam hai.', { name: 'Bhaiya', role: 'shopkeeper' }), 'mess_bhaiya'],
        ['counter with a woman', c('InS counter', 'Garam hai.', { name: 'Didi', role: 'shopkeeper', woman: true }), 'student_woman'],
        ['auto driver', c('Neel', 'Chalo baitho.', { role: 'student', post: 'auto_driver' }), 'mess_bhaiya'],
        ['librarian', c('Librarian', 'Shhh!', { name: "Librarian ma'am", role: 'librarian', woman: true }), 'student_woman'],
        ['the player', c('Tum', 'Namak thoda kam hai.'), 'student_man'],
        ['a woman where the name says bhaiya', c('Gaza wale bhaiya', 'Garam hai.', { name: 'Didi', role: 'shopkeeper', woman: true }), null],
        ['a woman with a man\'s words', c('Rhea', 'Main aa raha hoon.'), null],
        ['a name nobody knows', c('Xyz', 'Garam hai.'), null],
        ['professor', c('Professor', 'Quiz kal hai.', { role: 'prof' }), 'guard_man'],
        ['dog', c('Doggo', 'Bhow!'), null],
      ].map(([n, is, want]) => ({ n, is, want }));
    });
    const wrong = cast.filter((x) => x.is !== x.want);
    ok(!wrong.length, `${cast.length} speakers get the right voice or none`, wrong.map((x) => `${x.n}: ${x.is}`).join(', '));

    console.log('background, mute, pause, setting');
    const bed = () => page.evaluate(() => window.__game.service('audio').bed.gain.value);
    await page.evaluate(() => T.say('Neel', 'Paas wala.', 3));
    await sleep(600);
    const low = await bed();
    await sleep(2600);
    const back = await bed();
    ok(low < 0.6 && back > 0.95, 'ambience and music dip under a voice and return', `${low.toFixed(2)}, then ${back.toFixed(2)}`);

    await page.evaluate(() => window.__game.events.emitAny('settings', { muted: true }));
    await sleep(300);
    r = await hear(1.2, () => T.say('Neel', 'Paas wala.', 2), null, 'output');
    ok(!r.names.length, 'muted: nothing at the output', what(r));
    await page.evaluate(() => window.__game.events.emitAny('settings', { muted: false }));
    await sleep(300);
    r = await hear(1.2, () => T.say('Neel', 'Paas wala.', 2), null, 'output');
    ok(!!r.heard[NEAR], 'not muted: it is', what(r));

    await sleep(300);
    r = await hear(0.9, async () => {
      const wait = (ms) => new Promise((f) => setTimeout(f, ms));
      T.say('Neel', 'Paas wala.', 2);
      await wait(300);
      window.__game.service('ui').open('pause');
      await wait(400);
      T.say('Neel', 'Beech mein bola.', 2);
      await wait(300);
      window.__game.service('ui').close();
    });
    ok(r.names.length === 1 && r.heard[NEAR].secs < 0.5, 'pause menu: the line stops, a new one is not spoken, nothing comes back afterwards', what(r));

    await page.evaluate(() => window.__game.service('ui').open('pause'));
    await page.locator('[data-tab="credits"]').click();
    ok(await page.getByText('Voices are AI-generated.').and(page.locator('[data-page="credits"] p')).isVisible(), 'the credits say: Voices are AI-generated.');
    await page.locator('[data-tab="settings"]').click();
    ok(await page.locator('[data-seg="voices"] [data-v="on"]').getAttribute('aria-pressed') === 'true' && (await page.locator('[data-page="settings"] small', { hasText: 'Voices are AI-generated.' }).isVisible()), 'the setting is there, on, with the same line under it');
    await page.locator('[data-seg="voices"]').scrollIntoViewIfNeeded();
    fs.mkdirSync(path.join(ROOT, 'screenshots/wip'), { recursive: true });
    await page.screenshot({ path: path.join(ROOT, 'screenshots/wip/voices_setting.png') });
    await page.setViewportSize({ width: 390, height: 844 });
    await sleep(300);
    await page.locator('[data-seg="voices"]').scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(ROOT, 'screenshots/wip/voices_setting_phone.png') });
    await page.setViewportSize({ width: 900, height: 600 });
    await page.locator('[data-seg="voices"] [data-v="off"]').click();
    const saved = await page.evaluate(() => { window.__game.service('ui').close(); return window.__game.save.get('settings', {}).voices; });
    r = await hear(1.2, () => T.say('Neel', 'Paas wala.', 2));
    ok(saved === false && !r.names.length, 'Voices off: saved, and silent', what(r));
    await page.evaluate(() => window.__game.service('ui').open('pause'));
    await page.locator('[data-tab="settings"]').click();
    await page.locator('[data-seg="voices"] [data-v="on"]').click();
    await page.evaluate(() => window.__game.service('ui').close());
    r = await hear(1.2, () => T.say('Neel', 'Paas wala.', 2));
    ok(just(r, NEAR), 'on again: it speaks', what(r));

    console.log('trouble');
    r = await hear(1.2, async () => {
      T.say('Neel', 'Is line ka clip hai hi nahi.', 2);
      T.say('Neel', 'Clip kho gaya.', 2);
      await new Promise((f) => setTimeout(f, 900));
      T.say('Kunal', 'Door wala.', 3);
    });
    ok(just(r, FAR), 'a line without a clip and a clip that is gone: silent text, and the next line is heard', what(r));
    r = await hear(0.5, async () => {
      const wait = (ms) => new Promise((f) => setTimeout(f, ms));
      const hide = (v) => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => v }); document.dispatchEvent(new Event('visibilitychange')); };
      T.say('Neel', 'Paas wala.', 2);
      await wait(250);
      hide(true);
      await wait(300);
      T.say('Kunal', 'Door wala.', 2);
      hide(false);
      window.__game.service('ui').close();
      await wait(400);
    });
    ok(r.names.length === 1 && r.heard[NEAR].secs < 0.45, 'hidden tab: the line ends there and does not return', what(r));
    ok(!errors().length, 'no errors', errors().join(' | '));
    await page.unroute(/\/voices\/index\.json/);
    await page.unroute(/\/voices\/.*\.mp3/);
  }

  if (part('crowd')) {
    console.log('the real crowd and the real clips');
    logs.length = 0;
    await openGame(page, { only: 'audio,voice,ui,nav,npc,friends', heroes: 'ah_hostel,mess_a,mess_c,mess_d,food_gaza,food_fk,food_ins,food_subspot,dominos,main_gate,library,sac,shopping_complex,b_dome', touch: 1, freeze: 1, t: 12.5, w: 'clear', at: '-40,-20', q: 'low' }, 60000);
    await page.mouse.click(5, 300);
    await page.waitForFunction(() => window.__game.service('voice').count > 0 && window.__game.service('npc')?.count > 3, null, { timeout: 20000 });
    const said = await page.evaluate(async () => {
      const g = window.__game;
      const v = g.service('voice');
      const crowd = g.service('npc').crowd;
      const out = new Map();
      const men = [];
      let overheard = 0;
      g.events.on('say', (s) => {
        const a = crowd.agents.find((x) => x.alive && x.name === s.who && Math.hypot(x.position.x - s.x, x.position.z - s.z) < 0.01);
        const c = v.cast(s);
        if (!c) return void out.set(s.who, null);
        if (a && a.woman !== (c.voice === 'student_woman')) men.push(`${s.who}: ${c.voice}`);
        out.set(c.key, `${c.voice} (${a?.post?.role ?? a?.role ?? s.who}): ${c.text}`);
      });
      for (const [x, z] of [[-40, -20], [-243, 392], [27, -60]]) {
        g.bot.teleport(x, z);
        for (const h of [8, 13, 19, 23]) {
          g.env.setTime(h);
          await new Promise((f) => setTimeout(f, 250));
          for (const a of crowd.agents) if (a.alive) for (let i = 0; i < 12; i++) crowd.talk(a);
          // who may be overheard: the rule of crowd.overhear(), without its distance (K_EXT = 2, K_SEAT = 3)
          const heard = crowd.agents.filter((a) => a.alive && a.kind !== 2 && (a.leader !== null || a.followers > 0 || a.queue !== null || a.kind === 3));
          for (const a of heard) for (let i = 0; i < 3; i++) crowd.say(a, crowd.lines.overheard({ place: crowd.ctxFor(a), hour: h, rain: 0, exam: false }));
          overheard += heard.length;
        }
      }
      return { lines: [...out].filter(([, t]) => t), silent: [...out].filter(([, t]) => !t).map(([w]) => w), men, overheard, posts: crowd.posts.filter((p) => p.role !== 'student').map((p) => ({ is: p.role, place: p.place ?? 'main_gate', role: /auto_driver|delivery/.test(p.role) ? p.role : crowd.postRole(p.role) })) };
    });
    const listed = new Set(JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/voices/lines.json'), 'utf8')).map((l) => l.key));
    const missing = said.lines.filter(([k]) => !listed.has(k)).map(([, t]) => t);
    ok(said.lines.length > 80 && said.overheard > 20 && !missing.length, 'everything the crowd says is in tools/voices/lines.json', `${said.lines.length} different lines, ${said.overheard} people overheard${missing.length ? '; not listed: ' + missing.slice(0, +(process.env.ALL ?? 6)).join(' | ') : ''}`);
    const { place } = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/data/lines.json'), 'utf8'));
    const mute = said.posts.filter((p) => (place[p.place] ?? []).some((t) => !listed.has(clipKey(voiceFor('Kunal', { role: p.role, woman: false }, 'm'), t.replace(/\{([^{}|]*)\|[^{}]*\}/g, '$1')))));
    ok(said.posts.length > 40 && !mute.length, 'and what guards, cooks and drivers say about the place they stand in', `${said.posts.length} posts${mute.map((p) => `; ${p.is} at ${p.place}`).join('')}`);
    ok(!said.men.length, 'no woman with a man\'s voice or the other way round', said.men.slice(0, 5).join(', '));
    console.log(`       without a voice: ${said.silent.join(', ') || 'nobody'}`);

    const clips = await page.evaluate(async () => {
      const g = window.__game;
      const c = g.service('audio').context;
      const { keys } = await (await fetch('voices/index.json')).json();
      const out = [];
      for (const k of keys.match(/.{7}/g).slice(0, 12)) out.push((await c.decodeAudioData(await (await fetch(`voices/${k}.mp3`)).arrayBuffer())).duration);
      return out;
    });
    ok(clips.every((d) => d > 0.4 && d < 9), 'the clips decode', clips.map((d) => d.toFixed(2)).join(' '));
    await install();
    await page.evaluate(() => (window.__game.service('npc').crowd.agents.length = 0)); // nobody else may take the floor
    await sleep(5500); // whoever is speaking now may finish
    await page.evaluate(() => { T.record(); window.__game.events.emit('say', { who: 'Guard', text: 'Beta, curfew hai. Highway pe mat jao, wapas aao!', ms: 3500 }); });
    await sleep(900);
    const line = await page.evaluate(() => window.__game.service('voice').speaking);
    ok(line?.voice === 'guard_man', 'the guard at the highway really says it', line?.text);
    ok(!errors().length, 'no errors', errors().join(' | '));
  }

  if (part('built') && !fs.existsSync(BUILD)) console.log('built: skipped, there is no tmp/voices_build (node tests/voice_check.mjs build)');
  else if (part('built')) {
    console.log('the production build');
    const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', wasm: 'application/wasm', mp3: 'audio/mpeg', svg: 'image/svg+xml' };
    const got = [];
    const server = http.createServer((q, r) => {
      const url = new URL(q.url, 'http://x');
      const f = path.join(BUILD, decodeURIComponent(url.pathname).replace(/\/$/, '/index.html'));
      const there = f.startsWith(BUILD) && fs.existsSync(f);
      if (/^\/voices\//.test(q.url)) got.push(`${there ? 200 : 404} ${q.url}`);
      if (!there) return void r.writeHead(404).end();
      r.writeHead(200, { 'content-type': TYPES[f.split('.').pop()] ?? 'application/octet-stream' });
      fs.createReadStream(f).pipe(r);
    });
    await new Promise((f) => server.listen(0, '127.0.0.1', f));
    logs.length = 0;
    await page.goto(`http://127.0.0.1:${server.address().port}/?touch=1&q=low`, { waitUntil: 'domcontentloaded' });
    await page.locator('[data-skip], [data-go]').first().waitFor({ timeout: 40000 });
    await sleep(1500);
    ok(!got.length, 'first download: nothing of the voices', got.join(' '));
    await page.locator('[data-skip], [data-go]').first().click();
    await page.waitForFunction(() => window.__game?.service('voice')?.count > 0, null, { timeout: 15000 });
    await sleep(1000);
    await page.evaluate(() => window.__game.events.emit('say', { who: 'Guard', text: 'Beta, curfew hai. Highway pe mat jao, wapas aao!', ms: 3500 }));
    await page.waitForFunction(() => window.__game.service('voice').speaking?.voice === 'guard_man', null, { timeout: 4000 }).catch(() => {});
    ok(await page.evaluate(() => window.__game.service('voice').speaking?.voice === 'guard_man'), 'it speaks');
    ok(got.length === 2 && got.every((x) => x.startsWith('200')), 'one request for the index, one for the clip, none that fails', got.join('  '));
    server.closeAllConnections();
    server.close();
  }
} catch (err) {
  bad++;
  console.log('  FAIL the test itself:', err.message.split('\n').slice(0, 4).join(' '), logs.slice(0, 5).join(' | '));
} finally {
  await browser.close();
}
console.log(`${bad ? `${bad} FAILED` : 'all ok'}, ${Math.round((Date.now() - t0) / 1000)} s`);
process.exit(bad ? 1 : 0);
