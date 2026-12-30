// Scattered points of one kind of place (lawns, woods, roof edges ...) that can be picked at random within a
// ring around the player without searching the whole campus.
const CELL = 24;

export class Field {
  readonly x: number[] = [];
  readonly z: number[] = [];
  /** direction that belongs to the point (along a roof edge), radians */
  readonly a: number[] = [];
  private cells = new Map<number, number[]>();

  add(x: number, z: number, a = 0): void {
    const k = this.key(Math.floor(x / CELL), Math.floor(z / CELL));
    let c = this.cells.get(k);
    if (!c) this.cells.set(k, (c = []));
    c.push(this.x.length);
    this.x.push(x);
    this.z.push(z);
    this.a.push(a);
  }

  private key(i: number, k: number): number {
    return (i + 2048) * 4096 + k + 2048;
  }

  /** Index of a random point between `near` and `far` metres from (x, z), or -1 when a few tries find none. */
  pick(x: number, z: number, near: number, far: number, tries = 14): number {
    for (let n = 0; n < tries; n++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(near * near + Math.random() * (far * far - near * near));
      const c = this.cells.get(this.key(Math.floor((x + Math.cos(a) * r) / CELL), Math.floor((z + Math.sin(a) * r) / CELL)));
      if (!c) continue;
      const i = c[Math.floor(Math.random() * c.length)];
      const d = (this.x[i] - x) ** 2 + (this.z[i] - z) ** 2;
      if (d >= near * near && d <= far * far) return i;
    }
    return -1;
  }
}
