// "Do number": the paper showing after the Digital Design compre. Win two marks from the answer booklet before
// the professor's patience runs out. Everything on the pages is data (PAPER), and tests/games_check.mjs works the
// sums and the boolean expressions out again from that data.
import { $, esc, html, setText } from '../../ui/dom';
import './games.css';

export interface Opts {
  /** the engine shows the line as a subtitle and speaks it; the booklet shows it in its own strip as well */
  say?: (who: string, text: string) => void;
  sfx?: (name: string, volume?: number, pitch?: number) => void;
  paused?: () => boolean;
}
export interface Result {
  won: boolean;
  stopped?: boolean;
  gained: number;
  strikes: number;
  /** ids of the claims that won a mark: 'total', 'kmap', 'steps' */
  found: string[];
}
export interface GameHandle<R> {
  done: Promise<R>;
  stop(): void;
}

export const MAAM = "Anupama ma'am";
const HERO = 'Tum';
const NEED = 2;
const STRIKES = 3;

export interface Arg {
  /** the button */
  label: string;
  /** what he says, and what she answers */
  say: string;
  reply: string;
  /** the argument that wins the mark */
  ok?: boolean;
}
export interface Claim {
  id: string;
  /** heading over the arguments */
  about: string;
  args: Arg[];
}
export interface Part {
  ask: string;
  /** his answer in blue ink (trusted HTML) */
  ans: string;
  got: number;
  max: number;
  /** her remark in red (trusted HTML) */
  note?: string;
  claim?: Claim;
}
export interface Question {
  title: string;
  max: number;
  got: number;
  parts: Part[];
}

const LINES = {
  hello: 'Haan, boliye. Paper dekh lijiye. Mere paas time kam hai.',
  close: 'Bas. Booklet dijiye. Next student.',
  empty: 'Ab isme dene layak kuch nahi bacha. Booklet dijiye.',
  won: 'Average pe aa gaye. Ab jaiye, aur agli baar poora likhiye.',
};

/** his minimal form and the key's: the two minimal sums of products of the same function (the cyclic K-map) */
export const KMAP = { minterms: [1, 2, 3, 4, 5, 6], his: 'A′B + B′C + AC′', key: 'A′C + BC′ + AB′' };
/** the counter of question 4 */
export const COUNTER = { mod: 6, clocks: 50, hisLeft: 4 };

const kmapTable = () => {
  const cell = (m: number) => `<td>${KMAP.minterms.includes(m) ? '1' : '0'}</td>`;
  return `<table class="mg-km"><tr><th>A \\ BC</th><th>00</th><th>01</th><th>11</th><th>10</th></tr>
    <tr><th>0</th>${[0, 1, 3, 2].map(cell).join('')}</tr><tr><th>1</th>${[4, 5, 7, 6].map(cell).join('')}</tr></table>`;
};
const stateTable = () => {
  const b = (n: number) => n.toString(2).padStart(3, '0');
  const s = [0, 1, 2, 3, 4, 5];
  return `<table class="mg-km st"><tr><th>Now</th>${s.map((n) => `<td>${b(n)}</td>`).join('')}</tr><tr><th>Next</th>${s.map((n) => `<td>${b((n + 1) % COUNTER.mod)}</td>`).join('')}</tr></table>`;
};
/** three two-input NAND gates into a third level one, drawn by hand, without a letter at the inputs */
const nandSketch = (() => {
  const gate = (x: number, y: number) => `<path d="M${x} ${y - 7}h8a7 7 0 0 1 0 14h-8z"/><circle cx="${x + 17.5}" cy="${y}" r="2"/>`;
  const ins = (x: number, y: number) => `<path d="M${x - 14} ${y - 3.5}h14M${x - 14} ${y + 3.5}h14"/>`;
  return `<svg class="mg-nand" viewBox="0 0 120 66" aria-label="Four NAND gates, no labels at the inputs">${[11, 33, 55].map((y) => gate(20, y) + ins(20, y)).join('')}<path d="M39.5 11H62v17h10M39.5 33H72M39.5 55H62V38h10"/>${gate(72, 33)}<path d="M91.5 33H112"/></svg>`;
})();

