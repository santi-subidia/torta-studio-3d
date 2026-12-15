import * as THREE from 'three';
import type { FillingOption, SpongeOption } from '../config/cakeConfig';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Caché global de imágenes fotográficas cargadas desde /textures/
const loadedImageCache = new Map<string, HTMLImageElement>();
const imageLoadPromises = new Map<string, Promise<HTMLImageElement | null>>();

// Caché de texturas PBR generadas en CPU (evita recalcular filtros Sobel y canvas en cada cambio)
const permanentBundleCache = new Map<string, unknown>();
const PARAM_CACHE_MAX = 24;
const paramBundleCache = new Map<string, unknown>();

function markCachedTextures<T>(bundle: T): T {
  if (bundle instanceof THREE.Texture) {
    bundle.userData.cached = true;
  } else if (bundle && typeof bundle === 'object') {
    for (const val of Object.values(bundle)) {
      if (val instanceof THREE.Texture) {
        val.userData.cached = true;
      }
    }
  }
  return bundle;
}

function getCachedBundle<T>(key: string, factory: () => T, permanent = true): T {
  const store = permanent ? permanentBundleCache : paramBundleCache;
  const hit = store.get(key);
  if (hit !== undefined) {
    if (!permanent) {
      store.delete(key);
      store.set(key, hit);
    }
    return hit as T;
  }
  const created = markCachedTextures(factory());
  store.set(key, created);
  if (!permanent && store.size > PARAM_CACHE_MAX) {
    const oldest = store.keys().next().value;
    if (oldest !== undefined) store.delete(oldest);
  }
  return created;
}

const BASE_URL = import.meta.env.BASE_URL;

export const PHOTO_TEXTURE_URLS = {
  sponge_vainilla: `${BASE_URL}textures/sponge-vainilla.jpg`,
  sponge_chocolate: `${BASE_URL}textures/sponge-chocolate.jpg`,
  sponge_marmolado: `${BASE_URL}textures/sponge-marmolado.jpg`,
  sponge_red_velvet: `${BASE_URL}textures/sponge-redvelvet.jpg`,
  filling_dulce_de_leche: `${BASE_URL}textures/filling-dulce-de-leche.jpg`,
  filling_chantilly: `${BASE_URL}textures/filling-chantilly.jpg`,
  filling_ganache: `${BASE_URL}textures/filling-ganache.jpg`,
} as const;

export function preloadAllPhotoTextures(): Promise<void> {
  const urls = Object.values(PHOTO_TEXTURE_URLS);
  return Promise.all(
    urls.map((url) => {
      if (loadedImageCache.has(url)) return Promise.resolve(loadedImageCache.get(url)!);
      const existing = imageLoadPromises.get(url);
      if (existing) return existing;

      const p = new Promise<HTMLImageElement | null>((resolve) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          loadedImageCache.set(url, img);
          resolve(img);
        };
        img.onerror = () => resolve(null);
        img.src = url;
      });
      imageLoadPromises.set(url, p);
      return p;
    })
  ).then(() => undefined);
}

/**
 * Dibuja la foto recortando un 8% del borde para eliminar cualquier viñeta o esquina
 * y lograr un relleno fotográfico 100% limpio borde a borde.
 */
function drawCroppedPhoto(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  destW: number,
  destH: number,
  cropFrac = 0.08
) {
  const sw = img.naturalWidth || img.width;
  const sh = img.naturalHeight || img.height;
  const mx = sw * cropFrac;
  const my = sh * cropFrac;
  ctx.drawImage(img, mx, my, sw - mx * 2, sh - my * 2, 0, 0, destW, destH);
}

/**
 * Deriva un normalMap en espacio tangente (convención OpenGL) mediante filtro Sobel 3x3
 * directamente desde un canvas para que poros, ondas y espátula reaccionen a la luz rasante.
 */
