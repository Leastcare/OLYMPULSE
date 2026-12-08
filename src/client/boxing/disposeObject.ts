import * as THREE from 'three';

const disposeMaterial = (material: THREE.Material): void => {
  for (const value of Object.values(material)) {
    if (value instanceof THREE.Texture) value.dispose();
  }
  material.dispose();
};

/** Frees geometries, materials and textures under `root` (GPU side). */
export const disposeObject = (root: THREE.Object3D): void => {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry.dispose();
      const materials: THREE.Material[] = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of materials) disposeMaterial(m);
    }
  });
};
