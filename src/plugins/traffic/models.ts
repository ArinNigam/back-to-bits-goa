// Procedural fleet, in metres. Local +Z is the nose. Each model bakes to a
// single vertex-coloured buffer, including its wheels, driver and lettering.
import * as T from 'three';

export const specs = {
  // width, height, length, tyre radius, axle offset, cruising speed (m/s)
  car: [1.72, 1.51, 3.88, 0.31, 1.22, 17],
  suv: [1.92, 1.85, 4.56, 0.37, 1.44, 16],
  bus: [2.45, 3.24, 9.8, 0.49, 3.13, 14],
  tempo: [1.85, 2.37, 4.6, 0.34, 1.48, 13],
  tanker: [2.42, 3.17, 8.8, 0.49, 2.86, 14],
  auto: [1.35, 1.86, 2.72, 0.23, 0.88, 10],
  scooter: [0.72, 1.74, 1.9, 0.25, 0.62, 12],
  bike: [0.78, 1.7, 2.08, 0.32, 0.71, 15],
  cycle: [0.61, 1.75, 1.82, 0.34, 0.55, 6],
};
export type Kind = keyof typeof specs;

const paint = -1,
  rubber = 0x191c23,
  trim = 0x303943,
  rim = 0xb1bcc4,
  glass = 0x304859;
const ivory = 0xf5f2df,
  gold = 0xffae19,
  tail = 0xf02b22,
  lamp = 0xfff1ce,
  skin = 0xa96443;
type XYZ = [number, number, number];

class Model {
  pos: number[] = [];
  colors: number[] = [];
  parts: number[] = [];
  occupant = false;
  taxi = false;
  axle = 0;
  radius = 0;
  private color = new T.Color();

  // part.xy is wheel centre (radius, axle); z marks paint (-1), lamps (1/2), driver (3) or cab sign (4).
  triangle(c: number, a: XYZ, b: XYZ, d: XYZ) {
    this.color.setHex(c === paint ? 0xffffff : c);
    const feature = this.occupant ? 3 : this.taxi ? 4 : c === paint ? -1 : c === lamp ? 1 : c === tail ? 2 : 0;
    for (const v of [a, b, d]) {
      this.pos.push(...v);
      this.colors.push(this.color.r, this.color.g, this.color.b);
      this.parts.push(this.radius, this.axle, feature);
    }
  }
  quad(c: number, a: XYZ, b: XYZ, d: XYZ, e: XYZ) {
    this.triangle(c, a, b, d);
    this.triangle(c, a, d, e);
  }

  // Stacked chamfered sections [height, full width, back, front, bevel].
  shell(c: number, ...sections: [number, number, number, number, number][]) {
    let prev: XYZ[] | undefined;
    for (const [y, w, a, b, r] of sections) {
      const x = w / 2;
      const ring: XYZ[] = [
        [-x + r, y, a],
        [x - r, y, a],
        [x, y, a + r],
        [x, y, b - r],
        [x - r, y, b],
        [-x + r, y, b],
        [-x, y, b - r],
        [-x, y, a + r],
      ];
      if (prev) {
        for (let i = 0; i < 8; i++) {
          if (c === glass && i === 4) continue; // windscreen opening
          const j = (i + 1) % 8;
          this.quad(c, prev[i], ring[i], ring[j], prev[j]);
        }
      }
      prev = ring;
    }
    for (let i = 2; i < 8; i++) this.triangle(c, prev![0], prev![i], prev![i - 1]);
  }

  box(c: number, x: number, y: number, z: number, w: number, h: number, l: number) {
    const a = x - w / 2,
      b = x + w / 2,
      u = y - h / 2,
      v = y + h / 2,
      m = z - l / 2,
      n = z + l / 2;
    this.quad(c, [a, u, n], [b, u, n], [b, v, n], [a, v, n]);
    this.quad(c, [a, u, m], [a, v, m], [b, v, m], [b, u, m]);
    this.quad(c, [a, v, n], [b, v, n], [b, v, m], [a, v, m]);
    this.quad(c, [a, u, n], [a, u, m], [b, u, m], [b, u, n]);
    this.quad(c, [a, u, m], [a, u, n], [a, v, n], [a, v, m]);
    this.quad(c, [b, u, m], [b, v, m], [b, v, n], [b, u, n]);
  }

