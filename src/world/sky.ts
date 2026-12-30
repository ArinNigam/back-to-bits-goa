// Sky dome, sun and moon, ambient light, fog, the day/night clock and the weather state.
// Other systems read `env.hours`, `env.night`, `env.wetness`, `env.rain`, `env.sunDir`, `env.wind`.
import * as THREE from 'three';
import type { Game, System } from '../core/game';

export type WeatherKind = 'clear' | 'cloudy' | 'overcast' | 'rain' | 'storm' | 'fog';

interface Key {
  h: number;
  zenith: string;
  horizon: string;
  sun: string;
  sunI: number;
  hemiSky: string;
  hemiGround: string;
  hemiI: number;
  fog: string;
  stars: number;
}

// Hand-tuned for a warm coastal look. Hours are local solar-ish time.
const KEYS: Key[] = [
  { h: 0, zenith: '#060a1c', horizon: '#141d3a', sun: '#a9bdf2', sunI: 0.62, hemiSky: '#5a70b2', hemiGround: '#1d1e2e', hemiI: 0.9, fog: '#0f172b', stars: 1 },
  { h: 5.2, zenith: '#080d22', horizon: '#18213f', sun: '#a9bdf2', sunI: 0.58, hemiSky: '#5c72b4', hemiGround: '#1e1f30', hemiI: 0.9, fog: '#111a30', stars: 1 },
  { h: 6.1, zenith: '#27365f', horizon: '#d98a6a', sun: '#ff9a6a', sunI: 0.6, hemiSky: '#7682ac', hemiGround: '#3a2c2a', hemiI: 0.92, fog: '#b98a80', stars: 0.15 },
  { h: 6.9, zenith: '#3d6fb5', horizon: '#f3c08f', sun: '#ffc08a', sunI: 2.6, hemiSky: '#9bb7dd', hemiGround: '#6b5040', hemiI: 1.0, fog: '#e8c7a6', stars: 0 },
  { h: 8.5, zenith: '#2f79d1', horizon: '#bcdcf2', sun: '#fff0d8', sunI: 3.0, hemiSky: '#b8d6f5', hemiGround: '#8a6a50', hemiI: 1.05, fog: '#c9def0', stars: 0 },
  { h: 12.5, zenith: '#2470d4', horizon: '#c3e0f5', sun: '#fff8ec', sunI: 3.5, hemiSky: '#c3defa', hemiGround: '#94745a', hemiI: 1.15, fog: '#cfe3f3', stars: 0 },
  { h: 16.2, zenith: '#2f74cc', horizon: '#cfe0ea', sun: '#ffeccd', sunI: 3.1, hemiSky: '#bdd6f0', hemiGround: '#90705a', hemiI: 1.05, fog: '#d3dfe8', stars: 0 },
  { h: 17.6, zenith: '#3f6cb0', horizon: '#f6c98e', sun: '#ffc27a', sunI: 3.3, hemiSky: '#b4bfd8', hemiGround: '#8a6650', hemiI: 1.1, fog: '#ecc79c', stars: 0 },
  { h: 18.4, zenith: '#3c4f8f', horizon: '#f58a52', sun: '#ff8a4a', sunI: 2.6, hemiSky: '#a394b6', hemiGround: '#6a4a40', hemiI: 1.05, fog: '#e39a70', stars: 0.05 },
  { h: 19.0, zenith: '#1c2752', horizon: '#a2536a', sun: '#c9a4d2', sunI: 0.5, hemiSky: '#716aa6', hemiGround: '#2e2430', hemiI: 0.92, fog: '#6f4860', stars: 0.4 },
  { h: 19.8, zenith: '#0a1026', horizon: '#232848', sun: '#a9bdf2', sunI: 0.55, hemiSky: '#5f70b0', hemiGround: '#201e2e', hemiI: 0.92, fog: '#171e36', stars: 0.9 },
  { h: 24, zenith: '#060a1c', horizon: '#141d3a', sun: '#a9bdf2', sunI: 0.62, hemiSky: '#5a70b2', hemiGround: '#1d1e2e', hemiI: 0.9, fog: '#0f172b', stars: 1 },
];

interface WeatherParams {
  cloud: number; // 0..1 sky coverage
  dark: number; // how much the clouds darken the light
  fog: number; // fog density multiplier
  rain: number; // 0..1
  wind: number; // 0..1
  sunMul: number;
}

