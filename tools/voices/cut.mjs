// One long recording of one voice, cut at the silent gaps into the game's clips.
//   node tools/voices/cut.mjs <take.wav> <rows.json> [gap=1.6] [out=public/voices] [dry]
//   node tools/voices/cut.mjs index [out=public/voices]          only writes the index again
//
// rows.json: what is said in the take, in order: [{ key, start?, end?, text? }, ...] (tools/voices/list.mjs takes
// writes such files; `key` must be in lines.json). The number of pieces has to equal the number of rows, and with
// times every piece has to begin near its own: otherwise nothing is written and the pieces found are printed.
// gap = the shortest silence between two lines. The voices pause up to 1.2 s inside a line, so the takes leave 2.2 s
// between lines (list.mjs); a pause inside a line is shortened to 0.4 s in the clip.
// Every clip: silence trimmed, about -18 LUFS, peaks under -1.5 dB, mono MP3 24 kHz 40 kbit/s (5 KB a second). Why MP3:
// Web Audio on every phone browser decodes it; Safari is unreliable with Opus/WebM (webkit.org/b/226922).
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '../..');
const args = process.argv.slice(2);
const opt = (k, v) => args.find((a) => a.startsWith(k + '='))?.slice(k.length + 1) ?? v;
const OUT = path.resolve(opt('out', path.join(ROOT, 'public/voices')));
const GAP = Number(opt('gap', 1.6));
const RATE = 48000;
const STEP = RATE / 100; // 10 ms
const PAUSE = 0.4;
const LUFS = -18;
const PEAK = -1.5;
const lines = new Map(JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'lines.json'), 'utf8')).map((l) => [l.key, l]));
const die = (msg) => {
  console.error(msg);
  process.exit(1);
};

/** The index always says what is in the folder: { v: changes with any clip, keys: all keys in one string }. */
function index() {
  const names = fs.readdirSync(OUT).filter((n) => /^[0-9a-z]{7}\.mp3$/.test(n)).sort();
  const hash = createHash('sha1');
  for (const n of names) hash.update(n).update(fs.readFileSync(path.join(OUT, n)));
  const file = path.join(OUT, 'index.json');
  fs.writeFileSync(file, JSON.stringify({ v: hash.digest('hex').slice(0, 6), keys: names.map((n) => n.slice(0, 7)).join('') }) + '\n');
  const old = names.filter((n) => !lines.has(n.slice(0, 7)));
  console.log(`${names.length} clips, ${(names.reduce((s, n) => s + fs.statSync(path.join(OUT, n)).size, 0) / 1024).toFixed(0)} KB; index ${(fs.statSync(file).size / 1024).toFixed(1)} KB`);
  if (old.length) console.log(`no line in the game uses these any more: ${old.join(' ')}`);
}

const loudness = (file, filter = '') => {
  // the padding lets a clip shorter than the meter's window be measured
  const r = spawnSync('ffmpeg', ['-hide_banner', '-i', file, '-af', `${filter}apad=pad_dur=0.4,ebur128=peak=true`, '-f', 'null', '-'], { encoding: 'utf8' });
  const end = r.stderr.slice(r.stderr.lastIndexOf('Summary:'));
  return { lufs: Number(/I:\s+(-?[\d.]+) LUFS/.exec(end)?.[1]), peak: Number(/Peak:\s+(-?[\d.]+) dBFS/.exec(end)?.[1]) };
};

const [wav, rowsFile] = args.filter((a) => !/^(gap|out)=|^dry$/.test(a));
if (wav === 'index') {
  index();
  process.exit(0);
}
if (!wav || !rowsFile) die('usage: node tools/voices/cut.mjs <take.wav> <rows.json> [gap=1.6] [out=dir] [dry]');

const rows = JSON.parse(fs.readFileSync(rowsFile, 'utf8'));
for (const r of rows) if (!lines.has(r.key)) die(`${r.key} is not in tools/voices/lines.json (${r.text ?? 'no text'}): has the line changed? Run list.mjs again.`);
const voices = new Set(rows.map((r) => lines.get(r.key).voice));
if (voices.size !== 1) die(`one take is one voice, but these rows are for ${[...voices].join(' and ')}`);

