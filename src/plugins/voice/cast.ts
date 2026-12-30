// Who sounds like what, and the name of the clip for a line. No imports and no browser code in here: the
// clip pipeline (tools/voices/list.mjs) reads this same file, so the game and the clips cannot disagree.

export type Voice = 'guard_man' | 'mess_bhaiya' | 'student_man' | 'student_woman';
type Sex = 'm' | 'f';

/** The person standing where the line comes from, when the crowd has one there. */
export interface Body {
  /** student | wingie | friend | guard | mess | shopkeeper | librarian | staff | prof, or the marker's own role */
  role: string;
  woman: boolean;
}

export const sexOfVoice = (v: Voice): Sex => (v === 'student_woman' ? 'f' : 'm');

/** the player: his own remarks, and the thoughts over a library desk */
const PLAYER = /^(tum|padhai)$/i;
const NOBODY = /^(|doggo|dost)$/i;
const WOMAN = /\b(didi|ma'am|madam|aunty)$/i;
const MAN = /^(guard|waiter|wingie|professor|room \d+)$|\b(bhaiya|uncle|sir|master|wala|waala)$/i;
const ELDER = /^(guard\b|professor$)|\b(uncle|sir)$/i;
const STAFF = /^waiter$|\b(bhaiya|master)$/i;

/** The sex a name on a bubble gives away by itself ("Mess didi", "Tailor master"), or null. */
export function sexOfTitle(who: string): Sex | null {
  return WOMAN.test(who) ? 'f' : MAN.test(who) || PLAYER.test(who) ? 'm' : null;
}

/**
 * The voice for a speaker, or null: no voice at all is better than a wrong one.
 * `named` = the sex of a first name the game knows (lines.json), null for any other name.
 */
export function voiceFor(who: string, body: Body | null, named: Sex | null): Voice | null {
  if (NOBODY.test(who)) return null;
  if (PLAYER.test(who)) return 'student_man';
  const title = sexOfTitle(who) ?? named;
  const sex = body ? (body.woman ? 'f' : 'm') : title;
  if (!sex || (title && title !== sex)) return null;
  if (sex === 'f') return 'student_woman';
  if (ELDER.test(who)) return 'guard_man';
  if (STAFF.test(who)) return 'mess_bhaiya';
  switch (body?.role) {
    case 'guard':
    case 'librarian':
    case 'staff':
    case 'prof':
      return 'guard_man'; // the older men
    case 'mess':
    case 'shopkeeper':
    case 'auto_driver':
    case 'delivery':
      return 'mess_bhaiya';
    default:
      return 'student_man';
  }
}

/** What is said out loud of a bubble's text: opening hours in brackets are only read. '' = nothing ("*wags tail*"). */
export function spoken(text: string): string {
  return /^(\*|zzz)/i.test(text) ? '' : text.replace(/\s*\([^()]*\)\s*$/, '').trim();
}

/**
 * What to say of a bubble that was put together at run time ("Abhi band hai. Dinner 7:30 PM se."): the whole text, else
 * its opening, else its last sentence. list.mjs lists the fixed sentences; the game takes the first one with a clip.
 */
export function parts(text: string): string[] {
  const whole = spoken(text);
  const all = whole.match(/[^.!?]+[.!?]+/g)?.map((s) => s.trim()) ?? [];
  if (all.length < 2) return [whole];
  return [whole, ...all.slice(1).map((_, i) => all.slice(0, all.length - 1 - i).join(' ')), all[all.length - 1]];
}

export const KEY_LENGTH = 7;

/** The clip's file name: a short hash of the voice and the words. A changed line gets a new name by itself. */
export function clipKey(voice: Voice, text: string): string {
  const s = `${voice}|${spoken(text)}`;
  let a = 0x811c9dc5;
  let b = 0x1b873593;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b ^ c, 0x5bd1e995);
    b ^= b >>> 15;
  }
  const n = ((a >>> 0) * 0x200000 + ((b >>> 0) >>> 11)) % 36 ** KEY_LENGTH;
  return n.toString(36).padStart(KEY_LENGTH, '0');
}
