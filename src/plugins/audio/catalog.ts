// Nominal lengths in seconds. The short clips have independent takes in the bank.
export const shots: Record<string, number> = {
  ui_click: .09, ui_open: .24, tick: .08, boundary: .27, pickup: .36, coin: .46,
  bell: 1.46, door_open: .74, door_close: .48, phone_dial: 1.06, phone_ring: 1.42, phone_pickup: .15,
  jump: .26, land: .36, thud: .29, kick: .26, bounce: .32, hoop: .55, goal: 1.3,
  whistle: .72, swish: .39, chain: .44, clang: .88, splash: .92, wings: .74,
  bird_chirp: .96, koel: 2.45, crow: 1.42, parakeet: 1.14, bark: .88, frog: 1.32,
  thunder: 6.8, rain_start: 1.65, rain_stop: 1.82, plane: 4.2, engine_pass: 2.8,
  horn: .58, bus_horn: .94, truck_pass: 3.4, ship: 3.7, ttball: .21, shuttle: .24,
  sizzle: 1.2, blender: 1.85, clippers: 1.3, plates: .79, pour: 1.54, eat: .55,
  chair: .7, book: .36, paper: .45, page: .53, switch: .14, tap: .66, flush: 2.6,
  cheer: 1.68, clap: .21, applause: 2.12, chalk: .68,
  discover: .97, discover_food: .97, discover_sports: .97, discover_academic: .97, discover_hostel: .97,
};
export const surfaces = ['asphalt', 'paver', 'grass', 'dirt', 'soil', 'stone'];
for (const s of surfaces) {
  shots['step_' + s] = .29;
  shots['step_wet_' + s] = .34;
}

export const beds: Record<string, number> = {
  leaves: 7.7, insects: 6.8, mist: 4.6, shower: 4.3, downpour: 5.2, tin: 4.7,
  gutter: 5.8, palms: 5.6, room: 4.5, traffic: 7.3, aircraft: 4.2, score: 24,
};

export const emitters: Record<string, number> = {
  fan: 3.8, chatter: 7.8, kitchen: 4.9, tv: 5.1, music: 8, ac: 4, tap: 3.7, fridge: 3.9,
  plates: 5, clippers: 3.4, radio: 7.2, treadmill: 4, shuttle: 4.2, ttball: 4.6,
  generator: 3.2, water: 4.3, projector: 3.6, chalk: 4.1, pages: 6.2, squeak: 3.7, squash: 3.4, pool: 3.8, printer: 4.3, blender: 3.6,
};

export function takes(name: string) {
  if (name.startsWith('step_') || name === 'bird_chirp') return 4;
  return name === 'thunder' || name === 'bounce' ? 3 : 2;
}
export function rateFor(key: string) {
  if (/^(thunder|ship|plane|engine_pass|truck_pass|koel|flush|blender|phone_ring|door_open|bark|frog|cheer|goal|crow|bus_horn|horn)$/.test(key)) return 12000;
  if (/^bed\/(score|traffic|aircraft|room)$/.test(key)) return 12000;
  if (key.startsWith('loop/') && !/kitchen|water|plates|shuttle|pages/.test(key)) return 12000;
  return key.startsWith('bed/') || key.startsWith('loop/') ? 16000 : 20000;
}
