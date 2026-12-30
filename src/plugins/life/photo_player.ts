// The player's own photo spots. A small camera sign floats over each when he is near; a picture taken in photo mode
// with the subject really in the frame becomes a "photo" memory: a card at the top, and a page in the album.
// Friends who follow him step into the frame when he raises the camera at a spot.
import * as THREE from 'three';
import type { Game } from '../../core/game';
import type { Agent } from '../npc/crowd';
import type { PhotoMode } from '../ui/photo';
import type { Sky } from './photo_groups';
import { Poser } from './photo_pose';
import type { PhotoProps } from './photo_props';
import { spineAxis, standable } from './photo_spots';

export interface PhotoMemory {
  id: string;
  title: string;
  text: string;
  place: string;
  /** shown in the album until the picture is taken */
  hint: string;
  /** a small copy of the player's picture (data URL), or null while it is not taken */
  thumb: string | null;
}

/** what photo mode sends along with `photoTaken` */
interface Shot {
  canvas: HTMLCanvasElement;
  /** projection x view of the picture itself (its shape, not the screen's) */
  view: THREE.Matrix4;
  pos: THREE.Vector3;
}

interface Spot {
  id: string;
  title: string;
  text: string;
  hint: string;
  place: string;
  at: THREE.Vector3;
  roof: boolean;
  /** the ground height at `at` is known */
  ready: boolean;
  /** how far from the spot the player may be for the picture to count */
  reach: number;
  /** the thing to photograph, as seen from `eye`; false = not there now */
  subject(eye: THREE.Vector3, out: THREE.Vector3): boolean;
  /** farthest useful distance, and how far in front of the subject's middle its own outside may stop the view */
  far: number;
  skin: number;
  /** more to ask of the picture */
  also?(eye: THREE.Vector3): boolean;
}

const KEY = 'photos';
const SIGNS = [
  { x: -259.34, y: 84.7, z: 418.65, h: 1.127 },
  { x: -220.92, y: 87, z: 417.61, h: -0.921 },
];
const LIB = { x: 253.6, y: 75, z: -53.8, h: -2.275 };
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _v4 = new THREE.Vector4();

export class PlayerPhotos {
  readonly spots: Spot[] = [];
  readonly sign: THREE.Sprite;
  private saved: Record<string, string>;
  private quiet: boolean;
  private tick = 0;
  private near: Spot | null = null;
  private k = 0;
  /** where the camera will be when photo mode opens from the prompt */
  private planned: THREE.Vector3 | null = null;
  private cast: { a: Agent; poser: Poser; kind: number }[] = [];
  private me = new Poser();
  private posing = false;
  private eye = new THREE.Vector3();
  private side = 1;

  constructor(
    private game: Game,
    private props: PhotoProps,
    private sky: Sky,
    private passPlane: ((from: number) => void) | null,
  ) {
    const url = game.url;
    this.quiet = (url.has('freeze') || url.has('at') || url.has('cam')) && url.get('modes') !== '1' && url.get('photos') !== '1';
    this.saved = game.save.get<Record<string, string>>(KEY, {});
    this.sign = this.makeSign();
    this.define();
    if (!this.quiet) for (const s of this.spots) this.prompt(s);
    game.events.on('photoMode', (e) => (e.on ? this.raise() : this.lower()));
    game.events.onAny('photoTaken', (s: Shot) => this.taken(s));
    // "start again" in the menu empties the album
    const reset = game.places.resetVisited.bind(game.places);
    game.places.resetVisited = () => {
      reset();
      this.saved = {};
      game.save.remove(KEY);
    };
  }

  /** for the album */
  list(): PhotoMemory[] {
    return this.spots.map((s) => ({ id: s.id, title: s.title, text: s.text, hint: s.hint, place: s.place, thumb: this.saved[s.id] ?? null }));
  }