export const PAPER: { written: number; average: number; max: number; questions: Question[] } = {
  written: 43,
  average: 45,
  max: 80,
  questions: [
    {
      title: 'Number systems',
      max: 12,
      got: 9,
      parts: [
        { ask: 'Write 45 in binary.', ans: '<m>101101</m>', got: 3, max: 3 },
        { ask: 'Add 1011 + 0110.', ans: '<m>10001</m>', got: 3, max: 3 },
        {
          ask: 'Write −6 in 4-bit two’s complement.',
          ans: '<m>1110</m>',
          got: 0,
          max: 3,
          note: '<m>1010</m>',
          claim: {
            id: 'minus6',
            about: 'Q1 (c): two’s complement of −6, 0/3',
            args: [
              { label: '1110 is also −6, ma’am. The first bit is the sign.', say: "Ma'am, 1110 bhi toh minus six hi hai. Pehla bit sign ka.", reply: "Two's complement mein 1110 minus two hota hai. Sawaal padhiye." },
              { label: 'The other three are right, so this is a silly mistake.', say: "Ma'am, baaki teen sahi hain. Yeh toh silly mistake hai.", reply: 'Silly mistake ke bhi marks hote hain. Zero.' },
            ],
          },
        },
        { ask: 'Write hex 2F in decimal.', ans: '<m>47</m>', got: 3, max: 3 },
      ],
    },
    {
      title: 'K-map: F(A,B,C) = Σm(1,2,3,4,5,6)',
      max: 10,
      got: 8,
      parts: [
        { ask: 'Fill the K-map.', ans: kmapTable(), got: 3, max: 3 },
        {
          ask: 'Write F as a minimal sum of products.',
          ans: `<m>F = ${KMAP.his}</m>`,
          got: 2,
          max: 3,
          note: `Key: <m>${KMAP.key}</m>`,
          claim: {
            id: 'kmap',
            about: 'Q2 (b): does not match the key, −1',
            args: [
              { label: 'It is the same function: both cover the same six 1s with three pairs.', say: "Ma'am, dono same function hain. Wahi chhe one, teen pairs mein. Bas grouping alag hai.", reply: 'Chhe ke chhe cover hain, aur teen hi terms. Key mein ek hi form likhi thi. Ek number.', ok: true },
              { label: 'By De Morgan’s law, the key turns into my answer.', say: "Ma'am, De Morgan lagao toh key wala mera ban jaata hai.", reply: 'De Morgan ka naam lene se De Morgan nahi lagta.' },
              { label: 'I wrote the same terms, only in a different order.', say: "Ma'am, terms toh wahi hain, bas order alag hai.", reply: 'Order badalne se A bar C, A bar B nahi ban jaata.' },
            ],
          },
        },
        {
          ask: 'Draw F with NAND gates only.',
          ans: nandSketch,
          got: 3,
          max: 4,
          note: 'Labels?',
          claim: {
            id: 'labels',
            about: 'Q2 (c): no labels on the inputs, −1',
            args: [
              { label: 'My friend forgot the labels too and got full marks.', say: "Ma'am, mere dost ne bhi labels nahi likhe, usko poore mile.", reply: 'Dost ka paper bhi le aaiye. Uske bhi kaat deti hoon.' },
              { label: 'The labels are clear from the K-map above.', say: "Ma'am, upar K-map se samajh aa jaata hai na.", reply: 'Circuit ko aapka K-map nahi dikhta. Labels likhne the.' },
            ],
          },
        },
      ],
    },
    {
      title: 'Adders and MUX',
      max: 14,
      got: 7,
      parts: [
        { ask: 'Full adder: write Sum.', ans: '<m>A ⊕ B ⊕ C<sub>in</sub></m>', got: 3, max: 3 },
        { ask: 'Full adder: write Carry.', ans: '<m>AB + C<sub>in</sub>(A ⊕ B)</m>', got: 4, max: 4 },
        {
          ask: 'Build Σm(1,2,4,7) with one 4:1 MUX.',
          ans: '<span class="mg-mux">4:1 MUX</span>',
          got: 0,
          max: 7,
          note: 'And then?',
          claim: {
            id: 'mux',
            about: 'Q3 (c): empty box, 0/7',
            args: [
              { label: 'The box is correct, ma’am. It is a 4:1 MUX.', say: "Ma'am, dabba toh sahi hai. 4:1 MUX hi hai.", reply: 'Khaali dabba banane ke marks fine arts mein milte hain.' },
              { label: 'I knew it. I only ran out of time.', say: "Ma'am, aata tha mujhe. Bas time khatam ho gaya.", reply: 'Pen neeche rakhne ke baad sabko sab aata hai.' },
            ],
          },
        },
      ],
    },
    {
      title: 'Mod-6 counter, 000 to 101',
      max: 14,
      got: 6,
      parts: [
        { ask: 'Fill the state table.', ans: stateTable(), got: 4, max: 4 },
        {
          ask: 'It starts at 000. Which state after 50 clocks?<small>Scheme: method 1, final state 1</small>',
          ans: '50 mod 6: <m>6 × 8 = 48</m><br><m>50 − 48 = 4</m>, so state <m>100</m>',
          got: 0,
          max: 2,
          note: '<m>010</m>',
          claim: {
            id: 'steps',
            about: 'Q4 (b): state after 50 clocks, 0/2',
            args: [
              { label: 'State 100 is also right after 50 clocks.', say: "Ma'am, pachaas clock ke baad 100 bhi toh aa sakta hai.", reply: 'Pachaas mein se adtaalis gaye, do bache. Chaar kahan se aaye?' },
              { label: 'It is a small slip. Please give me both marks.', say: "Ma'am, chhoti si galti hai. Dono number de dijiye na.", reply: 'Galti chhoti hai, par state galat hai. Dono kaise de doon?' },
              { label: 'The scheme gives 1 for the method. 50 mod 6 is the right method, only the subtraction is wrong.', say: "Ma'am, scheme mein method ka ek number hai. 50 mod 6 sahi hai, sirf subtraction galat hui.", reply: 'Hmm. Method sahi hai, scheme mein likha bhi hai. Method ka ek number. Subtraction ka nahi.', ok: true },
            ],
          },
        },
        {
          ask: 'Write the D inputs.',
          ans: '<m>D<sub>0</sub> = Q<sub>0</sub>′</m> &nbsp; <m>D<sub>1</sub> = Q<sub>0</sub></m> &nbsp; <m>D<sub>2</sub> = Q<sub>1</sub></m>',
          got: 2,
          max: 8,
          note: 'Only <m>D<sub>0</sub></m>',
          claim: {
            id: 'dinputs',
            about: 'Q4 (c): D₁ and D₂ wrong, 2/8',
            args: [
              { label: 'A shift register is also a kind of counter.', say: "Ma'am, shift register bhi toh ek tarah ka counter hai.", reply: 'Tarah tarah ke counter hote hain. Yeh mod 6 nahi hai.' },
              { label: 'One of the three is right, so half the marks?', say: "Ma'am, teen mein se ek sahi hai. Aadhe marks?", reply: 'Ek sahi tha, uske do mil chuke hain. Maths bhi dikhani padegi kya?' },
            ],
          },
        },
      ],
    },
    {
      title: 'Decoders and memory',
      max: 16,
      got: 7,
      parts: [
        { ask: 'Output lines of a 3-to-8 decoder?', ans: '<m>8</m>', got: 2, max: 2 },
        { ask: 'Address lines of a 4K × 8 memory?', ans: '<m>12</m>', got: 3, max: 3 },
        { ask: 'How many 1K × 8 chips make 4K × 8?', ans: '<m>4</m>', got: 2, max: 2 },
        {
          ask: 'Design a 4-to-2 priority encoder.',
          ans: 'Same as done in class.',
          got: 0,
          max: 9,
          note: 'Where?',
          claim: {
            id: 'encoder',
            about: 'Q5 (d): “Same as done in class”, 0/9',
            args: [
              { label: 'My friend wrote the same line and got 3 marks.', say: "Ma'am, mere dost ne bhi yahi likha tha, usko teen mile.", reply: 'Achha? Naam bataiye. Teen wapas lene hain.' },
              { label: 'You did solve it in class, ma’am.', say: "Ma'am, aapne class mein karaya toh tha.", reply: 'Class mein maine kiya tha. Marks main khud ko de doon?' },
            ],
          },
        },
      ],
    },
    {
      title: 'State machines',
      max: 14,
      got: 7,
      parts: [
        { ask: 'A Moore output depends on?', ans: 'Present state only', got: 3, max: 3 },
        { ask: 'A Mealy output depends on?', ans: 'Present state and input', got: 2, max: 2 },
        {
          ask: 'Draw a Mealy detector for 1011.',
          ans: '<span class="mg-fsm"><i>S0</i>→<i>S1</i>→<i>S2</i></span>',
          got: 2,
          max: 9,
          note: 'Needs 4 states',
          claim: {
            id: 'fsm',
            about: 'Q6 (c): three states, needs four, 2/9',
            args: [
              { label: 'Three states are enough for 1011.', say: "Ma'am, teen state mein bhi ho jaata hai.", reply: 'Char bit yaad rakhne hain aur state teen. Ek bit aap yaad rakhenge?' },
              { label: 'I spent twenty minutes on this drawing.', say: "Ma'am, is drawing pe bees minute lage the.", reply: 'Drawing achhi hai. Answer bhi hota toh aur achhi lagti.' },
            ],
          },
        },
      ],
    },
  ],
};

