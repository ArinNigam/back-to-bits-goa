// Link-preview picture (public/og.jpg, 1200 x 630): a real frame of the game, the B-Dome in afternoon
// light, with the title lettering of the start screen. Needs the dev server running.
//   node tools/og_image.mjs [out=public/og.jpg]
import { launch, openGame, sleep } from '../tests/lib.mjs';

const out = process.argv[2] || 'public/og.jpg';
// where the player stands [x, z, heading], the camera [x, y, z, lookX, lookY, lookZ], the hour
const VIEW = { at: [234, -148, 1.0], cam: [210, 70.5, -134, 241, 70.5, -180], t: 16.0 };

const { browser, page, logs } = await launch({ width: 1200, height: 630 });
try {
  await openGame(page, { q: 'ultra', freeze: '1', res: 'fixed' }, 150000);
  await page.waitForFunction(() => window.__game.heroes.settled, null, { timeout: 120000 });
  await page.evaluate((v) => {
    const g = window.__game;
    g.env.setTime(v.t);
    g.env.setWeather('clear', true);
    g.bot.teleport(v.at[0], v.at[1], undefined, v.at[2]);
    const c = v.cam;
    g.follow.override = (cam) => {
      cam.position.set(c[0], c[1], c[2]);
      cam.lookAt(c[3], c[4], c[5]);
    };
    document.getElementById('ui').style.display = 'none';
    const o = document.createElement('div');
    o.id = 'og';
    o.innerHTML = `
      <style>
        #og { position: fixed; inset: 0; z-index: 99; font-family: 'Avenir Next', 'Segoe UI', system-ui, sans-serif; pointer-events: none;
              background: linear-gradient(90deg, rgba(22,10,4,0.78) 0%, rgba(22,10,4,0.5) 34%, rgba(22,10,4,0) 62%), linear-gradient(0deg, rgba(22,10,4,0.5) 0%, rgba(22,10,4,0) 30%); }
        #og .col { position: absolute; left: 64px; top: 50%; transform: translateY(-54%); }
        #og h1 { margin: 0; font-weight: 900; font-size: 118px; line-height: 0.94; color: #ffeecb; letter-spacing: -1px;
                 text-shadow: 0 2px 0 #dd7d5a, 0 4px 0 #c9603f, 0 6px 0 #b04f31, 0 8px 0 #8f3d26, 0 16px 26px rgba(20,5,0,0.55); }
        #og h1 span { display: block; white-space: nowrap; }
        #og p { margin: 30px 0 0; font-weight: 700; font-size: 34px; color: #fff6e2; text-shadow: 0 2px 10px rgba(20,5,0,0.7); }
        #og .fine { position: absolute; left: 64px; bottom: 34px; font-weight: 600; font-size: 19px; color: rgba(255,240,214,0.86); text-shadow: 0 1px 6px rgba(20,5,0,0.8); }
      </style>
      <div class="col"><h1><span>Back to</span><span>BITS Goa</span></h1><p>Walk your campus again.</p></div>
      <div class="fine">Unofficial fan project · plays in the browser · free</div>`;
    document.body.appendChild(o);
  }, VIEW);
  await sleep(3000);
  await page.screenshot({ path: out, type: 'jpeg', quality: 86 });
  console.log('saved', out);
} finally {
  if (logs.length) console.log('console:\n' + [...new Set(logs)].slice(0, 6).join('\n'));
  await browser.close();
}
