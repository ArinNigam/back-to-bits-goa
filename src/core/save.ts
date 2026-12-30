// Small namespaced localStorage wrapper (never throws: private windows and quota errors are swallowed).
export class Save {
  constructor(private ns: string) {}

  get<T>(key: string, fallback: T): T {
    try {
      const raw = localStorage.getItem(`${this.ns}.${key}`);
      return raw === null ? fallback : (JSON.parse(raw) as T);
    } catch {
      return fallback;
    }
  }

  set(key: string, value: unknown): void {
    try {
      localStorage.setItem(`${this.ns}.${key}`, JSON.stringify(value));
    } catch {
      /* ignore */
    }
  }

  remove(key: string): void {
    try {
      localStorage.removeItem(`${this.ns}.${key}`);
    } catch {
      /* ignore */
    }
  }
}
