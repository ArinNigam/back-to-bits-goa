// Downloads. One promise per file, so the boot can ask for everything it needs in its first moment
// and the loaders find their data already on the way (or there) when they get to it.
//
// Production builds also ship a gzip-packed copy of every big file ("<name>.gz", written by the
// pack step in vite.config.ts). It is used whenever the browser can unpack it, so the download is
// small whatever the host does about compression. Development serves the plain files.

const PACKED = import.meta.env.PROD && typeof DecompressionStream !== 'undefined';
const RETRIES = 2;

/**
 * The big files may live on another host than the page (VITE_FILES_URL, a copy of the same build), so a busy
 * day does not use up the page host's traffic. If that host fails once, the page's own copy is used from then on.
 * The build only sets it for these folders; see also the preload links in vite.config.ts.
 */
const FILES = import.meta.env.PROD ? String(import.meta.env.VITE_FILES_URL ?? '').trim().replace(/\/*$/, '') : '';
let filesDown = false;

const waiting = new Map<string, Promise<ArrayBuffer>>();

/**
 * For the loading bar, in bytes on the wire: received and announced, plus files asked and finished.
 * The build writes the size of every packed file into the page (`__netSizes`: packed, plain), so a file
 * counts towards the total from the moment it is asked for; other files count once their headers arrive.
 */
export const netStats = { loaded: 0, total: 0, files: 0, done: 0 };

const SIZES: Record<string, [number, number]> = (globalThis as { __netSizes?: Record<string, [number, number]> }).__netSizes ?? {};

/** one file's share of the bar */
interface Tally {
  announced: number;
  counted: number;
  plain: number;
}

const key = (url: string): string => url.replace(/^\.\//, '');

class Missing extends Error {}

function count(t: Tally, share: number): void {
  const now = Math.min(1, share) * t.announced;
  if (now > t.counted) {
    netStats.loaded += now - t.counted;
    t.counted = now;
  }
}

async function download(url: string, t: Tally): Promise<ArrayBuffer> {
  const res = await fetch(url);
  // a missing file may come back as the host's index.html with status 200
  if (res.status === 404 || (res.headers.get('content-type') ?? '').includes('text/html')) throw new Missing(`${url}: not there`);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const length = Number(res.headers.get('content-length')) || 0;
  // a host that unpacks on the way hands over the plain bytes: then the length header says nothing about them
  const decoded = !!res.headers.get('content-encoding');
  const expect = decoded ? t.plain : length;
  if (!t.announced && expect && !decoded) {
    t.announced = expect;
    netStats.total += expect;
  }
  if (!res.body) {
    const b = await res.arrayBuffer();
    count(t, 1);
    return b;
  }
  const reader = res.body.getReader();
  let out = new Uint8Array(expect || 65536);
  let at = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (at + value.length > out.length) {
      const grown = new Uint8Array(Math.max(out.length * 2, at + value.length));
      grown.set(out.subarray(0, at));
      out = grown;
    }
    out.set(value, at);
    at += value.length;
    if (expect) count(t, at / expect);
  }
  return at === out.length ? out.buffer : out.buffer.slice(0, at);
}

/** A flaky connection gets a second and a third try; a file that is not there does not. */
async function patient(url: string, t: Tally): Promise<ArrayBuffer> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await download(url, t);
    } catch (err) {
      if (err instanceof Missing || attempt >= RETRIES) throw err;
      await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
    }
  }
}

async function unpack(b: ArrayBuffer): Promise<ArrayBuffer> {
  const head = new Uint8Array(b, 0, Math.min(2, b.byteLength));
  // a host that serves "<name>.gz" already unpacked is fine too: then the gzip signature is gone
  if (head.length < 2 || head[0] !== 0x1f || head[1] !== 0x8b) return b;
  return new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

/** From the files host if there is one, else (or if it fails) from the page's own. */
async function fetchFile(url: string, t: Tally): Promise<ArrayBuffer> {
  if (FILES && !filesDown) {
    try {
      return await download(`${FILES}/${url}`, t);
    } catch (err) {
      if (!(err instanceof Missing)) filesDown = true;
    }
  }
  return patient(url, t);
}

async function get(url: string): Promise<ArrayBuffer> {
  netStats.files++;
  const size = PACKED ? SIZES[url] : undefined;
  const t: Tally = { announced: size ? size[0] : 0, counted: 0, plain: size ? size[1] : 0 };
  netStats.total += t.announced;
  try {
    if (PACKED) {
      try {
        return await unpack(await fetchFile(url + '.gz', t));
      } catch {
        /* no packed copy of this one: the plain file */
      }
    }
    return await fetchFile(url, t);
  } finally {
    // whatever happened, this file no longer holds the bar back
    if (!t.announced) {
      // (its size was never known: nothing to add)
    } else if (t.counted < t.announced) {
      netStats.loaded += t.announced - t.counted;
      t.counted = t.announced;
    }
    netStats.done++;
  }
}

/** Start downloading files that will be asked for later with `bytes()` or `json()`. */
export function prefetch(...urls: string[]): void {
  for (const url of urls) {
    const k = key(url);
    if (waiting.has(k)) continue;
    const p = get(k);
    p.catch(() => {
      /* whoever asks for it later gets the error */
    });
    waiting.set(k, p);
  }
}

/** The file's bytes. Takes over a download started by `prefetch`, or starts one. */
export function bytes(url: string): Promise<ArrayBuffer> {
  const k = key(url);
  const p = waiting.get(k);
  if (p) {
    waiting.delete(k);
    return p;
  }
  return get(k);
}

export async function json<T>(url: string): Promise<T> {
  return JSON.parse(new TextDecoder().decode(await bytes(url))) as T;
}