const GRADE: Claim = {
  id: 'grade',
  about: 'Grade C−, two marks below the average',
  args: [
    { label: 'Please, ma’am. It is only two marks.', say: "Ma'am please, do number ka sawaal hai.", reply: 'Sawaal do number ka tha. Jawab aapne nahi likha.' },
    { label: 'I am so close to the average. Round it up?', say: "Ma'am, average ke itna paas hoon. Round up kar dijiye.", reply: 'Average class ka hai, aapka nahi. Agla point?' },
  ],
};

const WORDS: Record<number, string> = { 42: 'Bayalis', 43: 'Taintalis', 44: 'Chavalis', 45: 'Paintalis', 46: 'Chhiyalis' };

/** The totalling claim follows the booklet: after another claim is won both the column and the total are one higher. */
export function totalClaim(sum: number, written: number): Claim {
  const arg = (n: number, reply: string, ok = false): Arg => ({
    label: `The total is wrong, it should be ${n}.`,
    say: `Ma'am, total galat hai. Jodne pe ${WORDS[n] ?? n} aata hai.`,
    reply,
    ok,
  });
  return {
    id: 'total',
    about: `Total: ${written}/${PAPER.max}`,
    args: [
      arg(sum + 1, 'Digital Design mein theek, addition mein fail. Phir se jodiye. Ghar pe.'),
      arg(sum, `${WORDS[sum] ?? sum}. Sahi hai, jodne mein galti meri thi. Ek number.`, true),
      arg(written - 1, 'Aap apne hi number kam karwana chahte hain? Phir se jodiye. Ghar pe.'),
    ],
  };
}

