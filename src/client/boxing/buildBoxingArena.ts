import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { AISLE_HALF, ARENA, ROW_DEPTH, ROW_RISE, STAND_INNER, STAND_ROWS } from './arenaLayout.ts';
import { disposeObject } from './disposeObject.ts';
import { stampEmblemOnTexture } from '../three/brandCanvas.ts';

/**
 * M7 championship arena, all code-built (no downloads): tiered stands on four sides with aisles to the red
 * (south) and blue (north) tunnels, an instanced crowd (one draw call, shader bounce driven by excitement),
 * LED ribbon boards, hanging banners and a jumbotron with canvas-drawn text, the overhead truss, two moving
 * spotlights with soft haze cones, red / blue corner rims and a shadowed key light on the ring.
 * Lighting follows the presentation state with smooth transitions.
 */
import type { LightingState } from './boxingEvents.ts';
export type { LightingState } from './boxingEvents.ts';

export type BoxingArena = {
  root: THREE.Group;
  update: (dt: number, time: number) => void;
  setLighting: (state: LightingState) => void;
  /** Base crowd energy 0..1 and a short burst on top (big hits, knockdowns, entrances). */
  setExcitement: (level: number) => void;
  cheer: (amount: number) => void;
  /** Jumbotron + ribbon text. */
  setBoard: (top: string, bottom: string) => void;
  /** M7 refinement: low-effects mode (half crowd, no haze cones, no camera flashes). */
  setLowEffects: (on: boolean) => void;
  /** Aim the two moving spots at points (null = automatic sweep). */
  aimSpots: (a: THREE.Vector3 | null, b: THREE.Vector3 | null) => void;
  readonly crowdCount: number;
  readonly lighting: () => LightingState;
  dispose: () => void;
};

const PALETTE = [0xc8323c, 0x2f5fd0, 0xe8e2d0, 0x262a33, 0x3d8f5a, 0xd9a02b, 0x7a3fa0, 0x9aa3b5, 0x5a3a2a, 0xe07a3c];

const canvasTexture = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (g) draw(g);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
};

const drawBoard = (g: CanvasRenderingContext2D, w: number, h: number, top: string, bottom: string): void => {
  const grad = g.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#0b1020');
  grad.addColorStop(1, '#03050a');
  g.fillStyle = grad;
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#d4a72c';
  g.fillRect(0, 0, w, h * 0.06);
  g.fillRect(0, h * 0.94, w, h * 0.06);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#ffffff';
  g.font = `900 ${Math.round(h * 0.26)}px system-ui, sans-serif`;
  g.fillText(top.toUpperCase(), w / 2, h * 0.38, w * 0.92);
  g.fillStyle = '#d4a72c';
  g.font = `800 ${Math.round(h * 0.16)}px system-ui, sans-serif`;
  g.fillText(bottom.toUpperCase(), w / 2, h * 0.72, w * 0.92);
};

