// The light inside a mess: the scene's environment map is the sky, which paints every indoor surface blue.
// Rooms get their own small environment instead: warm white walls and rows of tube lights, so steel looks
// like steel and white walls stay white. Built once, shared by the three halls.
import * as THREE from 'three';
import type { Game } from '../../core/game';
import type { Hero } from '../../world/hero';

let room: THREE.Texture | null = null;

export function roomEnvironment(game: Game): THREE.Texture {
  if (room) return room;
  const s = new THREE.Scene();
  const own: { dispose(): void }[] = [];
  const box = (color: THREE.Color, w: number, h: number, d: number, x: number, y: number, z: number, side: THREE.Side = THREE.FrontSide) => {
    const g = new THREE.BoxGeometry(w, h, d);
    const m = new THREE.MeshBasicMaterial({ color, side });
    const o = new THREE.Mesh(g, m);
    o.position.set(x, y, z);
    s.add(o);
    own.push(g, m);
  };
  const c = (r: number, g: number, b: number) => new THREE.Color(r, g, b);
  box(c(0.64, 0.6, 0.52), 20, 6, 14, 0, 2, 0, THREE.BackSide); // walls
  box(c(0.24, 0.235, 0.2), 20, 0.1, 14, 0, -0.9, 0); // floor
  box(c(0.74, 0.7, 0.62), 20, 0.1, 14, 0, 4.9, 0); // ceiling
  for (let i = -2; i <= 2; i++) for (const z of [-3.4, 3.4]) box(c(9, 9.2, 9.6), 2.2, 0.08, 0.16, i * 3.8, 4.5, z);
  for (let i = -3; i <= 3; i++) box(c(2.1, 2.3, 2.5), 1.6, 1.9, 0.1, i * 2.8, 1.9, -6.9); // windows
  for (let i = -2; i <= 2; i++) box(c(0.09, 0.07, 0.06), 2.4, 0.8, 0.5, i * 3.6, -0.3, 2.4); // dark furniture gives steel its contrast
  const gen = new THREE.PMREMGenerator(game.renderer);
  room = gen.fromScene(s, 0.02, 0.1, 40).texture;
  gen.dispose();
  for (const o of own) o.dispose();
  return room;
}

/** Give a hero's interior its own copies of the materials, lit by the room environment. */
export function lightInterior(game: Game, hero: Hero): void {
  const env = roomEnvironment(game);
  const copies = new Map<THREE.Material, THREE.Material>();
  for (const g of hero.interiors) {
    g.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const src = m.material as THREE.MeshStandardMaterial;
      if (!src.isMeshStandardMaterial || src.transparent) return;
      let c = copies.get(src) as THREE.MeshStandardMaterial | undefined;
      if (!c) {
        c = src.clone();
        c.envMap = env;
        const key = src.name.split('_')[0];
        c.envMapIntensity = key === 'metal' ? 1.15 : key === 'stone' ? 0.9 : 0.78;
        if (src.name === 'stone_v') c.roughness = 0.3; // polished by thousands of slippers
        copies.set(src, c);
      }
      m.material = c;
    });
  }
}