const WEATHER: Record<WeatherKind, WeatherParams> = {
  clear: { cloud: 0.18, dark: 0, fog: 1, rain: 0, wind: 0.25, sunMul: 1 },
  cloudy: { cloud: 0.5, dark: 0.12, fog: 1.2, rain: 0, wind: 0.4, sunMul: 0.85 },
  overcast: { cloud: 0.92, dark: 0.45, fog: 1.8, rain: 0, wind: 0.5, sunMul: 0.32 },
  rain: { cloud: 1, dark: 0.6, fog: 3.2, rain: 0.75, wind: 0.7, sunMul: 0.2 },
  storm: { cloud: 1, dark: 0.75, fog: 4.2, rain: 1, wind: 1, sunMul: 0.12 },
  fog: { cloud: 0.6, dark: 0.25, fog: 9, rain: 0, wind: 0.1, sunMul: 0.45 },
};

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_Position.z = gl_Position.w; // always at the far plane
}`;

const SKY_FRAG = /* glsl */ `
precision highp float;
varying vec3 vDir;
uniform vec3 uZenith, uHorizon, uSunDir, uSunColor, uMoonDir, uCloudLit, uCloudDark, uFogColor;
uniform float uTime, uCloud, uStars, uSunVis, uFlash, uHaze;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + vec2(17.0, 9.0); a *= 0.5; }
  return v;
}
void main() {
  vec3 d = normalize(vDir);
  float up = max(d.y, 0.0);
  vec3 col = mix(uHorizon, uZenith, pow(up, 0.42));
  // sun: disc, tight glow, wide warm scatter near the horizon
  float sd = max(dot(d, uSunDir), 0.0);
  float disc = smoothstep(0.99955, 0.99985, sd);
  float glow = pow(sd, 220.0) * 0.9 + pow(sd, 14.0) * 0.28;
  float lowSun = 1.0 - smoothstep(0.0, 0.45, uSunDir.y);
  col += uSunColor * (glow + pow(sd, 3.0) * 0.22 * lowSun) * uSunVis;
  // stars
  if (uStars > 0.01 && d.y > 0.0) {
    vec2 sp = d.xz / (d.y + 0.35) * 190.0;
    vec2 cell = floor(sp);
    float r = hash(cell);
    vec2 off = vec2(hash(cell + 3.1), hash(cell + 7.7)) - 0.5;
    float star = smoothstep(0.09, 0.0, length(fract(sp) - 0.5 - off * 0.7)) * step(0.955, r);
    float tw = 0.75 + 0.25 * sin(uTime * 3.0 + r * 60.0);
    col += vec3(0.9, 0.95, 1.0) * star * tw * uStars * smoothstep(0.0, 0.25, d.y);
  }
  // moon
  float md = max(dot(d, uMoonDir), 0.0);
  col += vec3(0.85, 0.9, 1.0) * (smoothstep(0.9996, 0.99975, md) * 0.9 + pow(md, 300.0) * 0.12) * uStars;
  // clouds on a virtual plane overhead
  if (d.y > -0.02) {
    vec2 cp = d.xz / (d.y + 0.16);
    vec2 q = cp * 1.35 + vec2(uTime * 0.006, uTime * 0.0035);
    float n = fbm(q) * 0.62 + fbm(q * 2.7 + 11.0) * 0.38;
    float cover = smoothstep(1.02 - uCloud * 1.12, 1.26 - uCloud * 0.98, n + 0.32);
    float thick = smoothstep(0.35, 0.95, n);
    vec3 lit = uCloudLit + uSunColor * pow(sd, 6.0) * 0.35 * uSunVis;
    vec3 cc = mix(lit, uCloudDark, thick * (0.45 + 0.5 * uCloud));
    float fade = smoothstep(-0.02, 0.2, d.y);
    col = mix(col, cc, cover * fade);
  }
  col += uSunColor * disc * 6.0 * uSunVis * (1.0 - uCloud * 0.85);
  // haze band and ground side
  float hz = 1.0 - smoothstep(0.0, 0.16 + uHaze * 0.3, d.y);
  col = mix(col, uFogColor, hz * (0.55 + 0.45 * uHaze));
  if (d.y < 0.0) col = mix(uFogColor, uFogColor * 0.72, smoothstep(0.0, -0.5, d.y));
  col += vec3(0.75, 0.8, 1.0) * uFlash;
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Environment implements System {
  /** local time of day, 0..24 */
  hours = 8.2;
  /** game hours that pass per real second by day (0 freezes the clock); the night runs `nightRush` times as fast */
  timeScale = 1 / 110; // one game hour in a little under two minutes: a day of 25 minutes
  /** how much faster the clock runs in the dark, so a visit is mostly daylight (the whole night takes about six minutes) */
  nightRush = 3.2;
  weather: WeatherKind = 'clear';
  /** current blended weather values */
  cloud = 0.18;
  rain = 0;
  wind = 0.25;
  /** 0 dry .. 1 soaked; rises in rain and dries slowly */
  wetness = 0;
  /** 0 day .. 1 night */
  night = 0;
  /** short lightning flash, 0..1 */
  flash = 0;
  /** unit vector from the ground towards the sun (or the moon at night) */
  readonly sunDir = new THREE.Vector3(0.4, 0.8, 0.3);
  /** unit vector towards whichever body is lighting the scene */
  readonly lightDir = new THREE.Vector3(0.4, 0.8, 0.3);
  readonly sun: THREE.DirectionalLight;
  readonly hemi: THREE.HemisphereLight;
  readonly fog: THREE.FogExp2;
  readonly skyMesh: THREE.Mesh;
  readonly fogColor = new THREE.Color();
  readonly sunColor = new THREE.Color();
  /** multiplies fog density (interiors turn it down) */
  fogScale = 1;
  /** multiplies sky light (interiors turn it down) */
  indoor = 0;

  private w: WeatherParams = { ...WEATHER.clear };
  private target: WeatherParams = { ...WEATHER.clear };
  private uniforms: Record<string, THREE.IUniform>;
  private moonDir = new THREE.Vector3();
  private a = new THREE.Color();
  private b = new THREE.Color();
  private zen = new THREE.Color();
  private hor = new THREE.Color();
  private hemiSky = new THREE.Color();
  private hemiGround = new THREE.Color();
  private pmrem: THREE.PMREMGenerator | null = null;
  private envScene: THREE.Scene | null = null;
  private envRT: THREE.WebGLRenderTarget | null = null;
  private envStamp = -99;
  private flashTimer = 6;
  private autoWeather = true;
  private weatherTimer = 240;
  private lastEmitHour = -1;

  constructor(private game: Game) {
    const scene = game.scene;
    this.uniforms = {
      uZenith: { value: new THREE.Color() },
      uHorizon: { value: new THREE.Color() },
      uSunDir: { value: new THREE.Vector3() },
      uMoonDir: { value: new THREE.Vector3() },
      uSunColor: { value: new THREE.Color() },
      uCloudLit: { value: new THREE.Color() },
      uCloudDark: { value: new THREE.Color() },
      uFogColor: { value: new THREE.Color() },
      uTime: { value: 0 },
      uCloud: { value: 0.2 },
      uStars: { value: 0 },
      uSunVis: { value: 1 },
      uFlash: { value: 0 },
      uHaze: { value: 0 },
    };
    const skyMat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: true,
      fog: false,
    });
    this.skyMesh = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), skyMat);
    this.skyMesh.scale.setScalar(9000);
    this.skyMesh.frustumCulled = false;
    this.skyMesh.renderOrder = -1000;
    this.skyMesh.name = 'sky';
    scene.add(this.skyMesh);

    this.hemi = new THREE.HemisphereLight(0xbfd9ff, 0x8a6a50, 1);
    scene.add(this.hemi);

    this.sun = new THREE.DirectionalLight(0xffffff, 3);
    const q = game.quality;
    this.sun.castShadow = q.shadows;
    if (q.shadows) {
      const s = this.sun.shadow;
      s.mapSize.set(q.shadowMapSize, q.shadowMapSize);
      const r = q.shadowRange;
      s.camera.left = -r;
      s.camera.right = r;
      s.camera.top = r;
      s.camera.bottom = -r;
      s.camera.near = 1;
      s.camera.far = 600;
      s.bias = -0.00035;
      s.normalBias = 0.06;
      s.camera.updateProjectionMatrix();
    }
    scene.add(this.sun);
    scene.add(this.sun.target);

    this.fog = new THREE.FogExp2(0xcfe3f3, 0.00035);
    scene.fog = this.fog;

    const url = new URLSearchParams(location.search);
    if (url.has('t')) this.hours = parseFloat(url.get('t')!) || this.hours;
    if (url.has('w')) this.setWeather(url.get('w') as WeatherKind, true);
    if (url.has('freeze')) this.timeScale = 0;
    this.apply(0);
  }

  setTime(h: number): void {
    this.hours = ((h % 24) + 24) % 24;
    this.envStamp = -99;
  }

  setWeather(kind: WeatherKind, immediate = false): void {
    if (!(kind in WEATHER)) return;
    this.weather = kind;
    this.target = { ...WEATHER[kind] };
    this.autoWeather = false;
    if (immediate) {
      this.w = { ...this.target };
      if (kind === 'rain' || kind === 'storm') this.wetness = 1;
    }
    this.game.events.emit('weather', { kind });
  }

  /** Let the weather drift on its own again. */
  setAutoWeather(on: boolean): void {
    this.autoWeather = on;
  }

  update(dt: number): void {
    this.hours = (this.hours + dt * this.timeScale * (1 + (this.nightRush - 1) * THREE.MathUtils.smoothstep(this.night, 0.7, 1))) % 24;
    // weather blends over ~20 s so a shower rolls in instead of snapping
    const k = 1 - Math.exp(-dt / 7);
    for (const key of Object.keys(this.w) as (keyof WeatherParams)[]) this.w[key] += (this.target[key] - this.w[key]) * k;
    this.cloud = this.w.cloud;
    this.rain = this.w.rain;
    this.wind = this.w.wind;
    if (this.rain > 0.05) this.wetness = Math.min(1, this.wetness + dt * 0.06 * this.rain);
    else this.wetness = Math.max(0, this.wetness - dt * 0.006);

    // lightning in storms
    if (this.weather === 'storm') {
      this.flashTimer -= dt;
      if (this.flashTimer <= 0) {
        this.flash = 1;
        this.flashTimer = 5 + Math.random() * 14;
      }
    }
    this.flash = Math.max(0, this.flash - dt * 4.5);

    if (this.autoWeather) {
      this.weatherTimer -= dt;
      if (this.weatherTimer <= 0) {
        const roll = Math.random();
        const next: WeatherKind = roll < 0.5 ? 'clear' : roll < 0.72 ? 'cloudy' : roll < 0.84 ? 'overcast' : roll < 0.97 ? 'rain' : 'storm';
        this.weather = next;
        this.target = { ...WEATHER[next] };
        this.weatherTimer = 150 + Math.random() * 240;
        this.game.events.emit('weather', { kind: next });
      }
    }
    const hr = Math.floor(this.hours);
    if (hr !== this.lastEmitHour) {
      this.lastEmitHour = hr;
      this.game.events.emit('timeOfDay', { hours: this.hours });
    }
    this.apply(dt);
  }

  pausedUpdate(): void {
    this.apply(0);
  }

  private apply(_dt: number): void {
    const h = this.hours;
    let i = 0;
    while (i < KEYS.length - 2 && KEYS[i + 1].h <= h) i++;
    const k0 = KEYS[i];
    const k1 = KEYS[i + 1];
    const t = THREE.MathUtils.clamp((h - k0.h) / (k1.h - k0.h), 0, 1);
    const mix = (c0: string, c1: string, out: THREE.Color) => out.set(c0).lerp(this.b.set(c1), t);
    mix(k0.zenith, k1.zenith, this.zen);
    mix(k0.horizon, k1.horizon, this.hor);
    mix(k0.sun, k1.sun, this.sunColor);
    mix(k0.hemiSky, k1.hemiSky, this.hemiSky);
    mix(k0.hemiGround, k1.hemiGround, this.hemiGround);
    mix(k0.fog, k1.fog, this.fogColor);
    let sunI = k0.sunI + (k1.sunI - k0.sunI) * t;
    let hemiI = k0.hemiI + (k1.hemiI - k0.hemiI) * t;
    const stars = k0.stars + (k1.stars - k0.stars) * t;

    // sun path: rises in the east (+x), climbs towards the south (+z), sets in the west (-x)
    const dayT = (h - 6.2) / 12.6; // 0 at sunrise, 1 at sunset
    const ang = dayT * Math.PI;
    this.sunDir.set(Math.cos(ang), Math.sin(ang) * 0.95, 0.3 + 0.12 * Math.sin(ang)).normalize();
    const nightT = ((h + 24 - 18.8) % 24) / 11.4;
    const mang = nightT * Math.PI;
    this.moonDir.set(Math.cos(mang) * 0.8, Math.max(0.25, Math.sin(mang) * 0.85), -0.45).normalize();
    const sunUp = this.sunDir.y > -0.03;
    this.night = THREE.MathUtils.clamp(stars, 0, 1);
    this.lightDir.copy(sunUp ? this.sunDir : this.moonDir);
    // the light never comes in flatter than about 13 degrees: a real sunset leaves the ground nearly unlit
    if (this.lightDir.y < 0.23) {
      this.lightDir.y = 0.23;
      this.lightDir.normalize();
    }

    // weather grades the palette
    const w = this.w;
    const grey = this.a.setRGB(0.62, 0.65, 0.69).multiplyScalar(0.35 + 0.65 * (1 - this.night));
    const greyDark = this.b.setRGB(0.36, 0.39, 0.44).multiplyScalar(0.3 + 0.7 * (1 - this.night));
    this.zen.lerp(greyDark, w.cloud * w.cloud * 0.85);
    this.hor.lerp(grey, w.cloud * 0.8);
    this.fogColor.lerp(grey, Math.min(1, w.cloud * 0.75 + (w.fog - 1) * 0.08));
    this.hemiSky.lerp(grey, w.cloud * 0.7);
    sunI *= w.sunMul;
    hemiI *= 1 - w.dark * 0.35;
    this.sunColor.lerp(grey, w.cloud * 0.5);

    const indoorK = 1 - this.indoor * 0.55;
    this.sun.color.copy(this.sunColor);
    this.sun.intensity = sunI * (1 + this.flash * 2);
    this.hemi.color.copy(this.hemiSky);
    this.hemi.groundColor.copy(this.hemiGround);
    this.hemi.intensity = hemiI * indoorK * (1 + this.flash * 1.5);

    const u = this.uniforms;
    (u.uZenith.value as THREE.Color).copy(this.zen);
    (u.uHorizon.value as THREE.Color).copy(this.hor);
    (u.uSunDir.value as THREE.Vector3).copy(this.sunDir);
    (u.uMoonDir.value as THREE.Vector3).copy(this.moonDir);
    (u.uSunColor.value as THREE.Color).copy(this.sunColor);
    (u.uFogColor.value as THREE.Color).copy(this.fogColor);
    const dayLight = 0.2 + 0.8 * (1 - this.night);
    (u.uCloudLit.value as THREE.Color).copy(this.hor).lerp(this.a.setRGB(1, 1, 1), 0.55 * (1 - w.dark)).multiplyScalar(0.55 + 0.45 * dayLight);
    (u.uCloudDark.value as THREE.Color).copy(this.zen).lerp(this.a.setRGB(0.42, 0.45, 0.5), 0.6).multiplyScalar((0.4 + 0.6 * dayLight) * (1 - w.dark * 0.45));
    u.uTime.value = this.game.elapsed * (1 + w.wind * 4);
    u.uCloud.value = w.cloud;
    u.uStars.value = stars * (1 - w.cloud * 0.9);
    u.uSunVis.value = sunUp ? 1 : 0;
    u.uFlash.value = this.flash * 0.5;
    u.uHaze.value = Math.min(1, (w.fog - 1) / 6);

    this.fog.color.copy(this.fogColor);
    this.fog.density = 0.00028 * w.fog * this.fogScale;
    this.game.scene.background = null;

    // light follows the camera target so the shadow map stays over the player
    const tgt = this.game.follow ? this.game.follow.target : this.game.camera.position;
    const q = this.game.quality;
    if (q.shadows) {
      // snap to shadow texels to stop the shadows crawling as the player moves
      const texel = (q.shadowRange * 2) / q.shadowMapSize;
      const sx = Math.round(tgt.x / texel) * texel;
      const sy = Math.round(tgt.y / texel) * texel;
      const sz = Math.round(tgt.z / texel) * texel;
      this.sun.target.position.set(sx, sy, sz);
      this.sun.position.set(sx, sy, sz).addScaledVector(this.lightDir, 260);
    } else {
      this.sun.target.position.copy(tgt);
      this.sun.position.copy(tgt).addScaledVector(this.lightDir, 260);
    }
    this.sun.target.updateMatrixWorld();
    this.skyMesh.position.copy(this.game.camera.position);

    this.refreshEnvMap();
  }

  /** A small reflection map rendered from the sky, refreshed when the light has changed enough. */
  private refreshEnvMap(): void {
    const stamp = Math.round(this.hours * 4) + Math.round(this.cloud * 6) * 100;
    if (stamp === this.envStamp) return;
    this.envStamp = stamp;
    const renderer = this.game.renderer;
    if (!this.pmrem) {
      this.pmrem = new THREE.PMREMGenerator(renderer);
      this.envScene = new THREE.Scene();
      const m = new THREE.Mesh(this.skyMesh.geometry, this.skyMesh.material);
      m.scale.setScalar(100);
      this.envScene.add(m);
    }
    const old = this.envRT;
    this.envRT = this.pmrem.fromScene(this.envScene!, 0, 0.1, 1000);
    this.game.scene.environment = this.envRT.texture;
    this.game.scene.environmentIntensity = 0.55;
    old?.dispose();
  }
}
