import type * as THREE from 'three';

const EMBLEM_SRC = '/branding/olympulse-emblem.png';

let cachedImage: HTMLImageElement | null = null;
let imagePromise: Promise<HTMLImageElement | null> | null = null;

const getEmblemImage = (): Promise<HTMLImageElement | null> => {
  if (cachedImage) {
    return Promise.resolve(cachedImage);
  }
  if (typeof window === 'undefined' || typeof Image !== 'function') {
    return Promise.resolve(null);
  }
  if (!imagePromise) {
    imagePromise = new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        cachedImage = img;
        resolve(img);
      };
      img.onerror = () => resolve(null);
      img.src = EMBLEM_SRC;
    });
  }
  return imagePromise;
};

/**
 * Stamps the compact OLYMPULSE emblem onto an existing CanvasTexture once loaded,
 * sharing a single cached Image across all four events with zero geometry changes.
 */
export const stampEmblemOnTexture = (
  texture: THREE.CanvasTexture,
  dx: number,
  dy: number,
  size: number,
  drawDiscBg = true
): void => {
  void getEmblemImage().then((img) => {
    if (!img) return;
    const raw = texture.image;
    if (!(raw instanceof HTMLCanvasElement)) return;
    const ctx = raw.getContext('2d');
    if (!ctx) return;
    ctx.save();
    if (drawDiscBg) {
      const r = size * 0.52;
      ctx.fillStyle = '#05080f';
      ctx.beginPath();
      ctx.arc(dx + size / 2, dy + size / 2, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.drawImage(img, dx, dy, size, size);
    ctx.restore();
    texture.needsUpdate = true;
  });
};