  rod(c: number, a: XYZ, b: XYZ, r: number, sides = 5, cap = false) {
    const start = new T.Vector3(...a),
      end = new T.Vector3(...b);
    const dir = end.clone().sub(start).normalize();
    const u = dir
      .clone()
      .cross(Math.abs(dir.y) < 0.9 ? new T.Vector3(0, 1, 0) : new T.Vector3(1, 0, 0))
      .normalize();
    const v = dir.clone().cross(u);
    const points: XYZ[] = [];
    for (let i = 0; i <= sides; i++) {
      const t = (i * Math.PI * 2) / sides;
      const p = u
        .clone()
        .multiplyScalar(r * Math.cos(t))
        .addScaledVector(v, r * Math.sin(t));
      points.push(p.clone().add(start).toArray(), p.add(end).toArray());
      if (i === 0) continue;
      const j = (i - 1) * 2;
      this.quad(c, points[j], points[j + 2], points[j + 3], points[j + 1]);
      if (cap) {
        this.triangle(c, a, points[j + 2], points[j]);
        this.triangle(c, b, points[j + 1], points[j + 3]);
      }
    }
  }

  wheel(x: number, z: number, r: number, width: number, cycle = false) {
    this.radius = r;
    this.axle = z;
    if (cycle) {
      const spoke = (i: number): XYZ => [x, r + (r - 0.019) * Math.cos((i * Math.PI) / 7), z + (r - 0.019) * Math.sin((i * Math.PI) / 7)];
      for (let i = 0; i < 14; i++) {
        this.rod(rubber, spoke(i), spoke(i + 1), 0.025, 4);
        if (!(i % 2)) this.rod(rim, [x, r, z], spoke(i), 0.007, 3);
      }
    } else {
      this.rod(rubber, [x - width / 2, r, z], [x + width / 2, r, z], r, 14, true);
      for (const s of [-1, 1]) {
        if (s * x < 0) continue;
        const a = x + (s * width) / 2,
          b = a + s * 0.016;
        this.rod(rim, [a, r, z], [b, r, z], r * 0.62, 10, true);
        this.box(trim, b, r, z, 0.012, r * 0.19, r * 0.96);
        this.box(trim, b, r, z, 0.012, r * 0.96, r * 0.19);
        this.box(rim, b, r, z, 0.023, r * 0.26, r * 0.26);
      }
    }
    this.radius = this.axle = 0;
  }

  head(x: number, y: number, z: number, helmet = false) {
    this.rod(skin, [x, y - 0.12, z], [x, y + 0.095, z], 0.118, 7, true);
    this.rod(helmet ? rubber : 0x281f20, [x, y + 0.035, z], [x, y + 0.15, z], helmet ? 0.154 : 0.128, 8, true);
    if (helmet) this.box(glass, x, y + 0.013, z + 0.111, 0.245, 0.105, 0.071);
  }
  driver(x: number, y: number, z: number) {
    this.occupant = true;
    this.box(0x779bb5, x, y - 0.24, z, 0.41, 0.38, 0.25);
    this.head(x, y, z);
    for (const s of [-1, 1]) this.rod(skin, [x + s * 0.19, y - 0.17, z], [x + s * 0.13, y - 0.29, z + 0.36], 0.054);
    this.occupant = false;
    this.rod(trim, [x, y - 0.26, z + 0.349], [x, y - 0.26, z + 0.386], 0.145, 9, true);
  }

  // The small destination boards are hand-set block type, no bitmap assets.
  sign(word: string, y: number, z: number, scale: number, c: number) {
    const letters: Record<string, string> = {
      K: '55655',
      A: '25755',
      D: '65556',
      M: '57755',
      B: '65656',
      V: '55552',
      S: '74717',
      C: '74447',
      O: '75557',
      T: '72222',
      X: '55255',
      I: '72227',
    };
    let x = (-(word.length * 4 - 1) * scale) / 2;
    for (const ch of word) {
      for (let row = 0; row < 5; row++)
        for (let col = 0; col < 3; col++) {
          if (!(Number(letters[ch][row]) & (4 >> col))) continue;
          const u = x + col * scale,
            v = y + (1.5 - row) * scale;
          this.quad(c, [u, v, z], [u + scale, v, z], [u + scale, v + scale, z], [u, v + scale, z]);
        }
      x += scale * 4;
    }
  }

  finish() {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(this.colors, 3));
    g.setAttribute('part', new T.Float32BufferAttribute(this.parts, 3));
    g.computeVertexNormals();
    return g;
  }
}