export const buildBoxingArena = (shadows: boolean, lowPower = false): BoxingArena => {
  const root = new THREE.Group();
  root.name = 'boxing-arena';
  const textures: THREE.Texture[] = [];

  // ---- floor and outer hall ----
  const floor = new THREE.Mesh(new THREE.CircleGeometry(34, 64), new THREE.MeshStandardMaterial({ color: 0x0b0d12, roughness: 0.55, metalness: 0.1 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = shadows;
  root.add(floor);
  const wallH = STAND_ROWS * ROW_RISE + 9;
  const wall = new THREE.Mesh(
    new THREE.CylinderGeometry(STAND_INNER + STAND_ROWS * ROW_DEPTH + 3.5, STAND_INNER + STAND_ROWS * ROW_DEPTH + 3.5, wallH, 48, 1, true),
    new THREE.MeshStandardMaterial({ color: 0x07080c, roughness: 1, side: THREE.BackSide })
  );
  wall.position.y = wallH / 2;
  root.add(wall);

  // ---- stands: stepped rows, one merged mesh; aisles cut at the tunnel positions ----
  const rowGeos: THREE.BufferGeometry[] = [];
  const seatSpots: { x: number; y: number; z: number; ry: number }[] = [];
  const halfLen = STAND_INNER + 1.5;
  for (let side = 0; side < 4; side++) {
    const ry = (side * Math.PI) / 2; // 0 = south (+Z), PI/2 = east (+X), PI = north, 3PI/2 = west
    const aisle = side === 0 ? ARENA.red.aisleX : side === 2 ? -ARENA.blue.aisleX : null;
    for (let r = 0; r < STAND_ROWS; r++) {
      const d = STAND_INNER + r * ROW_DEPTH + ROW_DEPTH / 2;
      const h = (r + 1) * ROW_RISE;
      const len = 2 * (halfLen + r * ROW_DEPTH);
      // segments along the row (local x), skipping the aisle
      const segs: [number, number][] = aisle === null ? [[-len / 2, len / 2]] : [[-len / 2, aisle - AISLE_HALF], [aisle + AISLE_HALF, len / 2]];
      for (const [x0, x1] of segs) {
        if (x1 - x0 < 0.5) continue;
        const g = new THREE.BoxGeometry(x1 - x0, h, ROW_DEPTH);
        g.translate((x0 + x1) / 2, h / 2, d);
        g.rotateY(ry);
        // M7 refinement: seating sections: alternating row shades, red / blue tint behind each corner's tunnel
        const tint = side === 0 ? [0.2, 0.07, 0.08] : side === 2 ? [0.07, 0.09, 0.2] : [0.1, 0.105, 0.125];
        const shade = r % 2 ? 0.8 : 1;
        const cols = new Float32Array(g.getAttribute('position').count * 3);
        for (let i = 0; i < cols.length; i += 3) {
          cols[i] = (tint[0] ?? 0.1) * shade;
          cols[i + 1] = (tint[1] ?? 0.1) * shade;
          cols[i + 2] = (tint[2] ?? 0.1) * shade;
        }
        g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
        rowGeos.push(g);
        const step = lowPower ? 1.15 : 0.62;
        for (let x = x0 + 0.35; x < x1 - 0.3; x += step) {
          const jitter = (Math.sin(x * 12.9898 + r * 78.233 + side) * 43758.5453) % 1;
          const lx = x + jitter * 0.12;
          const lz = d - 0.1;
          // rotate local (lx, lz) by ry about Y
          const wx = lx * Math.cos(ry) + lz * Math.sin(ry);
          const wz = -lx * Math.sin(ry) + lz * Math.cos(ry);
          seatSpots.push({ x: wx, y: h, z: wz, ry });
        }
      }
    }
  }
  const standGeo = mergeGeometries(rowGeos);
  for (const g of rowGeos) g.dispose();
  const stands = new THREE.Mesh(standGeo ?? new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.92 }));
  stands.receiveShadow = false;
  root.add(stands);

  // ---- crowd: one InstancedMesh, bounce in the vertex shader ----
  // ~56 triangles per spectator (1.5k spectators ~ 90k triangles in one draw call)
  const body = new THREE.CylinderGeometry(0.16, 0.22, 0.78, 6, 1);
  body.translate(0, 0.45, 0);
  const head = new THREE.IcosahedronGeometry(0.13, 0);
  head.translate(0, 0.98, 0);
  // M7 refinement: arms (raised by the shader with excitement); aArm marks arm vertices, aSide their side
  const armL = new THREE.BoxGeometry(0.08, 0.42, 0.08);
  armL.translate(0, -0.18, 0);
  const armR = armL.clone();
  armL.translate(0.21, 0.78, 0);
  armR.translate(-0.21, 0.78, 0);
  const parts = [body.toNonIndexed(), head, armL.toNonIndexed(), armR.toNonIndexed()];
  const flags = parts.map((g, i) => {
    const n = g.getAttribute('position').count;
    return { arm: new Float32Array(n).fill(i >= 2 ? 1 : 0), side: new Float32Array(n).fill(i === 2 ? 1 : i === 3 ? -1 : 0) };
  });
  parts.forEach((g, i) => {
    g.setAttribute('aArm', new THREE.Float32BufferAttribute(flags[i]?.arm ?? new Float32Array(0), 1));
    g.setAttribute('aSide', new THREE.Float32BufferAttribute(flags[i]?.side ?? new Float32Array(0), 1));
  });
  const person = mergeGeometries(parts) ?? body;
  body.dispose();
  head.dispose();
  armL.dispose();
  armR.dispose();
  const count = seatSpots.length;
  const phase = new Float32Array(count);
  const crowdMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const uniforms = { uTime: { value: 0 }, uExcite: { value: 0.2 } };
  crowdMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uExcite = uniforms.uExcite;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aPhase;\nattribute float aArm;\nattribute float aSide;\nuniform float uTime;\nuniform float uExcite;')
      .replace(
        '#include <begin_vertex>',
        [
          '#include <begin_vertex>',
          // per-fan threshold: the more exciting the moment, the more fans react
          'float fan = fract(aPhase * 7.13);',
          'float hype = smoothstep(fan * 0.9, fan * 0.9 + 0.25, uExcite);',
          // arms swing up around the shoulder (y 0.78) and wave
          'if (aArm > 0.5) {',
          '  float lift = hype * (2.4 + 0.4 * sin(uTime * 6.0 + aPhase * 20.0));',
          '  vec3 p = transformed - vec3(0.21 * aSide, 0.78, 0.0);',
          '  float c = cos(lift * aSide); float s = sin(lift * aSide);',
          '  p = vec3(c * p.x - s * p.y, s * p.x + c * p.y, p.z);',
          '  transformed = p + vec3(0.21 * aSide, 0.78, 0.0);',
          '}',
          // excited fans stand up and bounce; calm fans just sway
          'float bob = max(0.0, sin(uTime * (5.0 + fract(aPhase) * 4.0) + aPhase * 6.2831));',
          'transformed.y += hype * 0.28 + bob * bob * 0.18 * uExcite * step(0.25, fan);',
          'transformed.x += sin(uTime * 1.3 + aPhase * 11.0) * 0.03;',
        ].join('\n')
      );
  };
  const crowd = new THREE.InstancedMesh(person, crowdMat, count);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const col = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const s = seatSpots[i];
    if (!s) continue;
    const sc = 0.9 + ((i * 7919) % 100) / 450;
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), s.ry + Math.PI);
    m.compose(new THREE.Vector3(s.x, s.y, s.z), q, new THREE.Vector3(sc, sc, sc));
    crowd.setMatrixAt(i, m);
    // fans near each tunnel lean to their boxer's colour
    const red = s.z > 6 && Math.abs(s.x - ARENA.red.aisleX) < 7;
    const blue = s.z < -6 && Math.abs(s.x - ARENA.blue.aisleX) < 7;
    const pick = red && i % 3 === 0 ? 0 : blue && i % 3 === 0 ? 1 : (i * 2654435761) % PALETTE.length;
    col.setHex(PALETTE[pick] ?? 0x888888).multiplyScalar(0.55 + ((i * 31) % 40) / 100);
    crowd.setColorAt(i, col);
    phase[i] = ((i * 0.618034) % 1) + (i % 5) * 0.01;
  }
  person.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phase, 1));
  // camera flashes: one Points draw call, flicker in the shader (brighter for entrances / ceremony)
  const flashCount = Math.min(360, Math.floor(count / 4));
  const fpos = new Float32Array(flashCount * 3);
  const fseed = new Float32Array(flashCount);
  for (let i = 0; i < flashCount; i++) {
    const sp = seatSpots[(i * 4 + 1) % Math.max(1, count)];
    fpos.set([sp?.x ?? 0, (sp?.y ?? 0) + 1.15, sp?.z ?? 0], i * 3);
    fseed[i] = (i * 0.754877) % 1;
  }
  const flashGeo = new THREE.BufferGeometry();
  flashGeo.setAttribute('position', new THREE.Float32BufferAttribute(fpos, 3));
  flashGeo.setAttribute('aSeed', new THREE.Float32BufferAttribute(fseed, 1));
  const flashUniforms = { uTime: { value: 0 }, uRate: { value: 0.3 } };
  const flashMat = new THREE.ShaderMaterial({
    uniforms: flashUniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: 'attribute float aSeed; uniform float uTime; uniform float uRate; varying float vA; void main(){ float t = fract(uTime * (0.12 + aSeed * 0.2) + aSeed * 17.0); float on = step(1.0 - 0.02 * uRate, t); vA = on * (1.0 - (t - (1.0 - 0.02 * uRate)) / (0.02 * uRate + 1e-4)); vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = 26.0 * vA * (12.0 / -mv.z); gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'varying float vA; void main(){ vec2 d = gl_PointCoord - 0.5; float r = 1.0 - smoothstep(0.0, 0.5, length(d)); gl_FragColor = vec4(vec3(1.0, 0.98, 0.92), r * vA); }',
  });
  const flashes = new THREE.Points(flashGeo, flashMat);
  flashes.frustumCulled = false;
  root.add(flashes);
  crowd.instanceMatrix.needsUpdate = true;
  if (crowd.instanceColor) crowd.instanceColor.needsUpdate = true;
  crowd.frustumCulled = false;
  root.add(crowd);

  // ---- tunnels and aisle carpets ----
  for (const corner of ['red', 'blue'] as const) {
    const L = ARENA[corner];
    const color = corner === 'red' ? 0xd0262f : 0x2a5be0;
    const tunnel = new THREE.Group();
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x111317, roughness: 0.6, metalness: 0.4 });
    const glowMat = new THREE.MeshBasicMaterial({ color });
    const left = new THREE.Mesh(new THREE.BoxGeometry(0.4, 3.4, 3), frameMat);
    left.position.set(-1.8, 1.7, 0);
    const right = left.clone();
    right.position.x = 1.8;
    const top = new THREE.Mesh(new THREE.BoxGeometry(4, 0.5, 3), frameMat);
    top.position.set(0, 3.55, 0);
    const back = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 3.3), new THREE.MeshBasicMaterial({ color: 0x050608 }));
    back.position.set(0, 1.65, L.side * 1.4);
    back.rotation.y = L.side > 0 ? Math.PI : 0;
    const strip = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.12, 0.12), glowMat);
    strip.position.set(0, 3.25, -L.side * 1.52);
    const sideStripL = new THREE.Mesh(new THREE.BoxGeometry(0.1, 3, 0.1), glowMat);
    sideStripL.position.set(-1.58, 1.6, -L.side * 1.52);
    const sideStripR = sideStripL.clone();
    sideStripR.position.x = 1.58;
    tunnel.add(left, right, top, back, strip, sideStripL, sideStripR);
    tunnel.position.set(L.aisleX, 0, L.tunnel.z);
    root.add(tunnel);
    const carpetLen = Math.abs(L.tunnel.z) - 4.6;
    const carpet = new THREE.Mesh(new THREE.PlaneGeometry(1.6, carpetLen), new THREE.MeshStandardMaterial({ color, roughness: 0.85, emissive: color, emissiveIntensity: 0.08 }));
    carpet.rotation.x = -Math.PI / 2;
    carpet.position.set(L.aisleX, 0.01, L.side * (4.6 + carpetLen / 2));
    carpet.receiveShadow = shadows;
    root.add(carpet);
  }

  // ---- M7 refinement: apron LED line (separates the ring from the floor and crowd) ----
  const apronGlow = new THREE.Mesh(
    new THREE.TorusGeometry(3.71 * Math.SQRT2, 0.02, 4, 4, Math.PI * 2),
    new THREE.MeshBasicMaterial({ color: 0xd4a72c })
  );
  apronGlow.rotation.x = Math.PI / 2;
  apronGlow.rotation.z = Math.PI / 4;
  apronGlow.position.y = 0.06;
  root.add(apronGlow);

  // ---- LED ribbon boards around the stands and hanging banners ----
  let boardTop = 'OLYMPULSE';
  let boardBottom = 'Reddit Boxing Championship';
  const ribbonTex = canvasTexture(2048, 128, (g) => {
    g.fillStyle = '#05070c';
    g.fillRect(0, 0, 2048, 128);
    g.textBaseline = 'middle';
    // M7 refinement: the items must fit the texture exactly (it wraps), or the last one is cut ("ROUN")
    const items = ['OLYMPULSE', 'REDDIT BOXING CHAMPIONSHIP', 'OLYMPULSE', 'ROUND BY ROUND'];
    g.font = '900 72px system-ui, sans-serif';
    const textW = items.reduce((s, t) => s + g.measureText(t).width, 0);
    const size = Math.min(72, Math.floor((72 * (2048 - 90 * items.length)) / textW));
    g.font = `900 ${size}px system-ui, sans-serif`;
    const widths = items.map((t) => g.measureText(t).width);
    const gap = (2048 - widths.reduce((s, w) => s + w, 0)) / items.length;
    let x = gap / 2;
    for (const [i, t] of items.entries()) {
      g.fillStyle = i % 2 ? '#d4a72c' : '#ffffff';
      g.fillText(t, x, 66);
      x += (widths[i] ?? 0) + gap;
    }
  });
  ribbonTex.wrapS = THREE.RepeatWrapping;
  ribbonTex.repeat.set(-3, 1); // seen from inside the cylinder: mirror back
  textures.push(ribbonTex);
  const ribbonR = STAND_INNER - 0.15;
  const ribbon = new THREE.Mesh(new THREE.CylinderGeometry(ribbonR, ribbonR, 0.55, 64, 1, true), new THREE.MeshBasicMaterial({ map: ribbonTex, side: THREE.BackSide }));
  ribbon.position.y = 0.38;
  root.add(ribbon);
  const bannerColors = ['#b3121c', '#1b3fa8', '#d4a72c', '#b3121c'];
  for (let i = 0; i < 4; i++) {
    const tex = canvasTexture(256, 768, (g) => {
      g.fillStyle = bannerColors[i] ?? '#b3121c';
      g.fillRect(0, 0, 256, 768);
      g.fillStyle = 'rgba(0,0,0,0.25)';
      g.fillRect(0, 690, 256, 78);
      g.save();
      g.translate(128, 384);
      g.rotate(-Math.PI / 2);
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = '#ffffff';
      g.font = '900 96px system-ui, sans-serif';
      g.fillText(i % 2 ? 'CHAMPIONSHIP' : 'OLYMPULSE', 0, 0, 700);
      g.restore();
    });
    textures.push(tex);
    // M7 refinement: two single-sided faces back to back, so the text reads correctly from both sides
    const bannerMat = new THREE.MeshBasicMaterial({ map: tex });
    const banner = new THREE.Group();
    const front = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 5.4), bannerMat);
    const rear = new THREE.Mesh(front.geometry, bannerMat);
    rear.rotation.y = Math.PI;
    banner.add(front, rear);
    const a = Math.PI / 4 + (i * Math.PI) / 2;
    banner.position.set(Math.sin(a) * 12, 11, Math.cos(a) * 12);
    banner.lookAt(0, 11, 0);
    root.add(banner);
  }

  // ---- jumbotron ----
  let boardTex = canvasTexture(1024, 384, (g) => drawBoard(g, 1024, 384, boardTop, boardBottom));
  stampEmblemOnTexture(boardTex, 32, 84, 196);
  textures.push(boardTex);
  const jumboMat = new THREE.MeshBasicMaterial({ map: boardTex });
  const jumbo = new THREE.Group();
  const frame = new THREE.Mesh(new THREE.BoxGeometry(5.4, 2.2, 5.4), new THREE.MeshStandardMaterial({ color: 0x0d0f14, metalness: 0.5, roughness: 0.4 }));
  jumbo.add(frame);
  for (let i = 0; i < 4; i++) {
    const face = new THREE.Mesh(new THREE.PlaneGeometry(5.1, 1.9), jumboMat);
    const a = (i * Math.PI) / 2;
    face.position.set(Math.sin(a) * 2.71, 0, Math.cos(a) * 2.71);
    face.rotation.y = a;
    jumbo.add(face);
  }
  jumbo.position.set(0, 10.2, 0);
  root.add(jumbo);

  // ---- overhead truss with emissive light bars (M1) ----
  const trussMat = new THREE.MeshStandardMaterial({ color: 0x1a1c22, metalness: 0.6, roughness: 0.5 });
  const barMat = new THREE.MeshBasicMaterial({ color: 0xfff4dd });
  const trussGeo = new THREE.BoxGeometry(7.6, 0.18, 0.18);
  const barGeo = new THREE.BoxGeometry(1.4, 0.05, 0.22);
  for (let i = 0; i < 4; i++) {
    const side = new THREE.Group();
    const beam = new THREE.Mesh(trussGeo, trussMat);
    beam.position.set(0, 7.2, -3.8);
    side.add(beam);
    for (const x of [-2.2, 0, 2.2]) {
      const bar = new THREE.Mesh(barGeo, barMat);
      bar.position.set(x, 7.08, -3.8);
      side.add(bar);
    }
    side.rotation.y = (i * Math.PI) / 2;
    root.add(side);
  }

  // ---- lights (7 total: hemisphere, key spot, fill, 2 rims, 2 moving spots) ----
  const hemi = new THREE.HemisphereLight(0x8a96b8, 0x0b0b0e, 0.45);
  root.add(hemi);
  const key = new THREE.SpotLight(0xfff2e0, 4.2, 0, 0.62, 0.55, 0);
  key.position.set(1.5, 9.5, 3.0);
  key.target.position.set(0, 1.2, 0);
  key.castShadow = shadows;
  if (shadows) {
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.near = 4;
    key.shadow.camera.far = 14;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.02;
  }
  root.add(key, key.target);
  const fill = new THREE.DirectionalLight(0xbfd0ff, 0.55);
  fill.position.set(-3, 4, 6);
  root.add(fill);
  const rimRed = new THREE.DirectionalLight(0xff3a2e, 1.6);
  rimRed.position.set(6, 4, -4);
  const rimBlue = new THREE.DirectionalLight(0x3a6dff, 1.6);
  rimBlue.position.set(-6, 4, -4);
  root.add(rimRed, rimBlue);
  const coneGeo = new THREE.ConeGeometry(1.6, 9, 24, 1, true);
  coneGeo.translate(0, -4.5, 0);
  type MovingSpot = { light: THREE.SpotLight; cone: THREE.Mesh; aim: THREE.Vector3 | null; cur: THREE.Vector3 };
  const spots = [0xfff1d6, 0xd9e4ff].map((c, i): MovingSpot => {
    const s = new THREE.SpotLight(c, 0, 40, 0.22, 0.6, 0);
    s.position.set(i ? -9 : 9, 13, i ? 7 : -7);
    root.add(s, s.target);
    const cone = new THREE.Mesh(coneGeo, new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    cone.position.copy(s.position);
    root.add(cone);
    return { light: s, cone, aim: null, cur: new THREE.Vector3(0, 1, 0) };
  });

  // ---- lighting states ----
  type Rig = { key: number; hemi: number; fill: number; rimR: number; rimB: number; spot: number; haze: number; excite: number };
  const STATES: Record<LightingState, Rig> = {
    select: { key: 3.6, hemi: 0.25, fill: 0.45, rimR: 1.4, rimB: 1.4, spot: 0, haze: 0, excite: 0.15 },
    stadium: { key: 1.2, hemi: 0.18, fill: 0.2, rimR: 0.8, rimB: 0.8, spot: 4, haze: 0.06, excite: 0.45 },
    'walkout-red': { key: 1.0, hemi: 0.16, fill: 0.2, rimR: 2.6, rimB: 0.3, spot: 5, haze: 0.07, excite: 0.8 },
    'walkout-blue': { key: 1.0, hemi: 0.16, fill: 0.2, rimR: 0.3, rimB: 2.6, spot: 5, haze: 0.07, excite: 0.8 },
    fight: { key: 4.4, hemi: 0.45, fill: 0.55, rimR: 1.6, rimB: 1.6, spot: 0, haze: 0, excite: 0.3 },
    break: { key: 3.2, hemi: 0.4, fill: 0.5, rimR: 1.8, rimB: 1.8, spot: 0, haze: 0, excite: 0.25 },
    knockdown: { key: 4.6, hemi: 0.35, fill: 0.5, rimR: 1.4, rimB: 1.4, spot: 3, haze: 0.04, excite: 0.9 },
    ko: { key: 3.4, hemi: 0.3, fill: 0.4, rimR: 1.4, rimB: 1.4, spot: 6, haze: 0.07, excite: 1 },
    ceremony: { key: 3.0, hemi: 0.35, fill: 0.5, rimR: 1.0, rimB: 1.0, spot: 5, haze: 0.06, excite: 0.85 },
  };
  const RIG_FIELDS: (keyof Rig)[] = ['key', 'hemi', 'fill', 'rimR', 'rimB', 'spot', 'haze', 'excite'];
  let state: LightingState = 'select';
  const cur: Rig = { ...STATES.select };
  let baseExcite = STATES.select.excite;
  let burst = 0;

  const update = (dt: number, time: number): void => {
    const target = STATES[state];
    const k = 1 - Math.exp(-2.5 * dt);
    for (const f of RIG_FIELDS) cur[f] += (target[f] - cur[f]) * k;
    key.intensity = cur.key;
    hemi.intensity = cur.hemi;
    fill.intensity = cur.fill;
    rimRed.intensity = cur.rimR;
    rimBlue.intensity = cur.rimB;
    spots.forEach((s, i) => {
      s.light.intensity = cur.spot;
      const auto = new THREE.Vector3(Math.sin(time * 0.45 + i * 2.1) * 9, 0, Math.cos(time * 0.33 + i * 1.3) * 9);
      const want = s.aim ?? auto;
      s.cur.lerp(want, 1 - Math.exp(-3 * dt));
      s.light.target.position.copy(s.cur);
      s.cone.lookAt(s.cur);
      s.cone.rotateX(-Math.PI / 2);
      const mat = s.cone.material;
      if (mat instanceof THREE.MeshBasicMaterial) mat.opacity = cur.haze * Math.min(1, s.light.intensity / 3);
      s.cone.visible = !lowFx && mat instanceof THREE.MeshBasicMaterial && mat.opacity > 0.002;
    });
    burst = Math.max(0, burst - dt * 0.6);
    uniforms.uTime.value = time;
    uniforms.uExcite.value = Math.min(1.2, Math.max(baseExcite, cur.excite) + burst);
    ribbonTex.offset.x = (time * 0.02) % 1;
    flashUniforms.uTime.value = time;
    // flashes: lots during entrances / knockouts / ceremony, a few during the fight
    const flashRate = state === 'walkout-red' || state === 'walkout-blue' || state === 'ceremony' || state === 'ko' ? 1 : state === 'stadium' || state === 'knockdown' ? 0.7 : 0.15;
    flashUniforms.uRate.value += (flashRate - flashUniforms.uRate.value) * k;
    flashes.visible = !lowFx;
  };
  let lowFx = lowPower;

  const setBoard = (top: string, bottom: string): void => {
    if (top === boardTop && bottom === boardBottom) return;
    boardTop = top;
    boardBottom = bottom;
    const next = canvasTexture(1024, 384, (g) => drawBoard(g, 1024, 384, top, bottom));
    stampEmblemOnTexture(next, 32, 84, 196);
    jumboMat.map = next;
    jumboMat.needsUpdate = true;
    boardTex.dispose();
    const idx = textures.indexOf(boardTex);
    if (idx >= 0) textures.splice(idx, 1);
    boardTex = next;
    textures.push(next);
  };

  update(0, 0);
  return {
    root,
    update,
    setLighting: (s) => {
      state = s;
      baseExcite = STATES[s].excite;
    },
    setExcitement: (level) => {
      baseExcite = Math.max(0, Math.min(1, level));
    },
    cheer: (amount) => {
      burst = Math.min(1, burst + amount);
    },
    setBoard,
    aimSpots: (a, b) => {
      const sa = spots[0];
      const sb = spots[1];
      if (sa) sa.aim = a ? a.clone() : null;
      if (sb) sb.aim = b ? b.clone() : null;
    },
    crowdCount: count,
    setLowEffects: (on: boolean) => {
      lowFx = on;
      crowd.count = on ? Math.ceil(count / 2) : count;
      for (const sp of spots) sp.cone.visible = false;
    },
    lighting: () => state,
    dispose: () => {
      key.shadow.map?.dispose();
      for (const t of textures) t.dispose();
      coneGeo.dispose();
      flashGeo.dispose();
      flashMat.dispose();
      crowd.dispose();
      disposeObject(root);
      root.removeFromParent();
    },
  };
};
