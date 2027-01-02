// The budget puzzle: a cream ledger, one riddle per page, an own number pad. The puzzle itself is data.
import { $, esc, html, setText } from '../../ui/dom';
import './games.css';

export interface LedgerRow {
  label: string;
  /** rupees; null = "?" that the step finds; left out = a line without an amount */
  amount?: number | null;
  note?: string;
  kind?: 'in' | 'out' | 'sum';
  /** what to write over the "?" when it is not simply the step's answer (a second "?" in the same table) */
  reveal?: number;
}
export interface LedgerStep {
  title: string;
  text: string;
  rows?: LedgerRow[];
  input: { kind: 'number'; unit?: string; answer: number; tolerance?: number } | { kind: 'choice'; options: string[]; answer: number };
  hint?: string;
  explain: string;
}
export interface Opts {
  title: string;
  steps: LedgerStep[];
  /** per step, default 2 */
  tries?: number;
  /** seconds for the whole puzzle; the clock stands still while an explanation is on screen */
  timeLimit?: number;
  say?: (who: string, text: string) => void;
  sfx?: (name: string, volume?: number, pitch?: number) => void;
  paused?: () => boolean;
}
export interface Result {
  won: boolean;
  stopped?: boolean;
  /** steps solved */
  correct: number;
  total: number;
  /** wrong tries, all steps together */
  wrong: number;
  /** time spent answering (without pauses and explanations) */
  seconds: number;
}
export interface GameHandle<R> {
  done: Promise<R>;
  stop(): void;
}

const LAKH = 100000;
/** 1250000 -> "12,50,000" */
export const group = (n: number): string => n.toLocaleString('en-IN', { maximumFractionDigits: 2 });
/** 1250000 -> "₹12,50,000" */
export const rupees = (n: number): string => `${n < 0 ? '−' : ''}₹${group(Math.abs(n))}`;
/** 1250000 -> "12.5 lakh"; empty under a thousand */
export function inWords(n: number): string {
  const a = Math.abs(n);
  const [by, word] = a >= 100 * LAKH ? [100 * LAKH, 'crore'] : a >= LAKH ? [LAKH, 'lakh'] : a >= 1000 ? [1000, 'thousand'] : [1, ''];
  return word ? `${n < 0 ? '−' : ''}${Number((a / by).toFixed(7))} ${word}` : '';
}
const isMoney = (unit?: string) => unit === undefined || /^(₹|rs\.?|inr|rupees?|rupaye)$/i.test(unit.trim());

const del = '<svg class="bu-i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8.5 5H21v14H8.5L2.5 12zM12 9.5l5 5M17 9.5l-5 5"/></svg>';
const PAD: [key: string, face: string, area: string, label?: string][] = [
  ...['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'].map((d): [string, string, string] => [d, d, `n${d}`]),
  ['.', '.', 'dot', 'Decimal point'],
  ['back', del, 'del', 'Backspace'],
  ['lakh', 'Lakh', 'lakh'],
  ['thousand', 'Thousand', 'thou'],
];

