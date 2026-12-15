import * as THREE from 'three';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export type BakeryModelKey =
  | 'strawberry_whole'
  | 'strawberry_half'
  | 'peach_wedge'
  | 'chocolate_curl'
  | 'mint_leaf'
  | 'butterfly';

const BASE_URL = import.meta.env.BASE_URL;

/**
 * Rutas opcionales para modelos .glb reales exportados desde Blender / fotogrametría en /public/models/.
 * Si el archivo existe en /public/models/, reemplaza automáticamente a la geometría procedural.
 */
export const BAKERY_MODEL_URLS: Record<BakeryModelKey, string> = {
  strawberry_whole: `${BASE_URL}models/strawberry_whole.glb`,
  strawberry_half: `${BASE_URL}models/strawberry_half.glb`,
  peach_wedge: `${BASE_URL}models/peach_wedge.glb`,
  chocolate_curl: `${BASE_URL}models/chocolate_curl.glb`,
  mint_leaf: `${BASE_URL}models/mint_leaf.glb`,
  butterfly: `${BASE_URL}models/butterfly.glb`,
};

const modelTemplateCache = new Map<BakeryModelKey, THREE.Group>();
let preloadPromise: Promise<boolean> | null = null;

function isGlbMagicBuffer(buffer: ArrayBuffer): boolean {
  if (buffer.byteLength < 12) return false;
  const view = new DataView(buffer);
  // Magic bytes "glTF" en little-endian = 0x46546C67
  return view.getUint32(0, true) === 0x46546c67;
}

/**
 * Precarga modelos .glb personalizados si existen en /public/models/.
 * Valida la cabecera binaria glTF para evitar errores cuando el servidor SPA devuelve index.html en 404.
 * Retorna true si al menos un modelo .glb nuevo fue cargado.
 */
export function preloadBakeryModels(): Promise<boolean> {
  if (preloadPromise) return preloadPromise;

  const loader = new GLTFLoader();
  const draco = new DRACOLoader();
  draco.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/');
  loader.setDRACOLoader(draco);

  const entries = Object.entries(BAKERY_MODEL_URLS) as Array<[BakeryModelKey, string]>;

  preloadPromise = Promise.all(
    entries.map(async ([key, url]) => {
      try {
        const res = await fetch(url);
        if (!res.ok) return false;
        const ct = res.headers.get('content-type') ?? '';
        if (ct.includes('text/html')) return false;

        const buffer = await res.arrayBuffer();
        if (!isGlbMagicBuffer(buffer)) return false;

        const gltf = await loader.parseAsync(buffer, `${BASE_URL}models/`);
        const root = new THREE.Group();
        const model = gltf.scene;

        // Normalizar tamaño máximo a 1.0 unidad y centrar base en (0, 0, 0)
        const box = new THREE.Box3().setFromObject(model);
        const size = box.getSize(new THREE.Vector3());
        const center = box.getCenter(new THREE.Vector3());
        const maxDim = Math.max(size.x, size.y, size.z, 0.001);
        const normScale = 1 / maxDim;

        model.position.set(-center.x * normScale, -box.min.y * normScale, -center.z * normScale);
        model.scale.setScalar(normScale);
        model.traverse((child) => {
          if (child instanceof THREE.Mesh) {
            child.castShadow = true;
            child.receiveShadow = true;
          }
        });

        root.add(model);
        modelTemplateCache.set(key, root);
        return true;
      } catch {
        return false;
      }
    })
  )
    .then((results) => results.some(Boolean))
    .finally(() => {
      draco.dispose();
    });

  return preloadPromise;
}

/**
 * Clona un modelo .glb precargado ajustado a `targetMaxSize` unidades de escena, o null si usa fallback 3D.
 */
export function cloneBakeryModel(key: BakeryModelKey, targetMaxSize: number): THREE.Group | null {
  const tpl = modelTemplateCache.get(key);
  if (!tpl) return null;
  const clone = tpl.clone(true);
  clone.scale.setScalar(targetMaxSize);
  return clone;
}

