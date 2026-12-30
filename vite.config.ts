import fs from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { defineConfig, type HtmlTagDescriptor, type Plugin } from 'vite';

/**
 * What a first visit needs before anything can be drawn. The built page asks for these alongside the
 * code instead of after it (the game's downloader, src/core/net.ts, then finds them already there).
 */
const FIRST = ['physics/rapier.wasm', 'data/campus.json', 'data/height.bin', 'data/far.bin', 'data/roofs.json', 'data/roofs.bin', 'data/heroes.json', 'data/places.json', 'models/rig.glb', 'models/ah_hostel.glb'];

/**
 * Production builds ship a gzip-packed copy ("<name>.gz") of every model and data file next to the plain
 * one. src/core/net.ts downloads the packed copy and unpacks it in the browser, so the game is small on
 * the wire whatever the host does about compression. Models from Blender pack to about a fifth.
 */
function packAssets(): Plugin {
  let outDir = 'dist';
  let files = '';
  return {
    name: 'pack-assets',
    apply: 'build',
    configResolved(c) {
      outDir = path.resolve(c.root, c.build.outDir);
      // same rule as FILES in src/core/net.ts, or the preloads would be fetched twice
      const host = String(c.env.VITE_FILES_URL ?? '').trim().replace(/\/*$/, '');
      files = host && `${host}/`;
    },
    transformIndexHtml(_html, ctx) {
      const tags: HtmlTagDescriptor[] = FIRST.map((href) => ({
        tag: 'link',
        attrs: { rel: 'preload', as: 'fetch', crossorigin: 'anonymous', href: `${files}${href}.gz` },
        injectTo: 'head',
      }));
      // the plugins' code and the landmark placements are fetched by the boot's first lines; let the browser
      // start on them with the page
      for (const chunk of Object.values(ctx.bundle ?? {})) {
        if (chunk.type === 'chunk' && chunk.isDynamicEntry && /\.(plugin|hero)-/.test(chunk.fileName)) {
          tags.push({ tag: 'link', attrs: { rel: 'modulepreload', crossorigin: true, href: chunk.fileName }, injectTo: 'head' });
        }
      }
      return tags;
    },
    closeBundle() {
      // Terrain heights are smooth, so each sample is stored as the error of a simple predictor (left + up -
      // upleft): the files then pack to a third. src/world/campus.ts undoes it when `pred` is set.
      const campusFile = path.join(outDir, 'data/campus.json');
      if (fs.existsSync(campusFile)) {
        const campus = JSON.parse(fs.readFileSync(campusFile, 'utf8'));
        for (const key of ['terrain', 'far']) {
          const meta = campus[key];
          const file = path.join(outDir, 'data', meta.file);
          if (meta.pred || !fs.existsSync(file)) continue;
          const raw = fs.readFileSync(file);
          const a = new Uint16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
          const nx = meta.nx as number;
          for (let i = a.length - 1; i >= 0; i--) {
            const x = i % nx;
            const left = x ? a[i - 1] : 0;
            const up = i >= nx ? a[i - nx] : 0;
            const upLeft = x && i >= nx ? a[i - nx - 1] : 0;
            a[i] = (a[i] - (left + up - upLeft)) & 0xffff;
          }
          fs.writeFileSync(file, Buffer.from(a.buffer));
          meta.pred = 1;
        }
        fs.writeFileSync(campusFile, JSON.stringify(campus));
      }
      let before = 0;
      let after = 0;
      let count = 0;
      // packed and plain size of every packed file, for the loading bar (it then knows the total from the start)
      const sizes: Record<string, [number, number]> = {};
      for (const dir of ['models', 'data', 'physics']) {
        const d = path.join(outDir, dir);
        if (!fs.existsSync(d)) continue;
        for (const f of fs.readdirSync(d)) {
          if (!/\.(glb|bin|json|wasm)$/.test(f)) continue;
          const src = fs.readFileSync(path.join(d, f));
          // (a file that itself starts with the gzip signature could not be told from its packed copy)
          if (src.length < 2048 || (src[0] === 0x1f && src[1] === 0x8b)) continue;
          const packed = gzipSync(src, { level: 9 });
          fs.writeFileSync(path.join(d, `${f}.gz`), packed);
          sizes[`${dir}/${f}`] = [packed.length, src.length];
          before += src.length;
          after += packed.length;
          count++;
        }
      }
      const page = path.join(outDir, 'index.html');
      if (fs.existsSync(page)) {
        const html = fs.readFileSync(page, 'utf8');
        const tag = `<script>window.__netSizes=${JSON.stringify(sizes)}</script>`;
        if (!html.includes('window.__netSizes=')) fs.writeFileSync(page, html.replace('<head>', `<head>\n    ${tag}`));
      }
      console.log(`[pack] ${count} models and data files: ${(before / 1e6).toFixed(1)} MB -> ${(after / 1e6).toFixed(1)} MB packed`);
    },
  };
}

/**
 * The physics engine comes with its WebAssembly written into the JavaScript as four megabytes of base64.
 * A build takes it out again: the code shrinks to a fraction, and the binary travels as a file of its own
 * (packed like the models, fetched alongside the code). src/physics/physics.ts hands it back at start-up.
 */
function splitPhysicsWasm(): Plugin {
  let found = false;
  return {
    name: 'split-physics-wasm',
    apply: 'build',
    transform(code, id) {
      if (!id.includes('rapier3d-compat')) return null;
      const m = /[\w$]+\.toByteArray\("(AGFzbQ[A-Za-z0-9+/=]+)"\)\.buffer/.exec(code);
      if (!m) return null;
      found = true;
      this.emitFile({ type: 'asset', fileName: 'physics/rapier.wasm', source: Buffer.from(m[1], 'base64') });
      return { code: code.slice(0, m.index) + 'globalThis.__rapierWasm' + code.slice(m.index + m[0].length), map: null };
    },
    buildEnd() {
      if (!found) this.error('the physics WebAssembly was not found inside @dimforge/rapier3d-compat: has the package changed?');
    },
  };
}

/**
 * Link-preview tags need the full address of the picture, and that is only known when the game is put
 * online: build with SITE_URL=https://the.site (no trailing slash needed). Without it the tags point at
 * "./og.jpg", which the page itself can show but most preview fetchers will not follow.
 */
function siteUrl(): Plugin {
  const site = (process.env.SITE_URL || '').replace(/\/+$/, '');
  return {
    name: 'site-url',
    transformIndexHtml(html) {
      return html.replaceAll('%SITE_URL%/', site ? `${site}/` : './');
    },
  };
}

export default defineConfig({
  base: './',
  server: { host: '127.0.0.1', port: 5173, strictPort: false },
  plugins: [splitPhysicsWasm(), packAssets(), siteUrl()],
  build: {
    target: 'es2022',
    sourcemap: false,
    chunkSizeWarningLimit: 4000,
  },
  optimizeDeps: { exclude: ['@dimforge/rapier3d-compat'] },
});