export function play(host: HTMLElement, opts: Opts = {}): GameHandle<Result> {
  const sfx = opts.sfx ?? (() => {});
  const res: Result = { won: false, gained: 0, strikes: 0, found: [] };
  const used = new Set<string>();
  const honest = ['total', 'kmap', 'steps'];
  const last = PAPER.questions.length;
  let page = 0;
  let open: Claim | null = null;
  let busy = false;
  let closed = false;
  let resolve!: (r: Result) => void;
  const done = new Promise<Result>((r) => (resolve = r));

  const root = html(`<div class="mg mg-full mg-paper">
    <div class="bu-panel mg-frame">
      <div class="mg-say" aria-live="polite"><b></b><span></span></div>
      <div class="mg-stat"><p class="mg-marks"></p><p class="mg-pat"><span>Patience</span><i></i><i></i><i></i></p></div>
      <div class="mg-sheet" tabindex="-1"></div>
      <div class="mg-dock"></div>
    </div>
  </div>`);
  const sheet = $(root, '.mg-sheet');
  const dock = $(root, '.mg-dock');
  host.appendChild(root);

  // ---- a clock that stops with the game: every delay runs on it
  let t = 0;
  let prev = performance.now();
  let raf = 0;
  let jobs: { from: number; at: number; run: () => void }[] = [];
  const frozen = () => opts.paused?.() === true;
  const after = (ms: number, run: () => void) => jobs.push({ from: t, at: t + ms, run });
  const frame = () => {
    raf = requestAnimationFrame(frame);
    const p = performance.now();
    if (!frozen()) t += Math.min(250, p - prev);
    prev = p;
    const due = jobs.filter((j) => j.at <= t);
    if (!due.length) return;
    jobs = jobs.filter((j) => j.at > t);
    for (const j of due) if (!closed) j.run();
  };

  const say = (who: string, text: string) => {
    const el = $(root, '.mg-say');
    el.classList.toggle('me', who === HERO);
    setText($(el, 'b'), who);
    setText($(el, 'span'), text);
    opts.say?.(who, text);
  };
  const readTime = (text: string) => Math.max(1100, text.length * 48);

  const won = (id: string) => res.found.includes(id);
  /** marks of a question as they stand now */
  const gotOf = (q: Question) => q.got + q.parts.filter((p) => p.claim && won(p.claim.id)).length;
  const sum = () => PAPER.questions.reduce((a, q) => a + gotOf(q), 0);
  const written = () => PAPER.written + res.gained;
  const claimOf = (id: string): Claim | undefined => {
    if (id === 'total') return totalClaim(sum(), written());
    if (id === 'grade') return GRADE;
    return PAPER.questions.flatMap((q) => q.parts).find((p) => p.claim?.id === id)?.claim;
  };

  /** a red mark: a button while it can still be argued about */
  const mark = (id: string | undefined, now: string, old: string | null, cls = '') => {
    const inner = `<span>${old !== null ? `<s>${old}</s> ` : ''}${now}</span>`;
    if (!id) return `<span class="mg-red ${cls}">${inner}</span>`;
    const state = won(id) ? 'won' : used.has(id) ? 'used' : '';
    return `<button type="button" class="mg-red tap ${cls} ${state}" data-claim="${id}" ${state ? 'disabled' : ''} aria-pressed="${open?.id === id}">${inner}</button>`;
  };

  const cover = () => {
    const qs = PAPER.questions;
    return `<div class="mg-cover">
      <h3>Digital Design</h3><p class="mg-print">Comprehensive Examination · Answer booklet</p>
      <table class="mg-tot"><tr><th></th>${qs.map((_, i) => `<th>Q${i + 1}</th>`).join('')}</tr>
        <tr><th>Out of</th>${qs.map((q) => `<td>${q.max}</td>`).join('')}</tr>
        <tr class="r"><th>Marks</th>${qs.map((q) => `<td>${gotOf(q) !== q.got ? `<s>${q.got}</s> ` : ''}${gotOf(q)}</td>`).join('')}</tr></table>
      <div class="mg-line"><span>Total</span>${mark('total', `${written()}<small>/${PAPER.max}</small>`, res.gained ? String(written() - 1) : null, 'big')}</div>
      <div class="mg-line"><span>Grade <em>Class average ${PAPER.average} = C</em></span>${mark('grade', written() >= PAPER.average ? 'C' : 'C−', written() >= PAPER.average ? 'C−' : null, 'big')}</div>
    </div>`;
  };
  /** <m> marks a formula in the data */
  const ink = (s: string) => s.replace(/<m>/g, '<span class="m">').replace(/<\/m>/g, '</span>');
  const question = (n: number) => {
    const q = PAPER.questions[n - 1];
    return `<h3>Q${n}. ${esc(q.title)} <em>${gotOf(q)}/${q.max}</em></h3><ol class="mg-parts">${q.parts
      .map((p) => {
        const up = p.claim && won(p.claim.id);
        const full = p.got === p.max;
        return `<li class="${full ? 'full' : ''}"><div><p class="mg-print">${p.ask}</p><div class="mg-hand">${ink(p.ans)}</div>${p.note ? `<p class="mg-note mg-hand">${ink(p.note)}</p>` : ''}</div>
        ${mark(p.claim?.id, `<b>${full || up ? '✓' : '✗'}</b> ${p.got + (up ? 1 : 0)}<small>/${p.max}</small>`, up ? String(p.got) : null)}</li>`;
      })
      .join('')}</ol>`;
  };

  const drawStat = () => {
    const steps = Array.from({ length: res.gained + 1 }, (_, i) => `<b>${PAPER.written + i}</b>`).join(' → ');
    $(root, '.mg-marks').innerHTML = `Marks: ${steps} <span>(average ${PAPER.average})</span>`;
    root.querySelectorAll('.mg-pat i').forEach((e, i) => e.classList.toggle('gone', i >= STRIKES - res.strikes));
    $(root, '.mg-pat').setAttribute('aria-label', `Patience: ${STRIKES - res.strikes} of ${STRIKES}`);
  };
  const drawSheet = (turn = 0) => {
    sheet.innerHTML = page === 0 ? cover() : question(page);
    if (turn) {
      sheet.scrollTop = 0;
      sheet.classList.remove('next', 'prev');
      void sheet.offsetWidth;
      sheet.classList.add(turn > 0 ? 'next' : 'prev');
    }
  };
  const drawDock = () => {
    root.classList.toggle('arguing', !!open);
    dock.classList.toggle('busy', busy);
    if (open) {
      dock.innerHTML = `<p class="mg-about">${esc(open.about)}</p>${open.args.map((a, i) => `<button type="button" class="bu-btn alt mg-arg" data-arg="${i}"><kbd>${i + 1}</kbd><span>${esc(a.label)}</span></button>`).join('')}<button type="button" class="bu-btn mg-leave" data-leave>Leave it<kbd>L</kbd></button>`;
    } else {
      dock.innerHTML = `<p class="mg-about">Tap a red mark, then make your case. You need two marks.</p>
        <div class="mg-nav"><button type="button" class="bu-btn" data-turn="-1" ${page === 0 ? 'disabled' : ''}>Previous page</button><span>${page + 1}/${last + 1}</span><button type="button" class="bu-btn" data-turn="1" ${page === last ? 'disabled' : ''}>Next page</button></div>`;
    }
  };

  const turn = (d: number) => {
    const to = Math.min(last, Math.max(0, page + d));
    if (open || busy || to === page) return;
    page = to;
    sfx('paper', 0.6);
    drawSheet(d);
    drawDock();
  };
  const choose = (id: string) => {
    if (busy || used.has(id)) return;
    const c = claimOf(id);
    if (!c) return;
    open = c;
    sfx('ui_open', 0.5);
    drawSheet();
    drawDock();
    // the page is shorter now: keep the answer that is being argued about in view
    const el = sheet.querySelector<HTMLElement>(`[data-claim="${id}"]`);
    (el?.closest<HTMLElement>('li') ?? el)?.scrollIntoView({ block: 'nearest' });
  };
  const leave = () => {
    if (busy || !open) return;
    open = null;
    sfx('tick', 0.5);
    drawSheet();
    drawDock();
  };

  const argue = (i: number) => {
    const a = open?.args[i];
    if (busy || !open || !a) return;
    const id = open.id;
    busy = true;
    used.add(id);
    dock.querySelector(`[data-arg="${i}"]`)?.classList.add('said');
    dock.classList.add('busy');
    say(HERO, a.say);
    after(readTime(a.say), () => {
      say(MAAM, a.reply);
      if (a.ok) {
        res.gained++;
        res.found.push(id);
        sfx('coin', 0.8);
      } else {
        res.strikes++;
        sfx('thud', 0.6);
        const f = $(root, '.mg-frame');
        f.classList.remove('shake');
        void f.offsetWidth;
        f.classList.add('shake');
      }
      open = null;
      drawStat();
      drawSheet();
      drawDock();
      const left = honest.filter((h) => !used.has(h)).length;
      const over = res.gained >= NEED ? LINES.won : res.strikes >= STRIKES ? LINES.close : res.gained + left < NEED ? LINES.empty : '';
      if (!over) {
        busy = false;
        dock.classList.remove('busy');
        return;
      }
      res.won = res.gained >= NEED;
      after(readTime(a.reply) + 300, () => {
        say(MAAM, over);
        sfx(res.won ? 'cheer' : 'paper', 0.8);
        root.classList.add(res.won ? 'won' : 'lost');
        dock.innerHTML = `<p class="mg-end"><b>${res.won ? 'Do number mil gaye!' : 'Booklet band.'}</b>${res.won ? 'C minus se seedha C.' : `${written()} pe hi ruk gaye.`}</p>`;
        after(readTime(over) + 700, () => finish(res));
      });
    });
  };

  const onClick = (e: MouseEvent) => {
    e.stopPropagation();
    if (frozen()) return;
    // a tap while a line is up moves on (not the second half of a double tap)
    if (busy) {
      for (const j of jobs) if (t - j.from > 600) j.at = t;
      return;
    }
    const b = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!b) return;
    if (e.detail) b.blur();
    if (b.dataset.claim) choose(b.dataset.claim);
    else if (b.dataset.arg) argue(Number(b.dataset.arg));
    else if (b.dataset.turn) turn(Number(b.dataset.turn));
    else if ('leave' in b.dataset) leave();
  };
  // the camera must not turn under the booklet. Without the default the browser still scrolls and clicks.
  const onDown = (e: PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };
  const onKey = (e: KeyboardEvent) => {
    if (frozen() || e.code === 'Escape' || e.metaKey || e.ctrlKey || e.altKey) return;
    e.stopImmediatePropagation(); // the hero stays in the chair
    if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
      e.preventDefault();
      turn(e.code === 'ArrowLeft' ? -1 : 1);
    } else if (/^(Digit|Numpad)[1-3]$/.test(e.code)) argue(Number(e.code.slice(-1)) - 1);
    else if (e.code === 'KeyL' || e.code === 'Backspace') leave();
  };

  const finish = (r: Result) => {
    if (closed) return;
    closed = true;
    jobs = [];
    cancelAnimationFrame(raf);
    window.removeEventListener('keydown', onKey, true);
    root.remove();
    resolve(r);
  };

  root.addEventListener('click', onClick);
  root.addEventListener('pointerdown', onDown);
  window.addEventListener('keydown', onKey, true);
  drawStat();
  drawSheet();
  drawDock();
  say(MAAM, LINES.hello);
  raf = requestAnimationFrame(frame);
  return { done, stop: () => finish({ ...res, won: false, stopped: true }) };
}