function car(m: Model, suv: boolean) {
  const [w, h, l] = specs[suv ? 'suv' : 'car'],
    f = l / 2,
    y = suv ? 1.07 : 0.88;
  m.shell(paint, [0.27, w - 0.12, -f + 0.07, f - 0.08, 0.15], [y - 0.22, w, -f, f, 0.16], [y, w - 0.05, -f + 0.04, f - 0.09, 0.19]);
  m.shell(glass, [y, w - 0.1, -f + 0.11, f - 0.69, 0.1], [h - 0.1, w - 0.37, -f + 0.41, f - 1.3, 0.1]);
  m.shell(paint, [h - 0.1, w - 0.32, -f + 0.32, f - 1.26, 0.12], [h, w - 0.44, -f + 0.39, f - 1.37, 0.15]);
  // Open front windscreen with a deep blue dashboard and inset driver.
  m.box(glass, 0, y + 0.21, -0.46, w - 0.34, h - y - 0.167, 0.054);
  m.driver(-0.375, h - 0.288, 0.194);
  if (!suv) {
    m.taxi = true;
    m.box(gold, 0, h + 0.087, -0.18, 0.478, 0.166, 0.212);
    m.sign('TAXI', h + 0.087, -0.069, 0.021, rubber);
    m.taxi = false;
  }
  m.box(trim, 0.372, y + 0.167, -0.167, 0.39, 0.39, 0.122);
  m.box(rubber, 0.372, h - 0.246, -0.167, 0.261, 0.184, 0.129);
  m.box(rubber, 0, y + 0.033, f - 0.705, w - 0.292, 0.042, 0.052);
  m.box(trim, -0.355, y + 0.083, f - 0.786, 0.293, 0.048, 0.055);
  m.box(trim, 0.355, y + 0.083, f - 0.786, 0.293, 0.048, 0.055);
  m.box(trim, 0, y + 0.018, f - 0.92, w - 0.37, 0.055, 0.44);
  for (const s of [-1, 1]) {
    m.rod(paint, [s * (w / 2 - 0.09), y, -f + 0.18], [s * (w / 2 - 0.23), h - 0.05, -f + 0.5], 0.105);
    m.rod(paint, [s * (w / 2 - 0.1), y, f - 0.74], [s * (w / 2 - 0.22), h - 0.06, f - 1.32], 0.052);
    m.rod(rubber, [s * (w / 2 - 0.046), y, -0.36], [s * (w / 2 - 0.172), h - 0.07, -0.36], 0.058);
    m.box(trim, s * w * 0.52, y + 0.04, f - 0.96, 0.22, 0.12, 0.17);
    m.box(trim, s * (w * 0.5 - 0.31), y - 0.185, f - 0.035, 0.404, 0.186, 0.125);
    m.box(lamp, s * (w * 0.5 - 0.31), y - 0.185, f + 0.029, 0.35, 0.126, 0.012);
    m.box(gold, s * (w * 0.5 - 0.164), y - 0.182, f + 0.038, 0.055, 0.106, 0.012);
    m.box(tail, s * (w * 0.5 - 0.245), y - 0.11, -f + 0.036, 0.21, 0.245, 0.127);
    m.box(trim, s * (w * 0.5 - 0.038), 0.356, 0, 0.06, 0.085, l * 0.49);
    for (const z of [-0.55, 0.48]) m.box(rim, s * (w * 0.5 - 0.021), y - 0.09, z, 0.029, 0.046, 0.2);
    if (suv) m.box(trim, s * 0.55, h + 0.045, -0.38, 0.074, 0.09, 2.27);
  }
  m.box(rubber, 0, y - 0.26, f - 0.009, w * 0.49, 0.23, 0.08);
  m.box(rim, 0, y - 0.184, f + 0.036, w * 0.45, 0.026, 0.014);
  m.box(trim, 0, 0.38, f - 0.05, w - 0.31, 0.12, 0.13);
  m.box(trim, 0, 0.375, -f + 0.043, w - 0.32, 0.1, 0.14);
  for (const s of [-1, 1]) {
    m.box(suv ? ivory : gold, 0, 0.52, s * (f + 0.037), 0.45, 0.118, 0.02);
    for (let i = 0; i < 8; i++) m.box(trim, -0.173 + 0.05 * i, 0.52, s * (f + 0.05), 0.025, 0.053, 0.009);
  }
}