export function play(host: HTMLElement, opts: Opts): GameHandle<Result> {
  const sfx = opts.sfx ?? (() => {});
  const tries = Math.max(1, opts.tries ?? 2);
  const steps = opts.steps;
  const res: Result = { won: false, correct: 0, total: steps.length, wrong: 0, seconds: 0 };
  let k = 0;
  let used = 0;
  let raw = '';
  let mode: 'ask' | 'told' | 'out' = 'ask';
  let solved = false;
  const ruled = new Set<number>();
  let closed = false;
  let resolve!: (r: Result) => void;
  const done = new Promise<Result>((r) => (resolve = r));

  const root = html(`<div class="mg mg-full mg-ledger">
    <div class="bu-panel mg-frame">
      <header><h2></h2><p class="mg-led-k"></p><p class="mg-led-time" hidden></p></header>
      <div class="mg-led-read"></div>
      <div class="mg-led-dock"></div>
    </div>
  </div>`);
  const read = $(root, '.mg-led-read');
  const dock = $(root, '.mg-led-dock');
  const timeEl = $(root, '.mg-led-time');
  setText($(root, 'h2'), opts.title);
  host.appendChild(root);

  const frozen = () => opts.paused?.() === true;
  const step = () => steps[k];
  const seconds = () => Math.round(clock / 100) / 10;

  // ---- drawing
  const valueOf = (r: LedgerRow): string | null => {
    const inp = step().input;
    if (r.reveal !== undefined) return rupees(r.reveal);
    // without "reveal" only the first "?" is the one the step asks for
    if (step().rows!.find((x) => x.amount === null) !== r) return null;
    return inp.kind === 'number' ? rupees(inp.answer) : inp.options[inp.answer].length <= 16 ? inp.options[inp.answer] : null;
  };
  const drawRead = () => {
    const s = step();
    const shown = mode !== 'ask';
    const rows = (s.rows ?? []).map((r) => {
      let amount = '';
      if (typeof r.amount === 'number') amount = r.kind === 'out' && r.amount > 0 ? `−${rupees(r.amount)}` : rupees(r.amount);
      else if (r.amount === null) {
        const v = shown ? valueOf(r) : null;
        amount = v === null ? '<span class="q">?</span>' : `<span class="ink ${solved ? '' : 'red'}">${r.kind === 'out' ? '−' : ''}${esc(v)}</span>`;
      }
      return `<tr class="${r.kind ?? ''}"><th>${esc(r.label)}${r.note ? `<small>${esc(r.note)}</small>` : ''}</th><td>${amount}</td></tr>`;
    });
    read.innerHTML = `<h3>${esc(s.title)}</h3><p class="mg-led-text">${esc(s.text)}</p>${rows.length ? `<table class="mg-led-page">${rows.join('')}</table>` : ''}`;
  };
  const drawEntry = () => {
    const inp = step().input;
    if (inp.kind !== 'number') return;
    const [whole, frac] = raw.split('.');
    const face = raw === '' ? '' : group(Number(whole || 0)) + (frac !== undefined ? `.${frac}` : '');
    const money = isMoney(inp.unit);
    $(dock, '.mg-led-val').innerHTML = `${money ? '<i>₹</i>' : ''}<b>${face || '<u></u>'}</b>${money || !inp.unit ? '' : `<i>${esc(inp.unit)}</i>`}`;
    setText($(dock, '.mg-led-words'), raw === '' ? '' : inWords(Number(raw)));
    $<HTMLButtonElement>(dock, '[data-check]').disabled = raw === '' || raw === '.';
  };
  const note = (text: string, bad: boolean) => {
    const el = dock.querySelector<HTMLElement>('.mg-led-note');
    if (!el) return;
    el.textContent = text;
    el.classList.toggle('bad', bad);
  };
  const drawDock = () => {
    const s = step();
    dock.className = `mg-led-dock ${mode === 'ask' ? s.input.kind : 'told'}`;
    if (mode !== 'ask') {
      const last = k === steps.length - 1;
      const lost = mode === 'out';
      dock.innerHTML = `<div class="mg-led-told ${solved ? 'ok' : 'no'}"><b>${solved ? 'Sahi jawab!' : clockOut() ? 'Time khatam!' : 'Galat. Hisaab band.'}</b><p>${esc(s.explain)}</p></div>
        <button type="button" class="bu-btn big" data-next>${lost || last ? 'Close' : 'Next'}</button>`;
      return;
    }
    if (s.input.kind === 'choice') {
      dock.innerHTML = `<p class="mg-led-note" aria-live="polite"></p>${s.input.options
        .map((o, i) => `<button type="button" class="bu-btn alt mg-led-opt" data-opt="${i}" ${ruled.has(i) ? 'disabled' : ''}><kbd>${i + 1}</kbd><span>${esc(o)}</span></button>`)
        .join('')}`;
      return;
    }
    dock.innerHTML = `<div class="mg-led-entry"><span class="mg-led-val"></span><small class="mg-led-words"></small></div><p class="mg-led-note" aria-live="polite"></p>
      <div class="mg-led-pad">${PAD.map(([key, face, area, label]) => `<button type="button" data-k="${key}" style="grid-area:${area}" ${label ? `aria-label="${label}"` : ''} class="${/^\d|^\.$/.test(key) ? '' : 'fn'}">${face}</button>`).join('')}<button type="button" class="bu-btn" data-check style="grid-area:go">Check</button></div>`;
    drawEntry();
  };
  const draw = () => {
    setText($(root, '.mg-led-k'), `Step ${k + 1} of ${steps.length}`);
    drawRead();
    drawDock();
  };

  // ---- answering
  const type = (key: string) => {
    if (mode !== 'ask' || step().input.kind !== 'number') return;
    if (key === 'back') raw = raw.slice(0, -1);
    else if (key === 'lakh' || key === 'thousand') {
      const v = Number(raw);
      if (!(v > 0)) return;
      const big = Math.round(v * (key === 'lakh' ? LAKH : 1000) * 100) / 100;
      if (big >= 1e13) return;
      raw = String(big);
    } else if (key === '.') {
      if (raw.includes('.')) return;
      raw = (raw || '0') + '.';
    } else {
      const [whole, frac] = raw.split('.');
      if (frac !== undefined ? frac.length >= 5 : whole.length >= 12) return;
      raw = raw === '0' ? key : raw + key;
    }
    sfx('tick', 0.35);
    note('', false);
    drawEntry();
  };
  const shake = () => {
    const f = $(root, '.mg-frame');
    f.classList.remove('shake');
    void f.offsetWidth;
    f.classList.add('shake');
  };
  const tell = (ok: boolean) => {
    advance();
    solved = ok;
    mode = ok ? 'told' : 'out';
    draw();
    // the amount that was just written in must be on screen
    read.querySelector('.ink')?.scrollIntoView({ block: 'nearest' });
  };
  const judge = (ok: boolean) => {
    if (ok) {
      res.correct++;
      sfx('coin', 0.8);
      tell(true);
      return;
    }
    res.wrong++;
    used++;
    sfx('thud', 0.7);
    shake();
    if (used >= tries) {
      tell(false);
      return;
    }
    raw = '';
    drawDock();
    const left = tries - used;
    note(`No, that is wrong. ${step().hint ? `${step().hint} ` : ''}(${left} ${left === 1 ? 'try' : 'tries'} left)`, true);
  };
  const check = () => {
    const inp = step().input;
    if (mode !== 'ask' || inp.kind !== 'number' || raw === '' || raw === '.') return;
    judge(Math.abs(Number(raw) - inp.answer) <= (inp.tolerance ?? 0) + 1e-6);
  };
  const pick = (i: number) => {
    const inp = step().input;
    if (mode !== 'ask' || inp.kind !== 'choice' || i < 0 || i >= inp.options.length || ruled.has(i)) return;
    ruled.add(i);
    judge(i === inp.answer);
  };
  const next = () => {
    if (mode === 'ask') return;
    if (mode === 'out' || k === steps.length - 1) {
      res.won = res.correct === steps.length;
      if (res.won) sfx('cheer', 0.8);
      finish(res);
      return;
    }
    advance();
    k++;
    used = 0;
    raw = '';
    solved = false;
    ruled.clear();
    mode = 'ask';
    sfx('paper', 0.6);
    draw();
    read.scrollTop = 0;
    read.classList.remove('next');
    void read.offsetWidth;
    read.classList.add('next');
  };

  // ---- the clock
  let clock = 0;
  let prev = performance.now();
  let raf = 0;
  const clockOut = () => !!opts.timeLimit && clock >= opts.timeLimit * 1000;
  /** every frame, and right before the page changes between asking and telling */
  const advance = () => {
    const p = performance.now();
    if (!frozen() && mode === 'ask') clock += Math.min(250, p - prev);
    prev = p;
  };
  const frame = () => {
    raf = requestAnimationFrame(frame);
    advance();
    // the lower edge fades while there is more of the page below it
    read.classList.toggle('more', read.scrollHeight - read.scrollTop - read.clientHeight > 8);
    if (!opts.timeLimit) return;
    const left = Math.max(0, Math.ceil(opts.timeLimit - clock / 1000));
    setText(timeEl, `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`);
    timeEl.classList.toggle('low', left <= 15);
    if (mode === 'ask' && clockOut()) {
      sfx('whistle', 0.7);
      tell(false);
    }
  };

  const onClick = (e: MouseEvent) => {
    e.stopPropagation();
    if (frozen()) return;
    const b = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!b) return;
    if (e.detail) b.blur(); // a tapped key must not keep the focus: Enter means Check
    if (b.dataset.k) type(b.dataset.k);
    else if (b.dataset.opt) pick(Number(b.dataset.opt));
    else if ('check' in b.dataset) check();
    else if ('next' in b.dataset) next();
  };
  const onDown = (e: PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };
  const onKey = (e: KeyboardEvent) => {
    if (frozen() || e.code === 'Escape' || e.metaKey || e.ctrlKey || e.altKey) return;
    e.stopImmediatePropagation(); // no walking while counting
    const inp = step().input;
    if (e.key === 'Enter') {
      // somebody who walks over the buttons with Tab presses the one that has the focus, as everywhere
      if (mode === 'ask' && document.activeElement?.matches('.mg-led-dock button:focus-visible')) return;
      e.preventDefault();
      if (e.repeat) return;
      if (mode === 'ask') check();
      else next();
    } else if (mode !== 'ask') return;
    else if (inp.kind === 'choice') {
      if (/^[1-9]$/.test(e.key)) pick(Number(e.key) - 1);
    } else if (/^[0-9]$/.test(e.key)) type(e.key);
    else if (e.key === '.' || e.key === ',') type('.');
    else if (e.key === 'Backspace') {
      e.preventDefault();
      type('back');
    } else if (e.code === 'KeyL') type('lakh');
    else if (e.code === 'KeyT') type('thousand');
  };

  const finish = (r: Result) => {
    if (closed) return;
    closed = true;
    cancelAnimationFrame(raf);
    window.removeEventListener('keydown', onKey, true);
    root.remove();
    resolve({ ...r, seconds: seconds() });
  };

  root.addEventListener('click', onClick);
  root.addEventListener('pointerdown', onDown);
  window.addEventListener('keydown', onKey, true);
  timeEl.hidden = !opts.timeLimit;
  if (steps.length) {
    draw();
    raf = requestAnimationFrame(frame);
  } else finish({ ...res, won: true });
  return { done, stop: () => finish({ ...res, won: false, stopped: true }) };
}
