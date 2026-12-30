import { beds, emitters, shots, rateFor, takes } from './catalog';
import { Tape, effect, texture, impulse } from './synthesis';

// Send a single take per message. Transfer its storage instead of cloning PCM.
function render(key: string, length: number, rate = rateFor(key)) {
  const loop = key.startsWith('bed/') || key.startsWith('loop/');
  const tape = new Tape(length + (loop ? .18 : 0), rate);
  if (loop) texture(tape, key.split('/')[1]);
  else if (key.startsWith('ir/')) impulse(tape, key === 'ir/hall');
  else effect(tape, key);
  const samples = tape.finish(loop);
  self.postMessage({ key, rate, samples }, { transfer: [samples.buffer] });
}

self.onmessage = ({ data: rate }: MessageEvent<number>) => {
  render('ui_click', shots.ui_click);
  render('bed/leaves', beds.leaves);
  for (const [key, d] of Object.entries(shots)) if (key !== 'ui_click') render(key, d);
  for (const [key, d] of Object.entries(beds)) if (key !== 'leaves') render('bed/' + key, d);
  for (const [key, d] of Object.entries(emitters)) render('loop/' + key, d);
  for (const [key, d] of Object.entries(shots)) for (let i = 1; i < takes(key); i++) render(key, d);
  render('ir/room', .41, rate);
  render('ir/hall', 1.43, rate);
  self.postMessage(null);
};
