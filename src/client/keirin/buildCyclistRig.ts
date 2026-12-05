import * as THREE from 'three';
import type {
  DernyState,
  KeirinRiderState,
  KeirinStatus,
  TrackWorldPose,
} from './types.ts';

export type CyclistRig = {
  riderId: string;
  root: THREE.Group;
  update: (
    rider: KeirinRiderState,
    trackPose: TrackWorldPose,
    dtSec?: number,
    raceStatus?: KeirinStatus
  ) => void;
  dispose: () => void;
};

export type DernyRig = {
  root: THREE.Group;
  update: (derny: DernyState, trackPose: TrackWorldPose, dtSec: number) => void;
  dispose: () => void;
};

const alignGroupToTrackPose = (
  group: THREE.Group,
  pose: TrackWorldPose,
  leanRad: number
): void => {
  group.position.set(pose.x, pose.y, pose.z);

  // Track frame axes before additional corner/steer lean around forward axis
  const forward = new THREE.Vector3(pose.tangentX, pose.tangentY, pose.tangentZ).normalize();
  const trackOut = new THREE.Vector3(pose.outwardX, pose.outwardY, pose.outwardZ).normalize();
  const trackUp = new THREE.Vector3(pose.upX, pose.upY, pose.upZ).normalize();

  // Compute extra dynamic lean relative to track surface normal (pure surface lean)
  const deltaLean = leanRad - pose.bankAngleRad;
  const rotMat = new THREE.Matrix4().makeBasis(forward, trackUp, trackOut);
  const extraQuat = new THREE.Quaternion().setFromAxisAngle(
    new THREE.Vector3(1, 0, 0),
    deltaLean
  );
  group.quaternion.setFromRotationMatrix(rotMat).multiply(extraQuat);
};

/**
 * Builds a temporary articulated procedural track cyclist and racing bicycle rig
 * using the athlete's team colors, skinsuit, helmet, spinning wheels, and pedalling legs.
 */
