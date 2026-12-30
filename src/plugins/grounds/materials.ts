// The few materials every ground shares. Colour comes from vertex colours, so one material serves
// blue courts, red earth, grey concrete and white lines alike.
import * as THREE from 'three';
import { detailTexture } from '../../world/detail';

export interface GroundMaterials {
  /** court and earth surfaces that stay dark at night */
  surface: THREE.MeshStandardMaterial;
  /** surfaces under floodlights: glow in their own colours at night */
  surfaceLit: THREE.MeshStandardMaterial;
  line: THREE.MeshStandardMaterial;
  lineLit: THREE.MeshStandardMaterial;
  /** painted metal, concrete furniture, plastic */
  metal: THREE.MeshStandardMaterial;
  /** the same under floodlights */
  metalLit: THREE.MeshStandardMaterial;
  /** chain link, goal nets, cricket netting (alpha) */
  net: THREE.MeshStandardMaterial;
  /** floodlight faces: night_ convention */
  lamp: THREE.MeshStandardMaterial;
  /** floodlit grass, drawn over the terrain at night */
  grassGlow: THREE.MeshBasicMaterial;
  /** mown stripes: a faint dark film over the grass */
  overlay: THREE.MeshBasicMaterial;
  /** glare around the lamps at night */
  halo: THREE.PointsMaterial;
  /** call every frame with the night factor 0..1 */
  setNight(k: number): void;
  dispose(): void;
}

/** Diamond or square lattice in the alpha channel, white everywhere in RGB so mip levels never darken. */
function latticeTexture(anisotropy: number): THREE.DataTexture {
  const S = 64;
  const data = new Uint8Array(S * S * 4);
  const wire = 0.085;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = (x + 0.5) / S;
      const v = (y + 0.5) / S;
      // two families of diagonals: distance to the nearest line of each
      const a = Math.abs(((u + v) % 1) - 0.5);
      const b = Math.abs(((u - v + 1) % 1) - 0.5);
      const d = Math.min(a, b);
      const alpha = THREE.MathUtils.clamp((wire - d) / 0.03 + 0.5, 0, 1);
      const i = (y * S + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 255;
      data[i + 3] = Math.round(alpha * 255);
    }
  }
  const t = new THREE.DataTexture(data, S, S, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = anisotropy;
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  t.name = 'grounds_lattice';
  return t;
}

function haloTexture(): THREE.CanvasTexture {
  const S = 64;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.12, 'rgba(255,255,255,0.85)');
  g.addColorStop(0.3, 'rgba(255,255,255,0.28)');
  g.addColorStop(0.6, 'rgba(255,255,255,0.07)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.name = 'grounds_halo';
  return t;
}

/** Makes a surface glow with its own albedo: emissive (white) x diffuse colour. */
function selfLit(m: THREE.MeshStandardMaterial): void {
  m.emissive.set(0xffffff);
  m.emissiveIntensity = 0;
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= diffuseColor.rgb;');
  };
  m.customProgramCacheKey = () => 'grounds_selflit';
}

export function makeGroundMaterials(anisotropy: number): GroundMaterials {
  const concrete = detailTexture('concrete');
  const surface = new THREE.MeshStandardMaterial({ name: 'grounds_surface', vertexColors: true, map: concrete, roughness: 0.9, metalness: 0 });
  const surfaceLit = surface.clone();
  surfaceLit.name = 'grounds_surface_lit';
  selfLit(surfaceLit);
  for (const m of [surface, surfaceLit]) {
    m.polygonOffset = true;
    m.polygonOffsetFactor = -1;
    m.polygonOffsetUnits = -2;
  }
  const line = new THREE.MeshStandardMaterial({ name: 'grounds_line', vertexColors: true, roughness: 0.82, metalness: 0 });
  const lineLit = line.clone();
  lineLit.name = 'grounds_line_lit';
  selfLit(lineLit);
  for (const m of [line, lineLit]) {
    m.polygonOffset = true;
    m.polygonOffsetFactor = -3;
    m.polygonOffsetUnits = -8;
  }
  const metal = new THREE.MeshStandardMaterial({ name: 'grounds_metal', vertexColors: true, roughness: 0.62, metalness: 0.12 });
  const metalLit = metal.clone();
  metalLit.name = 'grounds_metal_lit';
  selfLit(metalLit);
  const lattice = latticeTexture(anisotropy);
  const net = new THREE.MeshStandardMaterial({
    name: 'grounds_net',
    vertexColors: true,
    map: lattice,
    transparent: true,
    alphaTest: 0.04,
    depthWrite: false,
    side: THREE.DoubleSide,
    roughness: 0.8,
    metalness: 0,
  });
  const lamp = new THREE.MeshStandardMaterial({ name: 'night_grounds_lamp', color: 0xf4f7ff, roughness: 0.4, metalness: 0 });
  lamp.emissive.set(0xf2f6ff);
  lamp.emissiveIntensity = 0;
  const grassGlow = new THREE.MeshBasicMaterial({
    name: 'grounds_grass_glow',
    vertexColors: true,
    map: detailTexture('grass'),
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  grassGlow.polygonOffset = true;
  grassGlow.polygonOffsetFactor = -1;
  grassGlow.polygonOffsetUnits = -1;
  const overlay = new THREE.MeshBasicMaterial({ name: 'grounds_overlay', vertexColors: true, transparent: true, depthWrite: false });
  overlay.polygonOffset = true;
  overlay.polygonOffsetFactor = -1;
  overlay.polygonOffsetUnits = -1;
  const haloMap = haloTexture();
  const halo = new THREE.PointsMaterial({
    name: 'grounds_halo',
    map: haloMap,
    size: 9,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    color: 0xeaf1ff,
    fog: false,
  });
  return {
    surface,
    surfaceLit,
    line,
    lineLit,
    metal,
    metalLit,
    net,
    lamp,
    grassGlow,
    overlay,
    halo,
    setNight(k: number): void {
      surfaceLit.emissiveIntensity = 0.5 * k;
      lineLit.emissiveIntensity = 0.62 * k;
      metalLit.emissiveIntensity = 0.3 * k;
      lamp.emissiveIntensity = 5 * k;
      grassGlow.opacity = 0.86 * k;
      halo.opacity = 0.9 * k;
    },
    dispose(): void {
      for (const m of [surface, surfaceLit, line, lineLit, metal, metalLit, net, lamp, grassGlow, overlay, halo]) m.dispose();
      lattice.dispose();
      haloMap.dispose();
    },
  };
}