  private define(): void {
    const g = this.game;
    const add = (id: string, place: string, x: number, z: number, title: string, text: string, hint: string, o: Pick<Spot, 'subject' | 'reach' | 'far' | 'skin'> & Partial<Spot>): void => {
      this.spots.push({ id, place, title, text, hint, at: new THREE.Vector3(x, g.campus.heightAt(x, z), z), roof: false, ready: false, ...o });
    };
    /** a name on a wall can be read from the front only */
    const front = (s: { x: number; z: number; h: number }, eye: THREE.Vector3): boolean => {
      const dx = eye.x - s.x;
      const dz = eye.z - s.z;
      return (dx * Math.sin(s.h) + dz * Math.cos(s.h)) / (Math.hypot(dx, dz) || 1) > 0.25;
    };
    add('dome', 'b_dome', 196, -136, 'Dome ke saamne', 'Sabki pehli wali photo. Ghar pe frame hoke lagegi.', 'B-Dome ke saamne, forecourt se.', {
      subject: (_e, o) => (o.set(244.2, 79, -176.7), true), reach: 60, far: 140, skin: 34,
    });
    add('gate', 'main_gate', -223.4, 421.2, 'Gate wali pehli photo', 'Campus ka naam, bada sa bag aur ek ghabrayi hui smile.', 'Main gate pe, naam wali deewar ke saamne.', {
      subject: (e, o) => {
        const s = e.distanceToSquared(_c.set(SIGNS[0].x, SIGNS[0].y, SIGNS[0].z)) < e.distanceToSquared(o.set(SIGNS[1].x, SIGNS[1].y, SIGNS[1].z)) ? SIGNS[0] : SIGNS[1];
        o.set(s.x, s.y, s.z);
        return front(s, e);
      }, reach: 45, far: 40, skin: 2.5,
    });
    if (this.passPlane) {
      add('plane', 'central_lawns', 52, 30, 'Sar ke upar se plane', 'Itna neeche ki lecture bhi ruk jaata tha. Aakhir pakad hi liya!', 'Central lawns pe raho aur aasman pe nazar rakho.', {
        subject: (e, o) => {
          const s = this.sky.state;
          o.set(s.x, s.y, s.z);
          return s.active && o.distanceTo(e) < 800;
        }, reach: 110, far: 800, skin: 25,
      });
    }
    add('sunset', 'central_lawns', 20, 33, 'Lawns pe sunset', 'Na filter, na edit. Goa ki shaam aisi hi hoti hai.', 'Shaam ko, central lawns se pashchim ki taraf.', {
      subject: (e, o) => {
        const d = g.env.sunDir;
        const h = g.env.hours;
        if (h < 16.8 || h > 19.2 || d.y < -0.08 || d.y > 0.36 || g.env.rain > 0.25) return false;
        o.copy(e).addScaledVector(d, 900);
        return true;
      }, reach: 90, far: 1000, skin: 860, // (a tree far off in front of the sun makes the picture better, a wall at arm's length does not)
    });
    add('spine', 'd_spine', 420, -124.5, 'D-Spine ki seedh', 'Ek seedhi line, aur us par hazaar chakkar.', 'D-Spine ke beech khade ho, seedha saamne dekho.', {
      roof: true, reach: 60, far: 60, skin: 6,
      subject: (e, o) => {
        const a = spineAxis(g);
        if (!a) return false;
        const t = (e.x - a.x) * a.ux + (e.z - a.z) * a.uz;
        if (Math.abs((e.x - a.x) * -a.uz + (e.z - a.z) * a.ux) > 4 || t < -3 || t > a.len + 3) return false;
        const k = t < a.len / 2 ? 1 : -1; // look along the longer half
        o.set(e.x + a.ux * 24 * k, 0, e.z + a.uz * 24 * k);
        const u = THREE.MathUtils.clamp(t + 24 * k, 0, a.len);
        o.set(a.x + a.ux * u, 0, a.z + a.uz * u);
        o.y = Math.max(g.campus.heightAt(o.x, o.z) + 1.7, e.y - 1.5);
        return true;
      },
    });
    add('library', 'library', 248.6, -62.6, 'Lib ka gol wala front', 'Bas photo li, andar compre ke pehle jayenge.', 'Library ke mudte hue front ke saamne.', {
      subject: (e, o) => (o.set(LIB.x, LIB.y, LIB.z), front(LIB, e)), reach: 45, far: 60, skin: 5,
    });
  }

