// Anonymous visitor counts, sent to PostHog's public capture endpoint. No SDK: this file is all there is.
//
// Nothing is ever sent without VITE_POSTHOG_KEY at build time (.env.example, docs/ANALYTICS.md), on a local
// address, in an automated browser or on a screenshot URL (?freeze, ?cam) unless the URL says ?analytics=test,
// with "Don't count me" on, or when the browser asks not to be tracked (Global Privacy Control, Do Not Track).
//
// What goes out: the event's name, a random id kept in localStorage, the time, and the few properties the
// caller gives. Never the player's name: it stays on the device, for the ID card. No cookies, no fingerprint, no page address, no user agent property, no position.
// Whatever goes wrong here stays here: no error, no message to the player, no waiting.
//
// Only src/plugins/visitors.plugin.ts may import this file (types are fine anywhere). Ad blockers block script
// files called "analytics": anything that imported it would then fail to load as well. The interface asks for
// the service `visitors` instead.
import { Save } from './save';

export type Props = Record<string, string | number | boolean>;

/** the service `visitors` */
export interface Visitors {
  /** 'on' counted, 'off' the player said no, 'signal' the browser says no, 'none' this copy of the game counts nobody */
  readonly state: 'on' | 'off' | 'signal' | 'none';
  /** the "Don't count me" switch; kept even where nobody is counted */
  optOut: boolean;
}

interface Item {
  event: string;
  uuid: string;
  timestamp: string;
  properties: Props;
}

const KEY = String(import.meta.env.VITE_POSTHOG_KEY ?? '').trim();
const HOST = (String(import.meta.env.VITE_POSTHOG_HOST ?? '').trim() || 'https://us.i.posthog.com').replace(/\/+$/, '');
/** events a page load may send; the last one is kept for `leave` */
const CAP = 200;
const EVERY_MS = 15000;
const TIMEOUT_MS = 10000;
const MAX_FAILS = 3;
/** Not application/json: that makes the browser ask the server for permission first, and a page that is closing never gets to
 *  the real request. PostHog reads the body as JSON all the same, and its own library sends text/plain on closing too. */
const TYPE = 'text/plain';