function heavy(m: Model, kind: 'bus' | 'tempo' | 'tanker') {
  const [w, h, l, r] = specs[kind],
    f = l / 2,
    bus = kind === 'bus',
    tanker = kind === 'tanker';
  const y = bus ? 1.43 : tanker ? 1.67 : 1.23,
    rear = bus ? -f : f - (tanker ? 2.12 : 1.56);
  m.box(trim, 0, r + 0.11, 0, w - 0.39, 0.38, l - 0.31);
  m.shell(paint, [r * 0.85, w, -f, f, 0.12], [y, w, -f, f, 0.12]);
  m.shell(glass, [y, w - 0.03, rear, f - 0.035, 0.11], [h - 0.31, w - 0.13, rear + 0.05, f - 0.16, 0.12]);
  m.shell(
    ivory,
    [h - 0.32, w, rear, f - 0.09, 0.11],
    [h - 0.09, w - 0.04, rear, f - 0.12, 0.13],
    [h, w - 0.28, rear + 0.1, f - 0.23, 0.16],
  );
  m.box(glass, 0, (y + h - 0.3) / 2, f - 1.227, w - 0.16, h - y - 0.31, 0.056);
  for (const sign of [-1, 1]) m.box(glass, sign * (w / 2 - 0.127), (y + h - 0.3) / 2, f - 0.664, 0.048, h - y - 0.31, 1.069);
  m.driver(-w * 0.24, h - 0.64, f - 0.78);
  m.box(trim, 0, y + 0.062, f - 0.32, w - 0.38, 0.128, 0.43);
  m.box(trim, 0, y - 0.13, f, w - 0.59, 0.344, 0.06);
  for (let i = 0; i < 3; i++) m.box(rim, 0, y - 0.21 + 0.119 * i, f + 0.04, w - 0.78, 0.033, 0.02);
  m.box(rubber, 0, r, f, w - 0.08, 0.21, 0.15);
  m.box(gold, 0, r + 0.11, f + 0.085, 0.51, 0.15, 0.018);
  m.box(gold, 0, r + 0.29, -f - 0.012, 0.51, 0.15, 0.03);
  for (const s of [-1, 1]) {
    m.box(lamp, s * (w / 2 - 0.24), r + 0.285, f, 0.29, 0.17, 0.08);
    m.box(tail, s * (w / 2 - 0.24), r + 0.28, -f, 0.22, 0.18, 0.07);
    m.box(trim, s * (w / 2 + 0.057), y + 0.41, f - 0.29, 0.18, 0.33, 0.13);
    m.rod(ivory, [s * (w / 2 - 0.08), y, f - 0.08], [s * (w / 2 - 0.11), h - 0.26, f - 0.18], 0.074);
    m.box(gold, (s * w) / 2, y - 0.24, 0, 0.02, 0.063, l - 0.2);
  }
  if (bus) {
    const red = 0xd84526;
    for (const s of [-1, 1]) {
      m.box(ivory, (s * w) / 2, y + 0.145, 0, 0.03, 0.35, l - 0.24);
      m.box(red, (s * w) / 2, y - 0.12, 0, 0.03, 0.17, l - 0.24);
      for (let i = 0; i < 10; i++) m.box(ivory, s * (w / 2 - 0.026), 2.21, -4.62 + i * 1.018, 0.086, 1.37, 0.094);
      m.box(rim, s * (w / 2 - 0.004), 2.42, 0, 0.043, 0.033, l - 0.25);
      m.box(rim, s * (w / 2 - 0.004), 1.85, 0, 0.043, 0.033, l - 0.25);
    }
    for (const z of [4.08, -2.01]) {
      m.box(rubber, w / 2 + 0.026, 1.61, z, 0.05, 2.42, 0.89);
      for (const s of [-1, 1]) m.box(glass, w / 2 + 0.06, 1.96, z + s * 0.21, 0.03, 1.46, 0.34);
    }
    m.box(ivory, 0, 2.19, -f + 0.024, w - 0.24, 0.95, 0.04);
    m.box(glass, 0, 2.24, -f - 0.005, w - 0.48, 0.77, 0.04);
    m.box(rubber, 0, 2.95, f - 0.086, 1.46, 0.33, 0.08);
    m.sign('VASCO', 2.95, f - 0.038, 0.047, gold);
    m.box(ivory, 0, 1.55, f + 0.044, 1.53, 0.277, 0.04);
    m.sign('KADAMBA', 1.55, f + 0.071, 0.038, 0x183765);
    m.box(trim, 0, 2.25, f - 0.063, 0.05, 1.16, 0.085);
    m.box(trim, 0, 1.737, f - 0.075, w - 0.275, 0.094, 0.088);
    for (const s of [-1, 1]) {
      m.rod(rubber, [s * 0.96, 1.742, f - 0.037], [s * 0.35, 2.23, f - 0.098], 0.018);
      m.box(rubber, s * 0.53, 2.097, f - 0.077, 0.741, 0.032, 0.034);
      m.box(gold, s * 0.956, 2.972, f - 0.132, 0.145, 0.055, 0.074);
      m.box(ivory, s * (w / 2 - 0.112), 2.166, f - 0.116, 0.099, 1.32, 0.081);
    }
  } else if (tanker) {
    m.rod(ivory, [0, 2.05, -f], [0, 2.05, rear - 0.08], 1.075, 14, true);
    for (const z of [-3.84, -1.08, 1.65]) m.rod(0xd24b24, [0, 2.05, z], [0, 2.05, z + 0.16], 1.095, 14);
    m.box(trim, 0, 3.13, -0.4, 0.65, 0.095, 0.58);
    for (const x of [-0.26, 0.26]) m.box(trim, x, 1.93, -f - 0.07, 0.045, 2.42, 0.055);
    for (let i = 0; i < 7; i++) m.box(rim, 0, 0.98 + i * 0.31, -f - 0.083, 0.58, 0.039, 0.046);
  } else {
    m.box(0xd8c8aa, 0, 1.77, -0.815, w - 0.11, 1.17, 2.86);
    for (const s of [-1, 1]) for (let i = 0; i < 6; i++) m.box(0xae9774, s * (w / 2 - 0.046), 1.76, -2.16 + i * 0.51, 0.039, 1.19, 0.04);
    m.box(ivory, 0, 2.36, -0.815, w - 0.05, 0.07, 2.94);
  }
}

