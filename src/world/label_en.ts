// Prompts that were baked into the landmark models in Hinglish, in English.
//
// The owner's rule (30 Dec 2026): the action prompt at the bottom of the screen (Sit, Talk, Open the door...)
// and the controls and options are English. Everything shown at the top (toasts, the name of the room you
// walk into, what people say) stays in Hinglish. So this table holds prompts only: the labels of seats,
// doors and things to use. Zone names and the messages of locked doors are not looked up here.
//
// A model rebuilt from its Blender script may carry the English prompt itself; this covers the others.
const EN: Record<string, string> = {
  Baitho: 'Sit',
  'Terrace pe baitho': 'Sit on the terrace',
  'Darwaza kholo': 'Open the door',
  'Darwaza band hai': 'Door is locked',
  Darwaza: 'Door',
  'Match dekho': 'Watch the match',
  'Ground dekho': 'Look at the ground',
  'Lift bulao': 'Call the lift',
  'Library band hai': 'Library is closed',
};

export function english(label: string): string {
  return EN[label] ?? label;
}
