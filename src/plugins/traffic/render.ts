import * as T from 'three';
import type { Game } from '../../core/game';
import type { Flow, Vehicle } from './flow';
import { geometry, distantGeometry, specs, type Kind } from './models';

const capacity = 48;
const matrix = new T.Matrix4(),
  transform = new T.Object3D();
const axis = new T.Vector3(0, 1, 0);
const scale = new T.Vector3();
const view = new T.Frustum(),
  ball = new T.Sphere();

// One shared shading program, including spinning wheels. This keeps tyres,
// inserts and spokes in the same draw as the rest of their vehicle.
function finish() {
  const material = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.63, metalness: 0.09 });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      `
      attribute vec3 part;
      attribute vec4 motion;
      varying vec3 glow;
    ` +
      shader.vertexShader
        .replace(
          '#include <color_vertex>',
          `
      vColor = vec4(part.z < -0.5 ? instanceColor : color, 1.);
      glow = vec3(0.);
      if (part.z > 2.5) glow = vec3(0.);
      else if (part.z > 1.5) glow = vec3(1., .014, .003) * (motion.y * 1.3 + motion.z * 2.4);
      else if (part.z > .5) glow = vec3(1., .82, .54) * motion.y * 5.;
    `,
        )
        .replace(
          '#include <beginnormal_vertex>',
          `
      #include <beginnormal_vertex>
      float angle = motion.x / max(.01,part.x);
      mat2 roll = mat2(cos(angle),sin(angle),-sin(angle),cos(angle));
      if (part.x > 0.) objectNormal.yz = roll * objectNormal.yz;
    `,
        )
        .replace(
          '#include <begin_vertex>',
          `
      #include <begin_vertex>
      if ((part.z == 3. && motion.w < 0.) || (part.z == 4. && motion.w == 0.)) transformed = vec3(0.);
      if (part.x > 0.) transformed.yz = part.xy + roll * (position.yz - part.xy);
    `,
        );
    shader.fragmentShader =
      'varying vec3 glow;\n' +
      shader.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += glow;');
  };
  return material;
}

class Batch {
  readonly mesh: T.InstancedMesh;
  readonly motion = new T.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
  readonly cost: number;
  constructor(g: Game, name: string, geo: T.BufferGeometry, material: T.Material) {
    this.cost = geo.attributes.position.count / 3;
    geo.setAttribute('motion', this.motion);
    this.mesh = new T.InstancedMesh(geo, material, capacity);
    this.mesh.name = 'traffic:' + name;
    this.mesh.count = 0;
    this.mesh.setColorAt(0, new T.Color());
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.matrixAutoUpdate = false;
    g.scene.add(this.mesh);
  }

  draw(v: Vehicle, m: T.Matrix4, travel: number, night: number) {
    const i = this.mesh.count++;
    this.mesh.setMatrixAt(i, m);
    this.mesh.setColorAt(i, v.paint);
    this.motion.setXYZW(i, travel, v.parked ? 0 : night, v.brake ? 1 : 0, v.parked ? -1 : v.main ? 0 : 1);
  }
  upload() {
    const mesh = this.mesh;
    mesh.visible = mesh.count > 0;
    if (!mesh.visible) return;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor!.needsUpdate = true;
    this.motion.needsUpdate = true;
  }
}

