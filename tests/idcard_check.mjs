// The name-and-batch step on the title, the souvenir ID card, the visitor counts and the two links to the code.
//   node tests/idcard_check.mjs build                         two production builds into tmp/idcard_build (no browser)
//   tmp/browser_queue.sh node tests/idcard_check.mjs [only=title,desk,card,counts,off,trouble,links]
// It serves the builds itself: `plain` has no key and no repository (the way things are now), `key` has a made-up
// key that points at a fake PostHog inside this file. Every request that would leave this machine is stopped and
// counted as a failure. ROOT=<folder> builds another copy of the project.
// Pictures: screenshots/idcard_*.png
import { execFileSync } from 'node:child_process';
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright-core';

const HERE = path.resolve(import.meta.dirname, '..');
const OUT = path.join(HERE, 'tmp/idcard_build');
const FAKE = 48911;
const KEY = 'phc_test_not_a_real_key';
const REPO = 'https://github.com/example/repo';

if (process.argv.includes('build')) {
  const root = process.env.ROOT ? path.resolve(process.env.ROOT) : HERE;
  for (const [name, env] of [
    ['plain', { VITE_POSTHOG_KEY: '', VITE_REPO_URL: '' }],
    ['key', { VITE_POSTHOG_KEY: KEY, VITE_POSTHOG_HOST: `http://127.0.0.1:${FAKE}`, VITE_REPO_URL: `${REPO}/` }],
  ]) {
    execFileSync(path.join(HERE, 'node_modules/.bin/vite'), ['build', '--outDir', path.join(OUT, name), '--emptyOutDir', '--logLevel', 'warn'], { cwd: root, env: { ...process.env, ...env }, stdio: 'inherit' });
  }
  process.exit(0);
}

const only = (process.argv.find((a) => a.startsWith('only=')) || '').slice(5).split(',').filter(Boolean);
const part = (n) => !only.length || only.includes(n);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failures = 0;
const ok = (cond, msg, extra = '') => {
  if (!cond) failures++;
  console.log(`  ${cond ? 'ok  ' : 'FAIL'} ${msg}${cond || !extra ? '' : `  ${extra}`}`);
  return !!cond;
};

// ---- the two builds, each on its own port
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', webp: 'image/webp', svg: 'image/svg+xml', wasm: 'application/wasm', webmanifest: 'application/manifest+json' };
const serve = (dir) =>
  new Promise((done) => {
    const s = http.createServer((q, r) => {
      const f = path.join(dir, decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
      if (!f.startsWith(dir) || !existsSync(f) || !statSync(f).isFile()) return void r.writeHead(404).end();
      r.writeHead(200, { 'Content-Type': TYPES[f.split('.').pop()] || 'application/octet-stream' });
      createReadStream(f).pipe(r);
    });
    s.listen(0, '127.0.0.1', () => done(`http://127.0.0.1:${s.address().port}/`));
  });

// ---- the fake PostHog
const fake = { mode: 'ok', hits: [], hung: [], asked: 0 };
http
  .createServer((q, r) => {
    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type' };
    if (q.method === 'OPTIONS') {
      fake.asked++;
      return void r.writeHead(204, cors).end();
    }
    let body = '';
    q.on('data', (d) => (body += d));
    q.on('end', () => {
      let json = null;
      try {
        json = JSON.parse(body);
      } catch {
        /* judged below */
      }
      wire.push(`${q.url}\n${JSON.stringify(q.headers)}\n${body}`);
      fake.hits.push({ url: q.url, method: q.method, headers: q.headers, json });
      if (fake.mode === 'hang') return void fake.hung.push(r);
      r.writeHead(fake.mode === 'ok' ? 200 : 500, { ...cors, 'Content-Type': 'application/json' }).end('{"status":"Ok"}');
    });
  })
  .listen(FAKE, '127.0.0.1');
/** everything that reached the fake PostHog in the whole run, as text: searched for names at the end */
const wire = [];
const sent = () => fake.hits.flatMap((h) => h.json?.batch ?? []);
const named = (n) => sent().filter((e) => e.event === n);
const reset = (mode = 'ok') => {
  fake.mode = mode;
  fake.hits.length = 0;
  for (const r of fake.hung.splice(0)) r.destroy();
};

const plain = await serve(path.join(OUT, 'plain'));
const keyed = await serve(path.join(OUT, 'key'));
mkdirSync(path.join(HERE, 'screenshots/wip'), { recursive: true });
const pic = (n) => path.join(HERE, 'screenshots', `idcard_${n}.png`);

const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-webgl', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--autoplay-policy=no-user-gesture-required'],
});
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
/** the interface alone, without the landmarks: boots in a few seconds */
const LEAN = { only: 'ui,visitors', heroes: 'none' };

