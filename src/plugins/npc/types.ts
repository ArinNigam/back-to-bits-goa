// The npc service other plugins use: game.service<NpcService>('npc').
import type * as THREE from 'three';
import type { Look } from './looks';

export interface NpcSpawnOptions {
  x: number;
  z: number;
  /** feet height; default = the ground there */
  y?: number;
  /** radians about +y, 0 faces +z (same as Player.heading) */
  heading?: number;
  name?: string;
  /** student | friend | wingie | guard | mess | shopkeeper | librarian | staff | prof */
  role?: string;
  /**
   * 'm' or 'f': fixes the build, the name (when none is given) and the verb forms of shared lines
   * ("aa {raha|rahi} hoon"). Left out, somebody spawned inside a hostel is one of its residents and
   * everybody else follows the odds of the role.
   */
  sex?: 'm' | 'f';
  look?: Partial<Look>;
  /** stand (default), sit, counter (stands behind a counter), walk (potters about) */
  pose?: 'stand' | 'sit' | 'counter' | 'walk';
  /** what they say when talked to (a list is cycled); default: lines.json by role and place */
  lines?: string[];
  /** place id used to choose lines */
  place?: string;
  /** the E prompt; default "Baat karo". null = cannot be talked to */
  label?: string | null;
  /** called instead of the default line when the player talks to them */
  onTalk?: (npc: NpcHandle) => void;
  /** full-detail mesh and its own physics body, never culled by distance (friends) */
  hero?: boolean;
  /** stays hidden unless the player is within this many metres (default 120) */
  range?: number;
  /**
   * Goes wherever it is steered, without asking the map of walkable ground. For somebody posted on the floor
   * of a hand-built model (a hostel porch counts as building on that map), where the caller knows the floor.
   */
  free?: boolean;
}

export interface NpcHandle {
  readonly id: number;
  /** feet position (live) */
  readonly position: THREE.Vector3;
  heading: number;
  name: string;
  readonly alive: boolean;
  /** horizontal speed right now, m/s */
  readonly speed: number;
  /** true once the last goTo() has been completed */
  readonly arrived: boolean;
  /** true when it tried to move and could not for a while */
  readonly stuck: boolean;
  /** Walk along the path network to a point. False if there is no route. */
  goTo(x: number, z: number, opts?: { run?: boolean; speed?: number }): boolean;
  /** Walk straight at a point this frame (the caller steers; call every frame). speed 0 = stand. */
  steer(x: number, z: number, speed: number): void;
  stop(): void;
  teleport(x: number, z: number, y?: number): void;
  face(x: number, z: number): void;
  say(text: string, ms?: number): void;
  sit(on: boolean, style?: 'bench' | 'ground', seatY?: number): void;
  /** 0..1: phone at the ear */
  setPhone(v: number): void;
  setLabel(label: string | null): void;
}

export interface NpcService {
  spawn(opts: NpcSpawnOptions): NpcHandle;
  remove(handle: NpcHandle): void;
  /** people alive right now (crowd + posts + spawned) */
  readonly count: number;
  /** a line for a place / time, from lines.json */
  line(kind: 'talk' | 'overheard', place?: string | null, role?: string | null): string;
}