  /** The places are settled once the ground around them exists. */
  private settle(s: Spot): void {
    const g = this.game;
    if (s.id === 'spine') {
      const a = spineAxis(g);
      if (!a) return;
      const k = Math.min(50, a.len * 0.62);
      s.at.set(a.x + a.ux * k, g.campus.heightAt(a.x + a.ux * k, a.z + a.uz * k), a.z + a.uz * k);
    }
    const x = s.at.x;
    const z = s.at.z;
    for (const r of [0, 0.8, 1.6, 2.6, 3.8]) {
      for (let i = 0; i < (r ? 8 : 1); i++) {
        const px = x + Math.cos((i / 8) * Math.PI * 2) * r;
        const pz = z + Math.sin((i / 8) * Math.PI * 2) * r;
        const y = standable(g, px, pz, null, s.roof, 0.6);
        if (y === null) continue;
        s.at.set(px, y, pz);
        s.ready = true;
        return;
      }
    }
  }

  private prompt(s: Spot): void {
    const g = this.game;
    const head = { get x() { return s.at.x; }, get y() { return s.at.y + 0.9; }, get z() { return s.at.z; } };
    g.interact.add({
      id: `photo:${s.id}`,
      position: head,
      radius: 2.5,
      priority: -0.12,
      enabled: () => s.ready && g.player.mode === 'foot' && g.player.speed < 3.2,
      label: () => {
        if (s.id !== 'plane') return 'Take a photo';
        if (this.planeIn()) return 'Take a photo of the plane';
        return this.coming() ? null : 'Wait for the plane';
      },
      onUse: () => {
        if (s.id === 'plane' && !this.planeIn()) {
          this.passPlane?.(-1150);
          g.events.emit('toast', { text: 'Ruko... plane ki awaaz aa rahi hai. Aasman dekho!', ms: 4200 });
          return;
        }
        this.open(s);
      },
    });
  }

  private get along(): number {
    // metres along its line: negative while it is still coming (life/plane.ts)
    const s = this.sky.state;
    return s.active ? (90 - s.x) / 0.985 : -Infinity;
  }
  private coming(): boolean {
    return this.along > -1500 && this.along < -520;
  }
  private planeIn(): boolean {
    return this.along >= -520 && this.along < 420;
  }

  /** From the prompt: the player turns round to the camera, with the subject behind him. */
  private open(s: Spot): void {
    const g = this.game;
    const ui = g.service<{ open(id: string): void; photo: PhotoMode }>('ui');
    if (!ui) return;
    const p = g.player.body.position;
    _a.set(p.x, p.y + 1.5, p.z);
    if (!s.subject(_a, _b)) {
      // (no sunset at noon: the picture of the lawns can still be taken)
      _b.copy(_a).add(s.id === 'sunset' ? _c.set(-60, 6, 20) : _c.set(-Math.sin(g.follow.yaw) * 30, 2, -Math.cos(g.follow.yaw) * 30));
    }
    const dx = _b.x - _a.x;
    const dz = _b.z - _a.z;
    const l = Math.hypot(dx, dz) || 1;
    const fx = dx / l;
    const fz = dz / l;
    // behind the player as seen from the subject, a step to one side so that he does not cover it
    let best: THREE.Vector3 | null = null;
    let clear = 0;
    for (const side of [1, -1]) {
      const v = new THREE.Vector3(-fx * 3.3 - fz * 0.95 * side, 0.05, -fz * 3.3 + fx * 0.95 * side);
      const d = v.length();
      v.divideScalar(d);
      const hit = g.physics.raycast(_a.x, _a.y, _a.z, v.x, v.y, v.z, d + 0.3);
      const room = hit ? Math.max(0.6, hit.toi - 0.3) : d;
      if (room > clear + 0.2) {
        clear = room;
        best = v.multiplyScalar(room).add(_a);
        this.side = side;
      }
    }
    this.planned = best!;
    ui.open('photo');
    this.planned = null;
    if (!document.body.classList.contains('bu-shooting')) return;
    // the subject in the upper half, the people in the lower one
    const up = Math.atan2(_b.y - best!.y, Math.hypot(_b.x - best!.x, _b.z - best!.z));
    ui.photo.aim(best!, Math.atan2(-(_b.x - best!.x), -(_b.z - best!.z)), Math.max(0.03, up - 0.26), 58);
  }

  private find(p: THREE.Vector3, r: number): Spot | null {
    let out: Spot | null = null;
    for (const s of this.spots) {
      const d = Math.hypot(s.at.x - p.x, s.at.z - p.z);
      if (s.ready && d < r && Math.abs(s.at.y - p.y) < 3) {
        r = d;
        out = s;
      }
    }
    return out;
  }