/**
 * Frutilla 3D esculpida entera (silueta cónica-acorazonada con leve asimetría orgánica)
 */
export function createSculptedWholeStrawberryGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.088, 18, 14);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);

    // yNorm: -1 (punta inferior) .. +1 (hombro superior)
    const yNorm = y / 0.088;
    // Estrechar hacia la punta inferior y ensanchar suavemente en los hombros
    const taper = 0.56 + 0.48 * Math.pow((yNorm + 1) * 0.5, 0.62);
    const shoulderDimple = yNorm > 0.72 ? (yNorm - 0.72) * 0.045 : 0;
    const angle = Math.atan2(z, x);
    const organic = 1 + Math.sin(angle * 3 + yNorm * 2) * 0.035;

    pos.setXYZ(
      i,
      x * taper * organic * 0.96,
      y * 1.18 - shoulderDimple,
      z * taper * organic * 0.92
    );
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Cáliz de 5 hojitas verdes curvadas para coronar las frutillas frescas
 */
export function createStrawberryCalyxGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const petals = 5;
  for (let i = 0; i < petals; i++) {
    const a0 = (i / petals) * Math.PI * 2;
    const aMid = a0 + Math.PI / petals;
    const aNext = ((i + 1) / petals) * Math.PI * 2;
    const rOuter = 0.056;
    const rInner = 0.017;

    if (i === 0) shape.moveTo(Math.cos(a0) * rInner, Math.sin(a0) * rInner);
    shape.quadraticCurveTo(
      Math.cos(aMid - 0.18) * (rOuter * 0.65),
      Math.sin(aMid - 0.18) * (rOuter * 0.65),
      Math.cos(aMid) * rOuter,
      Math.sin(aMid) * rOuter
    );
    shape.quadraticCurveTo(
      Math.cos(aMid + 0.18) * (rOuter * 0.65),
      Math.sin(aMid + 0.18) * (rOuter * 0.65),
      Math.cos(aNext) * rInner,
      Math.sin(aNext) * rInner
    );
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.005,
    bevelEnabled: false,
    curveSegments: 4,
  });
  geo.rotateX(-Math.PI / 2);

  // Curvar ligeramente las puntas de las hojitas hacia abajo abrazando el hombro de la frutilla
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    pos.setY(i, y + 0.006 - r * r * 3.8);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Geometrías de media frutilla 3D sólida (dorso esculpido con piel + cara de corte acorazonada sin bordes rectangulares)
 */
export function createSculptedHalfStrawberryGeometries(): {
  backGeo: THREE.BufferGeometry;
  cutFaceGeo: THREE.BufferGeometry;
} {
  // 1. Media cúpula esculpida en forma acorazonada
  const backGeo = new THREE.SphereGeometry(0.088, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.52);
  const bPos = backGeo.attributes.position;
  for (let i = 0; i < bPos.count; i++) {
    const x = bPos.getX(i);
    const y = bPos.getY(i);
    const z = bPos.getZ(i);
    // z: -0.088 (hombro ancho) .. +0.088 (punta)
    const zNorm = z / 0.088; // -1..1
    const widthScale = 1.04 - Math.max(0, zNorm) * 0.52 + (zNorm < -0.2 ? 0.06 : 0);
    bPos.setXYZ(i, x * widthScale * 0.94, y * 0.56, z * 1.18);
  }
  backGeo.computeVertexNormals();

  // 2. Cara plana acorazonada exacta (mismo contorno que la pulpa cortada)
  const s = new THREE.Shape();
  s.moveTo(0, 0.102); // punta inferior (+Z después de rotar)
  s.bezierCurveTo(-0.072, 0.06, -0.088, -0.025, -0.056, -0.078);
  s.bezierCurveTo(-0.032, -0.105, -0.01, -0.095, 0, -0.078);
  s.bezierCurveTo(0.01, -0.095, 0.032, -0.105, 0.056, -0.078);
  s.bezierCurveTo(0.088, -0.025, 0.072, 0.06, 0, 0.102);
  s.closePath();

  const cutFaceGeo = new THREE.ShapeGeometry(s, 12);
  cutFaceGeo.rotateX(Math.PI / 2);

  // Mapear UVs exactamente al lienzo de createStrawberrySliceTexture()
  const cPos = cutFaceGeo.attributes.position;
  const cUv = cutFaceGeo.attributes.uv;
  for (let i = 0; i < cPos.count; i++) {
    const px = cPos.getX(i);
    const pz = cPos.getZ(i);
    cUv.setXY(i, 0.5 + px / 0.185, 0.5 - pz / 0.215);
  }
  cutFaceGeo.computeVertexNormals();

  return { backGeo, cutFaceGeo };
}

