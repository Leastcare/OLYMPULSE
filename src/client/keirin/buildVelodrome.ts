import * as THREE from 'three';
import { KEIRIN_CONFIG } from './config.ts';
import type { KeirinConfig } from './types.ts';
import { sampleVelodromeTrack } from './velodromeMath.ts';
import { stampEmblemOnTexture } from '../three/brandCanvas.ts';

export type VelodromeResources = {
  root: THREE.Group;
  updateShadowFocus: (worldX: number, worldZ: number) => void;
  updateCrowd: (timeSec: number, excitement: number) => void;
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

  // 5. Infield floor, center presentation mat, stepped oval spectator stands, banners & roof
  const infieldMat = new THREE.MeshStandardMaterial({
    color: 0x101826,
    roughness: 0.88,
  });
  tracker.materials.push(infieldMat);
  const infieldGeo = new THREE.PlaneGeometry(170, 130);
  tracker.geometries.push(infieldGeo);
  const infieldMesh = new THREE.Mesh(infieldGeo, infieldMat);
  infieldMesh.rotation.x = -Math.PI / 2;
  infieldMesh.position.y = -0.35;
  infieldMesh.receiveShadow = true;
  root.add(infieldMesh);

  // Innerfield Olympic-style track carpet & center graphic band
  const centerMatGeo = new THREE.PlaneGeometry(38, 18);
  const infieldCarpetCanvas = document.createElement('canvas');
  infieldCarpetCanvas.width = 512;
  infieldCarpetCanvas.height = 256;
  const icCtx = infieldCarpetCanvas.getContext('2d');
  if (icCtx) {
    icCtx.fillStyle = '#0f2544';
    icCtx.fillRect(0, 0, 512, 256);
    icCtx.strokeStyle = '#38bdf8';
    icCtx.lineWidth = 6;
    icCtx.strokeRect(12, 12, 488, 232);
    icCtx.fillStyle = '#e5b842';
    icCtx.font = 'bold 42px sans-serif';
    icCtx.textAlign = 'center';
    icCtx.textBaseline = 'middle';
    icCtx.fillText('OLYMPULSE', 256, 108);
    icCtx.fillStyle = '#f8fafc';
    icCtx.font = 'bold 24px sans-serif';
    icCtx.fillText('VELODROME • KEIRIN 750M', 256, 158);
  }
  const carpetTex = new THREE.CanvasTexture(infieldCarpetCanvas);
  carpetTex.colorSpace = THREE.SRGBColorSpace;
  stampEmblemOnTexture(carpetTex, 22, 68, 120);
  tracker.textures.push(carpetTex);
  const carpetMat = new THREE.MeshStandardMaterial({
    map: carpetTex,
    roughness: 0.82,
  });
  tracker.materials.push(carpetMat);
  tracker.geometries.push(centerMatGeo);
  const carpetMesh = new THREE.Mesh(centerMatGeo, carpetMat);
  carpetMesh.rotation.x = -Math.PI / 2;
  carpetMesh.position.set(0, -0.32, 0);
  carpetMesh.receiveShadow = true;
  root.add(carpetMesh);

  // Continuous 6-tier oval grandstand surrounding the outer barrier wall (one merged mesh)
  const tierCount = 6;
  const standPositions: number[] = [];
  const standIndices: number[] = [];
  const standColors: number[] = [];
  const baseOuterLane = cfg.trackWidthMeters + 0.45;
  const stepDepth = 1.45;
  const stepRise = 0.72;
  let vertOffset = 0;

  for (let tier = 0; tier < tierCount; tier++) {
    const r0 = tier * stepDepth;
    const r1 = (tier + 1) * stepDepth;
    const h0 = 0.85 + tier * stepRise;
    const h1 = 0.85 + (tier + 1) * stepRise;
    const isAlt = tier % 2 === 0;
    const cr = isAlt ? 0.14 : 0.19;
    const cg = isAlt ? 0.2 : 0.27;
    const cb = isAlt ? 0.29 : 0.37;

    for (let i = 0; i <= segments; i++) {
      const s = (i / segments) * cfg.lapLengthMeters;
      const edge = sampleVelodromeTrack(s, baseOuterLane, cfg);
      const radLen = Math.hypot(edge.outwardX, edge.outwardZ) || 1;
      const rx = edge.outwardX / radLen;
      const rz = edge.outwardZ / radLen;
      const baseY = edge.y;

      // Riser bottom -> riser top -> tread back
      standPositions.push(
        edge.x + rx * r0, baseY + h0, edge.z + rz * r0,
        edge.x + rx * r0, baseY + h1, edge.z + rz * r0,
        edge.x + rx * r1, baseY + h1, edge.z + rz * r1
      );
      for (let k = 0; k < 3; k++) {
        standColors.push(cr, cg, cb);
      }
    }

    for (let i = 0; i < segments; i++) {
      const b0 = vertOffset + i * 3;
      const b1 = vertOffset + (i + 1) * 3;
      // Riser face (inward-facing)
      standIndices.push(b0, b1, b0 + 1, b1, b1 + 1, b0 + 1);
      // Tread face (upward-facing)
      standIndices.push(b0 + 1, b1 + 1, b0 + 2, b1 + 1, b1 + 2, b0 + 2);
    }
    vertOffset += (segments + 1) * 3;
  }

  const standsGeo = new THREE.BufferGeometry();
  standsGeo.setAttribute('position', new THREE.Float32BufferAttribute(standPositions, 3));
  standsGeo.setAttribute('color', new THREE.Float32BufferAttribute(standColors, 3));
  standsGeo.setIndex(standIndices);
  standsGeo.computeVertexNormals();
  tracker.geometries.push(standsGeo);

  const standsMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.85,
    side: THREE.DoubleSide,
  });
  tracker.materials.push(standsMat);
  root.add(new THREE.Mesh(standsGeo, standsMat));

  // Competition perimeter banner ribbon along the outer track wall
  const bannerCanvas = document.createElement('canvas');
  bannerCanvas.width = 512;
  bannerCanvas.height = 64;
  const bCtx = bannerCanvas.getContext('2d');
  if (bCtx) {
    bCtx.fillStyle = '#0b1220';
    bCtx.fillRect(0, 0, 512, 64);
    bCtx.fillStyle = '#f97316';
    bCtx.fillRect(0, 0, 512, 6);
    bCtx.fillStyle = '#38bdf8';
    bCtx.fillRect(0, 58, 512, 6);
    bCtx.fillStyle = '#f8fafc';
    bCtx.font = 'bold 21px sans-serif';
    bCtx.textAlign = 'center';
    bCtx.textBaseline = 'middle';
    bCtx.fillText('OLYMPULSE  •  KEIRIN 750M  •  VELODROME', 256, 33);
  }
  const bannerTex = new THREE.CanvasTexture(bannerCanvas);
  bannerTex.wrapS = THREE.RepeatWrapping;
  bannerTex.wrapT = THREE.ClampToEdgeWrapping;
  bannerTex.repeat.set(14, 1);
  bannerTex.colorSpace = THREE.SRGBColorSpace;
  tracker.textures.push(bannerTex);

  const bannerPositions: number[] = [];
  const bannerUvs: number[] = [];
  const bannerIndices: number[] = [];
  for (let i = 0; i <= segments; i++) {
    const s = (i / segments) * cfg.lapLengthMeters;
    const edge = sampleVelodromeTrack(s, cfg.trackWidthMeters - 0.03, cfg);
    const u = 1 - i / segments;
    bannerPositions.push(
      edge.x + edge.upX * 0.45, edge.y + edge.upY * 0.45, edge.z + edge.upZ * 0.45,
      edge.x + edge.upX * 1.28, edge.y + edge.upY * 1.28, edge.z + edge.upZ * 1.28
    );
    bannerUvs.push(u, 0, u, 1);
  }
  for (let i = 0; i < segments; i++) {
    const a = i * 2;
    const b = i * 2 + 1;
    const c = (i + 1) * 2;
    const d = (i + 1) * 2 + 1;
    bannerIndices.push(a, c, b, c, d, b);
  }
  const bannerGeo = new THREE.BufferGeometry();
  bannerGeo.setAttribute('position', new THREE.Float32BufferAttribute(bannerPositions, 3));
  bannerGeo.setAttribute('uv', new THREE.Float32BufferAttribute(bannerUvs, 2));
  bannerGeo.setIndex(bannerIndices);
  bannerGeo.computeVertexNormals();
  tracker.geometries.push(bannerGeo);
  const bannerMat = new THREE.MeshBasicMaterial({ map: bannerTex, side: THREE.DoubleSide });
  tracker.materials.push(bannerMat);
  root.add(new THREE.Mesh(bannerGeo, bannerMat));

  // Instanced Crowd Spectators (3 human-silhouette wave batches for cheap GPU instancing + zero per-frame matrix math)
  const specTorso = new THREE.CylinderGeometry(0.14, 0.19, 0.48, 7);
  specTorso.translate(0, 0.24, 0);
  const specHead = new THREE.SphereGeometry(0.11, 7, 6);
  specHead.translate(0, 0.59, 0);
  const cPos: number[] = [];
  const cNorm: number[] = [];
  const cIdx: number[] = [];
  let cOff = 0;
  for (const part of [specTorso, specHead]) {
    const pa = part.getAttribute('position');
    const na = part.getAttribute('normal');
    const ia = part.getIndex();
    for (let i = 0; i < pa.count; i++) {
      cPos.push(pa.getX(i), pa.getY(i), pa.getZ(i));
      cNorm.push(na.getX(i), na.getY(i), na.getZ(i));
    }
    if (ia) {
      for (let i = 0; i < ia.count; i++) cIdx.push(ia.getX(i) + cOff);
    }
    cOff += pa.count;
    part.dispose();
  }
  const crowdGeo = new THREE.BufferGeometry();
  crowdGeo.setAttribute('position', new THREE.Float32BufferAttribute(cPos, 3));
  crowdGeo.setAttribute('normal', new THREE.Float32BufferAttribute(cNorm, 3));
  crowdGeo.setIndex(cIdx);
  tracker.geometries.push(crowdGeo);
  const crowdMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  tracker.materials.push(crowdMat);

  const crowdPalette = [
    new THREE.Color(0x1e293b),
    new THREE.Color(0x334155),
    new THREE.Color(0x475569),
    new THREE.Color(0x0f766e),
    new THREE.Color(0x1d4ed8),
    new THREE.Color(0x9a3412),
    new THREE.Color(0xcbd5e1),
    new THREE.Color(0x991b1b),
    new THREE.Color(0x64748b),
  ];

  const batchSpots: { x: number; y: number; z: number; yaw: number; color: THREE.Color }[][] = [[], [], []];
  const seatsPerTier = 96;
  for (let tier = 0; tier < tierCount; tier++) {
    const rMid = tier * stepDepth + stepDepth * 0.55;
    const hSeat = 0.85 + (tier + 1) * stepRise;
    for (let idx = 0; idx < seatsPerTier; idx++) {
      // Pseudo-random deterministic skip so crowd feels organic rather than robotic grid
      const hash = ((tier * 131 + idx * 37) % 17);
      if (hash === 0 || hash === 7) continue;
      const s = ((idx + (tier % 2) * 0.45) / seatsPerTier) * cfg.lapLengthMeters;
      const edge = sampleVelodromeTrack(s, baseOuterLane, cfg);
      const radLen = Math.hypot(edge.outwardX, edge.outwardZ) || 1;
      const rx = edge.outwardX / radLen;
      const rz = edge.outwardZ / radLen;
      const yaw = Math.atan2(-rx, -rz);
      const batchIdx = (tier + idx) % 3;
      const col = crowdPalette[(tier * 13 + idx * 5) % crowdPalette.length] ?? crowdPalette[0];
      if (col) {
        batchSpots[batchIdx]?.push({
          x: edge.x + rx * rMid,
          y: edge.y + hSeat,
          z: edge.z + rz * rMid,
          yaw,
          color: col,
        });
      }
    }
  }

  const crowdBatches: THREE.InstancedMesh[] = [];
  const dummyObj = new THREE.Object3D();
  for (const spots of batchSpots) {
    if (spots.length === 0) continue;
    const inst = new THREE.InstancedMesh(crowdGeo, crowdMat, spots.length);
    for (let i = 0; i < spots.length; i++) {
      const sp = spots[i];
      if (!sp) continue;
      dummyObj.position.set(sp.x, sp.y, sp.z);
      dummyObj.rotation.set(0, sp.yaw, 0);
      const scaleH = 0.88 + ((i * 29) % 7) * 0.04;
      dummyObj.scale.set(1, scaleH, 1);
      dummyObj.updateMatrix();
      inst.setMatrixAt(i, dummyObj.matrix);
      inst.setColorAt(i, sp.color);
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    root.add(inst);
    crowdBatches.push(inst);
  }

  // Arena perimeter dark backdrop ring + basic roof trusses
  const trussMat = new THREE.MeshBasicMaterial({ color: 0x1e293b });
  const lightBarMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
  tracker.materials.push(trussMat, lightBarMat);
  const trussGeo = new THREE.BoxGeometry(1.1, 0.7, 86);
  const lightGeo = new THREE.BoxGeometry(0.45, 0.25, 52);
  tracker.geometries.push(trussGeo, lightGeo);
  for (let i = -3; i <= 3; i++) {
    const xPos = i * 16;
    const beam = new THREE.Mesh(trussGeo, trussMat);
    beam.position.set(xPos, 17, 0);
    const bar = new THREE.Mesh(lightGeo, lightBarMat);
    bar.position.set(xPos, 16.4, 0);
    root.add(beam, bar);
  }

  // Finish gantry posts + overhead competition bridge on home straight
  const gantryMat = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    roughness: 0.45,
  });
  tracker.materials.push(gantryMat);
  const startInner = sampleVelodromeTrack(0, -2.35, cfg);
  const startOuter = sampleVelodromeTrack(0, cfg.trackWidthMeters + 0.15, cfg);
  const postGeo = new THREE.BoxGeometry(0.3, 4.4, 0.3);
  tracker.geometries.push(postGeo);
  const p1 = new THREE.Mesh(postGeo, gantryMat);
  p1.position.set(startInner.x, startInner.y + 2.2, startInner.z);
  const p2 = new THREE.Mesh(postGeo, gantryMat);
  p2.position.set(startOuter.x, startOuter.y + 2.2, startOuter.z);

  const bridgeCanvas = document.createElement('canvas');
  bridgeCanvas.width = 512;
  bridgeCanvas.height = 96;
  const brCtx = bridgeCanvas.getContext('2d');
  if (brCtx) {
    brCtx.fillStyle = '#0b1220';
    brCtx.fillRect(0, 0, 512, 96);
    brCtx.fillStyle = '#f97316';
    brCtx.fillRect(0, 0, 512, 10);
    brCtx.fillStyle = '#d4a72c';
    brCtx.fillRect(0, 86, 512, 10);
    brCtx.fillStyle = '#f8fafc';
    brCtx.font = 'bold 38px sans-serif';
    brCtx.textAlign = 'center';
    brCtx.textBaseline = 'middle';
    brCtx.fillText('OLYMPULSE • KEIRIN FINAL', 256, 48);
  }
  const bridgeTex = new THREE.CanvasTexture(bridgeCanvas);
  bridgeTex.colorSpace = THREE.SRGBColorSpace;
  stampEmblemOnTexture(bridgeTex, 14, 18, 60);
  tracker.textures.push(bridgeTex);
  const bridgeMat = new THREE.MeshBasicMaterial({ map: bridgeTex });
  tracker.materials.push(bridgeMat);
  const spanLen = Math.hypot(startOuter.x - startInner.x, startOuter.z - startInner.z) + 0.4;
  const bridgeGeo = new THREE.BoxGeometry(0.32, 0.85, spanLen);
  tracker.geometries.push(bridgeGeo);
  const bridge = new THREE.Mesh(bridgeGeo, bridgeMat);
  bridge.position.set(
    (startInner.x + startOuter.x) * 0.5,
    Math.max(startInner.y, startOuter.y) + 3.9,
    (startInner.z + startOuter.z) * 0.5
  );
  root.add(p1, p2, bridge);

  // 6. Indoor arena lighting & pack-tracking directional light
  const hemi = new THREE.HemisphereLight(0xf1f5f9, 0x1e293b, 1.22);
  root.add(hemi);

  const mainLight = new THREE.DirectionalLight(0xfffbeb, 1.82);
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

  const updateCrowd = (timeSec: number, excitement: number): void => {
    const amp = 0.04 + Math.min(1, Math.max(0, excitement)) * 0.14;
    const speed = 3.2 + excitement * 4.0;
    for (let i = 0; i < crowdBatches.length; i++) {
      const batch = crowdBatches[i];
      if (batch) {
        batch.position.y = Math.abs(Math.sin(timeSec * speed + i * 1.4)) * amp;
      }
    }
  };

  const dispose = (): void => {
    for (const g of tracker.geometries) g.dispose();
    for (const m of tracker.materials) m.dispose();
    for (const t of tracker.textures) t.dispose();
  };

  return { root, updateShadowFocus, updateCrowd, dispose };
};