// Soft tyre shadows, low beams and highway paint share one instanced quad.
// Project each patch using the local crossfall, including on the curved ramps.
class RoadSurface {
  readonly mesh: T.InstancedMesh;
  private readonly style = new T.InstancedBufferAttribute(new Float32Array(1400 * 2), 2);
  private readonly lines: number;
  constructor(private g: Game) {
    const geo = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    geo.setAttribute('style', this.style);
    const mat = new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      vertexShader: `
        attribute vec2 style;
        varying vec2 point;
        varying vec2 ink;
        void main() {
          point = uv * 2. - 1.;
          ink = style;
          gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position,1.);
        }`,
      fragmentShader: `
        varying vec2 point;
        varying vec2 ink;
        void main() {
          float a = abs(point.x);
          float b = abs(point.y);
          if (ink.x < .5) gl_FragColor = vec4(.96,.93,.82,ink.y);
          else if (ink.x < 1.5) {
            float fade = 1. - smoothstep(.53,1.,length(vec2(a,b)*.85));
            gl_FragColor = vec4(.009,.008,.012,ink.y*fade);
          } else {
            float along = .5-.5*point.y;
            float cone = 1.-smoothstep(.15,1.,abs(a-.25)/(.29 + .59*along));
            gl_FragColor = vec4(1.,.79,.49,ink.y*cone*(1.-along)*smoothstep(0.,.13,along));
          }
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new T.InstancedMesh(geo, mat, this.style.count);
    this.mesh.name = 'traffic:road';
    this.mesh.matrixAutoUpdate = false;
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    for (const r of g.campus.json.roads) {
      if (!['w178427522', 'w308000512', 'w308000506'].includes(r.id)) continue;
      for (let i = 1; i < r.pts.length; i++) {
        const a = r.pts[i - 1],
          b = r.pts[i],
          dx = b[0] - a[0],
          dz = b[1] - a[1];
        const len = Math.hypot(dx, dz),
          n = Math.ceil(len / 3),
          yaw = Math.atan2(dx, dz);
        for (let j = 0; j < n; j++) {
          const x = a[0] + (dx * (j + 0.5)) / n,
            z = a[1] + (dz * (j + 0.5)) / n;
          if (Math.abs(x + 240) > 260 || z > 555) continue;
          for (const s of [-1, 1]) {
            if (s === 1 && ((x > -355 && x < -308) || (x > -147 && x < -88))) continue;
            const off = s * (r.width / 2 - 0.53);
            this.patch(x + (off * dz) / len, z - (off * dx) / len, yaw, 0.13, len / n + 0.02, 0, 0.65);
          }
          if (j % 3 === 0) this.patch(x, z, yaw, 0.14, len / n, 0, 0.6);
        }
      }
    }
    this.lines = this.mesh.count;
    g.scene.add(this.mesh);
  }
  begin() {
    this.mesh.count = this.lines;
  }
  patch(x: number, z: number, yaw: number, w: number, l: number, kind: number, alpha: number, lift = 0.03) {
    const c = this.g.campus,
      dx = Math.sin(yaw),
      dz = Math.cos(yaw);
    const slope = (c.heightAt(x + (dx * l) / 2, z + (dz * l) / 2) - c.heightAt(x - (dx * l) / 2, z - (dz * l) / 2)) / l;
    const bank = (c.heightAt(x + (dz * w) / 2, z - (dx * w) / 2) - c.heightAt(x - (dz * w) / 2, z + (dx * w) / 2)) / w;
    transform.position.set(x, c.heightAt(x, z) + lift, z);
    transform.rotation.set(-Math.atan(slope), yaw, Math.atan(bank), 'YXZ');
    transform.scale.set(w, 1, l);
    transform.updateMatrix();
    const i = this.mesh.count++;
    this.mesh.setMatrixAt(i, transform.matrix);
    this.style.setXY(i, kind, alpha);
  }
  upload() {
    this.mesh.instanceMatrix.needsUpdate = true;
    this.style.needsUpdate = true;
  }
}

export class Fleet {
  private readonly batches = {} as Record<Kind | 'far', Batch>;
  private readonly all: Batch[] = [];
  private readonly road: RoadSurface;
  calls = 0;
  triangles = 0;

  constructor(
    private g: Game,
    private flow: Flow,
  ) {
    const material = finish();
    for (const kind of Object.keys(specs) as Kind[]) {
      this.all.push((this.batches[kind] = new Batch(g, kind, geometry(kind), material)));
    }
    this.all.push((this.batches.far = new Batch(g, 'far', distantGeometry(), material)));
    this.road = new RoadSurface(g);
  }

  lateUpdate() {
    const { camera, env, quality, alpha, campus } = this.g;
    const night = Math.min(1, env.night * 1.7 + env.rain * 0.35);
    const range = Math.min(180, quality.propDistance);
    camera.updateMatrixWorld();
    view.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    this.calls = this.triangles = 0;
    for (const batch of this.all) batch.mesh.count = 0;
    this.road.begin();
    this.road.mesh.visible = Math.abs(camera.position.x + 240) < 595 && Math.abs(camera.position.z - 463) < 360;
    for (const v of this.flow.vehicles) {
      if (!v.active) continue;
      const d = (v.x - camera.position.x) ** 2 + (v.z - camera.position.z) ** 2;
      if (d > 350 * 350) continue;
      ball.center.set(v.x, v.y + v.height / 2, v.z);
      ball.radius = v.length * 0.7 + 1;
      if (!view.intersectsSphere(ball)) continue;
      const x = T.MathUtils.lerp(v.previous.x, v.x, alpha),
        z = T.MathUtils.lerp(v.previous.z, v.z, alpha);
      const angle = v.yaw - v.previous.yaw;
      const yaw = v.previous.yaw + Math.atan2(Math.sin(angle), Math.cos(angle)) * alpha;
      const dx = Math.sin(yaw),
        dz = Math.cos(yaw);
      const a = v.axle,
        w = v.width,
        l = v.length;
      const far = d > range * range || this.triangles + this.batches[v.kind].cost > 51500;
      let y = T.MathUtils.lerp(v.oldY, v.y, alpha);
      const batch = far ? this.batches.far : this.batches[v.kind];
      if (far) {
        rotationY.setFromAxisAngle(axis, yaw);
        matrix.compose(ball.center.set(x, y, z), rotationY, scale.set(w, v.height, l));
      } else {
        let front = campus.heightAt(x + a * dx, z + a * dz),
          back = campus.heightAt(x - a * dx, z - a * dz);
        const bump = v.route.bump - v.s;
        if (Math.abs(bump) < a + 1) {
          front += 0.08 * Math.max(0, 1 - ((bump - a) / 0.59) ** 2);
          back += 0.08 * Math.max(0, 1 - ((bump + a) / 0.59) ** 2);
        }
        y += (front + back) / 2 - campus.heightAt(x, z);
        const bank = (campus.heightAt(x + (w * dz) / 2, z - (w * dx) / 2) - campus.heightAt(x - (w * dz) / 2, z + (w * dx) / 2)) / w;
        transform.position.set(x, y, z);
        transform.rotation.set(-Math.atan((front - back) / (2 * a)), yaw, Math.atan(bank), 'YXZ');
        transform.scale.setScalar(1);
        transform.updateMatrix();
        matrix.copy(transform.matrix);
        this.road.patch(x, z, yaw, w * 1.37, l * 1.26, 1, 0.73, v.parked ? 0.065 : 0.032);
        if (!v.parked && night > 0.01 && v.kind !== 'cycle') {
          const f = l / 2 + 3;
          this.road.patch(x + dx * f, z + dz * f, yaw, w + 3.3, 6.4, 2, night * 0.51, 0.055);
        }
      }
      batch.draw(v, matrix, v.travel - (v.speed * (1 - alpha)) / 60, night);
      this.triangles += batch.cost;
    }
    for (const b of this.all) {
      b.upload();
      if (b.mesh.visible) this.calls++;
    }
    if (this.road.mesh.visible) {
      this.road.upload();
      this.calls++;
      this.triangles += 2 * this.road.mesh.count;
    }
  }
}
const rotationY = new T.Quaternion();