/**
 * Hoja fresca de menta 3D curvada con nervadura central (contraste botánico natural junto a frutillas/duraznos)
 */
export function createMintLeafGeometry(): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(0.095, 0.155, 6, 10);
  geo.translate(0, 0.075, 0);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i); // 0 .. 0.155
    const t = Math.max(0, Math.min(1, y / 0.155));
    // Silueta ovalada puntiaguda de hoja de menta + borde suavemente dentado
    const profile = Math.sin(Math.pow(t, 0.72) * Math.PI);
    const serration = 1 + Math.sin(t * Math.PI * 12) * 0.07;
    const xShaped = x * profile * serration;

    // Pliegue central en V y arco natural hacia la punta
    const foldZ = Math.abs(xShaped) * 0.28;
    const archZ = -Math.pow(t, 1.8) * 0.038;
    pos.setXYZ(i, xShaped, y, foldZ + archZ);
  }
  geo.rotateX(-Math.PI / 2 + 0.18);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Rulo / cigarrillo de chocolate templado en 3D (espiral de cinta con grosor sutil)
 */
export function createChocolateCurlGeometry(): THREE.BufferGeometry {
  const turns = 1.45;
  const lengthSegs = 22;
  const widthSegs = 4;
  const curlRadius = 0.022;
  const ribbonW = 0.068;

  const positions: number[] = [];
  const indices: number[] = [];
  const stride = widthSegs + 1;

  for (let i = 0; i <= lengthSegs; i++) {
    const t = i / lengthSegs;
    const theta = t * Math.PI * 2 * turns;
    const r = curlRadius * (0.72 + t * 0.45);
    const cx = Math.cos(theta) * r;
    const cy = Math.sin(theta) * r;
    const zShift = (t - 0.5) * 0.028;

    for (let j = 0; j <= widthSegs; j++) {
      const u = j / widthSegs - 0.5;
      // Borde levemente ahusado en los extremos del rulo
      const edgeTaper = 1 - Math.pow(t * 2 - 1, 4) * 0.28;
      positions.push(cx, cy, zShift + u * ribbonW * edgeTaper);
    }
  }

  for (let i = 0; i < lengthSegs; i++) {
    const rowA = i * stride;
    const rowB = (i + 1) * stride;
    for (let j = 0; j < widthSegs; j++) {
      const a = rowA + j;
      const b = rowA + j + 1;
      const c = rowB + j;
      const d = rowB + j + 1;
      indices.push(a, b, c);
      indices.push(b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Ala curva 3D para mariposas de oblea comestible (evita planos rectos rígidos)
 */
export function createCurvedButterflyWingGeometry(): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(0.28, 0.3, 8, 8);
  geo.translate(0.14, 0, 0);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i); // 0 .. 0.28 desde el cuerpo hacia la punta
    const y = pos.getY(i); // -0.15 .. +0.15
    const xNorm = x / 0.28;
    const yNorm = y / 0.15;
    // Curvatura natural del ala + leve elevación orgánica en la punta superior
    const camber = Math.sin(xNorm * Math.PI * 0.85) * 0.028 + Math.pow(xNorm, 2) * yNorm * 0.014;
    pos.setZ(i, camber);
  }
  geo.computeVertexNormals();
  return geo;
}