export const createTemporaryCyclistRig = (
  initialRider: KeirinRiderState
): CyclistRig => {
  const { primaryColor, secondaryColor, helmetColor } = initialRider.profile;
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };

  const root = new THREE.Group();
  const bikeGroup = new THREE.Group();
  root.add(bikeGroup);

  const frameMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: primaryColor,
      roughness: 0.35,
      metalness: 0.5,
    })
  );
  const darkMetalMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x111827,
      roughness: 0.45,
      metalness: 0.65,
    })
  );
  const discMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x0b0f17,
      roughness: 0.35,
      metalness: 0.45,
    })
  );
  const suitMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: primaryColor,
      roughness: 0.6,
    })
  );
  const accentMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: secondaryColor,
      roughness: 0.55,
    })
  );
  const skinMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xdca57a,
      roughness: 0.72,
    })
  );
  const helmetMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: helmetColor,
      roughness: 0.25,
      metalness: 0.2,
    })
  );

  // Wheels (local X = forward!)
  const wheelGeo = trackGeo(new THREE.CylinderGeometry(0.34, 0.34, 0.045, 20));
  wheelGeo.rotateX(Math.PI / 2);
  const rearWheel = new THREE.Mesh(wheelGeo, discMat);
  rearWheel.position.set(-0.5, 0.34, 0);
  rearWheel.castShadow = true;

  const frontRimGeo = trackGeo(new THREE.TorusGeometry(0.32, 0.025, 8, 22));
  const frontWheel = new THREE.Mesh(frontRimGeo, darkMetalMat);
  frontWheel.position.set(0.54, 0.34, 0);
  frontWheel.castShadow = true;
  bikeGroup.add(rearWheel, frontWheel);

  // Frame diamond tubes
  const tubeGeo = trackGeo(new THREE.BoxGeometry(0.62, 0.045, 0.045));
  const topTube = new THREE.Mesh(tubeGeo, frameMat);
  topTube.position.set(0.06, 0.78, 0);
  const seatTubeGeo = trackGeo(new THREE.BoxGeometry(0.045, 0.56, 0.045));
  const seatTube = new THREE.Mesh(seatTubeGeo, frameMat);
  seatTube.position.set(-0.14, 0.56, 0);
  seatTube.rotation.z = 0.28;
  const downTubeGeo = trackGeo(new THREE.BoxGeometry(0.68, 0.05, 0.05));
  const downTube = new THREE.Mesh(downTubeGeo, frameMat);
  downTube.position.set(0.14, 0.56, 0);
  downTube.rotation.z = 0.65;
  const stemGeo = trackGeo(new THREE.BoxGeometry(0.05, 0.52, 0.05));
  const fork = new THREE.Mesh(stemGeo, frameMat);
  fork.position.set(0.45, 0.58, 0);
  fork.rotation.z = -0.22;
  const barGeo = trackGeo(new THREE.BoxGeometry(0.12, 0.04, 0.42));
  const bars = new THREE.Mesh(barGeo, darkMetalMat);
  bars.position.set(0.44, 0.88, 0);
  const saddleGeo = trackGeo(new THREE.BoxGeometry(0.24, 0.045, 0.11));
  const saddle = new THREE.Mesh(saddleGeo, darkMetalMat);
  saddle.position.set(-0.22, 0.9, 0);
  bikeGroup.add(topTube, seatTube, downTube, fork, bars, saddle);

  // Crank pivot at bottom bracket (x = 0, y = 0.34) with true pedal platforms
  const crankRadius = 0.17;
  const crankGroup = new THREE.Group();
  crankGroup.position.set(0, 0.34, 0);
  const crankArmGeo = trackGeo(new THREE.BoxGeometry(0.035, crankRadius, 0.02));
  const leftCrank = new THREE.Mesh(crankArmGeo, darkMetalMat);
  leftCrank.position.set(0, crankRadius * 0.5, 0.09);
  const rightCrank = new THREE.Mesh(crankArmGeo, darkMetalMat);
  rightCrank.position.set(0, -crankRadius * 0.5, -0.09);
  const pedalGeo = trackGeo(new THREE.BoxGeometry(0.11, 0.024, 0.075));
  const leftPedal = new THREE.Mesh(pedalGeo, darkMetalMat);
  leftPedal.position.set(0, crankRadius, 0.125);
  const rightPedal = new THREE.Mesh(pedalGeo, darkMetalMat);
  rightPedal.position.set(0, -crankRadius, -0.125);
  crankGroup.add(leftCrank, rightCrank, leftPedal, rightPedal);
  bikeGroup.add(crankGroup);

  // Articulated cyclist upper body & limbs
  const hipsGroup = new THREE.Group();
  hipsGroup.position.set(-0.2, 0.9, 0);
  bikeGroup.add(hipsGroup);

  const pelvisMesh = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.22, 0.14, 0.26)),
    suitMat
  );
  hipsGroup.add(pelvisMesh);

  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(0.04, 0.06, 0);
  hipsGroup.add(torsoPivot);

  const torsoMesh = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.22, 0.48, 0.3)),
    suitMat
  );
  torsoMesh.position.set(0, 0.24, 0);
  torsoMesh.castShadow = true;
  const bibPanel = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.23, 0.22, 0.24)),
    accentMat
  );
  bibPanel.position.set(-0.01, 0.26, 0);
  torsoPivot.add(torsoMesh, bibPanel);

  // Head + aero helmet
  const headGroup = new THREE.Group();
  headGroup.position.set(0.04, 0.56, 0);
  const headSphere = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.105, 12, 10)),
    skinMat
  );
  const helmetShell = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.26, 0.14, 0.21)),
    helmetMat
  );
  helmetShell.position.set(-0.03, 0.05, 0);
  headGroup.add(headSphere, helmetShell);
  torsoPivot.add(headGroup);

  // Arms (left/right pivots on shoulders)
  const armGeo = trackGeo(new THREE.BoxGeometry(0.075, 0.48, 0.075));
  const leftArmPivot = new THREE.Group();
  leftArmPivot.position.set(0.05, 0.42, 0.17);
  const leftArm = new THREE.Mesh(armGeo, suitMat);
  leftArm.position.set(0, -0.22, 0);
  leftArmPivot.add(leftArm);

  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(0.05, 0.42, -0.17);
  const rightArm = new THREE.Mesh(armGeo, suitMat);
  rightArm.position.set(0, -0.22, 0);
  rightArmPivot.add(rightArm);
  torsoPivot.add(leftArmPivot, rightArmPivot);

  // Articulated legs (thigh + shin = 0.405m each for exact closed-loop pedal IK)
  const thighLen = 0.405;
  const shinLen = 0.405;
  const thighGeo = trackGeo(new THREE.BoxGeometry(0.11, thighLen, 0.1));
  const shinGeo = trackGeo(new THREE.BoxGeometry(0.08, shinLen, 0.08));

  const createLeg = (zSide: number) => {
    const hip = new THREE.Group();
    hip.position.set(0.02, -0.02, zSide * 0.11);
    const thigh = new THREE.Mesh(thighGeo, suitMat);
    thigh.position.set(0, -thighLen * 0.48, 0);
    thigh.castShadow = true;
    const knee = new THREE.Group();
    knee.position.set(0, -thighLen, 0);
    const shin = new THREE.Mesh(shinGeo, skinMat);
    shin.position.set(0, -shinLen * 0.48, 0);
    const shoe = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.16, 0.055, 0.085)),
      helmetMat
    );
    shoe.position.set(0.03, -shinLen + 0.01, 0);
    knee.add(shin, shoe);
    hip.add(thigh, knee);
    hipsGroup.add(hip);
    return { hip, knee, shoe };
  };

  const leftLeg = createLeg(1);
  const rightLeg = createLeg(-1);

  const solvePedalLegIk = (
    leg: { hip: THREE.Group; knee: THREE.Group; shoe: THREE.Mesh },
    pedalWorldPhaseRad: number,
    hipsX: number,
    hipsY: number
  ): void => {
    const pedalX = crankRadius * Math.sin(pedalWorldPhaseRad);
    const pedalY = 0.34 + crankRadius * Math.cos(pedalWorldPhaseRad) + 0.035;
    const hipX = hipsX + 0.02;
    const hipY = hipsY - 0.02;
    const dx = pedalX - hipX;
    const dy = pedalY - hipY;
    const maxDist = (thighLen + shinLen) * 0.985;
    const rawDist = Math.hypot(dx, dy);
    const d = Math.min(maxDist, Math.max(0.18, rawDist));

    const targetAngle = Math.atan2(dx, -dy);
    const cosAlpha = Math.max(
      -1,
      Math.min(1, (thighLen * thighLen + d * d - shinLen * shinLen) / (2 * thighLen * d))
    );
    const alpha = Math.acos(cosAlpha);
    const hipAngle = targetAngle + alpha;

    const cosBeta = Math.max(
      -1,
      Math.min(1, (thighLen * thighLen + shinLen * shinLen - d * d) / (2 * thighLen * shinLen))
    );
    const interiorKnee = Math.acos(cosBeta);
    const kneeAngle = -(Math.PI - interiorKnee);

    leg.hip.rotation.z = hipAngle;
    leg.knee.rotation.z = kneeAngle;
    leg.shoe.rotation.z = -(hipAngle + kneeAngle) * 0.9;
  };

  const update = (rider: KeirinRiderState, trackPose: TrackWorldPose): void => {
    alignGroupToTrackPose(root, trackPose, rider.leanAngleRad);

    // Distance-locked fixed-gear drivetrain synchronization
    frontWheel.rotation.z = -rider.wheelAngleRad;
    rearWheel.rotation.z = -rider.wheelAngleRad;
    crankGroup.rotation.z = -rider.pedalPhaseRad;
    leftPedal.rotation.z = rider.pedalPhaseRad;
    rightPedal.rotation.z = rider.pedalPhaseRad;

    // Rider posture: smooth victory celebration vs fatigued post-finish vs sprint vs cruise
    let hipsX: number;
    let hipsY: number;

    if (rider.finished && rider.finishRank === 1) {
      const celBlend = Math.min(1, rider.postFinishClockSec / 0.45);
      hipsX = -0.2;
      hipsY = 0.9 + celBlend * 0.03;
      torsoPivot.rotation.z = -0.92 + celBlend * 0.67;
      headGroup.rotation.z = 0.35 - celBlend * 0.25;
      leftArmPivot.rotation.z = 1.02 + celBlend * 1.73;
      rightArmPivot.rotation.z = 1.02 + celBlend * 1.73;
      leftArmPivot.rotation.x = celBlend * 0.18;
      rightArmPivot.rotation.x = -celBlend * 0.18;
      bikeGroup.rotation.x = 0;
    } else if (rider.finished) {
      // Smooth post-finish sit-up & fatigued head drop
      const relaxBlend = Math.min(1, rider.postFinishClockSec / 0.55);
      hipsX = -0.2;
      hipsY = 0.9;
      torsoPivot.rotation.z = -0.92 + relaxBlend * 0.34;
      headGroup.rotation.z = 0.35 - relaxBlend * 0.62;
      leftArmPivot.rotation.z = 1.02 - relaxBlend * 0.17;
      rightArmPivot.rotation.z = 1.02 - relaxBlend * 0.17;
      leftArmPivot.rotation.x = 0;
      rightArmPivot.rotation.x = 0;
      bikeGroup.rotation.x = 0;
    } else {
      const isSprint = rider.effortMode === 'sprint';
      const isAccel = rider.effortMode === 'accelerate';
      const sway = isSprint
        ? Math.sin(rider.pedalPhaseRad) * 0.065
        : isAccel
          ? Math.sin(rider.pedalPhaseRad) * 0.025
          : 0;
      const bump =
        rider.bumpTimerSec > 0
          ? Math.sin(rider.bumpTimerSec * 28) *
            0.095 *
            Math.max(0.35, rider.lastContactSeverity)
          : 0;

      hipsX = isSprint ? -0.11 : -0.2;
      hipsY = isSprint ? 0.96 : 0.9;
      torsoPivot.rotation.z = isSprint ? -1.16 : isAccel ? -1.02 : -0.92;
      headGroup.rotation.z = isSprint ? 0.52 : 0.35;
      leftArmPivot.rotation.z = isSprint ? 1.18 : 1.02;
      rightArmPivot.rotation.z = isSprint ? 1.18 : 1.02;
      leftArmPivot.rotation.x = 0;
      rightArmPivot.rotation.x = 0;
      bikeGroup.rotation.x = sway + bump;
    }

    hipsGroup.position.set(hipsX, hipsY, 0);
    solvePedalLegIk(leftLeg, rider.pedalPhaseRad, hipsX, hipsY);
    solvePedalLegIk(rightLeg, rider.pedalPhaseRad + Math.PI, hipsX, hipsY);
  };

  const dispose = (): void => {
    for (const g of geos) g.dispose();
    for (const m of mats) m.dispose();
  };

  return {
    riderId: initialRider.riderId,
    root,
    update,
    dispose,
  };
};