function deriveNormalMapFromCanvas(
  sourceCanvas: HTMLCanvasElement,
  strength = 2.2,
  repeatX = 1,
  repeatY = 1,
  wrapMode: THREE.Wrapping = THREE.MirroredRepeatWrapping
): THREE.CanvasTexture {
  const w = sourceCanvas.width;
  const h = sourceCanvas.height;
  const srcCtx = sourceCanvas.getContext('2d')!;
  const src = srcCtx.getImageData(0, 0, w, h).data;

  const heightField = new Float32Array(w * h);
  for (let i = 0, p = 0; i < src.length; i += 4, p++) {
    heightField[p] = (0.299 * src[i] + 0.587 * src[i + 1] + 0.114 * src[i + 2]) / 255;
  }

  const [nCanvas, nCtx] = makeCanvas(w, h);
  const out = nCtx.createImageData(w, h);
  const d = out.data;

  const sample = (x: number, y: number) => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return heightField[wy * w + wx];
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dX = tr + 2 * r + br - (tl + 2 * l + bl);
      const dY = bl + 2 * b + br - (tl + 2 * t + tr);

      let nx = -dX * strength;
      let ny = dY * strength;
      let nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const idx = (y * w + x) * 4;
      d[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      d[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      d[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      d[idx + 3] = 255;
    }
  }
  nCtx.putImageData(out, 0, 0);

  const normalMap = new THREE.CanvasTexture(nCanvas);
  normalMap.colorSpace = THREE.NoColorSpace;
  normalMap.wrapS = wrapMode;
  normalMap.wrapT = wrapMode;
  normalMap.repeat.set(repeatX, repeatY);
  return normalMap;
}

/**
 * Deriva un roughnessMap lineal en rango [minRough, maxRough] a partir de la luminancia del canvas.
 */
function deriveRoughnessMapFromCanvas(
  sourceCanvas: HTMLCanvasElement,
  minRough: number,
  maxRough: number,
  invert = true,
  repeatX = 1,
  repeatY = 1,
  wrapMode: THREE.Wrapping = THREE.MirroredRepeatWrapping
): THREE.CanvasTexture {
  const w = sourceCanvas.width;
  const h = sourceCanvas.height;
  const srcCtx = sourceCanvas.getContext('2d')!;
  const src = srcCtx.getImageData(0, 0, w, h).data;

  const [rCanvas, rCtx] = makeCanvas(w, h);
  const out = rCtx.createImageData(w, h);
  const d = out.data;

  for (let i = 0; i < src.length; i += 4) {
    const lum = (0.299 * src[i] + 0.587 * src[i + 1] + 0.114 * src[i + 2]) / 255;
    const t = invert ? 1 - lum : lum;
    const val = Math.round(Math.max(0, Math.min(1, minRough + t * (maxRough - minRough))) * 255);
    d[i] = val;
    d[i + 1] = val;
    d[i + 2] = val;
    d[i + 3] = 255;
  }
  rCtx.putImageData(out, 0, 0);

  const roughMap = new THREE.CanvasTexture(rCanvas);
  roughMap.colorSpace = THREE.NoColorSpace;
  roughMap.wrapS = wrapMode;
  roughMap.wrapT = wrapMode;
  roughMap.repeat.set(repeatX, repeatY);
  return roughMap;
}

export interface SpongeTextureBundle {
  crumbMap: THREE.CanvasTexture;
  crumbNormal: THREE.CanvasTexture;
  crumbRoughness: THREE.CanvasTexture;
  crustMap: THREE.CanvasTexture;
  crustNormal: THREE.CanvasTexture;
}

/**
 * Crea texturas PBR realistas de bizcochuelo (miga fotográfica + normalMap de poros + roughness + corteza horneada)
 */
export function createSpongeTextureBundle(sponge: SpongeOption): SpongeTextureBundle {
  const urlKey = `sponge_${sponge.id}` as keyof typeof PHOTO_TEXTURE_URLS;
  const photo = loadedImageCache.get(PHOTO_TEXTURE_URLS[urlKey]);
  const cacheKey = `sponge|${sponge.id}|${photo ? 'p' : 'f'}`;
  return getCachedBundle(cacheKey, () => {

  // 1. Miga fotográfica (o fallback procedural enriquecido si aún no cargó)
  const [canvas, ctx] = makeCanvas(512, 512);
  const rand = mulberry32(sponge.id.length * 1337 + 42);

  if (photo) {
    drawCroppedPhoto(ctx, photo, 512, 512, 0.08);
    // Sutil tostado de borde horneado arriba y abajo del piso cortado
    const edgeGrad = ctx.createLinearGradient(0, 0, 0, 512);
    edgeGrad.addColorStop(0, 'rgba(115, 62, 18, 0.22)');
    edgeGrad.addColorStop(0.1, 'rgba(0, 0, 0, 0)');
    edgeGrad.addColorStop(0.9, 'rgba(0, 0, 0, 0)');
    edgeGrad.addColorStop(1, 'rgba(115, 62, 18, 0.24)');
    ctx.fillStyle = edgeGrad;
    ctx.fillRect(0, 0, 512, 512);
  } else {
    ctx.fillStyle = sponge.color;
    ctx.fillRect(0, 0, 512, 512);
    if (sponge.secondaryColor) {
      ctx.save();
      ctx.strokeStyle = sponge.secondaryColor;
      ctx.lineCap = 'round';
      for (let i = 0; i < 16; i++) {
        ctx.lineWidth = 18 + rand() * 26;
        ctx.beginPath();
        const sx = rand() * 512;
        const sy = rand() * 512;
        ctx.moveTo(sx, sy);
        ctx.bezierCurveTo(sx + 90, sy - 60, sx - 80, sy + 90, sx + 120, sy + 50);
        ctx.stroke();
      }
      ctx.restore();
    }
    for (let i = 0; i < 2800; i++) {
      const x = rand() * 512;
      const y = rand() * 512;
      const r = 0.7 + rand() * 2.8;
      ctx.fillStyle = rand() > 0.3 ? 'rgba(38, 18, 6, 0.22)' : 'rgba(255, 245, 225, 0.14)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const crumbMap = new THREE.CanvasTexture(canvas);
  crumbMap.colorSpace = THREE.SRGBColorSpace;
  crumbMap.wrapS = THREE.MirroredRepeatWrapping;
  crumbMap.wrapT = THREE.MirroredRepeatWrapping;
  crumbMap.repeat.set(5.5, 0.55);

  const crumbNormal = deriveNormalMapFromCanvas(canvas, 3.0, 5.5, 0.55);
  const crumbRoughness = deriveRoughnessMapFromCanvas(canvas, 0.82, 0.98, true, 5.5, 0.55);

  // 2. Cara superior/inferior del bizcochuelo (miga cortada húmeda con borde dorado horneado)
  const [crustCanvas, cCtx] = makeCanvas(512, 512);
  cCtx.drawImage(canvas, 0, 0);
  const radialCrust = cCtx.createRadialGradient(256, 256, 175, 256, 256, 256);
  radialCrust.addColorStop(0, 'rgba(0, 0, 0, 0)');
  radialCrust.addColorStop(0.75, 'rgba(138, 76, 24, 0.18)');
  radialCrust.addColorStop(1, 'rgba(98, 48, 12, 0.52)');
  cCtx.fillStyle = radialCrust;
  cCtx.fillRect(0, 0, 512, 512);

  const crustMap = new THREE.CanvasTexture(crustCanvas);
  crustMap.colorSpace = THREE.SRGBColorSpace;
  const crustNormal = deriveNormalMapFromCanvas(crustCanvas, 2.4, 1, 1);

  return { crumbMap, crumbNormal, crumbRoughness, crustMap, crustNormal };
  });
}

export interface FillingTextureBundle {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  clearcoat: number;
  clearcoatRoughness: number;
  roughness: number;
  sheen: number;
  sheenColor: string;
}

/**
 * Crea texturas PBR y propiedades físicas realistas para cada relleno
 */
export function createFillingTextureBundle(filling: FillingOption): FillingTextureBundle {
  const ddlPhoto = loadedImageCache.get(PHOTO_TEXTURE_URLS.filling_dulce_de_leche);
  const chantillyPhoto = loadedImageCache.get(PHOTO_TEXTURE_URLS.filling_chantilly);
  const ganachePhoto = loadedImageCache.get(PHOTO_TEXTURE_URLS.filling_ganache);
  const photoMask = `${ddlPhoto ? 1 : 0}${chantillyPhoto ? 1 : 0}${ganachePhoto ? 1 : 0}`;
  return getCachedBundle(`filling|${filling.id}|${photoMask}`, () => {
    const [canvas, ctx] = makeCanvas(512, 512);
    const rand = mulberry32(filling.id.length * 911 + 19);

  let clearcoat = 0.25;
  let clearcoatRoughness = 0.35;
  let roughness = filling.roughness;
  let sheen = 0.15;
  let sheenColor = '#FFF8EE';

  if (filling.id === 'dulce_de_leche') {
    if (ddlPhoto) {
      drawCroppedPhoto(ctx, ddlPhoto, 512, 512, 0.09);
    } else {
      ctx.fillStyle = '#9E541E';
      ctx.fillRect(0, 0, 512, 512);
    }
    clearcoat = 0.65;
    clearcoatRoughness = 0.24;
    roughness = 0.3;
    sheen = 0.1;
  } else if (filling.id === 'ganache_chocolate') {
    if (ganachePhoto) {
      drawCroppedPhoto(ctx, ganachePhoto, 512, 512, 0.08);
    } else {
      ctx.fillStyle = '#2F150C';
      ctx.fillRect(0, 0, 512, 512);
    }
    clearcoat = 0.88;
    clearcoatRoughness = 0.18;
    roughness = 0.24;
  } else if (filling.id === 'crema_bariloche') {
    if (ddlPhoto && ganachePhoto) {
      drawCroppedPhoto(ctx, ddlPhoto, 512, 512, 0.09);
      ctx.globalAlpha = 0.56;
      drawCroppedPhoto(ctx, ganachePhoto, 512, 512, 0.08);
      ctx.globalAlpha = 1;
    } else {
      ctx.fillStyle = '#5B2D18';
      ctx.fillRect(0, 0, 512, 512);
    }
    clearcoat = 0.58;
    clearcoatRoughness = 0.26;
    roughness = 0.34;
  } else if (filling.id === 'crema_frutillas') {
    if (chantillyPhoto) {
      drawCroppedPhoto(ctx, chantillyPhoto, 512, 512, 0.08);
    } else {
      ctx.fillStyle = '#FFF9F2';
      ctx.fillRect(0, 0, 512, 512);
    }
    // Remolinos muy delicados de jugo rosado natural en la crema chantilly (las frutillas reales van en 3D!)
    ctx.save();
    for (let i = 0; i < 14; i++) {
      const y = rand() * 512;
      ctx.strokeStyle = 'rgba(224, 72, 92, 0.14)';
      ctx.lineWidth = 12 + rand() * 20;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(170, y + (rand() - 0.5) * 65, 340, y + (rand() - 0.5) * 65, 512, y);
      ctx.stroke();
    }
    ctx.restore();
    clearcoat = 0.14;
    clearcoatRoughness = 0.42;
    roughness = 0.52;
    sheen = 0.78;
    sheenColor = '#FFFFFF';
  } else if (filling.id === 'crema_oreo') {
    if (chantillyPhoto) {
      drawCroppedPhoto(ctx, chantillyPhoto, 512, 512, 0.08);
    } else {
      ctx.fillStyle = '#F4EFE8';
      ctx.fillRect(0, 0, 512, 512);
    }
    // Polvillo realista de galletita Oreo molida mezclado en la crema (los trozos grandes van en 3D!)
    ctx.fillStyle = 'rgba(30, 24, 22, 0.2)';
    for (let i = 0; i < 1400; i++) {
      const s = 1 + rand() * 3.2;
      ctx.fillRect(rand() * 512, rand() * 512, s, s * (0.7 + rand() * 0.5));
    }
    for (let i = 0; i < 95; i++) {
      const x = rand() * 512;
      const y = rand() * 512;
      const s = 3.5 + rand() * 6.5;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rand() * Math.PI);
      ctx.fillStyle = rand() > 0.35 ? '#201917' : '#3B302C';
      ctx.fillRect(-s / 2, -s / 2, s, s * 0.7);
      ctx.restore();
    }
    clearcoat = 0.08;
    roughness = 0.58;
    sheen = 0.6;
    sheenColor = '#FAF7F2';
  } else {
    // Mousse de Maracuyá aireada
    if (chantillyPhoto) {
      drawCroppedPhoto(ctx, chantillyPhoto, 512, 512, 0.08);
      ctx.globalCompositeOperation = 'multiply';
      ctx.fillStyle = '#F7BE43';
      ctx.fillRect(0, 0, 512, 512);
      ctx.globalCompositeOperation = 'source-over';
    } else {
      ctx.fillStyle = '#F3B83F';
      ctx.fillRect(0, 0, 512, 512);
    }
    // Semillitas finas de maracuyá
    for (let i = 0; i < 42; i++) {
      const x = rand() * 512;
      const y = rand() * 512;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rand() * Math.PI);
      ctx.fillStyle = '#3B2314';
      ctx.beginPath();
      ctx.ellipse(0, 0, 3.2, 1.9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    clearcoat = 0.32;
    clearcoatRoughness = 0.3;
    roughness = 0.4;
    sheen = 0.45;
    sheenColor = '#FFE4A3';
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.MirroredRepeatWrapping;
  map.wrapT = THREE.MirroredRepeatWrapping;
  map.repeat.set(3, 1);

  const normalMap = deriveNormalMapFromCanvas(canvas, 2.1, 3, 1);
  const minR = Math.max(0.12, roughness - 0.14);
  const maxR = Math.min(0.88, roughness + 0.16);
  const roughnessMap = deriveRoughnessMapFromCanvas(canvas, minR, maxR, true, 3, 1);

  return {
    map,
    normalMap,
    roughnessMap,
    clearcoat,
    clearcoatRoughness,
    roughness: 1.0,
    sheen,
    sheenColor,
  };
  });
}

/**
 * Texturas PBR de buttercream / chantilly espatulado a mano (micro-estrías horizontales de plato giratorio + poros suaves)
 */
export function createButtercreamTextureBundle(
  baseHex: string,
  variant: 'buttercream' | 'chantilly' = 'buttercream'
): {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  return getCachedBundle(
    `buttercream|${baseHex.toLowerCase()}|${variant}`,
    () => {
      const size = 512;
  const [canvas, ctx] = makeCanvas(size, size);
  const [heightCanvas, hCtx] = makeCanvas(size, size);
  const rand = mulberry32(variant === 'chantilly' ? 881 : 517);

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, size, size);

  // Micro-bandas horizontales suaves de espátula en plato giratorio
  const bands = variant === 'chantilly' ? 46 : 38;
  for (let i = 0; i < bands; i++) {
    const y = (i / bands) * size + (rand() - 0.5) * 6;
    const h = 4 + rand() * 10;
    const shade = Math.round((rand() - 0.5) * 18);
    ctx.fillStyle = shade >= 0 ? `rgba(255, 255, 255, ${0.03 + rand() * 0.04})` : `rgba(40, 22, 12, ${0.015 + rand() * 0.025})`;
    ctx.fillRect(0, y, size, h);

    const hVal = Math.max(96, Math.min(168, 128 + shade * 2));
    hCtx.fillStyle = `rgb(${hVal}, ${hVal}, ${hVal})`;
    hCtx.fillRect(0, y, size, h);
  }

  // Diminutos poros de aire batido en buttercream/chantilly real
  const poreCount = variant === 'chantilly' ? 900 : 520;
  for (let i = 0; i < poreCount; i++) {
    const px = rand() * size;
    const py = rand() * size;
    const pr = 0.6 + rand() * (variant === 'chantilly' ? 2.1 : 1.4);
    ctx.fillStyle = 'rgba(40, 24, 16, 0.028)';
    ctx.beginPath();
    ctx.arc(px, py, pr, 0, Math.PI * 2);
    ctx.fill();

    hCtx.fillStyle = '#4A4A4A';
    hCtx.beginPath();
    hCtx.arc(px, py, pr, 0, Math.PI * 2);
    hCtx.fill();
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2.5, 1.2);

  const normalMap = deriveNormalMapFromCanvas(
    heightCanvas,
    variant === 'chantilly' ? 1.5 : 1.15,
    2.5,
    1.2,
    THREE.RepeatWrapping
  );
  const roughnessMap = deriveRoughnessMapFromCanvas(
    heightCanvas,
    variant === 'chantilly' ? 0.42 : 0.3,
    variant === 'chantilly' ? 0.64 : 0.48,
    true,
    2.5,
    1.2,
    THREE.RepeatWrapping
  );

  return { map, normalMap, roughnessMap };
    },
    false
  );
}

/**
 * Ganache de chocolate con líneas horizontales tipo peine pastelero (sin vetas diagonales conflictivas, tiling 3x horizontal)
 */
export function createGanacheSideTexture(): {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  return getCachedBundle('ganacheSide', () => {
    const w = 512;
  const h = 256;
  const [canvas, ctx] = makeCanvas(w, h);
  const [heightCanvas, bCtx] = makeCanvas(w, h);
  const rand = mulberry32(909);

  // Base rica de chocolate cobertura semiamargo
  ctx.fillStyle = '#381A10';
  ctx.fillRect(0, 0, w, h);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, w, h);

  // Micro-grano sutil de cacao templado (100% tileable)
  for (let i = 0; i < 2400; i++) {
    const px = rand() * w;
    const py = rand() * h;
    const rw = 2 + rand() * 8;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(72, 36, 22, 0.14)' : 'rgba(28, 10, 5, 0.14)';
    ctx.fillRect(px, py, rw, 1.4);
  }

  const ridges = 8;
  const step = h / ridges;
  for (let i = 0; i < ridges; i++) {
    const yCenter = (i + 0.5) * step;

    // Franja principal del peine pastelero con leve variación vertical orgánica (sin perder el tiling en X)
    const grad = ctx.createLinearGradient(0, yCenter - step * 0.5, 0, yCenter + step * 0.5);
    grad.addColorStop(0.0, '#281109');
    grad.addColorStop(0.28, '#462215');
    grad.addColorStop(0.5, '#582E1E');
    grad.addColorStop(0.72, '#411F13');
    grad.addColorStop(1.0, '#281109');
    ctx.fillStyle = grad;
    ctx.fillRect(0, yCenter - step * 0.5, w, step + 0.5);

    const bGrad = bCtx.createLinearGradient(0, yCenter - step * 0.5, 0, yCenter + step * 0.5);
    bGrad.addColorStop(0.0, '#242424');
    bGrad.addColorStop(0.32, '#B6B6B6');
    bGrad.addColorStop(0.5, '#F2F2F2');
    bGrad.addColorStop(0.68, '#B6B6B6');
    bGrad.addColorStop(1.0, '#242424');
    bCtx.fillStyle = bGrad;
    bCtx.fillRect(0, yCenter - step * 0.5, w, step + 0.5);
  }

  // Finas líneas horizontales de arrastre de espátula/peine (tileables en X)
  for (let s = 0; s < 52; s++) {
    const sy = rand() * h;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(98, 54, 34, 0.16)' : 'rgba(22, 8, 4, 0.18)';
    ctx.fillRect(0, sy, w, 1.2);
    const hv = rand() > 0.5 ? 168 : 96;
    bCtx.fillStyle = `rgb(${hv}, ${hv}, ${hv})`;
    bCtx.fillRect(0, sy, w, 1.2);
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.ClampToEdgeWrapping;
  map.repeat.set(3, 1);

  const normalMap = deriveNormalMapFromCanvas(heightCanvas, 2.8, 3, 1, THREE.RepeatWrapping);
  normalMap.wrapT = THREE.ClampToEdgeWrapping;
  const roughnessMap = deriveRoughnessMapFromCanvas(
    heightCanvas,
    0.16,
    0.38,
    true,
    3,
    1,
    THREE.RepeatWrapping
  );
  roughnessMap.wrapT = THREE.ClampToEdgeWrapping;

  return { map, normalMap, roughnessMap };
  });
}

/**
 * Espiral radial de espátula sobre plato giratorio para la cara superior de tortas
 */
export function createTopSwirlTextureBundle(
  baseHex: string,
  variant: 'ganache' | 'buttercream' | 'chantilly'
): {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  return getCachedBundle(
    `topSwirl|${baseHex.toLowerCase()}|${variant}`,
    () => {
      const size = 512;
  const [canvas, ctx] = makeCanvas(size, size);
  const [heightCanvas, hCtx] = makeCanvas(size, size);
  const cx = size / 2;
  const cy = size / 2;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  const img = ctx.getImageData(0, 0, size, size);
  const hImg = hCtx.createImageData(size, size);
  const d = img.data;
  const hd = hImg.data;

  const amp = variant === 'ganache' ? 14 : variant === 'chantilly' ? 10 : 7;
  const turns = variant === 'ganache' ? 7.5 : 5.5;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x - cx) / cx;
      const dy = (y - cy) / cy;
      const r = Math.hypot(dx, dy);
      const angle = Math.atan2(dy, dx);
      // Espiral de Arquímedes suave que se atenúa en el centro exacto y el borde extremo
      const fade = Math.min(1, r * 4.5) * Math.max(0, 1 - Math.pow(Math.min(1, r), 6));
      const wave = Math.sin(r * Math.PI * 2 * turns - angle) * fade;
      const fine = Math.sin(r * Math.PI * 2 * (turns * 2.3) - angle * 2) * 0.35 * fade;
      const relief = wave + fine;

      const idx = (y * size + x) * 4;
      const shift = relief * amp;
      d[idx] = Math.max(0, Math.min(255, d[idx] + shift));
      d[idx + 1] = Math.max(0, Math.min(255, d[idx + 1] + shift));
      d[idx + 2] = Math.max(0, Math.min(255, d[idx + 2] + shift));

      const hVal = Math.max(0, Math.min(255, Math.round(128 + relief * 78)));
      hd[idx] = hVal;
      hd[idx + 1] = hVal;
      hd[idx + 2] = hVal;
      hd[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  hCtx.putImageData(hImg, 0, 0);

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;

  const normalMap = deriveNormalMapFromCanvas(
    heightCanvas,
    variant === 'ganache' ? 1.7 : 1.1,
    1,
    1,
    THREE.RepeatWrapping
  );
  const minR = variant === 'ganache' ? 0.16 : variant === 'chantilly' ? 0.42 : 0.3;
  const maxR = variant === 'ganache' ? 0.32 : variant === 'chantilly' ? 0.62 : 0.46;
  const roughnessMap = deriveRoughnessMapFromCanvas(
    heightCanvas,
    minR,
    maxR,
    true,
    1,
    1,
    THREE.RepeatWrapping
  );

  return { map, normalMap, roughnessMap };
    },
    false
  );
}

/**
 * Buttercream blanco con pinceladas verticales de espátula lila/rosa en la base (Foto 3)
 */
export function createButterflySpatulaSideTexture(): {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  return getCachedBundle('butterflySide', () => {
    const [canvas, ctx] = makeCanvas(1024, 512);
  const [heightCanvas, bCtx] = makeCanvas(1024, 512);
  const rand = mulberry32(2026);

  ctx.fillStyle = '#F7F5F8';
  ctx.fillRect(0, 0, 1024, 512);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, 1024, 512);

  // Micro-textura horizontal sutil del buttercream blanco superior
  for (let y = 0; y < 512; y += 8) {
    const delta = Math.round((rand() - 0.5) * 14);
    const v = 128 + delta;
    bCtx.fillStyle = `rgb(${v}, ${v}, ${v})`;
    bCtx.fillRect(0, y, 1024, 6);
  }

  const palette = ['#C7A6DC', '#D8BBE8', '#E5C6DC', '#B891D1', '#DFC6E9'];
  const strokes = 34;
  for (let i = 0; i < strokes; i++) {
    const x = (i / strokes) * 1024 + (rand() - 0.5) * 18;
    const width = 26 + rand() * 34;
    const height = 145 + rand() * 95;
    const yTop = 512 - height;
    const color = palette[Math.floor(rand() * palette.length)];

    ctx.save();
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.84;
    ctx.beginPath();
    ctx.moveTo(x - width / 2, 512);
    ctx.quadraticCurveTo(x - width * 0.55, yTop + height * 0.35, x - width * 0.25, yTop + 14);
    ctx.quadraticCurveTo(x, yTop - 6, x + width * 0.3, yTop + 18);
    ctx.quadraticCurveTo(x + width * 0.55, yTop + height * 0.4, x + width / 2, 512);
    ctx.closePath();
    ctx.fill();

    bCtx.fillStyle = '#D4D4D4';
    bCtx.beginPath();
    bCtx.moveTo(x - width / 2, 512);
    bCtx.lineTo(x - width * 0.25, yTop + 14);
    bCtx.lineTo(x + width * 0.3, yTop + 18);
    bCtx.lineTo(x + width / 2, 512);
    bCtx.closePath();
    bCtx.fill();

    ctx.strokeStyle = 'rgba(255,255,255,0.48)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;

  const normalMap = deriveNormalMapFromCanvas(heightCanvas, 2.2, 1, 1, THREE.RepeatWrapping);
  const roughnessMap = deriveRoughnessMapFromCanvas(heightCanvas, 0.32, 0.5, true, 1, 1, THREE.RepeatWrapping);

  return { map, normalMap, roughnessMap };
  });
}

/**
 * Blonda blanca calada para la torta clásica de crema y frutas (Foto 2)
 */
export function createLaceDoilyTexture(): THREE.CanvasTexture {
  return getCachedBundle('laceDoily', () => {
    const [canvas, ctx] = makeCanvas(512, 512);
  ctx.clearRect(0, 0, 512, 512);

  const cx = 256;
  const cy = 256;
  ctx.fillStyle = '#FFFFFF';
  const scallops = 32;
  ctx.beginPath();
  for (let i = 0; i <= scallops * 8; i++) {
    const angle = (i / (scallops * 8)) * Math.PI * 2;
    const wave = Math.sin(angle * scallops) * 8;
    const r = 236 + wave;
    const x = cx + Math.cos(angle) * r;
    const y = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();

  ctx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < scallops; i++) {
    const a = (i / scallops) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * 218, cy + Math.sin(a) * 218, 5, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.arc(
      cx + Math.cos(a + Math.PI / scallops) * 204,
      cy + Math.sin(a + Math.PI / scallops) * 204,
      3.5,
      0,
      Math.PI * 2
    );
    ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
  });
}

/**
 * Ala de mariposa pastel con nervaduras doradas (Foto 3)
 */
export function createButterflyWingTexture(primaryHex: string, secondaryHex: string): THREE.CanvasTexture {
  return getCachedBundle(
    `wing|${primaryHex.toLowerCase()}|${secondaryHex.toLowerCase()}`,
    () => {
      const [canvas, ctx] = makeCanvas(256, 256);
  ctx.clearRect(0, 0, 256, 256);

  ctx.beginPath();
  ctx.moveTo(16, 128);
  ctx.bezierCurveTo(30, 32, 165, 8, 224, 52);
  ctx.bezierCurveTo(246, 78, 210, 124, 152, 134);
  ctx.bezierCurveTo(205, 146, 212, 214, 156, 232);
  ctx.bezierCurveTo(96, 246, 34, 198, 16, 142);
  ctx.closePath();

  const grad = ctx.createLinearGradient(16, 24, 220, 220);
  grad.addColorStop(0, primaryHex);
  grad.addColorStop(0.55, secondaryHex);
  grad.addColorStop(1, '#F8D4E6');
  ctx.fillStyle = grad;
  ctx.fill();

  ctx.strokeStyle = '#D9AD4B';
  ctx.lineWidth = 6;
  ctx.stroke();

  ctx.strokeStyle = 'rgba(217, 173, 75, 0.85)';
  ctx.lineWidth = 3;
  const veins: [number, number, number, number][] = [
    [22, 126, 196, 62],
    [22, 128, 184, 98],
    [22, 134, 164, 178],
    [22, 138, 122, 214],
  ];
  for (const [x1, y1, x2, y2] of veins) {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.quadraticCurveTo((x1 + x2) * 0.5, (y1 + y2) * 0.45, x2, y2);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
    },
    false
  );
}

/**
 * Genera una textura de lámina comestible centrada (recortada en círculo o rectángulo redondeado)
 */
export function createEdibleSheetTexture(
  img: HTMLImageElement,
  isRound: boolean,
  borderColor: string
): THREE.CanvasTexture {
  const size = 1024;
  const [canvas, ctx] = makeCanvas(size, size);

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, size, size);

  const pad = 28;
  ctx.save();
  ctx.beginPath();
  if (isRound) {
    ctx.arc(size / 2, size / 2, size / 2 - pad, 0, Math.PI * 2);
  } else {
    ctx.roundRect(pad, pad, size - pad * 2, size - pad * 2, 64);
  }
  ctx.clip();

  const imgRatio = img.width / img.height;
  let drawW = size;
  let drawH = size;
  let offsetX = 0;
  let offsetY = 0;
  if (imgRatio > 1) {
    drawW = size * imgRatio;
    offsetX = -(drawW - size) / 2;
  } else {
    drawH = size / imgRatio;
    offsetY = -(drawH - size) / 2;
  }
  ctx.drawImage(img, offsetX, offsetY, drawW, drawH);
  ctx.restore();

  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 18;
  ctx.beginPath();
  if (isRound) {
    ctx.arc(size / 2, size / 2, size / 2 - pad, 0, Math.PI * 2);
  } else {
    ctx.roundRect(pad, pad, size - pad * 2, size - pad * 2, 64);
  }
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Genera la textura fotográfica de corte transversal (para la vista "Porción cortada"):
 * muestra exactamente las capas de bizcochuelo fotográfico, rellenos cremosos y cobertura exterior.
 */
export function createCrossSectionTexture(
  sponge: SpongeOption,
  filling1: FillingOption,
  filling2: FillingOption,
  layers: 1 | 2,
  frostingHex: string,
  coatSides: { left?: boolean; right?: boolean } = { right: true }
): { map: THREE.CanvasTexture; normalMap: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } {
  const photoReady = loadedImageCache.size;
  const key = `cross|${sponge.id}|${filling1.id}|${filling2.id}|${layers}|${frostingHex.toLowerCase()}|${coatSides.left ? 1 : 0}|${coatSides.right ? 1 : 0}|${photoReady}`;
  return getCachedBundle(
    key,
    () => {
      const w = 512;
  const h = 512;
  const [canvas, ctx] = makeCanvas(w, h);
  const [roughCanvas, rCtx] = makeCanvas(w, h);

  const spongeBundle = createSpongeTextureBundle(sponge);
  const f1Bundle = createFillingTextureBundle(filling1);
  const f2Bundle = createFillingTextureBundle(filling2);

  // Fondo base de cobertura (borde superior y bordes exteriores seleccionados)
  ctx.fillStyle = frostingHex;
  ctx.fillRect(0, 0, w, h);

  // Cobertura exterior satinada (roughness ~0.38 -> gris ~97)
  rCtx.fillStyle = 'rgb(97, 97, 97)';
  rCtx.fillRect(0, 0, w, h);

  const topCoatPx = 28;
  const leftCoatPx = coatSides.left ? 24 : 0;
  const rightCoatPx = coatSides.right ? 24 : 0;
  const innerX = leftCoatPx;
  const innerW = w - leftCoatPx - rightCoatPx;
  const innerH = h - topCoatPx;

  const spongeCount = layers === 1 ? 2 : 3;
  const fillingRatio = layers === 1 ? 0.22 : 0.17;
  const totalFillingH = innerH * fillingRatio * layers;
  const eachFillingH = totalFillingH / layers;
  const eachSpongeH = (innerH - totalFillingH) / spongeCount;

  const spongeSrc = spongeBundle.crumbMap.image as HTMLCanvasElement;
  const f1Src = f1Bundle.map.image as HTMLCanvasElement;
  const f2Src = f2Bundle.map.image as HTMLCanvasElement;

  let curY = topCoatPx;
  for (let i = 0; i < spongeCount; i++) {
    // Dibujar piso de bizcochuelo real
    ctx.drawImage(spongeSrc, 0, 0, 512, 260, innerX, curY, innerW, eachSpongeH);
    // Bizcochuelo mate en roughnessMap (~0.92 -> 235)
    rCtx.fillStyle = 'rgb(235, 235, 235)';
    rCtx.fillRect(innerX, curY, innerW, eachSpongeH);

    // Sutil línea de humedad/sombra en la unión bizcochuelo-relleno
    ctx.fillStyle = 'rgba(42, 20, 8, 0.14)';
    ctx.fillRect(innerX, curY, innerW, 4);
    ctx.fillRect(innerX, curY + eachSpongeH - 4, innerW, 4);

    curY += eachSpongeH;

    // Dibujar capa de relleno real con borde apenas ondulado
    if (i < layers) {
      const fSrc = i === 0 ? f2Src : f1Src; // arriba hacia abajo: capa 2 arriba, capa 1 abajo
      const actualSrc = layers === 1 ? f1Src : fSrc;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(innerX, curY);
      for (let x = 0; x <= innerW; x += 28) {
        ctx.lineTo(innerX + x, curY + Math.sin(x * 0.05 + i) * 3);
      }
      for (let x = innerW; x >= 0; x -= 28) {
        ctx.lineTo(innerX + x, curY + eachFillingH + Math.cos(x * 0.05 + i) * 3);
      }
      ctx.closePath();
      ctx.clip();
      ctx.drawImage(actualSrc, 0, 0, 512, 220, innerX, curY - 4, innerW, eachFillingH + 8);
      ctx.restore();

      // Relleno cremoso/húmedo (~0.28 -> 71)
      rCtx.fillStyle = 'rgb(71, 71, 71)';
      rCtx.fillRect(innerX, curY, innerW, eachFillingH);

      curY += eachFillingH;
    }
  }

  // Sutil sombra/unión entre cobertura y bizcochuelo (arriba y costados)
  ctx.fillStyle = 'rgba(42, 20, 8, 0.1)';
  ctx.fillRect(innerX, topCoatPx, innerW, 3);
  if (leftCoatPx > 0) ctx.fillRect(innerX, topCoatPx, 3, innerH);
  if (rightCoatPx > 0) ctx.fillRect(innerX + innerW - 3, topCoatPx, 3, innerH);

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const normalMap = deriveNormalMapFromCanvas(canvas, 2.6, 1, 1);
  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.colorSpace = THREE.NoColorSpace;

  return { map, normalMap, roughnessMap };
    },
    false
  );
}

/**
 * Textura realista del interior cortado de una frutilla fresca (borde rojo intenso, pulpa rosada, centro claro)
 */
export function createStrawberrySliceTexture(): THREE.CanvasTexture {
  return createStrawberrySliceBundle().map;
}

export function createStrawberrySliceBundle(): {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
} {
  return getCachedBundle('strawberrySlice', () => {
    const [canvas, ctx] = makeCanvas(256, 256);
  const [heightCanvas, hCtx] = makeCanvas(256, 256);
  ctx.clearRect(0, 0, 256, 256);
  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, 256, 256);

  // Forma acorazonada de frutilla cortada al medio
  const drawBerryPath = (c: CanvasRenderingContext2D) => {
    c.beginPath();
    c.moveTo(128, 236);
    c.bezierCurveTo(42, 190, 20, 100, 56, 48);
    c.bezierCurveTo(82, 16, 114, 24, 128, 44);
    c.bezierCurveTo(142, 24, 174, 16, 200, 48);
    c.bezierCurveTo(236, 100, 214, 190, 128, 236);
    c.closePath();
  };

  drawBerryPath(ctx);
  const rad = ctx.createRadialGradient(128, 122, 14, 128, 128, 116);
  rad.addColorStop(0, '#FFE4E6');
  rad.addColorStop(0.28, '#F68D97');
  rad.addColorStop(0.62, '#DC2636');
  rad.addColorStop(1, '#A6111F');
  ctx.fillStyle = rad;
  ctx.fill();

  // Líneas fibrosas radiales sutiles internas (color + relieve húmedo)
  ctx.save();
  drawBerryPath(ctx);
  ctx.clip();
  ctx.strokeStyle = 'rgba(255, 235, 235, 0.35)';
  ctx.lineWidth = 3;
  hCtx.strokeStyle = '#B8B8B8';
  hCtx.lineWidth = 3;
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(128, 118);
    ctx.lineTo(128 + Math.cos(a) * 90, 118 + Math.sin(a) * 95);
    ctx.stroke();

    hCtx.beginPath();
    hCtx.moveTo(128, 118);
    hCtx.lineTo(128 + Math.cos(a) * 90, 118 + Math.sin(a) * 95);
    hCtx.stroke();
  }
  ctx.restore();

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const normalMap = deriveNormalMapFromCanvas(heightCanvas, 1.5, 1, 1);
  return { map, normalMap };
  });
}

/**
 * Textura de piel exterior de frutilla fresca con semillitas doradas
 */
export function createStrawberrySkinTexture(): THREE.CanvasTexture {
  return createStrawberrySkinBundle().map;
}

export function createStrawberrySkinBundle(): {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  return getCachedBundle('strawberrySkin', () => {
    const [canvas, ctx] = makeCanvas(256, 256);
  const [heightCanvas, hCtx] = makeCanvas(256, 256);
  const [roughCanvas, rCtx] = makeCanvas(256, 256);
  const rand = mulberry32(404);

  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#EA2F3E');
  grad.addColorStop(0.55, '#C41624');
  grad.addColorStop(1, '#920C18');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  hCtx.fillStyle = '#A8A8A8';
  hCtx.fillRect(0, 0, 256, 256);

  // Piel muy húmeda y brillante (~0.12 = 31)
  rCtx.fillStyle = 'rgb(32, 32, 32)';
  rCtx.fillRect(0, 0, 256, 256);

  // Semillitas doradas (aquenios) en hoyuelos reales con relieve y variación de brillo
  for (let row = 0; row < 12; row++) {
    for (let col = 0; col < 12; col++) {
      const x = (col + (row % 2) * 0.5) * 21 + (rand() - 0.5) * 4;
      const y = row * 21 + (rand() - 0.5) * 4;

      ctx.fillStyle = 'rgba(78, 5, 12, 0.42)';
      ctx.beginPath();
      ctx.ellipse(x, y, 4.0, 2.8, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#F2C96B';
      ctx.beginPath();
      ctx.ellipse(x, y, 2.1, 1.3, 0, 0, Math.PI * 2);
      ctx.fill();

      // Hoyuelo hundido en el mapa de alturas + puntito saliente de semilla
      hCtx.fillStyle = '#383838';
      hCtx.beginPath();
      hCtx.ellipse(x, y, 4.6, 3.3, 0, 0, Math.PI * 2);
      hCtx.fill();

      hCtx.fillStyle = '#DCDCDC';
      hCtx.beginPath();
      hCtx.ellipse(x, y, 1.9, 1.2, 0, 0, Math.PI * 2);
      hCtx.fill();

      // Semilla más mate (~0.45 = 115) que la piel húmeda
      rCtx.fillStyle = 'rgb(115, 115, 115)';
      rCtx.beginPath();
      rCtx.ellipse(x, y, 2.5, 1.6, 0, 0, Math.PI * 2);
      rCtx.fill();
    }
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const normalMap = deriveNormalMapFromCanvas(heightCanvas, 2.6, 1, 1);
  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  return { map, normalMap, roughnessMap };
  });
}

/**
 * Texturas PBR de gajo de durazno en almíbar (pulpa fibrosa con leve rubor rosado cerca del carozo)
 */
export function createPeachFleshBundle(): {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  return getCachedBundle('peachFlesh', () => {
    const [canvas, ctx] = makeCanvas(256, 256);
  const [heightCanvas, hCtx] = makeCanvas(256, 256);
  const rand = mulberry32(612);

  const grad = ctx.createRadialGradient(128, 180, 12, 128, 128, 145);
  grad.addColorStop(0, '#E35B2B');
  grad.addColorStop(0.35, '#F59314');
  grad.addColorStop(0.85, '#FFA91F');
  grad.addColorStop(1, '#FFBF3F');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 160; i++) {
    const a = rand() * Math.PI * 2;
    const r0 = 20 + rand() * 80;
    const x1 = 128 + Math.cos(a) * r0;
    const y1 = 140 + Math.sin(a) * r0;
    const x2 = x1 + Math.cos(a) * (16 + rand() * 26);
    const y2 = y1 + Math.sin(a) * (16 + rand() * 26);

    ctx.strokeStyle = rand() > 0.5 ? 'rgba(255, 224, 150, 0.16)' : 'rgba(218, 92, 24, 0.12)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    const hv = rand() > 0.5 ? 148 : 108;
    hCtx.strokeStyle = `rgb(${hv}, ${hv}, ${hv})`;
    hCtx.lineWidth = 1.5;
    hCtx.beginPath();
    hCtx.moveTo(x1, y1);
    hCtx.lineTo(x2, y2);
    hCtx.stroke();
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const normalMap = deriveNormalMapFromCanvas(heightCanvas, 1.35, 1, 1);
  const roughnessMap = deriveRoughnessMapFromCanvas(heightCanvas, 0.08, 0.2, true, 1, 1);
  return { map, normalMap, roughnessMap };
  });
}

/**
 * Texturas PBR de merenguito horneado (base vainilla clara a punta levemente tostada, textura seca crocante)
 */
export function createMeringueTextureBundle(): {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  return getCachedBundle('meringue', () => {
    const [canvas, ctx] = makeCanvas(256, 256);
  const [heightCanvas, hCtx] = makeCanvas(256, 256);
  const rand = mulberry32(733);

  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#DFBB94');
  grad.addColorStop(0.35, '#EFE0CC');
  grad.addColorStop(1, '#FBF4EA');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 900; i++) {
    const px = rand() * 256;
    const py = rand() * 256;
    const pr = 0.6 + rand() * 1.4;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(130,90,50,0.06)';
    ctx.fillRect(px, py, pr, pr);
    const hv = rand() > 0.5 ? 144 : 112;
    hCtx.fillStyle = `rgb(${hv}, ${hv}, ${hv})`;
    hCtx.fillRect(px, py, pr, pr);
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const normalMap = deriveNormalMapFromCanvas(heightCanvas, 1.2, 1, 1);
  const roughnessMap = deriveRoughnessMapFromCanvas(heightCanvas, 0.72, 0.9, true, 1, 1);
  return { map, normalMap, roughnessMap };
  });
}

/**
 * Genera la textura de plaquita de dedicatoria artesanal (chocolate amargo o marfil con filete dorado)
 */
export function createDedicationPlaqueTexture(
  text: string,
  darkChocolateStyle: boolean
): THREE.CanvasTexture {
  const cleanText = text.trim().slice(0, 44);
  return getCachedBundle(
    `plaque|${cleanText}|${darkChocolateStyle ? 1 : 0}`,
    () => {
      const w = 512;
  const h = 192;
  const [canvas, ctx] = makeCanvas(w, h);

  // Fondo chocolate templado o marfil satinado
  const bg = ctx.createLinearGradient(0, 0, w, h);
  if (darkChocolateStyle) {
    bg.addColorStop(0, '#3D1D11');
    bg.addColorStop(0.5, '#2E140B');
    bg.addColorStop(1, '#3A1A0E');
  } else {
    bg.addColorStop(0, '#FFFDF9');
    bg.addColorStop(0.5, '#F9F1E4');
    bg.addColorStop(1, '#F5E9D8');
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Marco doble dorado fino
  ctx.strokeStyle = '#D9B15A';
  ctx.lineWidth = 5;
  ctx.strokeRect(12, 12, w - 24, h - 24);
  ctx.lineWidth = 1.8;
  ctx.strokeRect(20, 20, w - 40, h - 40);

  // Texto caligráfico centrado con ajuste automático de tamaño
  const cleanText = text.trim().slice(0, 44);
  ctx.fillStyle = darkChocolateStyle ? '#F7DF9C' : '#6B2F22';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  let fontSize = 42;
  while (fontSize > 20) {
    ctx.font = `italic 600 ${fontSize}px Georgia, "Times New Roman", serif`;
    if (ctx.measureText(cleanText).width <= w - 72) break;
    fontSize -= 2;
  }
  ctx.fillText(cleanText, w / 2, h / 2 + 2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
    },
    false
  );
}
