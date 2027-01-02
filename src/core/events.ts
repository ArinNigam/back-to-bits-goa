// Tiny typed event bus. Systems talk to each other through this instead of importing each other.

export interface GameEvents {
  /** short message at the top of the screen */
  toast: { text: string; kind?: 'info' | 'warn' | 'place' | 'friend'; ms?: number };
  /** contextual key hint near the bottom ("E: sit"), or null to clear */
  hint: { text: string | null; id?: string; /** this prompt is itself the way out of a seat: the HUD does not add its own "get up" tip */ exit?: boolean };
  /** the player crossed into a named place */
  placeEnter: { id: string; name: string; first: boolean };
  placeLeave: { id: string };
  /** the player tried to leave the allowed area */
  boundaryHit: { x: number; z: number };
  mount: { vehicle: 'cycle' | null };
  bell: Record<string, never>;
  jump: Record<string, never>;
  land: { speed: number };
  footstep: { surface: string; run: boolean; x: number; y: number; z: number };
  interior: { id: string | null };
  weather: { kind: string };
  timeOfDay: { hours: number };
  pause: { paused: boolean };
  quality: { tier: string };
  phone: { open: boolean };
  callFriend: { id: string };
  friendArrived: { id: string };
  photoMode: { on: boolean };
  guide: { placeId: string | null };
  teleport: { x: number; y: number; z: number };
  mode: { id: string | null };
  /** a hero model finished loading (see world/hero.ts) */
  heroLoaded: { id: string };
  /** the player used an interactable */
  interact: { id: string };
  door: { id: string; open: boolean };
  /** a line of dialogue from an NPC or a friend: shown as a speech bubble / subtitle */
  /** `story`: a line of a mission scene; missions speak it themselves (voice.story), so it never waits for the floor */
  say: { who: string; text: string; x?: number; y?: number; z?: number; ms?: number; story?: boolean };
}

type Handler<T> = (payload: T) => void;

export class Events {
  private map = new Map<string, Set<Handler<unknown>>>();

  /** Untyped variant for plugin-private events, so plugins never have to edit GameEvents. */
  onAny(type: string, fn: (payload: any) => void): () => void {
    return this.on(type as keyof GameEvents, fn as Handler<any>);
  }

  emitAny(type: string, payload: unknown): void {
    this.emit(type as keyof GameEvents, payload as never);
  }

  on<K extends keyof GameEvents>(type: K, fn: Handler<GameEvents[K]>): () => void {
    let set = this.map.get(type);
    if (!set) {
      set = new Set();
      this.map.set(type, set);
    }
    set.add(fn as Handler<unknown>);
    return () => set!.delete(fn as Handler<unknown>);
  }

  emit<K extends keyof GameEvents>(type: K, payload: GameEvents[K]): void {
    const set = this.map.get(type);
    if (!set) return;
    for (const fn of set) {
      try {
        fn(payload);
      } catch (err) {
        console.error(`[events] handler for "${type}" threw`, err);
      }
    }
  }
}