/**
 * Builds a temporary recognisable Derny motorised pacer rig with amber warning beacon
 * for paced Keirin racing and clean inner-apron pull-off.
 */
export const createTemporaryDernyRig = (): DernyRig => {
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };

  const root = new THREE.Group();
  const bodyMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45 })
  );
  const goldMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.35 })
  );
  const wheelMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x090d16, roughness: 0.5 })
  );
  const beaconMat = trackMat(
    new THREE.MeshBasicMaterial({ color: 0xfbbf24 })
  );

  const wheelGeo = trackGeo(new THREE.CylinderGeometry(0.32, 0.32, 0.1, 18));
  wheelGeo.rotateX(Math.PI / 2);
  const rearW = new THREE.Mesh(wheelGeo, wheelMat);
  rearW.position.set(-0.65, 0.32, 0);
  const frontW = new THREE.Mesh(wheelGeo, wheelMat);
  frontW.position.set(0.68, 0.32, 0);

  const chassis = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.35, 0.4, 0.36)),
    bodyMat
  );
  chassis.position.set(0, 0.58, 0);
  chassis.castShadow = true;

  // Rear pacer roller bumper bar behind Derny
  const roller = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.08, 0.08, 0.48)),
    goldMat
  );
  roller.position.set(-0.98, 0.48, 0);

  const fairing = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.42, 0.52, 0.38)),
    goldMat
  );
  fairing.position.set(0.55, 0.92, 0);

  const beacon = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.09, 10, 8)),
    beaconMat
  );
  beacon.position.set(-0.6, 1.0, 0);

  // Pacer rider silhouette
  const pacerTorso = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.28, 0.56, 0.36)),
    bodyMat
  );
  pacerTorso.position.set(-0.08, 1.12, 0);
  pacerTorso.rotation.z = -0.25;
  const pacerHelmet = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.13, 12, 10)),
    goldMat
  );
  pacerHelmet.position.set(-0.02, 1.5, 0);

  root.add(rearW, frontW, chassis, roller, fairing, beacon, pacerTorso, pacerHelmet);

  let spin = 0;

  const update = (
    derny: DernyState,
    trackPose: TrackWorldPose,
    dtSec: number
  ): void => {
    alignGroupToTrackPose(root, trackPose, trackPose.bankAngleRad);
    spin = (spin + derny.speedMps * Math.max(0.01, dtSec) * 3.1) % (Math.PI * 2);
    rearW.rotation.z = -spin;
    frontW.rotation.z = -spin;
    if (derny.exiting) {
      const flashOn = Math.floor(Date.now() / 160) % 2 === 0;
      beaconMat.color.setHex(flashOn ? 0xf97316 : 0xfef08a);
    } else {
      beaconMat.color.setHex(0xfbbf24);
    }
  };

  const dispose = (): void => {
    for (const g of geos) g.dispose();
    for (const m of mats) m.dispose();
  };

  return { root, update, dispose };
};
