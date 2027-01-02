// Every fixed line in the game, with the voices that can speak it, into tools/voices/lines.json.
//   node tools/voices/list.mjs            write the list and print the numbers
//   node tools/voices/list.mjs takes    also cut what has no clip yet into takes of at most 170 s (tmp/voices/takes/)
//
// Nothing is copied by hand: the lines are read out of public/data/lines.json, out of the source code (by its syntax
// tree, so a changed line changes here too) and out of the markers in the models. SOURCES says who speaks which list.
// The run fails if a line is said somewhere in src that no rule here covers.
import fs from 'node:fs';
import path from 'node:path';
import { stripTypeScriptTypes } from 'node:module';
import { parseSync } from 'vite';

const ROOT = path.resolve(import.meta.dirname, '../..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
process.removeAllListeners('warning').on('warning', () => {}); // "stripTypeScriptTypes is experimental"
const ts = (f) => import('data:text/javascript,' + encodeURIComponent(stripTypeScriptTypes(read(f))));
const { voiceFor, sexOfVoice, clipKey, spoken } = await ts('src/plugins/voice/cast.ts');
const { gendered, sexOfLine, hostelSex } = await ts('src/core/gender.ts');

const M = 'student_man';
const W = 'student_woman';
const G = 'guard_man';
const B = 'mess_bhaiya';
const BOTH = [M, W];

// ------------------------------------------------------------------ the list
const lines = new Map();
const problems = [];
/** prio 1: what a new visitor hears in the first ten minutes; 2: everything else; 3: a guard or shopkeeper who falls back on student talk (rare) */
function add(texts, voices, prio, where) {
  for (const raw of [texts].flat(4)) {
    if (typeof raw !== 'string') problems.push(`${where}: not a fixed text`);
    else if (spoken(raw))
      for (const voice of [voices].flat()) {
        const text = spoken(gendered(raw, voice === W));
        if ((sexOfLine(text) ?? sexOfVoice(voice)) !== sexOfVoice(voice)) continue;
        const key = clipKey(voice, text);
        const old = lines.get(key);
        if (old && (old.voice !== voice || old.text !== text)) problems.push(`two lines with the key ${key}: change a word in "${text}"`);
        if (!old) lines.set(key, { key, voice, text, priority: prio, where: [where] });
        else {
          old.priority = Math.min(old.priority, prio);
          if (!old.where.includes(where)) old.where.push(where);
        }
      }
  }
}

// ------------------------------------------------------------------ public/data/lines.json (npc/lines.ts, friends/banter.ts)
const d = JSON.parse(read('public/data/lines.json'));
const places = JSON.parse(read('public/data/places.json'));
const category = new Map((Array.isArray(places) ? places : places.places).map((p) => [p.id, p.category]));
const J = 'lines.json';
const students = (list, prio, where) => {
  add(list, BOTH, prio, where);
};
students(d.greet, 1, `${J} greet`);
students(d.generic, 1, `${J} generic`);
for (const [k, v] of Object.entries(d.time)) students(v, k === 'morning' || k === 'noon' ? 1 : 2, `${J} time.${k}`);
students(d.rain, 2, `${J} rain`);
students(d.exam, 2, `${J} exam`);
add(d.overheard, BOTH, 1, `${J} overheard`);
// (people at work only say the lines of their own job, see Lines.talk: no clips of student talk in their voices)
const NEAR = new Set(['ah1', 'ah2', 'a_mess', 'gaza']);
for (const [id, list] of Object.entries(d.place)) {
  const sex = hostelSex(id);
  add(list, sex === 'm' ? M : sex === 'f' ? W : BOTH, NEAR.has(id) ? 1 : 2, `${J} place.${id}`);
}
add(d.role.guard, G, 1, `${J} role.guard`);
add(d.role.mess, B, 1, `${J} role.mess`);
add(d.role.wingie, M, 1, `${J} role.wingie`);
add(d.role.wingie, W, 2, `${J} role.wingie`);
add(d.role.shopkeeper, B, 1, `${J} role.shopkeeper`);
add(d.role.shopkeeper, W, 2, `${J} role.shopkeeper (didi)`);
add(d.role.librarian, [W, G], 2, `${J} role.librarian`);
add(d.role.staff, [G, W], 2, `${J} role.staff`);
const f = d.friend;
add([f.arrive, f.bye, f.idle], BOTH, 1, `${J} friend`);
add([f.answer, f.rain], BOTH, 2, `${J} friend`);
for (const [k, v] of Object.entries(f.place)) add(v, BOTH, ['mess', 'hostel', 'gaza'].includes(k) ? 1 : 2, `${J} friend.place.${k}`);
for (const k of ['morning', 'noon', 'evening', 'night', 'late']) add(f.time[k], BOTH, k === 'morning' || k === 'noon' ? 1 : 2, `${J} friend.time.${k}`);
for (const p of d.friends) add([p.answer, p.idle], p.sex === 'f' ? W : M, 1, `${J} friends.${p.id}`);

// ------------------------------------------------------------------ the source code
const files = fs.readdirSync(path.join(ROOT, 'src'), { recursive: true }).filter((n) => n.endsWith('.ts') && !n.endsWith('.d.ts')).map((n) => 'src/' + n);
const trees = new Map();
const tree = (file) => {
  if (!trees.has(file)) {
    const r = parseSync(file, read(file));
    if (r.errors.length) throw new Error(`${file}: ${r.errors[0].message}`);
    trees.set(file, r.program);
  }
  return trees.get(file);
};
function walk(n, fn) {
  if (!n || typeof n !== 'object') return;
  if (Array.isArray(n)) return n.forEach((x) => walk(x, fn));
  if (n.type) fn(n);
  for (const k in n) if (k !== 'type') walk(n[k], fn);
}
/** a literal as a value; anything worked out at run time is undefined */
function value(n) {
  if (!n) return undefined;
  if (n.type === 'Literal') return n.value;
  if (n.type === 'TemplateLiteral') return n.expressions.length ? undefined : n.quasis[0].value.cooked;
  if (n.type === 'TSAsExpression' || n.type === 'TSSatisfiesExpression') return value(n.expression);
  if (n.type === 'ArrayExpression') return n.elements.map(value);
  if (n.type === 'ObjectExpression') return Object.fromEntries(n.properties.filter((p) => p.type === 'Property').map((p) => [p.key.name ?? p.key.value, value(p.value)]));
  return undefined;
}
function constant(file, name) {
  let out;
  walk(tree(file), (n) => {
    if (n.type === 'VariableDeclarator' && n.id.name === name) out = value(n.init);
  });
  if (out === undefined) problems.push(`${file}: no constant ${name}`);
  return out ?? [];
}

const P = 'src/plugins/';
/** file, constant, who, priority, which part of the constant */
const all = (o) => Object.values(o);
const SOURCES = [
  ['hostel/lines.ts', 'WAKE_LINE', M, 1],
  ['hostel/lines.ts', 'KNOCKS', M, 1, all],
  ['hostel/lines.ts', 'COMMON_PEOPLE', M, 1, all],
  ['hostel/lines.ts', 'MAT_NIGHT', M, 1],
  ['hostel/lines.ts', 'TT_INVITE', M, 1],
  ['modes/night.ts', 'GUARD', G, 1],
  ['modes/night.ts', 'GUARD_REGULAR', G, 2],
  ['modes/night.ts', 'WING', M, 1],
  ['mess/meal.ts', 'TALK', BOTH, 1, all],
  ['mess/meal.ts', 'SERVE', B, 1, (o) => all(o).flat().filter((t) => !t.includes('{d}'))],
  ['food/joints.ts', 'JOINTS', B, 1, (o) => said(o, (j) => j.id === 'gaza')],
  ['food/joints.ts', 'JOINTS', B, 2, (o) => said(o, () => true)],
  // counters whose name does not say whether it is a man or a woman
  ['food/joints.ts', 'JOINTS', W, 2, (o) => said(o, (j) => !voiceFor(j.cook, null, null))],
  ['food/joints.ts', 'FRIEND_LINES', BOTH, 1],
  ['residence.plugin.ts', 'GUARD_LINES', W, 2],
  ['residence.plugin.ts', 'HAILS', W, 2],
  ['residence.plugin.ts', 'SHOUTS', W, 2],
  ['friends/banter.ts', 'jokes', BOTH, 1, all],
  ['cycle.plugin.ts', 'BELL_LINES', BOTH, 2],
  ['cycle.plugin.ts', 'CLOSE_LINES', BOTH, 2],
  ['cycle.plugin.ts', 'BUMP_LINES', BOTH, 2],
  ['lt/lines.ts', 'LECTURES', G, 2, all],
  ['lt/lines.ts', 'DLT_LECTURES', G, 2],
  ['lt/lines.ts', 'PROF_AFTER', G, 2],
  ['mab.plugin.ts', 'PROF', G, 2],
  ['library.plugin.ts', 'LINES', M, 2],
  ['library.plugin.ts', 'SHH', [W, G], 2],
  ['lt/lines.ts', 'DLT_STUDY', M, 2],
  ['lt/lines.ts', 'DLT_STUDENTS', BOTH, 2],
  ['lt/lines.ts', 'DLT_STUDYING', BOTH, 2],
  ['mab/people.ts', 'WALK_LINES', BOTH, 2],
  ['mab/people.ts', 'CLASS_LINES', BOTH, 2],
  ['mab/a_people.ts', 'LINES', BOTH, 2],
  ['mab/a_wing.ts', 'HELLO', B, 2],
  ['mab/a_wing.ts', 'GOODS', B, 2, (o) => o.map((g) => g.line)],
  ['mab/a_wing.ts', 'PLACEMENT_LINES', W, 2],
  ['life/photo_lines.ts', 'READY', BOTH, 2],
  ['life/photo_lines.ts', 'READY_ELSEWHERE', BOTH, 2],
  ['life/photo_lines.ts', 'POSING', BOTH, 2],
  ['life/photo_lines.ts', 'LOOKING', BOTH, 2],
  ['life/photo_lines.ts', 'TALK', BOTH, 2, all],
  ['life/photo_lines.ts', 'PLANE', BOTH, 2],
  ['shops/data.ts', 'GOODS', B, 2, (o) => o.map((g) => g.line)],
  ['shops/data.ts', 'CUTS', B, 2, (o) => o.map((c) => c.done)],
  ['shops/data.ts', 'BARBER', B, 2, all],
  ['shops/data.ts', 'RC', B, 2, (o) => [o.greet, o.order, o.serve, o.waiting]],
  ['shops/data.ts', 'RC', BOTH, 2, (o) => [o.friends, o.late]],
  ['shops/data.ts', 'LAUNDRY', B, 2, all],
];
const said = (joints, which) => joints.filter(which).map((j) => [j.greet, j.making, j.ready, j.closed]);
for (const [file, name, who, prio, part] of SOURCES) {
  const v = constant(P + file, name);
  add(part ? part(v) : v, who, prio, `${file} ${name}`);
}
// the shops: the person in each has his own name
const shops = constant(P + 'shops/data.ts', 'SHOPS');
for (const s of shops) add(s.closed, voiceFor(s.who, null, null), 2, `shops/data.ts ${s.id} closed`);
for (const [id, c] of Object.entries(constant(P + 'shops/data.ts', 'COUNTERS'))) add(c.lines, voiceFor(shops.find((s) => s.id === id)?.who ?? 'Parlour wali didi', null, null), 2, `shops/data.ts ${id}`);
// "Do! Aur?": put together while the rotis are counted
add(['Do! Aur?', 'Teen! Aur?', 'Chaar! Aur?'], B, 1, 'mess/meal.ts roti');
// "Abhi band hai. Dinner 7:30 PM se.": only the opening is spoken (parts() in cast.ts)
const OPENINGS = ['Abhi band hai.', 'Itni jaldi?', 'Counter dhak diya hai.'];
add(OPENINGS, B, 1, 'mess/meal.ts closed');
// "{d}. Aur chahiye?": every dish with every sentence of its counter
const menu = await ts('src/plugins/mess/menu.ts');
const serve = constant(P + 'mess/meal.ts', 'SERVE');
for (const place of ['a_mess', 'c_mess', 'd_mess'])
  for (let day = 0; day < 7; day++)
    for (const meal of Object.values(menu.dayMenu(place, day)))
      for (const [slot, dish] of Object.entries(meal)) for (const t of serve[slot] ?? ['{d}']) if (t.includes('{d}')) add(t.replace('{d}', dish.name), B, 2, `mess/meal.ts SERVE.${slot}`);

// ------------------------------------------------------------------ the story missions (plugins/missions)
/** a mission speaker: by title, else by a first name the game knows; null = subtitle only */
const storyVoice = (who) => voiceFor(who, null, d.girls.includes(who) ? 'f' : d.names.includes(who) ? 'm' : null);
{
  const MS = P + 'missions/';
  constant(MS + 'budget.ts', 'BUDGET').forEach((b, i) => add([b.ask, b.thanks], storyVoice(['Parth', 'Mitali', 'Dev'][i % 3]), 2, 'missions/budget.ts'));
  for (const s of constant(MS + 'act2.ts', 'STOPS')) add(s.says, storyVoice(s.who), 2, 'missions/act2.ts STOPS');
  for (const f of constant(MS + 'act2.ts', 'friends')) add(f.hint, storyVoice(f.name), 2, 'missions/act2.ts friends');
  add(constant(MS + 'act3.ts', 'KICKED'), M, 2, 'missions/act3.ts KICKED');
  add(all(constant(MS + 'act3.ts', 'SEAT_HINTS')), W, 2, 'missions/act3.ts SEAT_HINTS');
  // the paper showing: what he argues (say) and what she answers (reply), and her fixed lines
  add(all(constant(MS + 'games/paper.ts', 'LINES')), W, 2, 'missions/games/paper.ts LINES');
  walk(tree(MS + 'games/paper.ts'), (n) => {
    if (n.type !== 'ObjectExpression') return;
    const o = value(n);
    if (typeof o.say === 'string' && typeof o.reply === 'string') {
      add(o.say, M, 2, 'missions/games/paper.ts say');
      add(o.reply, W, 2, 'missions/games/paper.ts reply');
    }
  });
}

// lines written straight into the call that says them
const CALLS = {
  // [file, function]: who, or null for a call that is not speech
  'friends.plugin.ts': { say: BOTH, answer: BOTH },
  'friends/walk.ts': { say: BOTH },
  'cycle.plugin.ts': { say: BOTH },
  'mess/meal.ts': { say: null, speak: B, friendSay: BOTH },
  'weather/director.ts': { say: null }, // toasts
  'nab.plugin.ts': { say: null }, // the prom people have no clips yet
  'missions/games/gpl.ts': { say: null }, // banners of the rhythm game
};
/** The fixed texts in an expression, and the ones that are put together at run time. */
function texts(n, out = { fixed: [], built: [] }) {
  if (!n) return out;
  const v = value(n);
  if (typeof v === 'string') out.fixed.push(v);
  else if (n.type === 'TemplateLiteral') out.built.push(n.quasis.map((q) => q.value.cooked).join('…'));
  else if (n.type === 'ConditionalExpression') [n.consequent, n.alternate].forEach((x) => texts(x, out));
  else if (n.type === 'ArrayExpression') n.elements.forEach((x) => texts(x, out));
  // pick([...]): the list; the strings beside a list ("tt" in next('tt', LINES)) are names, not speech
  else if (n.type === 'CallExpression') n.arguments.filter((x) => x.type === 'ArrayExpression').forEach((x) => texts(x, out));
  return out;
}
const built = new Set();
const HOME = /^(hostel|mess|modes|friends|traffic)/;
for (const file of files) {
  const short = file.replace(P, '');
  const inline = (n, who, where) => {
    const t = texts(n);
    for (const b of t.built) if (!OPENINGS.some((o) => b.startsWith(o))) built.add(`${short}: ${b}`);
    if (!t.fixed.length || who === null) return;
    if (!who) problems.push(`${short}: nobody is set to speak "${t.fixed[0]}" (${where}); add a rule to tools/voices/list.mjs`);
    else add(t.fixed, who, HOME.test(short) ? 1 : 2, `${short} ${where}`);
  };
  walk(tree(file), (n) => {
    if (n.type === 'AssignmentExpression' && short === 'friends.plugin.ts' && n.left.property?.name === 'answer') return inline(n.right, BOTH, 'answer');
    if (n.type !== 'CallExpression') return;
    const name = n.callee.property?.name ?? n.callee.name;
    const [a, b] = n.arguments;
    if (name === 'emit' && value(a) === 'say') {
      const props = Object.fromEntries((b.properties ?? []).filter((p) => p.type === 'Property').map((p) => [p.key.name, p.value]));
      const who = value(props.who);
      // (an unsure speaker stays silent in the game too)
      if (typeof who === 'string') inline(props.text, voiceFor(who, null, null), who);
      else if (texts(props.text).fixed.length) inline(props.text, undefined, 'emit');
    } else if (/^missions\/act\d\.ts$/.test(short) && (name === 'say' || name === 'line')) {
      // c.say('Kunal', '...') and c.line('Tara', '...', at): the name is the speaker
      const who = value(a);
      if (typeof who === 'string') inline(b, storyVoice(who), who);
    } else if (name === 'say' || name === 'speak' || name === 'friendSay') {
      const rule = CALLS[short]?.[name];
      if (rule !== undefined) for (const x of n.arguments) inline(x, rule, name);
      else if (short === 'shops.plugin.ts') inline(b, B, 'say');
      else if (short !== 'food.plugin.ts' && n.arguments.some((x) => texts(x).fixed.length)) inline(a, undefined, name);
    }
  });
}

// ------------------------------------------------------------------ the people in the models
const ROLE = { guard: [G], cook: [B, W], shopkeeper: [B, W], waiter: [B, W], server: [B], worker: [B], librarian: [W, G], staff: [G, W], trainer: [G, W], parent: [G, W], barber: [B], professor: [G], auto_driver: [B, W], delivery: [B, W] };
for (const h of fs.readdirSync(path.join(ROOT, 'src/heroes')).filter((n) => n.endsWith('.hero.json') && !n.startsWith('_')).sort()) {
  const spec = JSON.parse(read('src/heroes/' + h));
  const glb = path.join(ROOT, 'public', spec.glb);
  if (!fs.existsSync(glb)) continue;
  const bin = fs.readFileSync(glb);
  const { nodes = [] } = JSON.parse(bin.subarray(20, 20 + bin.readUInt32LE(12)).toString('utf8'));
  const sexes = new Set([spec, ...(spec.copies ?? [])].map((p) => hostelSex(p.vars?.place ?? spec.vars?.place)));
  const near = /^(ah_hostel|mess_a|food_gaza|main_gate)$/.test(spec.id);
  for (const { name = '', extras: e } of nodes) {
    if (!e?.line || !/^MK_(npc|person)_/.test(name)) continue;
    let who = ROLE[e.role] ?? BOTH;
    const sex = !sexes.has(null) && sexes.size === 1 ? [...sexes][0] : (e.sex ?? sexOfLine(e.line));
    if (sex) who = who.filter((v) => sexOfVoice(v) === sex);
    for (const v of who) add(e.line, v, near && !(v === W && ROLE[e.role]) ? 1 : 2, `${spec.id} ${name.slice(3)}`);
  }
}

// ------------------------------------------------------------------ out
if (problems.length) {
  console.error([...new Set(problems)].join('\n'));
  process.exit(1);
}
const VOICES = [M, W, G, B];
const list = [...lines.values()].sort((a, b) => a.priority - b.priority || VOICES.indexOf(a.voice) - VOICES.indexOf(b.voice) || (a.where[0] < b.where[0] ? -1 : a.where[0] > b.where[0] ? 1 : 0));
const have = (k) => fs.existsSync(path.join(ROOT, 'public/voices', `${k}.mp3`));
fs.writeFileSync(path.join(import.meta.dirname, 'lines.json'), `[\n${list.map((l) => JSON.stringify(l)).join(',\n')}\n]\n`);
const table = {};
for (const v of [...VOICES, 'all']) {
  const mine = list.filter((l) => v === 'all' || l.voice === v);
  table[v] = { 'first ten minutes': mine.filter((l) => l.priority === 1).length, 'the rest': mine.filter((l) => l.priority === 2).length, 'rare': mine.filter((l) => l.priority === 3).length, all: mine.length, 'have a clip': mine.filter((l) => have(l.key)).length };
}
console.table(table);
console.log(`${new Set(list.map((l) => l.text)).size} different texts. Put together at run time (only a fixed sentence in them is spoken):\n  ${[...built].join('\n  ')}`);

// ------------------------------------------------------------------ takes for the speech tool
if (process.argv.includes('takes')) {
  const dir = path.join(ROOT, 'tmp/voices/takes');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  let n = 0;
  for (const priority of [1, 2, 3])
    for (const voice of VOICES) {
      let rows = [];
      let t = 0.2;
      let part = 0;
      const flush = () => {
        if (!rows.length) return;
        fs.writeFileSync(path.join(dir, `p${priority}_${voice}_${String(++part).padStart(2, '0')}.json`), `[\n${rows.map((r) => JSON.stringify(r)).join(',\n')}\n]\n`);
        n++;
        rows = [];
        t = 0.2;
      };
      for (const l of list.filter((x) => x.priority === priority && x.voice === voice && !have(x.key))) {
        const secs = Math.max(1.2, 0.5 + l.text.length * 0.068);
        if (t + secs > 170) flush();
        rows.push({ key: l.key, start: +t.toFixed(1), end: +(t + secs).toFixed(1), text: l.text });
        t += secs + 2.2; // clearly longer than any pause inside a line (cut.mjs)
      }
      flush();
    }
  console.log(`${n} takes in tmp/voices/takes/`);
}
