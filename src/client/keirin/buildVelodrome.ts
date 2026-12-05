import * as THREE from 'three';
import { KEIRIN_CONFIG } from './config.ts';
import type { KeirinConfig } from './types.ts';
import { sampleVelodromeTrack } from './velodromeMath.ts';

export type VelodromeResources = {
  root: THREE.Group;
  updateShadowFocus: (worldX: number, worldZ: number) => void;
  dispose: () => void;
};

type Tracker = {
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
  textures: THREE.Texture[];
};

const createTimberTexture = (tracker: Tracker): THREE.CanvasTexture => {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#c89b62';
    ctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 8) {
      ctx.fillStyle = y % 16 === 0 ? '#be8f55' : '#d2a66d';
      ctx.fillRect(0, y, 256, 7);
      ctx.fillStyle = 'rgba(62, 39, 18, 0.22)';
      ctx.fillRect(0, y + 7, 256, 1);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(36, 4);
  tex.colorSpace = THREE.SRGBColorSpace;
  tracker.textures.push(tex);
  return tex;
};

const createFinishTexture = (tracker: Tracker): THREE.CanvasTexture => {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 4; c++) {
        ctx.fillStyle = (r + c) % 2 === 0 ? '#f8fafc' : '#0f172a';
        ctx.fillRect(c * 32, r * 16, 32, 16);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tracker.textures.push(tex);
  return tex;
};

