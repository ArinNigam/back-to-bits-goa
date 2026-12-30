// Makes the simpler triangle lists of the landmarks (merged.ts), away from the game's own thread: a big building
// takes a slow phone a third of a second.
import { MeshoptSimplifier as S } from 'meshoptimizer/simplifier';
import { simplerLists } from './levels';

export interface LevelsJob {
  id: number;
  /** x, y, z of every corner */
  pos: Float32Array;
  /** normals, four 16-bit numbers a corner */
  nor: Int16Array;
  /** the parts: first corner, corners, and the triangle list (numbers within the part) */
  parts: { v0: number; n: number; list: Uint32Array }[];
  /** the largest error of each level wanted, metres */
  errors: number[];
}
export interface LevelsDone {
  id: number;
  /** per part, per level; null when they could not be made */
  lists: Uint32Array[][] | null;
}

const send = (m: LevelsDone, move: Transferable[] = []): void => (self as unknown as { postMessage(m: unknown, t: Transferable[]): void }).postMessage(m, move);

self.onmessage = async (e: MessageEvent<LevelsJob>) => {
  const { id, pos, nor, parts, errors } = e.data;
  try {
    if (!S.supported) throw new Error('no WebAssembly');
    await S.ready;
    const lists = parts.map(({ v0, n, list }) => {
      const P = pos.subarray(v0 * 3, (v0 + n) * 3);
      const N = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) N[i * 3 + k] = nor[(v0 + i) * 4 + k] / 32767;
      return simplerLists(S, P, N, list, errors);
    });
    send({ id, lists }, lists.flat().map((l) => l.buffer as ArrayBuffer));
  } catch (err) {
    console.warn('[levels]', err);
    send({ id, lists: null });
  }
};