export function uuid(): string {
  // randomUUID exists on https pages only
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

function counts(): Visitors['state'] {
  if (!KEY) return 'none';
  const url = new URLSearchParams(location.search);
  if (url.get('analytics') !== 'test') {
    const local = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|0\.0\.0\.0|\[)|\.local$/.test(location.hostname) || !/^https?:$/.test(location.protocol);
    if (local || navigator.webdriver || url.has('freeze') || url.has('cam')) return 'none';
  }
  const n = navigator as Navigator & { globalPrivacyControl?: boolean };
  const dnt = n.doNotTrack ?? (window as { doNotTrack?: string }).doNotTrack;
  return n.globalPrivacyControl === true || dnt === '1' || dnt === 'yes' ? 'signal' : 'on';
}

export class Analytics implements Visitors {
  /** the page is about to be hidden or closed: the last moment to add an event */
  onHide: (() => void) | null = null;
  private readonly save = new Save('bgr');
  private readonly can = counts();
  private no: boolean;
  private id = '';
  private queue: Item[] = [];
  private taken = 0;
  private fails = 0;
  private dead = false;
  private notBefore = 0;
  private flight: AbortController | null = null;
  /** nothing leaves while the title is up (the "Don't count me" switch is on it), except when the page goes away */
  private held = true;

  constructor() {
    this.no = this.save.get<unknown>('nocount', false) === true;
    if (this.can !== 'on') return;
    const hide = (): void => {
      try {
        this.onHide?.();
      } catch {
        /* counting must never matter */
      }
      this.flush(true);
    };
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) hide();
    });
    window.addEventListener('pagehide', hide);
    window.setInterval(() => {
      if (!this.held) this.flush();
    }, EVERY_MS);
  }

  get state(): Visitors['state'] {
    return this.can === 'on' && this.no ? 'off' : this.can;
  }

  get optOut(): boolean {
    return this.no;
  }

  set optOut(v: boolean) {
    this.no = v;
    this.save.set('nocount', v);
    if (!v) return;
    this.save.remove('visitor');
    this.id = '';
    this.flight?.abort();
    // on the title the waiting events stay a little longer: the switch may be flipped back
    if (!this.held) this.queue.length = 0;
  }

  /** this browser has been counted before */
  get known(): boolean {
    return !!this.save.get<unknown>('visitor', '');
  }

  /** The game has begun: from now on events go out every few seconds. */
  release(): void {
    this.held = false;
    window.setTimeout(() => this.flush(), 1500);
  }

  capture(event: string, properties: Props = {}): Item | null {
    if (this.state !== 'on' || this.dead || this.taken >= CAP - (event === 'leave' ? 0 : 1)) return null;
    this.taken++;
    const item = { event, uuid: uuid(), timestamp: new Date().toISOString(), properties };
    this.queue.push(item);
    return item;
  }

  /**
   * Send an event again with new properties. PostHog keeps the later copy of two events with the same uuid,
   * name, id and day (docs: "Event deduplication"), so a visit has one `leave`, however often the tab is hidden.
   */
  renew(item: Item, properties: Props): void {
    if (this.state !== 'on' || this.dead) return;
    item.properties = properties;
    if (!this.queue.includes(item)) this.queue.push(item);
  }

  private visitor(): string {
    if (!this.id) {
      const old = this.save.get<unknown>('visitor', '');
      this.id = typeof old === 'string' && /^[0-9a-f-]{36}$/.test(old) ? old : uuid();
      this.save.set('visitor', this.id);
    }
    return this.id;
  }

  /** `last`: the page may be gone in a moment, so do not wait for the request before this one. */
  private flush(last = false): void {
    try {
      if (this.state !== 'on' || this.dead) this.queue.length = 0;
      if (!this.queue.length || (!last && (this.flight || performance.now() < this.notBefore))) return;
      const items = this.queue;
      this.queue = [];
      const distinct_id = this.visitor();
      const body = JSON.stringify({
        api_key: KEY,
        batch: items.map((e) => ({ ...e, distinct_id, properties: { ...e.properties, $process_person_profile: false, $geoip_disable: true } })),
      });
      void this.post(body).then((r) => {
        if (r === 'ok') {
          this.fails = 0;
          return;
        }
        this.fails++;
        if (r === 'refused' || this.fails >= MAX_FAILS) {
          this.dead = true;
          return;
        }
        this.notBefore = performance.now() + EVERY_MS * 2 ** this.fails;
        // the uuids stay the same, so an event that did arrive is not counted twice
        const waiting = new Set(this.queue);
        this.queue = [...items.filter((i) => !waiting.has(i)), ...this.queue];
      });
    } catch {
      this.dead = true;
    }
  }

  private async post(body: string): Promise<'ok' | 'failed' | 'refused'> {
    const url = `${HOST}/batch/`;
    const ctl = new AbortController();
    const timer = window.setTimeout(() => ctl.abort(), TIMEOUT_MS);
    this.flight = ctl;
    try {
      if (!('keepalive' in Request.prototype) && document.hidden) {
        return navigator.sendBeacon(url, new Blob([body], { type: TYPE })) ? 'ok' : 'failed';
      }
      const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': TYPE }, body, keepalive: true, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', signal: ctl.signal });
      if (r.ok) return 'ok';
      return r.status >= 400 && r.status < 500 && ![404, 408, 429].includes(r.status) ? 'refused' : 'failed';
    } catch {
      return 'failed';
    } finally {
      clearTimeout(timer);
      if (this.flight === ctl) this.flight = null;
    }
  }
}

/** Where the visitor came from: ?s=wa|ig|x|reddit, else utm_source, else the name of the site with the link. */
export function source(search = location.search, referrer = document.referrer): string {
  const q = new URLSearchParams(search);
  const s = (q.get('s') ?? '').toLowerCase();
  if (['wa', 'ig', 'x', 'reddit'].includes(s)) return s;
  const utm = (q.get('utm_source') ?? '').toLowerCase().replace(/[^a-z0-9_.-]/g, '').slice(0, 30);
  if (utm) return utm;
  try {
    const host = new URL(referrer).hostname.replace(/^www\./, '');
    if (host && host !== location.hostname.replace(/^www\./, '')) return host.slice(0, 60);
  } catch {
    /* no referrer */
  }
  return 'direct';
}