// ---- where somebody speaks
const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', wav, '-ac', '1', '-ar', String(RATE), '-f', 'f32le', '-'], { maxBuffer: 1 << 30 });
const pcm = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + (raw.length & ~3)));
const level = [];
for (let i = 0; i + STEP <= pcm.length; i += STEP) {
  let s = 0;
  for (let k = i; k < i + STEP; k++) s += pcm[k] * pcm[k];
  level.push(10 * Math.log10(s / STEP + 1e-12));
}
// the loud parts of the take minus 30 dB, but never down in its own noise
const sorted = [...level].sort((a, b) => a - b);
const quiet = Math.max(sorted[Math.floor(sorted.length * 0.95)] - 30, Math.min(sorted[Math.floor(sorted.length * 0.05)] + 6, -45));
const runs = [];
level.forEach((l, i) => {
  if (l < quiet) return;
  if (runs.length && i - runs.at(-1).to < 15) runs.at(-1).to = i + 1;
  else runs.push({ from: i, to: i + 1 });
});
const pieces = [];
const pauses = [];
// a click or a breath on its own is not speech
for (const r of runs.filter((x) => x.to - x.from >= 6)) {
  const last = pieces.at(-1);
  const hole = last ? (r.from - last.to) / 100 : Infinity;
  if (hole >= GAP) pieces.push({ ...r, holes: [] });
  else {
    pauses.push(hole);
    if (hole > PAUSE + 0.1) last.holes.push([last.to, r.from]);
    last.to = r.to;
  }
}
const show = () => pieces.map((p, i) => `  ${String(i + 1).padStart(3)}  ${(p.from / 100).toFixed(2)} to ${(p.to / 100).toFixed(2)} s   ${rows[i] ? `row: ${rows[i].start?.toFixed(1) ?? '?'} s  ${lines.get(rows[i].key).text}` : 'no row'}`).join('\n');
if (pieces.length !== rows.length) {
  die(`${pieces.length} pieces, but ${rows.length} rows. Nothing written.\n${show()}\nLongest pause inside a piece: ${Math.max(0, ...pauses).toFixed(2)} s; try another gap= (now ${GAP}).`);
}
const off = pieces.findIndex((p, i) => rows[i].start !== undefined && Math.abs(p.from / 100 - rows[i].start) > 2.5);
if (off >= 0) die(`piece ${off + 1} begins more than 2.5 s away from its row. Nothing written.\n${show()}`);
if (args.includes('dry')) {
  console.log(show());
  process.exit(0);
}

// ---- the clips: all of them are made first, then moved into place together
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR ?? '/tmp', 'bgr-voices-'));
try {
  for (const [i, p] of pieces.entries()) {
    const { key, text } = lines.get(rows[i].key);
    const from = Math.max(0, p.from / 100 - 0.03);
    let len = p.to / 100 + 0.09 - from;
    const cut = path.join(tmp, 'cut.wav');
    // what is left out of a long pause comes from its middle, where there is only silence
    const skip = p.holes.map(([a, b]) => [a / 100 + PAUSE / 2 - from, b / 100 - PAUSE / 2 - from]);
    const shorter = skip.length ? `aselect='not(${skip.map(([a, b]) => `between(t,${a.toFixed(3)},${b.toFixed(3)})`).join('+')})',asetpts=N/SR/TB,` : '';
    const source = len;
    for (const [a, b] of skip) len -= b - a;
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', String(from), '-t', String(source), '-i', wav, '-ac', '1', '-ar', '24000', '-af', `asetnsamples=n=240,${shorter}afade=t=in:d=0.01,afade=t=out:st=${(len - 0.05).toFixed(3)}:d=0.05`, cut]);
    // up to the target; a peak that would go over is held by the limiter, which costs a little: hence the second look
    const hold = `alimiter=limit=${(10 ** (PEAK / 20)).toFixed(3)}:level=false:attack=2:release=40`;
    let gain = LUFS - loudness(cut).lufs;
    gain += LUFS - loudness(cut, `volume=${gain.toFixed(2)}dB,${hold},`).lufs;
    const file = path.join(tmp, `${key}.mp3`);
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', cut, '-af', `volume=${gain.toFixed(2)}dB,${hold}`, '-map_metadata', '-1', '-id3v2_version', '0', '-c:a', 'libmp3lame', '-b:a', '40k', file]);
    const now = loudness(file);
    if (!(Math.abs(now.lufs - LUFS) < 1.5)) throw new Error(`${key} came out at ${now.lufs} LUFS: ${text}`);
    console.log(`${key}  ${len.toFixed(2)} s  ${(fs.statSync(file).size / 1024).toFixed(1)} KB  ${now.lufs} LUFS  ${now.peak} dB  ${text}`);
  }
  fs.rmSync(path.join(tmp, 'cut.wav'), { force: true });
  fs.mkdirSync(OUT, { recursive: true });
  for (const n of fs.readdirSync(tmp)) fs.copyFileSync(path.join(tmp, n), path.join(OUT, n));
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
index();