function auto(m: Model) {
  m.shell(paint, [0.28, 1.25, -1.34, 0.97, 0.23], [0.79, 1.35, -1.36, 1.19, 0.23]);
  m.box(rubber, 0, 0.94, -1.09, 1.31, 0.67, 0.45);
  m.box(0x674936, 0, 0.77, -0.74, 1.24, 0.23, 0.48);
  m.box(rubber, 0, 0.86, 0.16, 0.56, 0.22, 0.43);
  m.box(gold, 0, 1.29, -1.24, 1.29, 0.9, 0.18);
  m.box(glass, 0, 1.37, -1.338, 0.87, 0.39, 0.02);
  m.shell(gold, [1.62, 1.35, -1.34, 0.84, 0.13], [1.81, 1.26, -1.26, 0.79, 0.18], [1.86, 1.06, -1.18, 0.7, 0.19]);
  for (const s of [-1, 1]) {
    m.rod(gold, [s * 0.52, 0.73, 1.07], [s * 0.57, 1.7, 0.72], 0.056);
    m.rod(gold, [s * 0.63, 0.72, -0.45], [s * 0.63, 1.68, -0.45], 0.039);
    m.box(tail, s * 0.48, 0.615, -1.345, 0.125, 0.185, 0.058);
    m.box(gold, s * 0.665, 0.62, -0.21, 0.02, 0.06, 1.88);
    m.box(trim, s * 0.656, 1.29, 0.966, 0.138, 0.155, 0.076);
  }
  m.box(gold, 0, 0.858, 1.07, 1.09, 0.238, 0.13);
  m.box(gold, 0, 0.476, -1.365, 0.419, 0.132, 0.019);
  m.box(rubber, 0, 0.588, 1.188, 0.418, 0.31, 0.126);
  m.rod(lamp, [0, 0.603, 1.22], [0, 0.603, 1.28], 0.115, 10, true);
  m.driver(0, 1.393, 0.325);
}