  // ---------------------------------------------------------------- the camera comes up
  private raise(): void {
    const g = this.game;
    this.sign.visible = false;
    this.posing = false;
    if (g.player.mode !== 'foot') return;
    const p = g.player.body.position;
    const s = this.find(p, 7);
    if (!s || (this.quiet && !this.planned)) return;
    this.eye.copy(this.planned ?? g.camera.position);
    const dist = Math.hypot(this.eye.x - p.x, this.eye.z - p.z);
    if (dist < 1.1) return; // first person: nobody to put in front of it
    const party = g.service<{ following(): { npc: Agent }[] }>('friends')?.following() ?? [];
    if (!party.length && !this.planned) return; // alone and with the camera key: the player's own picture, his own pose
    this.posing = true;
    const face = Math.atan2(this.eye.x - p.x, this.eye.z - p.z);
    const pl = g.player;
    pl.heading = face;
    if (pl.avatar) {
      pl.avatar.root.rotation.y = face;
      for (let i = 0; i < 8; i++) {
        pl.avatar.setLocomotion(0, 0.06);
        pl.avatar.update(0.06);
      }
    }
    // beside him, shoulder to shoulder, first on the side away from the subject
    const rx = -Math.cos(face);
    const rz = Math.sin(face);
    const free = [0.62, -0.62, 1.22, -1.22].map((v) => v * this.side);
    for (const b of party.slice(0, 3)) {
      const a = b.npc;
      while (free.length) {
        const o = free.shift()!;
        const x = p.x + rx * o + Math.sin(face) * 0.08;
        const z = p.z + rz * o + Math.cos(face) * 0.08;
        const y = standable(g, x, z, pl.renderPos.y, s.roof, 0.3);
        if (y === null) continue;
        a.stop();
        a.teleport(x, z, y);
        a.heading = a.headingT = Math.atan2(this.eye.x - x, this.eye.z - z);
        a.position.y = y;
        const f = a.figure;
        if (f) {
          f.root.position.copy(a.position);
          f.root.rotation.y = a.heading;
          for (let i = 0; i < 8; i++) {
            f.avatar.setLocomotion(0, 0.06);
            f.avatar.update(0.06);
          }
        }
        // an arm round the player from the ones next to him
        this.cast.push({ a, poser: new Poser(), kind: Math.abs(o) < 0.7 && !a.woman ? 1 : 0 });
        break;
      }
    }
  }

  private lower(): void {
    this.posing = false;
    this.me.drop();
    for (const c of this.cast) c.poser.drop();
    this.cast.length = 0;
  }

  /** Runs while photo mode has stopped the world. */
  get active(): boolean {
    return this.posing;
  }
  pose(): void {
    const pl = this.game.player;
    if (!this.posing || !pl.avatar) return;
    const at = pl.renderPos;
    this.me.begin(pl.avatar, pl.heading, 1);
    this.me.look(this.eye, 1);
    let taken = 0; // which of his sides has a friend's arm on it
    for (const c of this.cast) if (c.kind) taken += (c.a.position.x - at.x) * -Math.cos(pl.heading) + (c.a.position.z - at.z) * Math.sin(pl.heading) > 0 ? 1 : -1;
    if (this.me.peace(taken <= 0, 1, _a, _q)) this.props.peace(_a, _q, pl.look.skin, 1);
    this.me.end();
    for (const c of this.cast) {
      const f = c.a.figure;
      if (!f) continue;
      const p = c.poser;
      const right = (at.x - c.a.position.x) * -Math.cos(c.a.heading) + (at.z - c.a.position.z) * Math.sin(c.a.heading) > 0;
      p.begin(f.avatar, c.a.heading, c.a.look.scale);
      p.look(this.eye, 1);
      if (c.kind) p.shoulder(at, 1, 1);
      if (p.peace(!right, 1, _a, _q)) this.props.peace(_a, _q, c.a.look.skin, c.a.look.scale);
      p.end();
    }
  }

