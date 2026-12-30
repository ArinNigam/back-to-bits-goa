// Takes the portrait on the souvenir ID card: the game's own main character on blue.
//   tmp/browser_queue.sh node tools/idcard_portrait.mjs
import { writeFileSync } from 'node:fs';
import { launch, openGame, sleep } from '../tests/lib.mjs';
const { browser, page, logs } = await launch({ width: 900, height: 900 });
try {
  await openGame(page, { freeze: 1, at: '26,36', t: 10.5, w: 'clear', q: 'high', only: 'ui', heroes: 'none' });
  await sleep(1200);
  for (const [n, turn, side, up] of [['a', -0.28, 0.6, 0.1], ['b', 0.0, 0.35, 0.04], ['c', 0.25, -0.5, 0.06]]) {
    const r = await page.evaluate(async ([turn, side, up]) => {
      const g = window.__game;
      g.setPaused(true);
      const av = g.player.avatar, scene = g.scene, cam = g.camera, p = g.player.renderPos;
      let top = av.root;
      while (top.parent && top.parent !== scene) top = top.parent;
      const hidden = [];
      for (const c of scene.children) if (c !== top && !c.isLight && c.visible) { c.visible = false; hidden.push(c); }
      const s = g.env.sun.position, t = g.env.sun.target?.position ?? { x: 0, z: 0 };
      const yaw = Math.atan2(s.x - t.x, s.z - t.z) + side;
      const keep = { rot: av.root.rotation.y, bg: scene.background, fog: scene.fog, fov: cam.fov, vis: av.root.visible };
      scene.background = g.env.sun.color.clone().set('#4a90d2');
      scene.fog = null;
      av.root.visible = true;
      av.root.rotation.y = yaw + turn;
      av.root.updateMatrixWorld(true);
      const mid = p.y + 1.53, dist = 2.2, W = 480, H = 600;
      cam.position.set(p.x + Math.sin(yaw) * dist, mid + up, p.z + Math.cos(yaw) * dist);
      cam.lookAt(p.x, mid, p.z);
      cam.fov = (2 * Math.atan(0.36 / dist) * 180) / Math.PI;
      cam.aspect = W / H;
      cam.updateProjectionMatrix();
      cam.updateMatrixWorld(true);
      g.renderer.setPixelRatio(1);
      g.renderer.setSize(W * 2, H * 2, false);
      g.renderer.render(scene, cam);
      const c = document.createElement('canvas');
      c.width = W; c.height = H;
      const x = c.getContext('2d');
      x.imageSmoothingQuality = 'high';
      x.drawImage(g.renderer.domElement, 0, 0, W, H);
      for (const o of hidden) o.visible = true;
      av.root.rotation.y = keep.rot; av.root.visible = keep.vis; scene.background = keep.bg; scene.fog = keep.fog; cam.fov = keep.fov;
      g.resize();
      const px = [...x.getImageData(4, 4, 1, 1).data];
      return { webp: c.toDataURL('image/webp', 0.86), png: c.toDataURL('image/png'), px };
    }, [turn, side, up]);
    for (const k of ['webp', 'png']) writeFileSync(`tmp/idcard_work/portrait_${n}.${k}`, Buffer.from(r[k].split(',')[1], 'base64'));
    console.log(n, 'bg', r.px, 'webp bytes', Math.round(r.webp.length * 0.75));
  }
  console.log(logs.slice(0, 5).join('\n'));
} finally {
  await browser.close();
}