async function visitor({ phone = null, init = null } = {}) {
  const ctx = await browser.newContext(phone ? { viewport: { width: phone[0], height: phone[1] }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, userAgent: UA } : { viewport: { width: 1440, height: 860 } });
  const v = { ctx, outside: [], errors: [], page: null };
  await ctx.route(
    (u) => u.hostname !== '127.0.0.1' && /^http/.test(u.protocol),
    (r) => {
      v.outside.push(r.request().url());
      return r.abort();
    },
  );
  if (init) await ctx.addInitScript(init);
  v.page = await ctx.newPage();
  v.page.on('pageerror', (e) => v.errors.push(e.message));
  v.open = async (base, query = {}) => {
    await v.page.goto(`${base}?${new URLSearchParams(query)}`, { waitUntil: 'domcontentloaded' });
    await v.page.waitForFunction(() => window.__ready === true || window.__error, null, { timeout: 180000 });
    await sleep(700);
  };
  v.playing = () => v.page.waitForFunction(() => document.querySelector('.bu.playing') && !document.querySelector('.bu-start'), null, { timeout: 8000 });
  return v;
}
const profile = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('bgr.idcard') || 'null'));
/** boxes of the title's parts, and what is wrong with them */
const TITLE = () => {
  const el = document.querySelector('.bu-start');
  const box = (s) => {
    const n = el.querySelector(s);
    const r = n?.getBoundingClientRect();
    return r && r.width ? { l: r.left, t: r.top, r: r.right, b: r.bottom, h: r.height, font: parseFloat(getComputedStyle(n).fontSize) } : null;
  };
  return { W: innerWidth, H: innerHeight, sw: Math.max(el.scrollWidth - el.clientWidth, document.documentElement.scrollWidth - innerWidth), over: el.scrollHeight - el.clientHeight, name: box('.bu-who input'), batch: box('.bu-who select'), go: box('[data-go]'), skip: box('[data-skip]'), note: el.querySelector('.bu-who-note')?.textContent.trim(), sw2: !!el.querySelector('[data-nocount]'), line: el.querySelector('.bu-st-line').textContent, h1: box('h1') };
};
const inside = (b, t, [st, sr, sb, sl] = [0, 0, 0, 0], H = t.H) => !!b && b.l >= sl - 0.5 && b.t >= st - 0.5 && b.r <= t.W - sr + 0.5 && b.b <= H - sb + 0.5;

