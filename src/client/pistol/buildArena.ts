import * as THREE from 'three';
import { stampEmblemOnTexture } from '../three/brandCanvas.ts';

/**
 * Indoor Olympic shooting hall (procedural, no external assets) around the
 * existing 25 m range. Everything is outside the fixed aiming frustum
 * (camera (0, 1.55, 1) looking -Z with a 14° telephoto FOV), so nothing here
 * can block aiming or touch hit registration, which is pure maths anyway.
 *
 *   - hall shell: floor (competition area + concourse), concrete side/rear
 *     walls with banner bands, dark roof
 *   - roof trusses (instanced chords + struts) and light rigs with emissive
 *     fixtures (visible light sources) + a few real lights
 *   - tiered spectator stands behind the firing line and along both sides,
 *     with an instanced crowd (varied colours, idle bob, cheer on demand)
 *   - lane separators at the firing line, side baffles along the range,
 *     a videoboard above the targets
 * Draw calls stay low: repeated parts are InstancedMesh.
 */

export const HALL = {
  halfWidth: 12,
  front: 14,
  back: -28,
  roofY: 13,
} as const;

export type Arena = {
  root: THREE.Group;
  /** Shadow-casting key light over the firing line (shadow map set up by the controller). */
  keyLight: THREE.DirectionalLight;
  /** Crowd idle motion; excitement 0..1 makes the crowd bounce (results/celebration). */
  update: (timeSec: number, excitement: number) => void;
  dispose: () => void;
};

const canvasTexture = (
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D) => void,
  repeat?: [number, number]
): THREE.CanvasTexture => {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    draw(ctx);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat[0], repeat[1]);
  }
  return tex;
};

/** Deterministic PRNG so the crowd layout is stable between sessions. */
const rng = (seed: number) => {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
};