const buildBankedStripGeometry = (
  uStart: number,
  uEnd: number,
  sSegments: number,
  uSegments: number,
  cfg: KeirinConfig,
  yOffset = 0,
  tracker?: Tracker
): THREE.BufferGeometry => {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= sSegments; i++) {
    const s = (i / sSegments) * cfg.lapLengthMeters;
    const uCoord = i / sSegments;
    for (let j = 0; j <= uSegments; j++) {
      const t = j / uSegments;
      const lane = uStart + (uEnd - uStart) * t;
      const pose = sampleVelodromeTrack(s, lane, cfg);
      positions.push(
        pose.x + pose.upX * yOffset,
        pose.y + pose.upY * yOffset,
        pose.z + pose.upZ * yOffset
      );
      uvs.push(uCoord, t);
    }
  }

  const rowVerts = uSegments + 1;
  for (let i = 0; i < sSegments; i++) {
    for (let j = 0; j < uSegments; j++) {
      const a = i * rowVerts + j;
      const b = (i + 1) * rowVerts + j;
      const c = (i + 1) * rowVerts + (j + 1);
      const d = i * rowVerts + (j + 1);
      indices.push(a, b, d, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  if (tracker) tracker.geometries.push(geo);
  return geo;
};

const buildOvalWallLine = (
  lane: number,
  height: number,
  sSegments: number,
  cfg: KeirinConfig,
  tracker: Tracker
): THREE.BufferGeometry => {
  const positions: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= sSegments; i++) {
    const s = (i / sSegments) * cfg.lapLengthMeters;
    const pose = sampleVelodromeTrack(s, lane, cfg);
    positions.push(pose.x, pose.y, pose.z);
    positions.push(
      pose.x + pose.upX * height,
      pose.y + pose.upY * height,
      pose.z + pose.upZ * height
    );
  }

  for (let i = 0; i < sSegments; i++) {
    const a = i * 2;
    const b = i * 2 + 1;
    const c = (i + 1) * 2;
    const d = (i + 1) * 2 + 1;
    indices.push(a, c, b, c, d, b);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  tracker.geometries.push(geo);
  return geo;
};

/**
 * Temporary playable indoor banked velodrome reusing track geometry math directly
 * so cyclists remain grounded at every lane and curve banking angle.
 */
export const buildVelodrome = (
  cfg: KeirinConfig = KEIRIN_CONFIG
): VelodromeResources => {
  const tracker: Tracker = {
    geometries: [],
    materials: [],
    textures: [],
  };
  const root = new THREE.Group();
  const segments = 128;

  // 1. Timber racing surface (0 .. 7.2m)
  const woodTex = createTimberTexture(tracker);
  const woodMat = new THREE.MeshStandardMaterial({
    map: woodTex,
    roughness: 0.58,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });
  tracker.materials.push(woodMat);
  const trackGeo = buildBankedStripGeometry(
    0,
    cfg.trackWidthMeters,
    segments,
    6,
    cfg,
    0,
    tracker
  );
  const trackMesh = new THREE.Mesh(trackGeo, woodMat);
  trackMesh.receiveShadow = true;
  root.add(trackMesh);

  // 2. Blue Cote d'Azur inner apron (-2.2 .. 0m)
  const apronMat = new THREE.MeshStandardMaterial({
    color: 0x1d4ed8,
    roughness: 0.65,
    side: THREE.DoubleSide,
  });
  tracker.materials.push(apronMat);
  const apronGeo = buildBankedStripGeometry(
    -2.2,
    0.02,
    segments,
    2,
    cfg,
    -0.004,
    tracker
  );
  const apronMesh = new THREE.Mesh(apronGeo, apronMat);
  apronMesh.receiveShadow = true;
  root.add(apronMesh);

  // 3. Official Track Markings: Black Sprinter Line, Red Measurement Line, Blue Stayer Line
  const addLineStrip = (uMid: number, halfW: number, colorHex: number, yOff: number) => {
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      side: THREE.DoubleSide,
    });
    tracker.materials.push(mat);
    const geo = buildBankedStripGeometry(
      uMid - halfW,
      uMid + halfW,
      segments,
      1,
      cfg,
      yOff,
      tracker
    );
    root.add(new THREE.Mesh(geo, mat));
  };
  addLineStrip(0.35, 0.045, 0x090d16, 0.008);
  addLineStrip(1.05, 0.035, 0xdc2626, 0.008);
  addLineStrip(2.85, 0.04, 0x2563eb, 0.008);
  // 200m sprint marker band across home straight / bell zone
  const finishTex = createFinishTexture(tracker);
  const finishMat = new THREE.MeshBasicMaterial({
    map: finishTex,
    side: THREE.DoubleSide,
  });
  tracker.materials.push(finishMat);
  const finishPositions: number[] = [];
  const finishUvs: number[] = [];
  const finishIdx: number[] = [];
  for (let i = 0; i <= 1; i++) {
    const sPos = i === 0 ? -0.32 : 0.32;
    const pInner = sampleVelodromeTrack(sPos, -0.2, cfg);
    const pOuter = sampleVelodromeTrack(sPos, cfg.trackWidthMeters, cfg);
    finishPositions.push(
      pInner.x + pInner.upX * 0.014,
      pInner.y + pInner.upY * 0.014,
      pInner.z + pInner.upZ * 0.014,
      pOuter.x + pOuter.upX * 0.014,
      pOuter.y + pOuter.upY * 0.014,
      pOuter.z + pOuter.upZ * 0.014
    );
    finishUvs.push(i, 0, i, 1);
  }
  finishIdx.push(0, 2, 1, 2, 3, 1);
  const finishGeo = new THREE.BufferGeometry();
  finishGeo.setAttribute('position', new THREE.Float32BufferAttribute(finishPositions, 3));
  finishGeo.setAttribute('uv', new THREE.Float32BufferAttribute(finishUvs, 2));
  finishGeo.setIndex(finishIdx);
  finishGeo.computeVertexNormals();
  tracker.geometries.push(finishGeo);
  root.add(new THREE.Mesh(finishGeo, finishMat));

  // 4. Inner rail wall & outer barrier wall
  const innerRailMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.4,
    metalness: 0.3,
    side: THREE.DoubleSide,
  });
  const outerWallMat = new THREE.MeshStandardMaterial({
    color: 0x162030,
    roughness: 0.7,
    side: THREE.DoubleSide,
  });
  tracker.materials.push(innerRailMat, outerWallMat);
  root.add(
    new THREE.Mesh(
      buildOvalWallLine(-2.22, 0.9, segments, cfg, tracker),
      innerRailMat
    )
  );
  root.add(
    new THREE.Mesh(
      buildOvalWallLine(cfg.trackWidthMeters, 1.35, segments, cfg, tracker),
      outerWallMat
    )
  );

  // 5. Simple flat infield floor & temporary overhead roof trusses
  const infieldMat = new THREE.MeshStandardMaterial({
    color: 0x111924,
    roughness: 0.9,
  });
  tracker.materials.push(infieldMat);
  const infieldGeo = new THREE.PlaneGeometry(160, 120);
  tracker.geometries.push(infieldGeo);
  const infieldMesh = new THREE.Mesh(infieldGeo, infieldMat);
  infieldMesh.rotation.x = -Math.PI / 2;
  infieldMesh.position.y = -0.35;
  infieldMesh.receiveShadow = true;
  root.add(infieldMesh);

  // Arena perimeter dark backdrop ring + basic roof trusses
  const trussMat = new THREE.MeshBasicMaterial({ color: 0x1e293b });
  const lightBarMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
  tracker.materials.push(trussMat, lightBarMat);
  const trussGeo = new THREE.BoxGeometry(1.1, 0.7, 74);
  const lightGeo = new THREE.BoxGeometry(0.4, 0.25, 42);
  tracker.geometries.push(trussGeo, lightGeo);
  for (let i = -3; i <= 3; i++) {
    const xPos = i * 16;
    const beam = new THREE.Mesh(trussGeo, trussMat);
    beam.position.set(xPos, 17, 0);
    const bar = new THREE.Mesh(lightGeo, lightBarMat);
    bar.position.set(xPos, 16.4, 0);
    root.add(beam, bar);
  }

  // Finish gantry posts on home straight
  const gantryMat = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    roughness: 0.45,
  });
  tracker.materials.push(gantryMat);
  const startInner = sampleVelodromeTrack(0, -2.35, cfg);
  const startOuter = sampleVelodromeTrack(0, cfg.trackWidthMeters + 0.15, cfg);
  const postGeo = new THREE.BoxGeometry(0.3, 4.2, 0.3);
  tracker.geometries.push(postGeo);
  const p1 = new THREE.Mesh(postGeo, gantryMat);
  p1.position.set(startInner.x, startInner.y + 2.1, startInner.z);
  const p2 = new THREE.Mesh(postGeo, gantryMat);
  p2.position.set(startOuter.x, startOuter.y + 2.1, startOuter.z);
  root.add(p1, p2);

  // 6. Indoor arena lighting & pack-tracking directional light
  const hemi = new THREE.HemisphereLight(0xf1f5f9, 0x1e293b, 1.15);
  root.add(hemi);

  const mainLight = new THREE.DirectionalLight(0xfffbeb, 1.75);
  mainLight.castShadow = true;
  mainLight.shadow.mapSize.set(1024, 1024);
  mainLight.shadow.camera.near = 4;
  mainLight.shadow.camera.far = 75;
  mainLight.shadow.camera.left = -18;
  mainLight.shadow.camera.right = 18;
  mainLight.shadow.camera.top = 18;
  mainLight.shadow.camera.bottom = -18;
  mainLight.shadow.bias = -0.0005;
  root.add(mainLight);
  root.add(mainLight.target);

  const updateShadowFocus = (worldX: number, worldZ: number): void => {
    mainLight.position.set(worldX + 10, 26, worldZ + 12);
    mainLight.target.position.set(worldX, 0.5, worldZ);
    mainLight.target.updateMatrixWorld();
  };
  updateShadowFocus(0, cfg.turnRadiusMeters);

  const dispose = (): void => {
    for (const g of tracker.geometries) g.dispose();
    for (const m of tracker.materials) m.dispose();
    for (const t of tracker.textures) t.dispose();
  };

  return { root, updateShadowFocus, dispose };
};