function rider(m: Model, kind: 'scooter' | 'bike' | 'cycle') {
  const cycle = kind === 'cycle',
    bike = kind === 'bike',
    r = specs[kind][3],
    a = specs[kind][4];
  const seat = cycle ? 0.94 : 0.8,
    top = cycle ? 1.55 : 1.56,
    lean = cycle ? 0.26 : bike ? 0.205 : 0.084;
  const shirt = cycle ? 0x216999 : bike ? 0xc15e26 : 0x23877a;
  m.rod(paint, [0, r, -a], [0, 0.34, 0], 0.034);
  m.rod(paint, [0, 0.34, 0], [0, seat, -0.14], 0.035);
  m.rod(paint, [0, seat, -0.14], [0, r, -a], 0.031);
  m.rod(paint, [0, seat - 0.13, -0.14], [0, 0.89, 0.41], 0.038);
  m.rod(paint, [0, 0.34, 0], [0, 0.89, 0.41], 0.036);
  m.rod(rim, [0, r, a], [0, 1.07, 0.38], 0.042);
  m.rod(trim, [-0.31, 1.07, 0.38], [0.31, 1.07, 0.38], 0.028);
  if (!cycle) {
    m.box(paint, 0, 0.535, -0.335, 0.41, 0.33, 0.92);
    m.box(trim, 0, 0.345, -0.185, 0.376, 0.145, 0.75);
    if (bike) {
      m.box(paint, 0, 0.766, 0.224, 0.45, 0.25, 0.428);
      m.rod(rim, [-0.24, 0.301, -0.821], [-0.24, 0.264, 0.07], 0.074, 7, true);
    } else {
      m.rod(paint, [0, 0.354, 0.451], [0, 1.043, 0.402], 0.18, 7, true);
      m.box(0xce3923, 0, 1.002, -0.68, 0.55, 0.495, 0.44);
      m.box(ivory, 0, 1.043, -0.68, 0.56, 0.061, 0.451);
    }
    m.box(tail, 0, 0.617, -0.81, 0.215, 0.089, 0.06);
    m.box(ivory, 0, 0.48, -0.813, 0.23, 0.114, 0.031);
    m.rod(lamp, [0, 1.037, 0.485], [0, 1.037, 0.61], 0.101, 10, true);
  }
  m.box(rubber, 0, seat - 0.055, -0.185, cycle ? 0.19 : 0.395, 0.107, cycle ? 0.259 : 0.752);
  m.rod(shirt, [0, seat, -0.152], [0, top - 0.244, lean], 0.183, 7, true);
  m.head(0, top, lean + 0.056, !cycle);
  for (const s of [-1, 1]) {
    const knee: XYZ = [s * 0.205, seat - 0.16 + (cycle ? s * 0.117 : 0), 0.158];
    m.rod(0x283857, [s * 0.11, seat + 0.038, -0.137], knee, 0.087);
    m.rod(0x283857, knee, [s * 0.205, 0.377 + (cycle ? s * 0.117 : 0), 0.029], 0.071);
    m.box(rubber, s * 0.205, 0.35 + (cycle ? s * 0.117 : 0), 0.085, 0.142, 0.117, 0.246);
    m.rod(shirt, [s * 0.14, top - 0.231, lean], [s * 0.238, 1.123, 0.191], 0.07);
    m.rod(skin, [s * 0.238, 1.123, 0.191], [s * 0.26, 1.069, 0.389], 0.047);
  }
}

export function geometry(kind: Kind) {
  const m = new Model();
  const [w, , , r, a] = specs[kind];
  const narrow = w < 1;
  if (kind === 'auto') auto(m);
  else if (kind === 'car' || kind === 'suv') car(m, kind === 'suv');
  else if (kind === 'cycle' || kind === 'bike' || kind === 'scooter') rider(m, kind);
  else heavy(m, kind);
  for (const z of [-a, a]) {
    if (narrow || (kind === 'auto' && z > 0)) m.wheel(0, z, r, 0.134, kind === 'cycle');
    else for (const s of [-1, 1]) m.wheel(s * (w / 2 - 0.082), z, r, 0.231);
  }
  return m.finish();
}

export function distantGeometry() {
  const m = new Model();
  m.box(paint, 0, 0.36, 0, 1, 0.48, 1);
  m.box(glass, 0, 0.78, -0.08, 0.89, 0.36, 0.73);
  m.box(paint, 0, 0.96, -0.08, 0.93, 0.08, 0.77);
  for (const s of [-1, 1]) {
    m.box(rubber, 0, 0.14, s * 0.32, 1, 0.28, 0.16);
    m.box(lamp, s * 0.33, 0.4, 0.5, 0.18, 0.12, 0.025);
    m.box(tail, s * 0.33, 0.4, -0.5, 0.18, 0.12, 0.025);
  }
  return m.finish();
}
