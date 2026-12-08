import * as THREE from 'three';

/** Only 'gameplay' exists so far; follow/intro/knockdown/victory modes slot in here later. */
export type BoxingCameraMode = 'gameplay';

const TARGET_Y = 1.95;
// three-quarter broadcast view from the apron side, elevated so the near ropes pass below the fighters' torsos
const OFFSET_DIR = new THREE.Vector3(2.0, 2.3, 5.6).normalize();
const BASE_DISTANCE = 7.8;
const SPAN_MARGIN_M = 1.2; // added to the fighters' separation for horizontal framing
const FOLLOW_RATE = 4; // 1/s

export class BoxingCameraRig {
  readonly camera: THREE.PerspectiveCamera;
  private mode: BoxingCameraMode = 'gameplay';
  private readonly target = new THREE.Vector3(0, TARGET_Y, 0);
  private distance = BASE_DISTANCE;

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(40, aspect, 0.1, 120);
    this.update(aspect, 0, 0, 2.4, 1);
  }

  /** Current aim point of the gameplay framing (M7 camera director blends from / to it). */
  get lookTarget(): THREE.Vector3 {
    return this.target;
  }

  setMode(mode: BoxingCameraMode): void {
    this.mode = mode;
  }

  /** Follows the midpoint between the fighters and widens with their separation (smoothed by dt). */
  update(aspect: number, focusX: number, focusZ: number, separation: number, dt: number): void {
    if (this.mode !== 'gameplay') return;
    this.camera.aspect = aspect;
    const portrait = aspect < 1;
    const halfH = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * aspect;
    const margin = portrait ? 0.68 : SPAN_MARGIN_M;
    const rawWanted = (separation / 2 + margin) / halfH;
    const wanted = portrait
      ? Math.min(10.6, Math.max(BASE_DISTANCE * 0.96, rawWanted))
      : Math.max(BASE_DISTANCE, rawWanted);
    const targetY = portrait ? TARGET_Y - Math.min(0.28, (1 - aspect) * 0.42) : TARGET_Y;
    const k = 1 - Math.exp(-FOLLOW_RATE * dt);
    this.target.x += (focusX * 0.7 - this.target.x) * k;
    this.target.y += (targetY - this.target.y) * k;
    this.target.z += (focusZ * 0.7 - this.target.z) * k;
    this.distance += (wanted - this.distance) * k;
    this.camera.position.copy(OFFSET_DIR).multiplyScalar(this.distance).add(this.target);
    this.camera.lookAt(this.target);
    this.camera.updateProjectionMatrix();
  }
}