try {
  // ================================================================ the title on phones, without a key
  if (part('title')) {
    for (const [size, safe] of [[[390, 844], [47, 0, 34, 0]], [[844, 390], [0, 47, 21, 47]], [[360, 640], null], [[640, 360], null]]) {
      const tag = size.join('x');
      const full = size[0] === 390;
      console.log(`\n== title ${tag}`);
      reset();
      const v = await visitor({ phone: size });
      const { page } = v;
      await v.open(plain, { ...(full ? { load: 'bg' } : LEAN), analytics: 'test', ...(safe ? { safe: safe.join(',') } : {}) });
      const t = await page.evaluate(TITLE);
      ok(t.sw <= 1 && t.over <= 1, `${tag}: the whole title fits, no scrolling either way`, JSON.stringify(t));
      ok([t.name, t.batch, t.go, t.skip].every((b) => inside(b, t, safe ?? undefined)), `${tag}: fields, Enter and Skip are on the screen, clear of the notch`, JSON.stringify(t));
      ok(t.name.font >= 16 && t.batch.font >= 16, `${tag}: fields are ${t.name.font} px, so an iPhone does not zoom in`);
      ok([t.name, t.batch, t.go, t.skip].every((b) => b.h >= 44), `${tag}: everything to tap is at least 44 px tall`);
      ok(t.note === 'Your name stays on this device.' && !t.sw2, `${tag}: without a key the line says the name stays on the device`, t.note);
      await page.screenshot({ path: full ? pic('title_phone') : size[0] === 844 ? pic('title_phone_side') : path.join(HERE, `screenshots/wip/idcard_title_${tag}.png`) });

      // the keyboard: once as a phone that keeps its window size (iPhone, Chrome), once as one that shrinks it
      const kb = size[1] > size[0] ? 336 : 200;
      await page.tap('.bu-who input');
      await page.evaluate((h) => {
        Object.defineProperty(window.visualViewport, 'height', { configurable: true, get: () => h });
        window.visualViewport.dispatchEvent(new Event('resize'));
      }, size[1] - kb);
      await sleep(150);
      let k = await page.evaluate(TITLE);
      ok([k.name, k.batch, k.go, k.skip].every((b) => inside(b, k, undefined, size[1] - kb)) && k.sw <= 1, `${tag}: with the keyboard open fields and buttons are above it`, JSON.stringify(k));
      await page.screenshot({ path: path.join(HERE, `screenshots/wip/idcard_keyboard_${tag}.png`) });
      await page.evaluate(() => {
        delete window.visualViewport.height;
        window.visualViewport.dispatchEvent(new Event('resize'));
      });
      await page.setViewportSize({ width: size[0], height: size[1] - kb });
      await sleep(400);
      k = await page.evaluate(TITLE);
      ok([k.name, k.batch, k.go, k.skip].every((b) => inside(b, k)) && k.sw <= 1, `${tag}: the same where the keyboard shrinks the window`, JSON.stringify(k));
      await page.setViewportSize({ width: size[0], height: size[1] });
      await sleep(400);

      if (full) {
        await page.fill('.bu-who input', 'Asha Rao');
        await page.selectOption('.bu-who select', '2020');
        await page.tap('[data-go]');
        await v.playing();
        const p = await profile(page);
        ok(p.name === 'Asha' && p.batch === 2020, `${tag}: "Asha Rao" is kept as "Asha", batch 2020`, JSON.stringify(p));
        ok(await page.locator('.bu-flash').count(), `${tag}: the card turns over after Enter`);
        await sleep(900);
        await page.screenshot({ path: pic('card_flip') });
        const free = await page.evaluate(() => !window.__game.input.uiCapture && !window.__game.paused);
        ok(free, `${tag}: the game runs on behind the card`);
        await sleep(2400);
        ok(!(await page.locator('.bu-flash').count()), `${tag}: and is gone by itself after about three seconds`);
        await sleep(3500);
        await page.evaluate(() => window.__game.service('ui').open('pause'));
        await sleep(500);
        const m = await page.evaluate(() => ({ row: document.querySelector('.bu-idrow').textContent, links: document.querySelectorAll('.bu-links').length }));
        ok(/Asha/.test(m.row) && /Batch of 2020/.test(m.row), `${tag}: the pause menu has the card and Edit`, m.row);
        ok(m.links === 0, `${tag}: without a repository address "Report a bug" and "Contribute" are not there`);
        await page.screenshot({ path: pic('pause_phone') });
        await page.tap('.bu-idrow [data-open]');
        await sleep(900);
        await page.screenshot({ path: path.join(HERE, 'screenshots/wip/idcard_screen_phone.png') });
        await page.evaluate(() => { const u = window.__game.service('ui'); u.close(); u.close(); });
        // the second visit
        await v.open(plain, { ...LEAN, analytics: 'test' });
        const again = await page.evaluate(() => ({ fields: document.querySelectorAll('.bu-who, [data-skip]').length, go: document.querySelector('[data-go]').textContent }));
        ok(again.fields === 0 && again.go === 'Resume', `${tag}: a returning visitor is not asked again`, JSON.stringify(again));
      } else {
        await page.tap('[data-skip]');
        await v.playing();
        const p = await profile(page);
        ok(p.name === '' && p.batch === null && !(await page.locator('.bu-flash').count()), `${tag}: Skip goes straight in, no card in the way`, JSON.stringify(p));
        await page.evaluate(() => window.__game.service('ui').open('pause'));
        await sleep(300);
        const cut = await page.evaluate(() => { const p = document.querySelector('.bu-pause').getBoundingClientRect(); return [...document.querySelectorAll('.bu-menu-top button, .bu-idrow small')].filter((n) => { const r = n.getBoundingClientRect(); return !r.width || r.left < p.left + 8 || r.right > p.right - 8 || r.bottom > innerHeight || n.scrollWidth > n.clientWidth + 1; }).map((n) => n.textContent.trim() || n.className); });
        ok(!cut.length, `${tag}: pause menu: Resume, the card and Edit are whole`, cut.join(' | '));
        await page.screenshot({ path: path.join(HERE, `screenshots/wip/idcard_pause_${tag}.png`) });
      }
      ok(!v.outside.length && !fake.hits.length, `${tag}: no key, no request to anybody (even with ?analytics=test)`, v.outside.join(' '));
      ok(await page.evaluate(() => localStorage.getItem('bgr.visitor') === null), `${tag}: and no visitor id is made`);
      ok(!v.errors.length, `${tag}: no page errors`, v.errors.join(' | '));
      await v.ctx.close();
    }
  }

  // ================================================================ a computer: keys, odd names, the card's screen
  if (part('desk')) {
    console.log('\n== desktop');
    const v = await visitor();
    const { page } = v;
    await v.open(plain, { load: 'bg', wake: '0' });
    await page.screenshot({ path: pic('title_desktop') });
    const state = () => page.evaluate(() => { const g = window.__game; const p = g.player.body.position; return { x: p.x, y: p.y, z: p.z, yaw: g.follow.yaw, fp: g.follow.firstPerson, modal: g.services.get('ui') && document.querySelector('.bu').dataset.modal, started: !!document.querySelector('.bu.playing'), photo: document.body.classList.contains('bu-shooting') }; });
    ok(await page.evaluate(() => document.activeElement.matches('.bu-who input')), 'the name can be typed at once');
    const a = await state();
    await page.keyboard.type('wasdemcvfpgx', { delay: 60 });
    for (const k of ['Space', 'KeyW']) {
      await page.keyboard.down(k);
      await sleep(350);
      await page.keyboard.up(k);
    }
    const b = await state();
    // (a body at rest still settles by less than a thousandth of a millimetre)
    const still = ['x', 'y', 'z', 'yaw'].every((k) => Math.abs(a[k] - b[k]) < 0.001) && ['fp', 'modal', 'started', 'photo'].every((k) => a[k] === b[k]);
    ok(still, 'the game does not react to W A S D E M C Space typed in the field', JSON.stringify([a, b]));
    ok((await page.inputValue('.bu-who input')).startsWith('wasdemcvfpgx '), 'and the letters and the space arrive in it', await page.inputValue('.bu-who input'));
    await page.fill('.bu-who input', '<b>x</b>');
    await page.keyboard.press('Enter');
    ok(await page.evaluate(() => document.activeElement.matches('.bu-who select')), 'Enter after the name goes on to the batch');
    await page.selectOption('.bu-who select', 'visitor');
    await page.click('[data-go]');
    await v.playing();
    ok((await profile(page)).name === 'bxb', '"<b>x</b>" is only its letters', JSON.stringify(await profile(page)));
    await sleep(500);
    await page.keyboard.press('KeyW');
    await sleep(500);
    ok(!(await page.locator('.bu-flash').count()), 'any key sends the card away');
    // what somebody could put into the storage by hand
    await page.evaluate(() => localStorage.setItem('bgr.idcard', JSON.stringify({ name: '<img/src=x/onerror=alert(1)>', batch: '<b>', no: '<i>' })));
    await page.evaluate(() => window.__game.service('ui').open('pause'));
    await sleep(300);
    const row = await page.evaluate(() => ({ html: document.querySelector('.bu-idrow span').innerHTML }));
    ok(!/<(img|i)\b/.test(row.html), 'a tampered name stays text', row.html);
    // Edit
    await page.click('.bu-idrow [data-arg="edit"]');
    await sleep(300);
    await page.fill('.bu-idc input', 'Ananya-O’Brien');
    await page.selectOption('.bu-idc select', '2016');
    await page.click('.bu-idc [type="submit"]');
    await sleep(900);
    const p = await profile(page);
    ok(p.name === 'Ananya-O’Brien' && p.batch === 2016, 'Edit changes the card', JSON.stringify(p));
    await page.screenshot({ path: pic('screen_desktop') });
    await page.evaluate(() => window.__game.service('ui').close());
    await sleep(300);
    await page.screenshot({ path: pic('pause_menu') });
    // the switch in the options
    await page.click('.bu-pause [data-tab="settings"]');
    await page.click('.bu-pause [data-nocount]');
    ok(await page.evaluate(() => document.querySelector('.bu-pause [data-nocount]').getAttribute('aria-checked') === 'true' && localStorage.getItem('bgr.nocount') === 'true'), '"Don\'t count me" in the options is remembered');
    await page.screenshot({ path: path.join(HERE, 'screenshots/wip/idcard_settings.png') });
    // the album
    await page.evaluate(() => window.__game.service('ui').open('album'));
    await page.click('.bu-album [data-cat="idcard"]');
    await sleep(400);
    await page.screenshot({ path: path.join(HERE, 'screenshots/wip/idcard_album.png') });
    await page.click('.bu-al-card');
    ok(await page.evaluate(() => document.querySelector('.bu').dataset.modal === 'idcard'), 'the album has the card as a page, and it opens');
    ok(!v.errors.length && !v.outside.length, 'no page errors, nothing asked from outside', [...v.errors, ...v.outside].join(' | '));
    await v.ctx.close();
  }

  // ================================================================ the pictures themselves
  if (part('card')) {
    console.log('\n== card');
    const v = await visitor();
    const { page } = v;
    await v.open(plain, LEAN);
    await page.fill('.bu-who input', 'Asha');
    await page.selectOption('.bu-who select', '2020');
    await page.click('[data-go]');
    await v.playing();
    await page.evaluate(() => {
      const g = window.__game;
      for (const p of g.places.listed().slice(0, 12)) g.places.markVisited(p.id);
      window.__cards = [];
      g.events.onAny('idcard', (e) => window.__cards.push(e));
      g.service('ui').open('idcard');
    });
    const size = (f) => { const b = readFileSync(f); return [b.toString('latin1', 1, 4), b.readUInt32BE(16), b.readUInt32BE(20)].join(' '); };
    for (const [format, file, want] of [['card', pic('card_front'), 'PNG 1080 680'], ['story', pic('story'), 'PNG 1080 1920']]) {
      await page.click(`.bu-idc [data-format="${format}"]`);
      await sleep(900);
      const [d] = await Promise.all([page.waitForEvent('download', { timeout: 8000 }), page.click('.bu-idc [data-save]')]);
      await d.saveAs(file);
      ok(size(file) === want, `Save gives ${d.suggestedFilename()}, ${want}`, size(file));
    }
    // sharing: with a share sheet (made up here) and without one
    const [d] = await Promise.all([
      page.waitForEvent('download', { timeout: 8000 }),
      page.evaluate(() => {
        Object.defineProperty(navigator, 'canShare', { configurable: true, value: undefined });
        document.querySelector('.bu-idc [data-share]').click();
      }),
    ]);
    ok(!!d, 'Share without a share sheet downloads the picture');
    const shared = await page.evaluate(async () => {
      let got = null;
      Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
      Object.defineProperty(navigator, 'share', { configurable: true, value: async (x) => void (got = { type: x.files[0].type, size: x.files[0].size, active: navigator.userActivation.isActive }) });
      document.querySelector('.bu-idc [data-share]').click();
      await new Promise((r) => setTimeout(r, 200));
      return got;
    });
    ok(shared?.type === 'image/png' && shared.size > 20000, 'Share with one hands over the PNG', JSON.stringify(shared));
    const said = await page.evaluate(() => window.__cards.map((c) => `${c.how}:${c.format}`).join(' '));
    ok(said === 'saved:card saved:story saved:story shared:story', 'each is told to the counter once', said);
    ok(!v.errors.length && !v.outside.length, 'no page errors', v.errors.join(' | '));
    await v.ctx.close();
  }

  // ================================================================ counting, against the fake server
  if (part('counts')) {
    console.log('\n== counts');
    reset();
    const v = await visitor({ phone: [390, 844] });
    const { page } = v;
    await v.open(keyed, { ...LEAN, analytics: 'test', s: 'wa' });
    const t = await page.evaluate(TITLE);
    ok(t.note === 'Your name stays on this device. We count visits, batch and places explored. You can turn this off in the pause menu.' && !t.sw2 && t.over <= 1, 'with a key the line says what is counted and where to turn it off; the switch is not on the title', JSON.stringify(t));
    await page.screenshot({ path: pic('title_phone_counted') });
    await sleep(1500);
    ok(!fake.hits.length, 'nothing goes out while the title is still up', JSON.stringify(sent()));
    await page.fill('.bu-who input', 'Asha');
    await page.selectOption('.bu-who select', '2020');
    await page.tap('[data-go]');
    await v.playing();
    await sleep(2600);
    ok(named('visit').length === 1 && named('visit')[0].properties.source === 'wa' && named('visit')[0].properties.device === 'phone' && named('visit')[0].properties.returning === false, 'visit: source wa, phone, first time', JSON.stringify(named('visit')));
    ok(named('enter').length === 1 && named('enter')[0].properties.name_given === true && named('enter')[0].properties.batch === '2020', 'enter: the batch, and only THAT a name was given', JSON.stringify(named('enter')));
    // two and a half minutes of play in a few seconds, with things done on the way
    // three places on their own: inside one another's circle the game ticks off only one of them
    const picks = await page.evaluate(() => {
      const g = window.__game;
      const all = g.places.list.filter((p) => Number.isFinite(p.x));
      return all.filter((p) => p.listed !== false && !g.places.isVisited(p.id) && all.every((o) => o === p || Math.hypot(o.x - p.x, o.z - p.z) > o.radius + p.radius + 10)).slice(0, 3).map((p) => p.id);
    });
    await page.evaluate(async (picks) => {
      const g = window.__game;
      g.manual = true;
      g.renderOverride = () => {};
      const run = (s) => { for (let i = 0; i < s * 10; i++) { if (i % 50 === 0) window.dispatchEvent(new PointerEvent('pointermove')); g.advance(0.1); } };
      for (const id of picks) { const p = g.places.get(id); g.bot.teleport(p.x, p.z); run(2); }
      g.events.emit('interior', { id: 'library:hall' });
      g.events.emit('interior', { id: null });
      g.events.emit('interior', { id: 'library:hall' });
      g.events.emitAny('challenge', { type: 'start', id: 'sprint', title: 'A title' });
      g.events.emitAny('bought', { shop: 'supermarket', item: 'balti', name: 'Balti' });
      g.events.emitAny('foodEaten', { joint: 'gaza', item: 'maggi', name: 'Maggi' });
      for (let i = 0; i < 6; i++) g.events.emit('mount', { vehicle: 'cycle' });
      g.events.emit('callFriend', { id: 'f1' });
      g.events.emitAny('idcard', { how: 'shared', format: 'story' });
      run(150);
      g.manual = false;
    }, picks);
    const hide = (on) => page.evaluate((h) => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
      document.dispatchEvent(new Event('visibilitychange'));
    }, on);
    await hide(true);
    await sleep(500);
    const n = (e) => named(e).length;
    const places = named('place_first_visit').map((e) => e.properties);
    ok(picks.length === 3 && picks.every((id) => places.some((p) => p.place === id)) && places.every((p, i) => i === 0 || p.places === places[i - 1].places + 1), `place_first_visit: ${places.map((p) => `${p.place} (${p.places})`).join(', ')}`, JSON.stringify(places));
    ok(n('interior_enter') === 1 && named('interior_enter')[0].properties.interior === 'library:hall', 'interior_enter once per interior');
    const acts = named('activity').map((e) => `${e.properties.type}=${e.properties.id}`).join(' ');
    ok(acts === 'challenge_start=sprint shop=supermarket:balti food=gaza:maggi cycle=cycle cycle=cycle cycle=cycle call=f1', `activity: ${acts}`);
    ok(n('progress') === 1 && named('progress')[0].properties.minutes === 2 && named('progress')[0].properties.percent > 0, `progress after two minutes: ${JSON.stringify(named('progress').map((e) => e.properties))}`);
    ok(n('performance') === 1 && /^(under 20|\d\d-\d\d|55\+)$/.test(named('performance')[0].properties.fps), `performance once: ${JSON.stringify(named('performance').map((e) => e.properties))}`);
    ok(n('card_shared') === 1, 'card_shared');
    ok(n('leave') === 1 && named('leave')[0].properties.minutes >= 2.4 && !!named('leave')[0].properties.last_place, `leave: ${JSON.stringify(named('leave').map((e) => e.properties))}`);
    // back to the tab, half a minute more, gone again: the same event with new numbers
    await hide(false);
    await page.evaluate(() => { const g = window.__game; g.service('ui').close(); g.setPaused(false); g.manual = true; for (let i = 0; i < 300; i++) g.advance(0.1); g.manual = false; });
    await hide(true);
    await sleep(500);
    const l = named('leave');
    ok(l.length === 2 && l[0].uuid === l[1].uuid && l[0].timestamp === l[1].timestamp && l[1].properties.minutes > l[0].properties.minutes, 'leaving a second time renews the same event (same uuid and time)', JSON.stringify(l));
    await hide(false);
    // everything that went out, looked at as a whole
    const all = sent();
    const known = { visit: 'source device returning', enter: 'returning name_given batch', place_first_visit: 'place places minutes', interior_enter: 'interior', activity: 'type id', progress: 'minutes places percent', leave: 'minutes places percent last_place', card_shared: 'format', performance: 'tier fps' };
    const stray = all.filter((e) => !known[e.event] || Object.keys(e.properties).some((k) => !known[e.event].split(' ').includes(k) && !['$process_person_profile', '$geoip_disable'].includes(k)));
    ok(!stray.length, 'only the listed events with only the listed properties', JSON.stringify(stray.slice(0, 3)));
    const ids = new Set(all.map((e) => e.distinct_id));
    ok(ids.size === 1 && /^[0-9a-f-]{36}$/.test([...ids][0]) && all.every((e) => e.uuid && e.properties.$process_person_profile === false && e.properties.$geoip_disable === true), 'one random id; anonymous event, no location, on every one');
    ok(fake.hits.every((h) => h.method === 'POST' && h.url === '/batch/' && h.json?.api_key === KEY && !h.headers.cookie && !h.headers.referer), 'POST /batch/ with the key; no cookie, no page address');
    ok((await v.ctx.cookies()).length === 0, 'no cookies are set');
    // the cap
    await page.evaluate(() => { const c = window.__game.service('visitors'); for (let i = 0; i < 400; i++) c.capture('activity', { type: 'x', id: String(i) }); c.flush(true); });
    await sleep(500);
    ok(new Set(sent().map((e) => e.uuid)).size <= 200, `never more than 200 events a visit (${new Set(sent().map((e) => e.uuid)).size})`);
    ok(!v.errors.length && !v.outside.length, 'no page errors, nothing sent anywhere else', [...v.errors, ...v.outside].join(' | '));

    // coming back, and where people come from. Closing the page while it loads is enough to be counted.
    reset();
    const quick = async (q, referer) => {
      reset();
      await page.goto(`${keyed}?${new URLSearchParams({ ...LEAN, analytics: 'test', ...q })}`, { waitUntil: 'load', referer });
      await sleep(2500);
      await page.goto('about:blank');
      await sleep(500);
      return named('visit')[0]?.properties ?? {};
    };
    let q = await quick({ utm_source: 'News<b> Letter' });
    ok(q.source === 'newsbletter' && q.returning === true, 'utm_source is used, cleaned; the visitor is a returning one', JSON.stringify(q));
    ok(n('visit') === 1 && n('enter') === 0 && n('leave') === 0, 'somebody who closes the loading page is a visit and nothing else');
    q = await quick({ s: 'ig', utm_source: 'other' });
    ok(q.source === 'ig', '?s= wins over utm_source', JSON.stringify(q));
    ok(fake.asked === 0, 'no permission request before an event (a closing page would not get past it)', String(fake.asked));
    q = await quick({ s: 'nonsense' });
    ok(q.source === 'direct', 'an unknown ?s= counts as direct', JSON.stringify(q));
    await v.ctx.close();
  }

  // ================================================================ everybody who must not be counted
  if (part('off')) {
    console.log('\n== not counted');
    const cases = [
      ['a local address and an automated browser', { query: {} }, /stays on this device/],
      ['?freeze', { query: { freeze: '1', start: '1' } }, /stays on this device/],
      ['"Don\'t count me" from an earlier visit', { query: { analytics: 'test' }, init: () => localStorage.setItem('bgr.nocount', 'true') }, /You are not counted/],
      ['Global Privacy Control', { query: { analytics: 'test' }, init: () => Object.defineProperty(navigator, 'globalPrivacyControl', { get: () => true }) }, /not to track you/],
      ['Do Not Track', { query: { analytics: 'test' }, init: () => Object.defineProperty(navigator, 'doNotTrack', { get: () => '1' }) }, /not to track you/],
    ];
    for (const [name, c, says] of cases) {
      reset();
      const v = await visitor({ init: c.init });
      await v.open(keyed, { ...LEAN, ...c.query });
      const text = await v.page.textContent('.bu-who-note');
      await v.page.fill('.bu-who input', 'Asha');
      await v.page.click('[data-go]');
      await v.playing();
      await sleep(2300);
      const id = await v.page.evaluate(() => { window.__game.service('visitors').flush?.(true); return localStorage.getItem('bgr.visitor'); });
      await v.page.goto('about:blank');
      await sleep(400);
      ok(!fake.hits.length && !v.outside.length && id === null && says.test(text), `${name}: nothing is sent, no id is made, and the title says so`, `${fake.hits.length} requests, id ${id}, "${text}"`);
      await v.ctx.close();
    }
  }

  // ================================================================ the switch in the pause menu, during a visit
  if (part('off')) {
    reset();
    const v = await visitor({ phone: [390, 844] });
    const { page } = v;
    await v.open(keyed, { ...LEAN, analytics: 'test' });
    await page.tap('[data-skip]');
    await v.playing();
    await sleep(2600);
    ok(named('visit').length === 1 && named('enter').length === 1, 'before the switch: the visit is counted', JSON.stringify(sent()));
    await page.evaluate(() => window.__game.service('ui').open('pause'));
    await page.tap('.bu-pause [data-tab="settings"]');
    await page.tap('.bu-pause [data-nocount]');
    await sleep(300);
    const before = fake.hits.length;
    const says = await page.textContent('.bu-pause [data-count] small');
    await page.screenshot({ path: path.join(HERE, 'screenshots/wip/idcard_pause_switch.png') });
    await page.evaluate(() => { const c = window.__game.service('visitors'); c.capture('activity', { type: 'x', id: 'after' }); c.flush(true); });
    await page.goto('about:blank');
    await sleep(600);
    ok(fake.hits.length === before && says === 'You are not counted', 'after the switch in the pause menu nothing more is sent, not even when the page closes', `${before} -> ${fake.hits.length}, "${says}"`);
    await v.ctx.close();
  }

  // ================================================================ the service is broken
  if (part('trouble')) {
    console.log('\n== trouble');
    for (const mode of ['500', 'hang']) {
      reset(mode);
      const v = await visitor();
      const { page } = v;
      await v.open(keyed, { ...LEAN, analytics: 'test' });
      await page.click('[data-skip]');
      await v.playing();
      await sleep(2200);
      const first = fake.hits.length;
      const f0 = await page.evaluate(() => window.__game.frame);
      await sleep(1500);
      const f1 = await page.evaluate(() => window.__game.frame);
      ok(first === 1 && f1 - f0 > 40, `${mode}: the game runs on (${((f1 - f0) / 1.5).toFixed(0)} frames a second)`, `${first} requests`);
      if (mode === '500') {
        for (let i = 0; i < 5; i++) {
          await page.evaluate(() => { const c = window.__game.service('visitors'); c.capture('activity', { type: 'x', id: 'y' }); c.flush(true); });
          await sleep(300);
        }
        ok(fake.hits.length === 3, `500: it gives up after three tries (${fake.hits.length})`);
        const ids = fake.hits.map((h) => h.json.batch.find((e) => e.event === 'visit')?.uuid);
        ok(new Set(ids).size === 1 && !!ids[0], '500: a retry carries the same event ids, so nothing is counted twice', JSON.stringify(ids));
      } else {
        await sleep(9000);
        ok(await page.evaluate(() => window.__game.service('visitors').flight === null), 'hang: the request is dropped after ten seconds');
      }
      const shown = await page.evaluate(() => [...document.querySelectorAll('.toast')].map((t) => t.textContent).join(' | '));
      ok(!v.errors.length && !/fail|error|network/i.test(shown), `${mode}: no error reaches the page or the player`, [...v.errors, shown].join(' | '));
      await v.ctx.close();
    }
    reset();
  }

  // ================================================================ "Report a bug" and "Contribute on GitHub"
  if (part('links')) {
    console.log('\n== links');
    const v = await visitor({ phone: [390, 844] });
    const { page } = v;
    await v.open(keyed, LEAN);
    await page.fill('.bu-who input', 'Zebediah');
    await page.selectOption('.bu-who select', '2013');
    await page.tap('[data-go]');
    await v.playing();
    await page.evaluate(() => { const g = window.__game; localStorage.setItem('bgr.visitor', '"11111111-2222-4333-8444-555555555555"'); const p = g.places.get('library'); g.bot.teleport(p.x, p.z); });
    await sleep(900);
    await page.evaluate(() => window.__game.service('ui').open('pause'));
    await sleep(400);
    const l = await page.evaluate(() => [...document.querySelectorAll('.bu-pause .bu-links a')].map((a) => ({ page: a.closest('[data-page]').dataset.page, text: a.textContent, href: a.href, rel: a.rel, target: a.target })));
    ok(l.map((a) => `${a.page}:${a.text}`).join(' | ') === 'menu:Report a bug | menu:Contribute on GitHub | credits:Report a bug | credits:Contribute on GitHub', 'both entries are in the pause menu and in the credits', JSON.stringify(l));
    ok(l.every((a) => a.rel === 'noopener' && a.target === '_blank') && l[1].href === REPO && l[3].href === REPO, `"Contribute" opens ${REPO}; all in a new tab with rel=noopener`);
    const u = new URL(l[0].href);
    const f = Object.fromEntries(u.searchParams);
    ok(u.origin + u.pathname === `${REPO}/issues/new` && Object.keys(f).join() === 'template,where,device' && f.template === 'bug_report.yml', `"Report a bug" opens ${u.origin + u.pathname}?template=bug_report.yml with where and device`, l[0].href);
    ok(/^.*Library.*, x -?\d+, z -?\d+, \d+:\d\d [AP]M, \w+$/.test(f.where), `where = "${f.where}"`);
    ok(/^phone, (low|medium|high|ultra) graphics, \d+ fps, build [\w-]{8}$/.test(f.device), `device = "${f.device}"`);
    ok(l.every((a) => !/Zebediah|2013|11111111/i.test(decodeURIComponent(a.href))), 'neither the name nor the batch nor the visitor id is in a link');
    await page.screenshot({ path: path.join(HERE, 'screenshots/wip/idcard_links.png') });
    const [tab] = await Promise.all([v.ctx.waitForEvent('page'), page.tap('.bu-pause [data-page="menu"] [data-bug]')]);
    await sleep(500);
    ok(v.outside.some((x) => x.startsWith(`${REPO}/issues/new?`)), 'a tap opens it in a new tab (stopped here, not sent)', `${tab.url()} ${v.outside.join(' ')}`);
    ok(!v.errors.length, 'no page errors', v.errors.join(' | '));
    await v.ctx.close();
  }
  if (part('counts')) {
    const typed = /asha|zebediah|ananya|brien/i;
    ok(wire.length > 5 && !wire.some((w) => typed.test(w) || typed.test(decodeURIComponent(w.replace(/%(?![0-9a-f]{2})/gi, '%25')))), `no name typed in this run is in any of the ${wire.length} requests (address, headers, body)`);
  }
} catch (err) {
  failures++;
  console.log('  FAIL the test itself stopped:', err);
} finally {
  await browser.close();
}
console.log(failures ? `\nidcard_check: ${failures} FAILED` : '\nidcard_check: all passed');
process.exit(failures ? 1 : 0);