export const buildArena = (): Arena => {
  const root = new THREE.Group();
  root.name = 'Arena';
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };
  const W = HALL.halfWidth * 2;
  const L = HALL.front - HALL.back;
  const midZ = (HALL.front + HALL.back) / 2;

  // ---------------------------------------------------------------- floor
  const floorTex = track(
    canvasTexture(
      512,
      512,
      (ctx) => {
        ctx.fillStyle = '#4a5160';
        ctx.fillRect(0, 0, 512, 512);
        ctx.strokeStyle = 'rgba(255,255,255,0.05)';
        ctx.lineWidth = 2;
        for (let i = 0; i <= 512; i += 64) {
          ctx.beginPath();
          ctx.moveTo(i, 0);
          ctx.lineTo(i, 512);
          ctx.moveTo(0, i);
          ctx.lineTo(512, i);
          ctx.stroke();
        }
      },
      [W / 4, L / 4]
    )
  );
  const floor = new THREE.Mesh(
    track(new THREE.PlaneGeometry(W, L)),
    track(
      new THREE.MeshStandardMaterial({
        map: floorTex,
        roughness: 0.85,
        metalness: 0.05,
      })
    )
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, -0.002, midZ);
  floor.receiveShadow = true;
  root.add(floor);

  // Competition area (range) floor: blue sports surface with lane lines.
  const rangeTex = track(
    canvasTexture(512, 256, (ctx) => {
      ctx.fillStyle = '#2b4a7a';
      ctx.fillRect(0, 0, 512, 256);
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      for (let i = 1; i < 8; i += 1) {
        ctx.fillRect((i * 512) / 8 - 1, 0, 2, 256);
      }
    })
  );
  const rangeFloor = new THREE.Mesh(
    track(new THREE.PlaneGeometry(11.6, 30)),
    track(
      new THREE.MeshStandardMaterial({
        map: rangeTex,
        roughness: 0.6,
        metalness: 0.05,
      })
    )
  );
  rangeFloor.rotation.x = -Math.PI / 2;
  rangeFloor.position.set(0, 0.001, -12.5);
  rangeFloor.receiveShadow = true;
  root.add(rangeFloor);

  // ---------------------------------------------------------------- walls
  const wallTex = track(
    canvasTexture(
      512,
      512,
      (ctx) => {
        ctx.fillStyle = '#757e8e';
        ctx.fillRect(0, 0, 512, 512);
        // Dark acoustic lower panel + architectural concrete seams
        ctx.fillStyle = '#333b4a';
        ctx.fillRect(0, 340, 512, 172);
        ctx.fillStyle = '#525c6e';
        ctx.fillRect(0, 334, 512, 8);
        ctx.strokeStyle = 'rgba(20,25,34,0.45)';
        ctx.lineWidth = 3;
        for (let y = 0; y <= 512; y += 128) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(512, y);
          ctx.stroke();
        }
        for (let x = 0; x <= 512; x += 256) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, 512);
          ctx.stroke();
        }
      },
      [L / 6, HALL.roofY / 6]
    )
  );
  const wallMat = track(
    new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.9 })
  );
  for (const side of [-1, 1]) {
    const wall = new THREE.Mesh(
      track(new THREE.PlaneGeometry(L, HALL.roofY)),
      wallMat
    );
    wall.rotation.y = -side * (Math.PI / 2);
    wall.position.set(side * HALL.halfWidth, HALL.roofY / 2, midZ);
    root.add(wall);
  }
  const rearTex = wallTex.clone();
  rearTex.repeat.set(W / 6, HALL.roofY / 6);
  rearTex.needsUpdate = true;
  track(rearTex);
  const rearMat = track(
    new THREE.MeshStandardMaterial({ map: rearTex, roughness: 0.9 })
  );
  for (const [z, rotY] of [
    [HALL.back, 0],
    [HALL.front, Math.PI],
  ] as const) {
    const wall = new THREE.Mesh(
      track(new THREE.PlaneGeometry(W, HALL.roofY)),
      rearMat
    );
    wall.position.set(0, HALL.roofY / 2, z);
    wall.rotation.y = rotY;
    root.add(wall);
  }
  // Coloured event bands on the side walls (original OLYMPULSE colours).
  const bandMat = track(new THREE.MeshBasicMaterial({ color: 0xf97316 }));
  const band2Mat = track(new THREE.MeshBasicMaterial({ color: 0x1d4ed8 }));
  for (const side of [-1, 1]) {
    for (const [y, h, mat] of [
      [8.6, 0.5, bandMat],
      [9.15, 0.2, band2Mat],
    ] as const) {
      const band = new THREE.Mesh(track(new THREE.PlaneGeometry(L, h)), mat);
      band.rotation.y = -side * (Math.PI / 2);
      band.position.set(side * (HALL.halfWidth - 0.02), y, midZ);
      root.add(band);
    }
  }

  // ---------------------------------------------------------------- roof + trusses
  const roof = new THREE.Mesh(
    track(new THREE.PlaneGeometry(W, L)),
    track(new THREE.MeshStandardMaterial({ color: 0x2a303b, roughness: 1 }))
  );
  roof.rotation.x = Math.PI / 2;
  roof.position.set(0, HALL.roofY, midZ);
  root.add(roof);

  const steelMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x9aa3b0,
      roughness: 0.5,
      metalness: 0.6,
    })
  );
  const trussZs: number[] = [];
  for (let z = HALL.back + 2; z <= HALL.front - 1; z += 4) {
    trussZs.push(z);
  }
  const chordGeo = track(new THREE.BoxGeometry(W, 0.18, 0.18));
  const chords = new THREE.InstancedMesh(
    chordGeo,
    steelMat,
    trussZs.length * 2
  );
  const strutGeo = track(new THREE.BoxGeometry(0.08, 1.3, 0.08));
  const strutsPerTruss = 13;
  const struts = new THREE.InstancedMesh(
    strutGeo,
    steelMat,
    trussZs.length * strutsPerTruss
  );
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s1 = new THREE.Vector3(1, 1, 1);
  trussZs.forEach((z, i) => {
    chords.setMatrixAt(i * 2, m.makeTranslation(0, HALL.roofY - 0.3, z));
    chords.setMatrixAt(i * 2 + 1, m.makeTranslation(0, HALL.roofY - 1.6, z));
    for (let k = 0; k < strutsPerTruss; k += 1) {
      const x = -HALL.halfWidth + 1 + (k * (W - 2)) / (strutsPerTruss - 1);
      q.setFromAxisAngle(new THREE.Vector3(0, 0, 1), k % 2 === 0 ? 0.5 : -0.5);
      m.compose(new THREE.Vector3(x, HALL.roofY - 0.95, z), q, s1);
      struts.setMatrixAt(i * strutsPerTruss + k, m);
    }
  });
  root.add(chords, struts);
  // Longitudinal purlins.
  const purlinGeo = track(new THREE.BoxGeometry(0.14, 0.14, L));
  const purlins = new THREE.InstancedMesh(purlinGeo, steelMat, 5);
  [-8, -4, 0, 4, 8].forEach((x, i) =>
    purlins.setMatrixAt(i, m.makeTranslation(x, HALL.roofY - 1.6, midZ))
  );
  root.add(purlins);

  // Light rigs: emissive fixtures hanging under each truss (visible sources).
  const fixtureGeo = track(new THREE.BoxGeometry(0.9, 0.18, 0.5));
  const fixtureMat = track(new THREE.MeshBasicMaterial({ color: 0xf4f7ff }));
  const fixtureXs = [-9, -5.5, -2, 2, 5.5, 9];
  const fixtures = new THREE.InstancedMesh(
    fixtureGeo,
    fixtureMat,
    trussZs.length * fixtureXs.length
  );
  const housingGeo = track(new THREE.BoxGeometry(1.0, 0.25, 0.6));
  const housingMat = track(
    new THREE.MeshStandardMaterial({ color: 0x1f242d, roughness: 0.6 })
  );
  const housings = new THREE.InstancedMesh(
    housingGeo,
    housingMat,
    trussZs.length * fixtureXs.length
  );
  trussZs.forEach((z, i) =>
    fixtureXs.forEach((x, j) => {
      fixtures.setMatrixAt(
        i * fixtureXs.length + j,
        m.makeTranslation(x, HALL.roofY - 1.95, z)
      );
      housings.setMatrixAt(
        i * fixtureXs.length + j,
        m.makeTranslation(x, HALL.roofY - 1.82, z)
      );
    })
  );
  root.add(housings, fixtures);

  // ---------------------------------------------------------------- lighting
  root.add(new THREE.HemisphereLight(0xe8eeff, 0x3a3f4a, 1.6));
  const keyLight = new THREE.DirectionalLight(0xfff4e6, 1.6);
  keyLight.position.set(3, 11, 6);
  keyLight.target.position.set(0, 0, -1);
  root.add(keyLight, keyLight.target);
  const standFill = new THREE.DirectionalLight(0xdfe6ff, 0.7);
  standFill.position.set(0, 9, -14);
  standFill.target.position.set(0, 2, 8);
  root.add(standFill, standFill.target);

  // ---------------------------------------------------------------- stands + crowd
  const seatMat = track(
    new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.7 })
  );
  const stepGeo = track(new THREE.BoxGeometry(1, 1, 1));
  type Stand = {
    origin: THREE.Vector3;
    along: THREE.Vector3;
    up: THREE.Vector3;
    back: THREE.Vector3;
    length: number;
    rows: number;
  };
  const stands: Stand[] = [
    // Behind the firing line, facing downrange (-Z).
    {
      origin: new THREE.Vector3(0, 0, 4.2),
      along: new THREE.Vector3(1, 0, 0),
      up: new THREE.Vector3(0, 1, 0),
      back: new THREE.Vector3(0, 0, 1),
      length: 21,
      rows: 8,
    },
    // Side stands along the range, facing the lanes.
    {
      origin: new THREE.Vector3(-7.2, 0, -10),
      along: new THREE.Vector3(0, 0, 1),
      up: new THREE.Vector3(0, 1, 0),
      back: new THREE.Vector3(-1, 0, 0),
      length: 22,
      rows: 5,
    },
    {
      origin: new THREE.Vector3(7.2, 0, -10),
      along: new THREE.Vector3(0, 0, 1),
      up: new THREE.Vector3(0, 1, 0),
      back: new THREE.Vector3(1, 0, 0),
      length: 22,
      rows: 5,
    },
  ];
  const ROW_DEPTH = 0.85;
  const ROW_RISE = 0.5;
  const totalSteps = stands.reduce((n, st) => n + st.rows, 0);
  const steps = new THREE.InstancedMesh(stepGeo, seatMat, totalSteps);
  steps.receiveShadow = true;
  const seats: { pos: THREE.Vector3; facing: number }[] = [];
  const rand = rng(2012);
  let stepIndex = 0;
  for (const st of stands) {
    const facing = Math.atan2(-st.back.x, -st.back.z);
    for (let r = 0; r < st.rows; r += 1) {
      const h = 0.45 + r * ROW_RISE;
      const centre = st.origin
        .clone()
        .addScaledVector(st.back, r * ROW_DEPTH + ROW_DEPTH / 2);
      const scale = new THREE.Vector3(
        Math.abs(st.along.x) * st.length + Math.abs(st.back.x) * ROW_DEPTH,
        h,
        Math.abs(st.along.z) * st.length + Math.abs(st.back.z) * ROW_DEPTH
      );
      m.compose(centre.clone().setY(h / 2), q.identity(), scale);
      steps.setMatrixAt(stepIndex, m);
      stepIndex += 1;
      for (let a = -st.length / 2 + 0.35; a < st.length / 2 - 0.3; a += 0.62) {
        if (rand() < 0.22) {
          continue; // empty seats
        }
        seats.push({
          pos: centre
            .clone()
            .addScaledVector(st.along, a + (rand() - 0.5) * 0.08)
            .setY(h),
          facing,
        });
      }
    }
  }
  root.add(steps);

  // Crowd: body + head instances with per-instance shirt / skin colours.
  const bodyGeo = track(new THREE.BoxGeometry(0.42, 0.62, 0.3));
  const headGeo = track(new THREE.SphereGeometry(0.12, 10, 8));
  const bodyMat = track(new THREE.MeshStandardMaterial({ roughness: 0.85 }));
  const headMat = track(new THREE.MeshStandardMaterial({ roughness: 0.7 }));
  const bodies = new THREE.InstancedMesh(bodyGeo, bodyMat, seats.length);
  const heads = new THREE.InstancedMesh(headGeo, headMat, seats.length);
  const shirt = [
    0xf97316, 0x2563eb, 0xffffff, 0xdc2626, 0x16a34a, 0xeab308, 0x7c3aed,
    0x0f172a, 0x64748b, 0xdb2777,
  ];
  const skin = [0xf1c27d, 0xe0ac69, 0xc68642, 0x8d5524, 0xffdbac, 0x6b4423];
  const color = new THREE.Color();
  const phase = new Float32Array(seats.length);
  seats.forEach((_seat, i) => {
    bodies.setColorAt(
      i,
      color.setHex(shirt[Math.floor(rand() * shirt.length)] ?? 0xffffff)
    );
    heads.setColorAt(
      i,
      color.setHex(skin[Math.floor(rand() * skin.length)] ?? 0xf1c27d)
    );
    phase[i] = rand() * Math.PI * 2;
  });
  const placeCrowd = (timeSec: number, excitement: number): void => {
    seats.forEach((seat, i) => {
      const p = phase[i] ?? 0;
      const bob =
        0.015 * Math.sin(timeSec * 1.3 + p) +
        excitement * Math.max(0, Math.sin(timeSec * 7 + p)) * 0.22;
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), seat.facing);
      m.compose(
        new THREE.Vector3(seat.pos.x, seat.pos.y + 0.31 + bob, seat.pos.z),
        q,
        s1
      );
      bodies.setMatrixAt(i, m);
      m.compose(
        new THREE.Vector3(seat.pos.x, seat.pos.y + 0.75 + bob, seat.pos.z),
        q,
        s1
      );
      heads.setMatrixAt(i, m);
    });
    bodies.instanceMatrix.needsUpdate = true;
    heads.instanceMatrix.needsUpdate = true;
  };
  placeCrowd(0, 0);
  root.add(bodies, heads);

  // ---------------------------------------------------------------- range infrastructure
  // Lane separators just downrange of the firing points (low: below the aiming arm).
  const sepGeo = track(new THREE.BoxGeometry(0.06, 1.05, 1.2));
  const sepMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.5,
      metalness: 0.3,
    })
  );
  const sepXs = [-5.875, -4.25, -2.625, -0.875, 0.875, 2.625, 4.25];
  const seps = new THREE.InstancedMesh(sepGeo, sepMat, sepXs.length);
  sepXs.forEach((x, i) =>
    seps.setMatrixAt(i, m.makeTranslation(x, 0.525, -1.0))
  );
  seps.castShadow = true;
  root.add(seps);
  // Firing-line shooters apron behind z = 0
  const apronMat = track(
    new THREE.MeshStandardMaterial({ color: 0x1b2230, roughness: 0.78 })
  );
  const apron = new THREE.Mesh(
    track(new THREE.PlaneGeometry(12.2, 2.8)),
    apronMat
  );
  apron.rotation.x = -Math.PI / 2;
  apron.position.set(0, 0.002, 1.45);
  apron.receiveShadow = true;
  root.add(apron);

  // Side baffles along the range with acoustic trim cap.
  const baffleGeo = track(new THREE.BoxGeometry(0.2, 1.2, 26));
  const baffleMat = track(
    new THREE.MeshStandardMaterial({ color: 0x3b4658, roughness: 0.75 })
  );
  for (const side of [-1, 1]) {
    const baffle = new THREE.Mesh(baffleGeo, baffleMat);
    baffle.position.set(side * 6.2, 0.6, -14);
    root.add(baffle);
  }
  // Vertical acoustic wall pilasters + side-wall range signage plaques
  const pilasterGeo = track(new THREE.BoxGeometry(0.28, 8.2, 0.36));
  const pilasterMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x2a3140,
      roughness: 0.65,
      metalness: 0.2,
    })
  );
  const pilasterZs = [-22, -16, -10, -4, 2, 8];
  const pilasters = new THREE.InstancedMesh(
    pilasterGeo,
    pilasterMat,
    pilasterZs.length * 2
  );
  pilasterZs.forEach((z, idx) => {
    pilasters.setMatrixAt(
      idx * 2,
      m.makeTranslation(-HALL.halfWidth + 0.14, 4.1, z)
    );
    pilasters.setMatrixAt(
      idx * 2 + 1,
      m.makeTranslation(HALL.halfWidth - 0.14, 4.1, z)
    );
  });
  root.add(pilasters);

  const sideSignTex = track(
    canvasTexture(1024, 192, (ctx) => {
      ctx.fillStyle = '#090d14';
      ctx.fillRect(0, 0, 1024, 192);
      ctx.fillStyle = '#d4a72c';
      ctx.fillRect(0, 0, 1024, 10);
      ctx.fillStyle = '#f97316';
      ctx.fillRect(0, 182, 1024, 10);
      ctx.fillStyle = '#f8fafc';
      ctx.font = '800 54px Arial, Helvetica, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('25m FINALS HALL  •  SILENCE DURING SERIES', 512, 114);
    })
  );
  const sideSignMat = track(
    new THREE.MeshBasicMaterial({ map: sideSignTex })
  );
  const sideSignGeo = track(new THREE.PlaneGeometry(11.5, 2.15));
  for (const side of [-1, 1]) {
    const sign = new THREE.Mesh(sideSignGeo, sideSignMat);
    sign.rotation.y = -side * (Math.PI / 2);
    sign.position.set(side * (HALL.halfWidth - 0.05), 6.2, -12);
    root.add(sign);
  }
  // Videoboard above the target line.
  const boardTex = track(
    canvasTexture(1024, 384, (ctx) => {
      ctx.fillStyle = '#05070b';
      ctx.fillRect(0, 0, 1024, 384);
      ctx.fillStyle = '#f97316';
      ctx.fillRect(0, 0, 1024, 14);
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 88px Arial, Helvetica, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('OLYMPULSE', 610, 168);
      ctx.fillStyle = '#d4a72c';
      ctx.font = '700 48px Arial, Helvetica, sans-serif';
      ctx.fillText('25m RAPID FIRE PISTOL', 610, 268);
    })
  );
  stampEmblemOnTexture(boardTex, 48, 106, 176);
  const board = new THREE.Mesh(
    track(new THREE.PlaneGeometry(10, 3.75)),
    track(new THREE.MeshBasicMaterial({ map: boardTex }))
  );
  board.position.set(0, 8.4, HALL.back + 0.32);
  root.add(board);
  const frame = new THREE.Mesh(
    track(new THREE.BoxGeometry(10.5, 4.2, 0.3)),
    housingMat
  );
  frame.position.set(0, 8.4, HALL.back + 0.15);
  root.add(frame);

  return {
    root,
    keyLight,
    update: (timeSec, excitement) => placeCrowd(timeSec, excitement),
    dispose: () => {
      for (const d of disposables) {
        d.dispose();
      }
      for (const inst of [
        chords,
        struts,
        purlins,
        fixtures,
        housings,
        steps,
        bodies,
        heads,
        seps,
        pilasters,
      ]) {
        inst.dispose();
      }
    },
  };
};
