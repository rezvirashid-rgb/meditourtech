import {
  BackSide, BoxGeometry, BufferAttribute, BufferGeometry, CatmullRomCurve3, CircleGeometry, Color, CustomBlending, CylinderGeometry, DoubleSide, Euler, Group, IcosahedronGeometry, InstancedMesh, LatheGeometry,
  Matrix4, Mesh, OneFactor, OneMinusSrcAlphaFactor, PerspectiveCamera, PlaneGeometry, Points, Quaternion, Scene, ShaderMaterial, SphereGeometry, SRGBColorSpace, TorusGeometry, TubeGeometry, Vector2, Vector3, WebGLRenderer, type IUniform,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * The healing garden. Every shape is generated here, so there are no model or texture downloads.
 * Plants ahead are buds in the mist; they grow and open as the visitor arrives.
 * Travel is along -z. "Stop" 0 is the entrance, 1..7 are the journey stages.
 */
export interface Garden {
  /** continuous stop, e.g. 1.5 is halfway between the gate and the pond */
  setStop(s: number): void;
  /** shift the subject away from the text: -1..1 of half a screen */
  setFocus(x: number, y: number): void;
  setPaused(p: boolean): void;
  setVisible(v: boolean): void;
  resize(): void;
  dispose(): void;
}
export interface GardenOptions { low: boolean; /** keep full quality even when slow (testing) */ fixed?: boolean; onReady?: () => void; onTooSlow?: () => void }

// ── layout ────────────────────────────────────────────────────────────────
const PLACE_Z = [-3, -17, -40, -64, -88, -112, -136, -160];
const CAM_BACK = 11;
const PAVILION_Z = -114;
const pathX = (z: number) => Math.sin(z * 0.052) * 3.6 + Math.sin(z * 0.021 + 1) * 2 - 1.68;
const POND = { x: pathX(-40), z: -41, r: 7.2 };

const STREAM = { z: -90, half: 3.4 };
/** the path lifts over the stream */
const bridgeY = (z: number) => { const t = (z - STREAM.z) / 6.6; return Math.abs(t) >= 1 ? 0 : 1.15 * Math.pow(Math.cos((t * Math.PI) / 2), 1.5); };
const streamOff = (x: number, z: number) => Math.abs(z - STREAM.z + Math.sin(x * 0.16) * 1.3 - Math.sin(pathX(STREAM.z) * 0.16) * 1.3);

function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
function groundY(x: number, z: number) {
  const off = Math.abs(x - pathX(z));
  const hills = (Math.sin(x * 0.19 + z * 0.07) + Math.sin(z * 0.16 - x * 0.08) * 0.7 + 1.4) * 0.95;
  const y = hills * smooth(2.4, 13, off);
  const pond = Math.hypot(x - POND.x, z - POND.z);
  const so = streamOff(x, z);
  const lift = smooth(POND.r, POND.r + 5, pond) * smooth(STREAM.half - 0.8, STREAM.half + 3.5, so)
    * smooth(6, 9.5, Math.hypot(x - pathX(PAVILION_Z), z - PAVILION_Z));
  return y * lift - 0.9 * (1 - smooth(POND.r - 1.6, POND.r + 0.5, pond)) - 1.2 * (1 - smooth(STREAM.half - 1.6, STREAM.half + 0.6, so));
}

// ── light over the day, one entry per stop ────────────────────────────────
const DAY = [
  { horizon: '#2C7C7B', top: '#0A1F28', sun: '#F2765E', light: 0.62 },
  { horizon: '#4A9C94', top: '#103440', sun: '#F58A70', light: 0.74 },
  { horizon: '#8FCDBF', top: '#1F666C', sun: '#FFB199', light: 0.9 },
  { horizon: '#F0CDB8', top: '#3F9492', sun: '#FFC7A8', light: 1.0 },
  { horizon: '#F6DFCB', top: '#63B3AC', sun: '#FFD9B8', light: 1.08 },
  { horizon: '#DDF1EA', top: '#76C3BC', sun: '#FFE9CF', light: 1.14 },
  { horizon: '#E6F3E4', top: '#8BCDBD', sun: '#FFEFD2', light: 1.16 },
  { horizon: '#FFF0DB', top: '#98D9CE', sun: '#FFF3D6', light: 1.22 },
].map((d) => ({ horizon: new Color(d.horizon), top: new Color(d.top), sun: new Color(d.sun), light: d.light }));

// ── shaders ───────────────────────────────────────────────────────────────
const FOG = /* glsl */ `
  uniform vec3 uHorizon; uniform float uFogFar;
  vec3 mist(vec3 c, float d) { return mix(c, uHorizon, smoothstep(uFogFar * .22, uFogFar, d)); }`;

const PLANT_VERT = /* glsl */ `
  attribute float aT; attribute float aFold;
  uniform float uTime, uFront, uSway, uMin, uGrowAhead;
  varying vec3 vN; varying vec3 vW; varying float vT; varying float vGrow;
  #ifdef USE_INSTANCING_COLOR
  varying vec3 vTint;
  #endif
  void main() {
    mat4 m = modelMatrix;
    #ifdef USE_INSTANCING
    m = modelMatrix * instanceMatrix;
    #endif
    #ifdef USE_INSTANCING_COLOR
    vTint = instanceColor;
    #endif
    vec3 root = m[3].xyz;
    float jitter = fract(sin(dot(root.xz, vec2(12.98, 78.23))) * 43758.5) * 5.;
    float g = 1. - smoothstep(uGrowAhead, uGrowAhead + 13., uFront - root.z + jitter);
    vec3 p = position;
    float r = length(p.xz);
    p.xz *= mix(1., mix(.28, 1., g), aFold);
    p.y += aFold * (1. - g) * r * .95;
    p *= mix(uMin, 1., g);
    vec4 w = m * vec4(p, 1.);
    float bend = aT * aT * uSway;
    w.x += sin(uTime * 1.1 + root.x * .6 + root.z * .4) * bend;
    w.z += cos(uTime * .8 + root.x * .5) * bend * .5;
    vN = normalize(mat3(m) * normal); vW = w.xyz; vT = aT; vGrow = g;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;

const PLANT_FRAG = /* glsl */ `
  uniform vec3 uA, uB, uRimCol, uSun, uSunDir; uniform float uRim, uGlow, uAlpha, uLight;
  varying vec3 vN; varying vec3 vW; varying float vT; varying float vGrow;
  #ifdef USE_COLOR
  varying vec3 vTint;
  #endif
  ${FOG}
  void main() {
    vec3 n = normalize(gl_FrontFacing ? vN : -vN);
    vec3 toCam = cameraPosition - vW; float d = length(toCam); vec3 v = toCam / d;
    vec3 base = mix(uA, uB, vT);
    #ifdef USE_COLOR
    base *= mix(vec3(1.), vTint, smoothstep(0., .35, vT));
    #endif
    float wrap = .5 + .5 * dot(n, uSunDir);
    vec3 c = base * (uLight * .62 + uSun * wrap * .62 * uLight);
    c += uRimCol * pow(1. - abs(dot(n, v)), 2.4) * uRim;
    c += base * uGlow * vGrow;
    gl_FragColor = vec4(mist(c, d), uAlpha);
    #include <colorspace_fragment>
  }`;

const SKY_VERT = /* glsl */ `varying vec3 vD; void main() { vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`;
const SKY_FRAG = /* glsl */ `
  uniform vec3 uHorizon, uTop, uSun, uSunDir; uniform float uTime, uNight; varying vec3 vD;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5); }
  void main() {
    vec3 d = normalize(vD);
    float h = max(d.y, 0.);
    vec3 c = mix(uHorizon, uTop, pow(smoothstep(0., .62, h), .75));
    float s = max(dot(d, uSunDir), 0.);
    c += uSun * (pow(s, 9.) * .3 + pow(s, 70.) * .35);
    vec2 g = vec2(atan(d.x, -d.z) * 46., d.y * 60.); vec2 id = floor(g);
    float star = step(.965, hash(id)) * smoothstep(.16, .0, length(fract(g) - .5));
    c += vec3(.77, .93, .9) * star * uNight * smoothstep(.08, .4, h) * (.6 + .4 * sin(uTime * 1.6 + hash(id + 3.) * 40.));
    gl_FragColor = vec4(c, 1.);
    #include <colorspace_fragment>
    gl_FragColor.rgb += (hash(gl_FragCoord.xy) - .5) / 255. * 1.5;
  }`;

const PATH_VERT = /* glsl */ `attribute vec2 aUv; varying vec2 vU; varying vec3 vW; void main() { vU = aUv; vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const PATH_FRAG = /* glsl */ `
  uniform float uTime, uFront, uLight, uDim, uFrom; varying vec2 vU; varying vec3 vW; ${FOG}
  void main() {
    float edge = abs(vU.x);
    float walked = smoothstep(uFront - 2.5, uFront + 1., vW.z);
    vec3 stone = mix(vec3(.05, .30, .30), vec3(.52, .84, .77), clamp(uLight - .55, 0., 1.) * 1.5);
    float flow = smoothstep(.75, 1., sin(vU.y * 1.7 + uTime * 1.5) * .5 + .5) * smoothstep(.5, .0, edge);
    float line = smoothstep(.62, .78, edge) * smoothstep(1., .86, edge);
    vec3 glow = vec3(.32, .86, .78) * (line * .95 + flow * .3) * mix(.16, 1., walked) * uDim;
    float a = smoothstep(1., .8, edge) * mix(.3, .72, walked) * smoothstep(uFrom, uFrom - 4., vW.z);
    float d = distance(cameraPosition, vW);
    gl_FragColor = vec4(mist(stone * .8 * uLight + glow, d), a * (1. - smoothstep(uFogFar * .5, uFogFar, d)));
    #include <colorspace_fragment>
  }`;

const WATER_FRAG = /* glsl */ `
  uniform float uTime, uFront, uLight; uniform vec3 uTop, uSun, uSunDir; varying vec2 vU; varying vec3 vW; ${FOG}
  float ring(vec2 p, vec2 c, float o) { float r = distance(p, c); float t = fract(uTime * .11 + o) * 7.; return smoothstep(.34, 0., abs(r - t)) * (1. - t / 7.); }
  void main() {
    vec3 v = normalize(cameraPosition - vW); float d = distance(cameraPosition, vW);
    vec2 p = vW.xz;
    vec3 n = normalize(vec3(sin(p.x * 1.7 + uTime * .7) * .035 + sin(p.y * 2.9 - uTime * .5) * .025, 1., cos(p.y * 1.9 + uTime * .6) * .035));
    float fres = pow(1. - max(dot(n, v), 0.), 2.2);
    vec3 refl = mix(uTop, uHorizon, .35 + .5 * fres);
    vec3 c = mix(vec3(.03, .20, .22) * (.6 + uLight * .8), refl, .28 + .6 * fres);
    c = mix(c, vec3(.16, .56, .56) * (.45 + uLight * .7), .42);
    vec3 h = normalize(v + uSunDir);
    c += uSun * pow(max(dot(n, h), 0.), 160.) * 1.2;
    float near = smoothstep(-12., 4., vW.z - uFront);
    float rings = ring(p, vec2(${(POND.x - 2.4).toFixed(2)}, ${(POND.z + 1.6).toFixed(2)}), 0.) + ring(p, vec2(${(POND.x + 2.8).toFixed(2)}, ${(POND.z - 2.2).toFixed(2)}), .5);
    c += vec3(.55, .95, .88) * rings * .34 * near;
    float edge = length(vU);
    c += vec3(.35, .85, .78) * smoothstep(.9, .99, edge) * .45 * near;
    gl_FragColor = vec4(mist(c, d), smoothstep(1., .985, edge));
    #include <colorspace_fragment>
  }`;

const HALO_VERT = /* glsl */ `
  attribute float aSize; attribute vec3 aCol; attribute float aPhase; uniform float uTime, uFront, uScale, uAhead; varying vec3 vC; varying float vA;
  void main() {
    vec3 p = position; p.y += sin(uTime * .7 + aPhase) * .1;
    vec4 mv = modelViewMatrix * vec4(p, 1.);
    float g = 1. - smoothstep(uAhead, uAhead + 12., uFront - p.z);
    vC = aCol; vA = g * (.8 + .2 * sin(uTime * 1.3 + aPhase * 3.)) * smoothstep(60., 20., -mv.z);
    gl_PointSize = aSize * uScale / max(-mv.z, .5); gl_Position = projectionMatrix * mv;
  }`;
const POLLEN_VERT = /* glsl */ `
  attribute float aPhase; uniform float uTime, uScale, uCamZ; varying vec3 vC; varying float vA;
  void main() {
    vec3 p = position;
    p.x += sin(uTime * .23 + aPhase) * 1.1; p.y += sin(uTime * .31 + aPhase * 2.) * .6;
    p.z = uCamZ - 1. - mod(-p.z + uCamZ + uTime * .35, 34.);
    vec4 mv = modelViewMatrix * vec4(p, 1.);
    vC = mix(vec3(.55, 1., .9), vec3(1., .72, .6), step(.72, fract(aPhase * 7.3)));
    vA = (.45 + .4 * sin(uTime * 1.1 + aPhase * 5.)) * smoothstep(33., 18., -mv.z) * smoothstep(.8, 3., -mv.z);
    gl_PointSize = (.05 + .07 * fract(aPhase * 3.7)) * uScale / max(-mv.z, .5); gl_Position = projectionMatrix * mv;
  }`;
const GLOW_FRAG = /* glsl */ `uniform float uNight; varying vec3 vC; varying float vA; void main() { float r = length(gl_PointCoord - .5) * 2.; float f = exp(-r * r * 5.) * .75 + smoothstep(.22, .0, r) * .5; f *= vA * smoothstep(1., .7, r); gl_FragColor = vec4(vC * f, min(1., f * max(vC.r, max(vC.g, vC.b)) * (1. - uNight)));
    #include <colorspace_fragment>
  }`;

// ── geometry helpers ──────────────────────────────────────────────────────
function tag(g: BufferGeometry, t: (p: Vector3) => number, fold = 0) {
  const pos = g.getAttribute('position');
  const aT = new Float32Array(pos.count);
  const v = new Vector3();
  for (let i = 0; i < pos.count; i++) aT[i] = Math.min(1, Math.max(0, t(v.fromBufferAttribute(pos, i))));
  g.setAttribute('aT', new BufferAttribute(aT, 1));
  g.setAttribute('aFold', new BufferAttribute(new Float32Array(pos.count).fill(fold), 1));
  g.deleteAttribute('uv');
  return g.index ? g.toNonIndexed() : g;
}
/** One leaf-shaped petal of the brand mark, lying along +x from the centre. */
function petal(len: number, width: number, cup: number, nu = 8, nv = 4, fold = 1) {
  const pos: number[] = [], t: number[] = [], idx: number[] = [];
  for (let i = 0; i <= nu; i++) {
    const u = i / nu;
    const w = width * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.82)), 0.85);
    for (let j = 0; j <= nv; j++) {
      const s = (j / nv) * 2 - 1;
      pos.push(u * len, cup * u * u * len + s * s * w * 0.45, (s * w) || 0);
      t.push(0.12 + u * 0.88);
    }
  }
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const a = i * (nv + 1) + j, b = a + nv + 1;
    idx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('aT', new BufferAttribute(new Float32Array(t), 1));
  g.setAttribute('aFold', new BufferAttribute(new Float32Array(t.length).fill(fold), 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g.toNonIndexed();
}
function flower(stem: number, len: number, width: number, cup: number, detail = 2) {
  const petals = [0, 1, 2, 3].map((i) => petal(len, width, cup, detail + 3, detail).rotateY((i * Math.PI) / 2 + 0.4).translate(0, stem, 0));
  const s = tag(new TubeGeometry(new CatmullRomCurve3([new Vector3(0, 0, 0), new Vector3(0.04, stem * 0.5, 0), new Vector3(0, stem, 0)]), 3, 0.014, 4), () => 0);
  return mergeGeometries([...petals, s]);
}
const leafSolid = (h: number, w: number, seg = 10) => {
  const pts = Array.from({ length: 11 }, (_, i) => new Vector2(w * Math.pow(Math.sin((Math.PI * i) / 10), 0.9) + 0.001, (i / 10) * h));
  return new LatheGeometry(pts, seg);
};

// ── the garden ────────────────────────────────────────────────────────────
export function createGarden(canvas: HTMLCanvasElement, opts: GardenOptions): Garden {
  const { low } = opts;
  const renderer = new WebGLRenderer({ canvas, antialias: !low, powerPreference: 'high-performance', alpha: false });
  renderer.outputColorSpace = SRGBColorSpace;
  let ratio = Math.min(window.devicePixelRatio || 1, low ? 1.25 : 1.6);
  renderer.setPixelRatio(ratio);
  const scene = new Scene();
  const camera = new PerspectiveCamera(52, 1, 0.1, 400);
  const trash: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(x: T) => (trash.push(x), x);
  const rand = rng(11);

  const U = {
    uTime: { value: 0 }, uFront: { value: 0 }, uLight: { value: 0.6 }, uNight: { value: 1 }, uFogFar: { value: 58 }, uScale: { value: 800 }, uCamZ: { value: 8 },
    uHorizon: { value: new Color() }, uTop: { value: new Color() }, uSun: { value: new Color() }, uSunDir: { value: new Vector3(0.16, 0.2, -1).normalize() },
  } satisfies Record<string, IUniform>;

  const plantMat = (o: { a: string; b: string; rim?: number; rimCol?: string; glow?: number; sway?: number; min?: number; alpha?: number; ahead?: number }) =>
    keep(new ShaderMaterial({
      vertexShader: PLANT_VERT, fragmentShader: PLANT_FRAG, side: DoubleSide, transparent: (o.alpha ?? 1) < 1, depthWrite: (o.alpha ?? 1) === 1,
      uniforms: { ...U, uA: { value: new Color(o.a) }, uB: { value: new Color(o.b) }, uRim: { value: o.rim ?? 0.25 }, uRimCol: { value: new Color(o.rimCol ?? '#8FE3D4') }, uGlow: { value: o.glow ?? 0 }, uSway: { value: o.sway ?? 0 }, uMin: { value: o.min ?? 0.2 }, uAlpha: { value: o.alpha ?? 1 }, uGrowAhead: { value: o.ahead ?? 5 } },
    }));
  const add = (g: BufferGeometry, m: ShaderMaterial, parent: Scene | Group = scene) => {
    const mesh = new Mesh(keep(g), m);
    mesh.frustumCulled = false;
    parent.add(mesh);
    return mesh;
  };

  // sky
  const sky = add(new SphereGeometry(180, 24, 16), keep(new ShaderMaterial({ vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, uniforms: U, side: BackSide, depthWrite: false })));
  sky.renderOrder = -10;

  // ground
  const gg = new PlaneGeometry(110, 230, low ? 44 : 72, low ? 92 : 150).rotateX(-Math.PI / 2).translate(0, 0, -86);
  const gp = gg.getAttribute('position');
  for (let i = 0; i < gp.count; i++) gp.setY(i, groundY(gp.getX(i), gp.getZ(i)) - 0.03);
  gg.computeVertexNormals();
  add(tag(gg, (p) => p.y / 3.4 + 0.16 + Math.sin(p.x * 1.3 + p.z * 0.7) * 0.09 + Math.sin(p.z * 1.9 - p.x * 0.6) * 0.07), plantMat({ a: '#1D5B50', b: '#3E8F78', rim: 0.05, min: 1 }));

  // light ribbons: the main path, and at the third place two more ways to go
  const ribbon = (pts: Vector3[], width: number, dim: number, from = 99) => {
    const c = new CatmullRomCurve3(pts);
    const n = pts.length * 8;
    const pos: number[] = [], uv: number[] = [], idx: number[] = [];
    for (let i = 0; i <= n; i++) {
      const p = c.getPointAt(i / n), t = c.getTangentAt(i / n);
      const side = new Vector3(-t.z, 0, t.x).normalize().multiplyScalar(width);
      for (const s of [-1, 1]) {
        pos.push(p.x + side.x * s, p.y, p.z + side.z * s);
        uv.push(s, -p.z);
      }
      if (i < n) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('aUv', new BufferAttribute(new Float32Array(uv), 2));
    g.setIndex(idx);
    const m = add(g, keep(new ShaderMaterial({ vertexShader: PATH_VERT, fragmentShader: PATH_FRAG, uniforms: { ...U, uDim: { value: dim }, uFrom: { value: from } }, transparent: true, depthWrite: false, side: DoubleSide })));
    m.renderOrder = 2;
    return c;
  };
  ribbon(Array.from({ length: 96 }, (_, i) => { const z = 10 - i * 2; return new Vector3(pathX(z), 0.05 + bridgeY(z), z); }), 0.95, 1);

  // scatter helper: positions beside the path, denser close to it
  const scatter = (n: number, min: number, spread: number, zFrom = 8, zTo = -180) => {
    const out: Vector3[] = [];
    let guard = n * 6;
    while (out.length < n && guard--) {
      const z = zFrom + (zTo - zFrom) * rand();
      const side = rand() < 0.5 ? -1 : 1;
      const x = pathX(z) + side * (min + Math.pow(rand(), 1.7) * spread);
      if (Math.hypot(x - POND.x, z - POND.z) < POND.r + 0.4 || streamOff(x, z) < STREAM.half + 0.3 || Math.hypot(x - pathX(PAVILION_Z), z - PAVILION_Z) < 6.2) continue;
      out.push(new Vector3(x, groundY(x, z) - 0.04, z));
    }
    return out;
  };
  const m4 = new Matrix4(), q = new Quaternion(), up = new Vector3(0, 1, 0), sc = new Vector3(), col = new Color();
  const plantAll = (g: BufferGeometry, mat: ShaderMaterial, at: Vector3[], size: () => number, tints?: string[]) => {
    const mesh = new InstancedMesh(keep(g), mat, at.length);
    at.forEach((p, i) => {
      const s = size();
      mesh.setMatrixAt(i, m4.compose(p, q.setFromAxisAngle(up, rand() * Math.PI * 2), sc.set(s, s * (0.85 + rand() * 0.3), s)));
      if (tints) mesh.setColorAt(i, col.set(tints[Math.floor(rand() * tints.length)]));
    });
    mesh.frustumCulled = false;
    scene.add(keep(mesh));
    return mesh;
  };

  // grass, flowers, round trees, and tall canopy trees
  const k = low ? 0.4 : 1;
  const blade = new BufferGeometry();
  blade.setAttribute('position', new BufferAttribute(new Float32Array([-0.035, 0, 0, 0.035, 0, 0, 0.022, 0.32, 0.03, -0.035, 0, 0, 0.022, 0.32, 0.03, -0.022, 0.32, 0.03, -0.022, 0.32, 0.03, 0.022, 0.32, 0.03, 0.01, 0.62, 0.11]), 3));
  blade.computeVertexNormals();
  const tuft = mergeGeometries(Array.from({ length: 7 }, (_, i) => tag(blade.clone().scale(0.62, 0.6 + ((i * 37) % 10) / 18, 1), (p) => p.y / 0.62).rotateY(i * 1.9).translate(Math.cos(i * 2.4) * 0.2, 0, Math.sin(i * 2.4) * 0.2)));
  plantAll(tuft, plantMat({ a: '#12463F', b: '#69C7A4', rim: 0.05, sway: 0.13, min: 0.45 }), scatter(10500 * k, 1.15, 17), () => 0.6 + rand() * 0.75, ['#FFFFFF', '#D4FFE9', '#B8EBD6']);
  const bloomTints = ['#FFFFFF', '#A9E8DA', '#FFB8A6', '#F58A73', '#5CCFBF'];
  plantAll(flower(0.62, 0.3, 0.12, 0.42), plantMat({ a: '#1F7A62', b: '#FFFFFF', rim: 0.2, glow: 0.22, sway: 0.1, min: 0.3 }), scatter(1700 * k, 1.3, 9), () => 0.65 + rand() * 0.8, bloomTints);
  plantAll(flower(1.5, 0.52, 0.2, 0.62, low ? 2 : 5), plantMat({ a: '#17655A', b: '#FFFFFF', rim: 0.35, glow: 0.3, sway: 0.16, min: 0.25 }), scatter(120 * k, 2.1, 7), () => 0.8 + rand() * 0.6, bloomTints);

  const ball = (r: number, x: number, y: number, z: number) => tag(new IcosahedronGeometry(r, low ? 2 : 3).scale(1, 0.78, 1).translate(x, y, z), (p) => 0.3 + (p.y - 1.4) / 3);
  const round = mergeGeometries([
    tag(new TubeGeometry(new CatmullRomCurve3([new Vector3(0, 0, 0), new Vector3(0.12, 0.9, 0), new Vector3(0, 2, 0)]), 4, 0.08, 5), () => 0),
    ball(1.15, 0, 2.6, 0), ball(0.8, 0.85, 2.15, 0.2), ball(0.75, -0.8, 2.25, -0.15),
  ]);
  plantAll(round, plantMat({ a: '#12514B', b: '#5DBFA4', rim: 0.42, sway: 0.1, min: 0.4, ahead: 12 }), scatter(64 * k + 12, 6.5, 22), () => 0.8 + rand() * 1.1, ['#FFFFFF', '#CFF5E6', '#A9E3D2', '#FFE1D6']);

  const trunk = [[0.34, 0], [0.2, 0.8], [0.15, 2], [0.17, 3.4], [0.34, 4.5], [0.85, 5.3], [1.7, 5.8], [2.7, 6.02]].map(([r, y]) => new Vector2(r, y));
  const canopy = mergeGeometries([
    tag(new LatheGeometry(trunk, low ? 14 : 22), (p) => p.y / 6.2),
    ...Array.from({ length: 9 }, (_, i) => petal(1.7, 0.46, 0.1, 5, 2, 0).translate(2.2, 5.9, 0).rotateY((i / 9) * Math.PI * 2)),
  ]);
  const tall = scatter(15, 9, 14, -6, -178);
  plantAll(canopy, plantMat({ a: '#0E4A4B', b: '#48B5A6', rim: 0.75, glow: 0.12, min: 0.62, ahead: 16 }), tall, () => 0.95 + rand() * 0.55);

  // glowing points, collected from every place and drawn together
  const halo: { p: Vector3; s: number; c: string }[] = [];
  tall.forEach((p) => halo.push({ p: new Vector3(p.x, p.y + 6.6, p.z), s: 2.6, c: '#2FA39A' }));

  // Place 1: the gate, four leaf-shaped arches opening ahead
  const archMat = plantMat({ a: '#7FDCCD', b: '#E9FFFA', rim: 0.7, rimCol: '#8DF0DF', glow: 0.5, min: 0.72, ahead: 9 });
  for (let i = 0; i < 4; i++) {
    const z = PLACE_Z[1] + 2.5 - i * 2.3, s = 1 + i * 0.1;
    const pts = Array.from({ length: 23 }, (_, j) => {
      const a = (j / 22) * 2 - 1, u = 1 - Math.abs(a);
      const half = 2.3 * (Math.cos((u * Math.PI) / 2) + 0.3 * Math.sin(u * Math.PI));
      return new Vector3(Math.sign(a) * half * s, 4.9 * s * u, 0);
    });
    const arch = add(tag(new TubeGeometry(new CatmullRomCurve3(pts), 60, 0.034, 8), (p) => p.y / 5), archMat);
    arch.position.set(pathX(z), 0, z);
    arch.rotation.y = -Math.atan2(pathX(z - 1) - pathX(z + 1), 2);
    halo.push({ p: new Vector3(pathX(z), 4.9 * s, z), s: 1.0, c: i % 2 ? '#C9604C' : '#4FB5A8' });
    for (const side of [-1, 1]) halo.push({ p: new Vector3(pathX(z) + side * 2.3 * s, 0.25, z), s: 0.9, c: '#7FE5D6' });
  }

  // Place 2: the still pond, with lily pads, lilies and stepping stones
  const wg = new CircleGeometry(POND.r, 48).rotateX(-Math.PI / 2);
  const wp = wg.getAttribute('position');
  wg.setAttribute('aUv', new BufferAttribute(Float32Array.from({ length: wp.count * 2 }, (_, i) => (i % 2 ? wp.getZ(i >> 1) : wp.getX(i >> 1)) / POND.r), 2));
  const water = add(wg, keep(new ShaderMaterial({ vertexShader: PATH_VERT, fragmentShader: WATER_FRAG, uniforms: U, transparent: true, depthWrite: false })));
  water.position.set(POND.x, 0, POND.z);
  water.renderOrder = 1;
  const pads: Vector3[] = [], lilies: Vector3[] = [];
  for (let i = 0; i < 34; i++) {
    const a = rand() * Math.PI * 2, r = 1.9 + rand() * (POND.r - 2.6);
    const x = POND.x + Math.cos(a) * r, z = POND.z + Math.sin(a) * r;
    if (Math.abs(x - pathX(z)) < 1.5) continue;
    pads.push(new Vector3(x, 0.03, z));
    if (i % 3 === 0) lilies.push(new Vector3(x, 0.05, z));
  }
  plantAll(tag(new CircleGeometry(0.55, 18, 0.25, Math.PI * 2 - 0.5).rotateX(-Math.PI / 2), (p) => Math.hypot(p.x, p.z) / 0.55), plantMat({ a: '#2C8A70', b: '#7AD3AE', rim: 0.1, min: 0.3 }), pads, () => 0.7 + rand() * 0.7).renderOrder = 3;
  const lily = mergeGeometries([0.22, 0.7].flatMap((cup, l) => [0, 1, 2, 3].map((i) => petal(0.62 - l * 0.12, 0.22, cup, 6, 2).rotateY((i + l * 0.5) * (Math.PI / 2)))));
  plantAll(lily, plantMat({ a: '#F9A08C', b: '#FFFFFF', rim: 0.4, rimCol: '#FFD2C6', glow: 0.4, min: 0.35 }), lilies, () => 0.95 + rand() * 0.5).renderOrder = 4;
  lilies.forEach((p) => halo.push({ p: new Vector3(p.x, 0.4, p.z), s: 1.5, c: '#F2765E' }));

  // Place 3: three lit ways forward, each ending at a pavilion
  const fork = PLACE_Z[3] + 5;
  const lantern = leafSolid(0.62, 0.2);
  const lanternAt: Vector3[] = [], posts: Vector3[] = [];
  for (const side of [-1, 1]) {
    const pts = [0, 1, 2, 3, 4].map((i) => new Vector3(pathX(fork) + side * (0.4 + Math.pow(i / 4, 1.4) * 10.5), 0.08 + i * 0.02, fork - i * 4.4));
    pts.forEach((p) => { p.y = Math.max(p.y, groundY(p.x, p.z) + 0.07); });
    const c = ribbon(pts, 0.7, 0.8, fork - 0.5);
    for (let i = 1; i < 7; i++) {
      const p = c.getPointAt(i / 7), t = c.getTangentAt(i / 7);
      const o = new Vector3(-t.z, 0, t.x).multiplyScalar(i % 2 ? 1.2 : -1.2).add(p);
      posts.push(new Vector3(o.x, groundY(o.x, o.z), o.z));
    }
  }
  for (let i = 0; i < 9; i++) {
    const z = fork + 2 - i * 2.6, x = pathX(z) + (i % 2 ? 1.5 : -1.5);
    posts.push(new Vector3(x, groundY(x, z), z));
  }
  const postGeo = tag(new TubeGeometry(new CatmullRomCurve3([new Vector3(0, 0, 0), new Vector3(0, 1.4, 0), new Vector3(0.18, 2.05, 0), new Vector3(0.5, 2.1, 0)]), 12, 0.026, 5), (p) => p.y / 2);
  posts.forEach((p, i) => {
    const a = i * 2.4;
    lanternAt.push(new Vector3(p.x + Math.cos(a) * 0.5, p.y + 1.42, p.z - Math.sin(a) * 0.5));
  });
  const postMesh = new InstancedMesh(keep(postGeo), plantMat({ a: '#17504F', b: '#8FD8CA', rim: 0.3, min: 0.3, ahead: 9 }), posts.length);
  posts.forEach((p, i) => postMesh.setMatrixAt(i, m4.compose(p, q.setFromAxisAngle(up, i * 2.4), sc.set(1, 1, 1))));
  postMesh.frustumCulled = false;
  scene.add(keep(postMesh));
  plantAll(tag(lantern, (p) => p.y / 0.62), plantMat({ a: '#FFC9A8', b: '#FFF3E2', rim: 0.6, rimCol: '#F2765E', glow: 0.75, sway: 0.05, min: 0.1, ahead: 9 }), lanternAt, () => 1);
  lanternAt.forEach((p) => halo.push({ p: new Vector3(p.x, p.y + 0.3, p.z), s: 1.35, c: '#FF9B78' }));

  const dome = mergeGeometries([
    ...Array.from({ length: 8 }, (_, i) => petal(2.5, 0.72, -0.5, 8, 3, 0).rotateZ(0.5).translate(0.05, 2.35, 0).rotateY((i / 8) * Math.PI * 2)),
    ...Array.from({ length: 8 }, (_, i) => tag(new TubeGeometry(new CatmullRomCurve3([new Vector3(2.1, 0, 0), new Vector3(2.15, 1.3, 0), new Vector3(1.9, 2.5, 0)]), 6, 0.05, 5), (p) => p.y / 3).rotateY((i / 8) * Math.PI * 2)),
  ]);
  const domeAt = [[-10.9, -18.6], [0, -21], [10.9, -18.6]].map(([x, z]) => {
    const px = pathX(fork) + x + (x === 0 ? pathX(fork + z) - pathX(fork) + 4.6 : 0);
    return new Vector3(px, groundY(px, fork + z) - 0.05, fork + z);
  });
  plantAll(dome, plantMat({ a: '#2FA39A', b: '#EFFFFA', rim: 0.8, glow: 0.3, min: 0.6, ahead: 16 }), domeAt, () => 1.35);
  domeAt.forEach((p) => halo.push({ p: new Vector3(p.x, p.y + 1.5, p.z), s: 3.4, c: '#FFB08F' }));

  // Place 4: a bridge over the stream, laid one plank at a time
  const sg = new PlaneGeometry(70, 11, 70, 10).rotateX(-Math.PI / 2);
  const sp = sg.getAttribute('position');
  const suv = new Float32Array(sp.count * 2);
  for (let i = 0; i < sp.count; i++) {
    const x = sp.getX(i) + pathX(STREAM.z), dz = sp.getZ(i);
    suv[i * 2 + 1] = dz / 5.5;
    sp.setXYZ(i, x, 0, STREAM.z + dz - Math.sin(x * 0.16) * 1.3 + Math.sin(pathX(STREAM.z) * 0.16) * 1.3);
  }
  sg.setAttribute('aUv', new BufferAttribute(suv, 2));
  const stream = add(sg, water.material as ShaderMaterial);
  stream.position.y = -0.42;
  stream.renderOrder = 1;
  const planks = 25, plankMat = plantMat({ a: '#E9D3BE', b: '#FFF3E4', rim: 0.2, rimCol: '#FFD2C6', glow: 0.08, min: 0.04, ahead: 11 });
  const plankMesh = new InstancedMesh(keep(tag(new BoxGeometry(2.5, 0.09, 0.4), (p) => p.x * 0.3 + 0.5)), plankMat, planks);
  const e = new Euler();
  for (let i = 0; i < planks; i++) {
    const z = STREAM.z + 6 - i * 0.5;
    const slope = (bridgeY(z - 0.2) - bridgeY(z + 0.2)) / 0.4, turn = Math.atan2(pathX(z - 0.5) - pathX(z + 0.5), 1);
    plankMesh.setMatrixAt(i, m4.compose(new Vector3(pathX(z), bridgeY(z) - 0.04, z), q.setFromEuler(e.set(Math.atan(slope), -turn, 0)), sc.set(1, 1, 1)));
  }
  plankMesh.frustumCulled = false;
  scene.add(keep(plankMesh));
  const railMat = plantMat({ a: '#5FC4B6', b: '#E9FFFA', rim: 0.6, glow: 0.35, min: 1 });
  for (const side of [-1, 1]) {
    for (const h of [0.95, 0.52]) {
      add(tag(new TubeGeometry(new CatmullRomCurve3(Array.from({ length: 15 }, (_, i) => { const z = STREAM.z + 6.6 - i * 0.943; return new Vector3(pathX(z) + side * 1.3, bridgeY(z) * 1.12 + h * Math.sin((Math.PI * (i + 1.2)) / 16.4), z); })), 48, h > 0.6 ? 0.045 : 0.022, 6), (p) => p.y / 2), railMat);
    }
    for (let i = 0; i < 5; i++) halo.push({ p: new Vector3(pathX(STREAM.z + 5 - i * 2.5) + side * 1.3, bridgeY(STREAM.z + 5 - i * 2.5) + 1.02, STREAM.z + 5 - i * 2.5), s: 0.9, c: '#FFB08F' });
  }

  // Place 5: a glass pavilion the path runs through
  const px = pathX(PAVILION_Z);
  const shell = Array.from({ length: 15 }, (_, i) => { const u = i / 14; return new Vector2(5.4 * Math.pow(Math.cos((u * Math.PI) / 2), 0.8) * (1 + 0.16 * Math.sin(u * Math.PI)) + 0.001, 6.6 * u); });
  const glass = add(tag(new LatheGeometry(shell, low ? 24 : 40), (p) => p.y / 6.6), plantMat({ a: '#BFF3E9', b: '#FFFFFF', rim: 0.7, rimCol: '#FFFFFF', glow: 0.1, alpha: 0.2, min: 1 }));
  glass.position.set(px, 0, PAVILION_Z);
  glass.renderOrder = 4;
  const ribs = mergeGeometries(Array.from({ length: 12 }, (_, i) => tag(new TubeGeometry(new CatmullRomCurve3(shell.map((p) => new Vector3(p.x, p.y, 0))), 32, 0.05, 6), (p) => p.y / 6.6).rotateY(((i + 0.5) / 12) * Math.PI * 2)));
  const hoop = (y: number, rad: number) => tag(new TorusGeometry(rad, 0.045, 6, 64).rotateX(Math.PI / 2).translate(0, y, 0), () => 0.6);
  const frameGeo = mergeGeometries([ribs, hoop(0.05, 5.4), hoop(shell[5].y, shell[5].x), hoop(shell[10].y, shell[10].x)]);
  add(frameGeo, plantMat({ a: '#2FA39A', b: '#E9FFFA', rim: 0.6, glow: 0.3, min: 1 })).position.set(px, 0, PAVILION_Z);
  add(tag(new CircleGeometry(5.3, 48).rotateX(-Math.PI / 2), (p) => 1 - Math.hypot(p.x, p.z) / 5.3), plantMat({ a: '#CFEFE6', b: '#FFFFFF', rim: 0, min: 1 })).position.set(px, 0.02, PAVILION_Z);
  const hang = Array.from({ length: 9 }, (_, i) => new Vector3(px + Math.cos(i * 2.4) * (0.5 + i * 0.24), 3.1 + ((i * 5) % 9) * 0.22, PAVILION_Z + Math.sin(i * 2.4) * (0.5 + i * 0.24)));
  plantAll(tag(leafSolid(0.62, 0.2), (p) => p.y / 0.62), plantMat({ a: '#FFC9A8', b: '#FFF3E2', rim: 0.6, rimCol: '#F2765E', glow: 0.7, sway: 0.06, min: 0.3, ahead: 14 }), hang, () => 1);
  hang.forEach((p) => halo.push({ p: new Vector3(p.x, p.y + 0.3, p.z), s: 1.2, c: '#FFB08F' }));
  const beds = Array.from({ length: low ? 26 : 60 }, (_, i) => { const a = i * 2.4, rad = 3.3 + rand() * 1.4; return new Vector3(px + Math.cos(a) * rad, 0.02, PAVILION_Z + Math.sin(a) * rad); }).filter((p) => Math.abs(p.x - pathX(p.z)) > 1.5);
  plantAll(flower(0.8, 0.34, 0.13, 0.42), plantMat({ a: '#1F7A62', b: '#FFFFFF', rim: 0.2, glow: 0.2, sway: 0.05, min: 0.3, ahead: 14 }), beds, () => 0.8 + rand() * 0.6, bloomTints);

  // Place 6: a shaded grove with a bench wide enough for two
  const grove = PLACE_Z[6];
  const shade: Vector3[] = [];
  for (let i = 0; i < 9; i++) for (const side of [-1, 1]) {
    const z = grove + 5 - i * 2.6, x = pathX(z) + side * (4.3 + rand() * 1.6);
    if (side === 1 && Math.abs(z - grove + 1) < 2) continue;
    shade.push(new Vector3(x, groundY(x, z) - 0.05, z));
  }
  plantAll(round, plantMat({ a: '#14564C', b: '#74CDAE', rim: 0.4, sway: 0.1, min: 0.6, ahead: 18 }), shade, () => 1.45 + rand() * 0.5, ['#FFFFFF', '#CFF5E6', '#BDEBD5']);
  const bench = new Group();
  const wood = plantMat({ a: '#D9B99C', b: '#FFEBD6', rim: 0.2, rimCol: '#FFD2C6', glow: 0.05, min: 1 });
  for (let i = 0; i < 4; i++) add(tag(new BoxGeometry(2.3, 0.06, 0.13).translate(0, 0.52, -0.24 + i * 0.16), () => 0.7), wood, bench);
  for (let i = 0; i < 2; i++) add(tag(new BoxGeometry(2.3, 0.13, 0.05).rotateX(-0.2).translate(0, 0.82 + i * 0.2, -0.36 - i * 0.04), () => 0.7), wood, bench);
  for (const x of [-0.95, 0.95]) add(tag(new TubeGeometry(new CatmullRomCurve3([new Vector3(x, 0, 0.28), new Vector3(x, 0.5, 0.26), new Vector3(x, 0.5, -0.28), new Vector3(x, 1.08, -0.42)]), 14, 0.035, 6), () => 0), plantMat({ a: '#2C8A80', b: '#2C8A80', rim: 0.3, min: 1 }), bench);
  const bz = grove - 1, bx = pathX(bz) + 2.4;
  bench.position.set(bx, groundY(bx, bz), bz);
  bench.rotation.y = -0.75;
  scene.add(bench);
  const beam = plantMat({ a: '#FFF6DF', b: '#FFFFFF', rim: 0, glow: 0.5, alpha: 0.07, min: 1 });
  for (let i = 0; i < 6; i++) {
    const z = grove + 3 - i * 3.1, shaft = add(tag(new CylinderGeometry(0.25, 1.25, 9, 14, 1, true), () => 1), beam);
    shaft.position.set(pathX(z) + (i % 2 ? 1.7 : -1.9), 4, z);
    shaft.rotation.z = 0.32;
    shaft.renderOrder = 5;
  }

  // Place 7: a sunlit clearing, thick with open flowers
  const clearing = PLACE_Z[7], ring: Vector3[] = [];
  for (let i = 0; i < 760 * k; i++) {
    const a = rand() * Math.PI * 2, rad = 1.6 + Math.sqrt(rand()) * 11;
    const x = pathX(clearing) + Math.cos(a) * rad, z = clearing - 2 + Math.sin(a) * rad;
    if (Math.abs(x - pathX(z)) > 1.25) ring.push(new Vector3(x, groundY(x, z) - 0.04, z));
  }
  plantAll(flower(0.66, 0.32, 0.13, 0.36), plantMat({ a: '#2C8A6C', b: '#FFFFFF', rim: 0.2, glow: 0.22, sway: 0.1, min: 0.3, ahead: 12 }), ring, () => 0.75 + rand() * 0.75, bloomTints);

  // The brand bloom: it greets you at the entrance, and stands fully open at the end
  const petalMat = [plantMat({ a: '#0B5557', b: '#1E9C93', rim: 0.95, rimCol: '#9FF5E6', glow: 0.3, min: 1 }), plantMat({ a: '#1F8A82', b: '#8CEBDB', rim: 0.9, rimCol: '#D8FFF7', glow: 0.3, min: 1 })];
  const coreMat = plantMat({ a: '#F2765E', b: '#FF8A70', rim: 0.6, rimCol: '#FFE0D2', glow: 0.55, min: 1 });
  const makeBloom = (z: number, y: number, size: number) => {
    const g = new Group();
    const petals = [0, 1, 2, 3].map((i) => {
      const hinge = new Group(), tilt = new Group();
      hinge.rotation.y = (i * Math.PI) / 2;
      hinge.add(tilt);
      add(petal(2.35, 0.72, 0.16, low ? 14 : 24, 8, 0), petalMat[i % 2], tilt);
      g.add(hinge);
      return tilt;
    });
    add(tag(new SphereGeometry(0.34, 24, 16), () => 1), coreMat, g);
    g.position.set(pathX(z), y, z);
    g.rotation.x = Math.PI / 2 - 0.12;
    g.scale.setScalar(size);
    scene.add(g);
    return (open: number, t: number) => {
      petals.forEach((p) => { p.rotation.z = (1 - open) * 1.25; });
      g.rotation.y = t * 0.06;
      g.position.y = y + Math.sin(t * 0.5) * 0.08;
    };
  };
  const firstBloom = makeBloom(PLACE_Z[0], 2.75, 1), lastBloom = makeBloom(clearing - 6, 4.1, 1.7);
  halo.push({ p: new Vector3(pathX(PLACE_Z[0]), 2.75, PLACE_Z[0] - 0.6), s: 7.5, c: '#1B6F6A' }, { p: new Vector3(pathX(PLACE_Z[0]), 2.75, PLACE_Z[0] + 0.3), s: 1.5, c: '#7A3A2E' }, { p: new Vector3(pathX(clearing - 6), 4.1, clearing - 7), s: 7.5, c: '#FFF0CF' });

  // soft lights and pollen
  const haloMat = (vert: string, extra: Record<string, IUniform> = {}) => keep(new ShaderMaterial({ vertexShader: vert, fragmentShader: GLOW_FRAG, uniforms: { ...U, ...extra }, transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor }));
  const points = (n: number, fill: (i: number) => { p: Vector3; s?: number; c?: Color }, mat: ShaderMaterial) => {
    const pos = new Float32Array(n * 3), size = new Float32Array(n), cols = new Float32Array(n * 3), ph = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const f = fill(i);
      f.p.toArray(pos, i * 3);
      size[i] = f.s ?? 1;
      (f.c ?? new Color(1, 1, 1)).toArray(cols, i * 3);
      ph[i] = rand() * 20;
    }
    const g = keep(new BufferGeometry());
    g.setAttribute('position', new BufferAttribute(pos, 3));
    g.setAttribute('aSize', new BufferAttribute(size, 1));
    g.setAttribute('aCol', new BufferAttribute(cols, 3));
    g.setAttribute('aPhase', new BufferAttribute(ph, 1));
    const o = new Points(g, mat);
    o.frustumCulled = false;
    o.renderOrder = 6;
    scene.add(o);
    return o;
  };
  points(halo.length, (i) => ({ p: halo[i].p, s: halo[i].s, c: new Color(halo[i].c).multiplyScalar(0.62) }), haloMat(HALO_VERT, { uAhead: { value: 7 } }));
  points(low ? 130 : 380, () => ({ p: new Vector3((rand() - 0.5) * 24, 0.3 + rand() * 5.5, -rand() * 34) }), haloMat(POLLEN_VERT));
  // ── animation ───────────────────────────────────────────────────────────
  let stop = 0, cur = 0, paused = false, visible = true, raf = 0, last = 0, born = 0, ready = false, disposed = false;
  const focus = new Vector2(), focusCur = new Vector2();
  const look = new Vector3();
  const camZ = (s: number) => {
    const i = Math.min(PLACE_Z.length - 2, Math.floor(s)), f = s - i;
    const at = (n: number) => PLACE_Z[n] + CAM_BACK;
    return at(i) + (at(i + 1) - at(i)) * f;
  };
  let W = 1, H = 1;
  const resize = () => {
    W = canvas.clientWidth || 1;
    H = canvas.clientHeight || 1;
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    camera.fov = W / H < 0.8 ? 64 : 52;
    U.uScale.value = (H * ratio) / (2 * Math.tan((camera.fov * Math.PI) / 360));
    kick();
  };
  // slow-device watch: first lower the resolution, then hand over to the still garden
  let slowFrames = 0, frames = 0;
  const watch = (dt: number) => {
    if (opts.fixed || ++frames < 40) return; // ignore shader warm-up
    slowFrames = dt > 0.052 ? slowFrames + 1 : Math.max(0, slowFrames - 0.6);
    if (slowFrames < 45) return;
    slowFrames = 0;
    frames = 0;
    if (ratio > 0.8) {
      ratio = Math.max(0.75, ratio * 0.7);
      renderer.setPixelRatio(ratio);
      resize();
    } else opts.onTooSlow?.();
  };

  const frame = (now: number) => {
    raf = 0;
    if (disposed || !visible) return;
    const raw = last ? (now - last) / 1000 : 0.016;
    last = now;
    const dt = Math.min(raw, 0.1);
    if (!paused) {
      watch(raw);
      U.uTime.value += dt;
    }
    born += dt;
    const ease = 1 - Math.exp(-dt * 3.4);
    cur += (stop - cur) * ease;
    focusCur.lerp(focus, ease);

    const i = Math.min(DAY.length - 2, Math.floor(cur)), f = cur - i;
    U.uHorizon.value.lerpColors(DAY[i].horizon, DAY[i + 1].horizon, f);
    U.uTop.value.lerpColors(DAY[i].top, DAY[i + 1].top, f);
    U.uSun.value.lerpColors(DAY[i].sun, DAY[i + 1].sun, f);
    U.uLight.value = DAY[i].light + (DAY[i + 1].light - DAY[i].light) * f;
    U.uNight.value = 1 - smooth(0.4, 2.2, cur);

    const t = U.uTime.value;
    const z = camZ(cur), front = z - 6.2;
    U.uFront.value = front;
    U.uCamZ.value = z;
    camera.position.set(pathX(z) * 0.9 + Math.sin(t * 0.21) * 0.12, 2.2 + bridgeY(z) * 0.9 + Math.sin(t * 0.33) * 0.06, z);
    look.set(pathX(z - 12), 2.05, z - 12);
    camera.lookAt(look);
    camera.setViewOffset(W, H, -focusCur.x * W * 0.5, focusCur.y * H * 0.5, W, H);
    camera.updateProjectionMatrix();
    sky.position.copy(camera.position);

    const open = smooth(0.2, 3.4, born) * (0.94 + Math.sin(t * 0.6) * 0.06);
    firstBloom(open, t);
    lastBloom(0.25 + 0.75 * smooth(5.5, 6.9, cur), t);

    renderer.render(scene, camera);
    if (!ready) { ready = true; opts.onReady?.(); }
    if (!paused || Math.abs(stop - cur) > 0.0015 || focus.distanceTo(focusCur) > 0.002 || born < 3.5) kick();
  };
  function kick() {
    if (!raf && !disposed && visible) raf = requestAnimationFrame(frame);
  }
  resize();

  return {
    setStop(s) { stop = Math.min(7, Math.max(0, s)); kick(); },
    setFocus(x, y) { focus.set(x, y); kick(); },
    setPaused(p) { paused = p; last = 0; kick(); },
    setVisible(x) { visible = x; last = 0; kick(); },
    resize,
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      trash.forEach((x) => x.dispose());
      renderer.dispose();
    },
  };
}