  // ---------------------------------------------------------------- the shutter
  /** Is the subject of this spot really in the picture? */
  judge(s: Spot, view: THREE.Matrix4, pos: THREE.Vector3): boolean {
    const p = this.game.player.body.position;
    if (Math.hypot(s.at.x - p.x, s.at.z - p.z) > s.reach) return false;
    if (!s.subject(pos, _b) || (s.also && !s.also(pos))) return false;
    _v4.set(_b.x, _b.y, _b.z, 1).applyMatrix4(view);
    if (_v4.w <= 0) return false;
    const x = _v4.x / _v4.w;
    const y = _v4.y / _v4.w;
    if (Math.abs(x) > 0.93 || y > 0.95 || y < -0.88) return false;
    _c.copy(_b).sub(pos);
    const d = _c.length();
    if (d > s.far) return false;
    _c.divideScalar(d);
    const hit = this.game.physics.raycast(pos.x, pos.y, pos.z, _c.x, _c.y, _c.z, d);
    return !hit || hit.toi > d - s.skin;
  }

  private taken(shot: Shot): void {
    if (!shot?.view || !shot.canvas) return;
    let told = false;
    for (const s of this.spots) {
      if (!this.judge(s, shot.view, shot.pos)) continue;
      const first = !(s.id in this.saved);
      if (first && told) continue; // one card per picture: the other one waits for its own
      this.saved[s.id] = this.thumb(shot.canvas);
      if (first) {
        told = true;
        this.game.events.emitAny('keepsake', { id: `photo:${s.id}`, title: s.title, text: s.text, place: s.place });
      }
    }
    this.game.save.set(KEY, this.saved);
  }

  /** a small copy, without the strip at the bottom */
  private thumb(src: HTMLCanvasElement): string {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 144;
    const h0 = src.height * 0.93;
    const k = Math.min(src.width / 256, h0 / 144);
    c.getContext('2d')!.drawImage(src, (src.width - 256 * k) / 2, (h0 - 144 * k) / 2, 256 * k, 144 * k, 0, 0, 256, 144);
    return c.toDataURL('image/jpeg', 0.72);
  }

  // ---------------------------------------------------------------- the sign
  private makeSign(): THREE.Sprite {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 128;
    const x = cv.getContext('2d')!;
    x.fillStyle = 'rgba(20,80,59,.86)';
    x.strokeStyle = '#fff3da';
    x.lineWidth = 5;
    x.beginPath();
    x.arc(64, 64, 52, 0, Math.PI * 2);
    x.fill();
    x.stroke();
    // the camera of the interface's own icon set, drawn at 24 x 24
    x.setTransform(2.75, 0, 0, 2.75, 31, 30.5);
    x.lineWidth = 2;
    x.lineJoin = 'round';
    x.stroke(new Path2D('M3 8h4l2-3h6l2 3h4v11H3z'));
    x.beginPath();
    x.arc(12, 13, 3.4, 0, Math.PI * 2);
    x.stroke();
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, fog: false, toneMapped: false, opacity: 0 });
    m.name = 'life_photo_sign';
    const s = new THREE.Sprite(m);
    s.name = 'life_photo_sign';
    s.renderOrder = 8;
    s.visible = false;
    this.game.scene.add(s);
    return s;
  }

  update(dt: number): void {
    const g = this.game;
    this.tick -= dt;
    const p = g.player.body.position;
    if (this.tick <= 0) {
      this.tick = 0.3;
      for (const s of this.spots) if (!s.ready && Math.hypot(s.at.x - p.x, s.at.z - p.z) < 45) this.settle(s);
      this.near = this.quiet ? null : this.find(p, 24);
    }
    const s = this.near;
    const d = s ? Math.hypot(s.at.x - p.x, s.at.z - p.z) : 99;
    // gone when he stands on it: the prompt says the rest
    const want = s && d < 24 && d > 1.6 && g.player.mode !== 'seated' ? Math.min(1, (24 - d) / 5) * 0.85 : 0;
    this.k += (want - this.k) * (1 - Math.exp(-dt * 5));
    const m = this.sign.material;
    m.opacity = this.k;
    this.sign.visible = this.k > 0.02;
    if (s && this.sign.visible) {
      this.sign.position.set(s.at.x, s.at.y + 2.25 + Math.sin(g.elapsed * 1.6) * 0.04, s.at.z);
      this.sign.scale.setScalar(0.42);
    }
  }
}
