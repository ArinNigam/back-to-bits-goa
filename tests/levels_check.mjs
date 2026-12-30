// The simpler far shapes (src/world/levels.ts) without a browser: a pane set 3 cm in front of a wall must stay in
// front of it, or go as a whole, at every level. (The first version pushed the B-Dome's window panes into the wall.)
//   node --experimental-strip-types tests/levels_check.mjs
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MeshoptSimplifier as S } from 'meshoptimizer/simplifier';
import { simplerLists } from '../src/world/levels.ts';
await S.ready;
let bad = 0;
const ok = (v, m, x = '') => { if (!v) bad++; console.log(`${v ? 'ok  ' : 'FAIL'} ${m}  ${x}`); };
const ERR = [0.04, 0.12, 0.3, 0.8];
// the wall's front is at z = 0; the wall is cut finely so that it does get simplified
const wall = new THREE.BoxGeometry(12, 6, 0.3, 24, 12, 2).translate(0, 0, -0.15);
const pane = new THREE.BoxGeometry(1, 1, 0.03).translate(-2, 0, 0.015);
const rail = new THREE.BoxGeometry(2, 0.04, 0.04).translate(2, 0, 0.1);
const lamp = new THREE.SphereGeometry(0.4, 32, 24).translate(4, 1, 1);
const all = [wall, pane, rail, lamp];
const g = mergeGeometries(all.map((x) => x.index ? x : x));
const P = g.attributes.position.array, N = g.attributes.normal.array, I = Uint32Array.from(g.index.array);
const from = []; let v = 0;
for (const x of all) { from.push([v, v + x.attributes.position.count]); v += x.attributes.position.count; }
const old = ERR.map((e) => S.simplifyWithAttributes(I, P, 3, N, 3, Array(3).fill((0.5 * e) / S.getScale(P, 3)), null, 0, e, ['ErrorAbsolute', 'Prune', 'Permissive'])[0]);
const now = simplerLists(S, P, N, I, ERR);
const part = (list, k) => { const t = []; for (let i = 0; i < list.length; i += 3) if (list[i] >= from[k][0] && list[i] < from[k][1]) t.push([list[i], list[i + 1], list[i + 2]]); return t; };
// the front of the pane: how much of its 1 m2 is still drawn at z = 0.03
const front = (list) => part(list, 1).reduce((a, t) => {
  const [p, q, r] = t.map((i) => new THREE.Vector3().fromArray(P, i * 3));
  if (Math.min(p.z, q.z, r.z) < 0.0299) return a;
  return a + q.sub(p).cross(r.sub(p)).length() / 2;
}, 0);
ok(old.some((l) => front(l) < 0.99 && part(l, 1).length), 'control: the simplifier alone does lose the front of the pane', old.map((l) => front(l).toFixed(2)).join(' '));
ok(now.every((l) => Math.abs(front(l) - 1) < 1e-3), 'the pane keeps its whole front at every level', now.map((l) => front(l).toFixed(2)).join(' '));
ok(now.every((l) => part(l, 0).every((t) => t.every((i) => P[i * 3 + 2] < 1e-4))), 'the wall never comes forward');
ok(now.map((l) => part(l, 2).length > 0).join() === 'true,false,false,false', 'the rail (4 cm) goes as a whole once it is thinner than half the error', now.map((l) => part(l, 2).length).join(' '));
const n = now.map((l) => part(l, 3).length);
ok(n[0] < part(I, 3).length && n[3] < n[1] * 0.7 && n[3] > 0, 'the round lamp gets simpler', `${part(I, 3).length} -> ${n.join(' ')}`);
ok(now.every((l, k) => !k || l.length <= now[k - 1].length), 'no level is longer than the one before', `${I.length / 3} -> ${now.map((l) => l.length / 3).join(' ')}`);
console.log(bad ? `${bad} FAILED` : 'all good');
process.exit(bad ? 1 : 0);
