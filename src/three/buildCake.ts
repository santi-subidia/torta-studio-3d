import * as THREE from 'three';
import {
  calculateCakeMetrics,
  FILLING_OPTIONS,
  SPONGE_OPTIONS,
  type CakeConfigState,
  type CakeShape,
} from '../config/cakeConfig';
import { buildRealisticFillingLayer } from './buildFillings';
import {
  cloneBakeryModel,
  createChocolateCurlGeometry,
  createCurvedButterflyWingGeometry,
  createMintLeafGeometry,
  createSculptedHalfStrawberryGeometries,
  createSculptedWholeStrawberryGeometry,
  createStrawberryCalyxGeometry,
} from './bakeryAssets';
import {
  createButtercreamTextureBundle,
  createButterflySpatulaSideTexture,
  createButterflyWingTexture,
  createCrossSectionTexture,
  createDedicationPlaqueTexture,
  createEdibleSheetTexture,
  createGanacheSideTexture,
  createLaceDoilyTexture,
  createMeringueTextureBundle,
  createPeachFleshBundle,
  createSpongeTextureBundle,
  createStrawberrySkinBundle,
  createStrawberrySliceBundle,
  createTopSwirlTextureBundle,
} from './textures';

export interface AnimatedTier {
  group: THREE.Group;
  baseY: number;
  explodeOffset: number;
  layerIndex: number;
  role: 'sponge' | 'filling1' | 'filling2';
}

export interface BuildCakeOptions {
  includeCutaway?: boolean;
  includeInterior?: boolean;
  includeFillings?: boolean;
  includeExterior?: boolean;
}

export interface CakeRig {
  root: THREE.Group;
  cakeBody: THREE.Group;
  blankGroup: THREE.Group;
  interiorGroup: THREE.Group;
  exteriorGroup: THREE.Group;
  clocheGroup: THREE.Group;
  clocheMaterials: THREE.MeshPhysicalMaterial[];
  cutawayGroup: THREE.Group;
  cutSliceGroup: THREE.Group;
  cutSliceDir: THREE.Vector3;
  standGroup: THREE.Group;
  standDoilyMesh: THREE.Mesh | null;
  plaqueGroup: THREE.Group | null;
  tiers: AnimatedTier[];
  cakeHeight: number;
  cakeRadiusOrHalfWidth: number;
  ensureCutaway: () => void;
  updateDedication: (dedication: string) => void;
  dispose: () => void;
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

function createRoundedRectShape(width: number, depth: number, cornerRadius: number): THREE.Shape {
  const s = new THREE.Shape();
  const hw = width / 2;
  const hd = depth / 2;
  const r = Math.min(cornerRadius, hw * 0.45, hd * 0.45);
  s.moveTo(-hw + r, -hd);
  s.lineTo(hw - r, -hd);
  s.quadraticCurveTo(hw, -hd, hw, -hd + r);
  s.lineTo(hw, hd - r);
  s.quadraticCurveTo(hw, hd, hw - r, hd);
  s.lineTo(-hw + r, hd);
  s.quadraticCurveTo(-hw, hd, -hw, hd - r);
  s.lineTo(-hw, -hd + r);
  s.quadraticCurveTo(-hw, -hd, -hw + r, -hd);
  return s;
}

function createSlabGeometry(
  shape: CakeShape,
  radius: number,
  width: number,
  depth: number,
  height: number,
  bevel = 0.012,
  edgeStyle: 'soft' | 'raw_crown' = 'soft'
): THREE.BufferGeometry {
  if (shape === 'round') {
    const geo = new THREE.CylinderGeometry(radius, radius, height, 76, 12);
    const pos = geo.attributes.position;
    const halfH = height / 2;
    const bevelZone = Math.min(0.055, height * 0.07);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const rDist = Math.hypot(x, z);
      const angle = Math.atan2(z, x);

      if (edgeStyle === 'raw_crown' && y > halfH - 0.025 && rDist > radius * 0.8) {
        // Borde artesanal apenas elevado y ondulado de espátula alta (buttercream moderno)
        const crownRim =
          Math.max(0, (rDist - radius * 0.82) / (radius * 0.18)) *
          (0.011 + Math.sin(angle * 5 + 0.6) * 0.004 + Math.cos(angle * 11) * 0.0025);
        pos.setY(i, y + crownRim);
      }

      if (rDist > radius * 0.85) {
        // Borde superior suavemente redondeado o filo sutil de espátula
        let topSoften = 0;
        if (edgeStyle === 'soft' && y > halfH - bevelZone) {
          const t = (y - (halfH - bevelZone)) / bevelZone;
          topSoften = t * t * 0.022;
        }
        // Micro-variación artesanal que rompe el aspecto "cilindro de fábrica"
        const artisanWave =
          Math.sin(angle * 7 + y * 5) * 0.0032 + Math.cos(angle * 13 - y * 8) * 0.0018;
        const scaleR = 1 - topSoften + artisanWave;
        pos.setX(i, x * scaleR);
        pos.setZ(i, z * scaleR);
      }
    }
    geo.computeVertexNormals();
    return geo;
  }
  const rectShape = createRoundedRectShape(width, depth, Math.min(width, depth) * 0.12);
  const extrudeHeight = Math.max(0.01, height - bevel * 2);
  const geo = new THREE.ExtrudeGeometry(rectShape, {
    depth: extrudeHeight,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 3,
    curveSegments: 14,
  });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, -extrudeHeight / 2, 0);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Geometría orgánica para pisos de bizcochuelo:
 * añade una levísima pancita horneada y micro-irregularidad en los bordes para que no parezca plástico liso.
 */
function createOrganicSpongeGeometry(
  shape: CakeShape,
  radius: number,
  width: number,
  depth: number,
  height: number
): THREE.BufferGeometry {
  if (shape === 'round') {
    const geo = new THREE.CylinderGeometry(radius, radius * 1.006, height, 72, 10);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const rDist = Math.hypot(x, z);
      if (rDist > radius * 0.82) {
        const angle = Math.atan2(z, x);
        const yNorm = y / Math.max(0.01, height / 2); // -1..1
        // Ligero abombado de horneado + micro rugosidad orgánica de miga
        const belly = (1 - yNorm * yNorm) * 0.016;
        const crumbWave =
          Math.sin(angle * 11 + y * 16) * 0.0045 +
          Math.cos(angle * 23 - y * 24) * 0.0028;
        const factor = 1 + belly + crumbWave;
        pos.setX(i, x * factor);
        pos.setZ(i, z * factor);
      }
    }
    geo.computeVertexNormals();
    return geo;
  }

  // Rectangular con ligera irregularidad artesanal
  const geo = createSlabGeometry('rectangular', radius, width, depth, height, 0.014);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const yNorm = y / Math.max(0.01, height / 2);
    const belly = (1 - yNorm * yNorm) * 0.012;
    const wave = Math.sin(x * 14 + z * 14 + y * 20) * 0.003;
    pos.setX(i, x * (1 + belly) + wave);
    pos.setZ(i, z * (1 + belly) + wave);
  }
  geo.computeVertexNormals();
  return geo;
}

interface PerimeterPoint {
  x: number;
  z: number;
  nx: number;
  nz: number;
  angle: number;
}

function samplePerimeter(
  shape: CakeShape,
  radius: number,
  width: number,
  depth: number,
  count: number,
  inset = 0.12,
  arcStart = 0,
  arcSpan = Math.PI * 2
): PerimeterPoint[] {
  const pts: PerimeterPoint[] = [];

  if (shape === 'round') {
    const r = Math.max(0.1, radius - inset);
    for (let i = 0; i < count; i++) {
      const t = arcSpan >= Math.PI * 1.99 ? i / count : i / Math.max(1, count - 1);
      const a = arcStart + t * arcSpan;
      const nx = Math.cos(a);
      const nz = Math.sin(a);
      pts.push({ x: nx * r, z: nz * r, nx, nz, angle: a });
    }
    return pts;
  }

  const w = Math.max(0.2, width - inset * 2);
  const d = Math.max(0.2, depth - inset * 2);
  const hw = w / 2;
  const hd = d / 2;
  const perimeter = 2 * (w + d);
  const startFrac = (arcStart / (Math.PI * 2) + 1) % 1;
  const spanFrac = arcSpan / (Math.PI * 2);

  for (let i = 0; i < count; i++) {
    const frac =
      (startFrac + (arcSpan >= Math.PI * 1.99 ? i / count : i / Math.max(1, count - 1)) * spanFrac) % 1;
    let dist = frac * perimeter;
    let x = 0;
    let z = 0;
    let nx = 0;
    let nz = 1;

    if (dist < w) {
      x = -hw + dist;
      z = hd;
      nx = 0;
      nz = 1;
    } else if (dist < w + d) {
      dist -= w;
      x = hw;
      z = hd - dist;
      nx = 1;
      nz = 0;
    } else if (dist < 2 * w + d) {
      dist -= w + d;
      x = hw - dist;
      z = -hd;
      nx = 0;
      nz = -1;
    } else {
      dist -= 2 * w + d;
      x = -hw;
      z = -hd + dist;
      nx = -1;
      nz = 0;
    }
    const angle = Math.atan2(nz, nx);
    pts.push({ x, z, nx, nz, angle });
  }

  return pts;
}

/**
 * Crea una roseta 3D realista de manga con PICO ESTRELLA 1M (estrías/surcos marcados en espiral ascendente)
 */
function createPipedRosetteGeometry(outerRadius: number, height: number): THREE.BufferGeometry {
  const points: THREE.Vector3[] = [];
  const turns = 2.35;
  const steps = 36;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const angle = t * Math.PI * 2 * turns;
    const r = outerRadius * Math.pow(1 - t * 0.9, 0.88);
    const y = Math.sin(t * Math.PI * 0.72) * height * 0.45 + t * height * 0.72;
    points.push(new THREE.Vector3(Math.cos(angle) * r, y, Math.sin(angle) * r));
  }
  const curve = new THREE.CatmullRomCurve3(points);
  const tubularSegs = 48;
  const radialSegs = 18;
  const tubeRadius = outerRadius * 0.44;
  const geo = new THREE.TubeGeometry(curve, tubularSegs, tubeRadius, radialSegs, false);

  // Deformar cada anillo radial en forma de estrella de 6 puntas (pico rizado 1M) + punta afinada final
  const pos = geo.attributes.position;
  const ringLen = radialSegs + 1;
  const center = new THREE.Vector3();
  const v = new THREE.Vector3();

  for (let i = 0; i <= tubularSegs; i++) {
    const t = i / tubularSegs;
    curve.getPointAt(t, center);
    // Afinar la cola inicial y el pico superior final como una roseta real levantada con manga
    const startTaper = t < 0.08 ? 0.55 + (t / 0.08) * 0.45 : 1;
    const endTaper = t > 0.78 ? Math.max(0.16, 1 - ((t - 0.78) / 0.22) * 0.84) : 1;
    const taper = startTaper * endTaper;

    for (let j = 0; j < ringLen; j++) {
      const idx = i * ringLen + j;
      v.fromBufferAttribute(pos, idx).sub(center);
      const theta = (j / radialSegs) * Math.PI * 2;
      // 6 surcos profundos de pico estrella rotando sutilmente a lo largo del espiral
      const starFlute = 1 + Math.cos(theta * 6 + t * 4.5) * 0.27;
      v.multiplyScalar(taper * starFlute);
      v.add(center);
      pos.setXYZ(idx, v.x, v.y, v.z);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Conchita/copete rizado con pico estrella 1M para la guarda inferior (Foto 1)
 */
function createShellTuftGeometry(size: number): THREE.BufferGeometry {
  const geo = new THREE.ConeGeometry(size, size * 1.55, 18, 6);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const angle = Math.atan2(z, x);
    const starFlute = 1 + Math.cos(angle * 6) * 0.24;
    // Curvar la punta suavemente hacia atrás como una conchita de manga
    const yNorm = (y + size * 0.775) / (size * 1.55);
    const curlZ = yNorm * yNorm * size * 0.35;
    pos.setXYZ(i, x * starFlute, y, z * starFlute - curlZ);
  }
  geo.rotateX(Math.PI * 0.28);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Gajo curvo de durazno en almíbar (Foto 2)
 */
function createCurvedPeachWedgeGeometry(size: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.absarc(0, 0, size, Math.PI * 0.08, Math.PI * 0.92, false);
  s.absarc(0, size * 0.18, size * 0.52, Math.PI * 0.88, Math.PI * 0.12, true);
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: size * 0.42,
    bevelEnabled: true,
    bevelThickness: size * 0.12,
    bevelSize: size * 0.1,
    bevelSegments: 3,
    curveSegments: 14,
  });
  geo.center();
  geo.computeVertexNormals();
  return geo;
}

/**
 * Merenguito rizado con estrías de manga (Foto 2)
 */
function createFlutedMeringueGeometry(size: number): THREE.BufferGeometry {
  const geo = new THREE.ConeGeometry(size, size * 1.65, 21, 7);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const angle = Math.atan2(z, x);
    const yNorm = (y + size * 0.825) / (size * 1.65);
    const twist = yNorm * 1.1;
    const flute = 1 + Math.cos((angle + twist) * 7) * 0.22;
    const pinch = 1 + Math.sin(yNorm * Math.PI) * 0.14;
    pos.setXYZ(i, x * flute * pinch, y, z * flute * pinch);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Viruta curvada de chocolate rallado (Foto 1)
 */
function createCurvedShavingGeometry(): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(0.085, 0.036, 6, 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = Math.cos((x / 0.0425) * Math.PI * 0.55) * 0.016;
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

function sampleDripLength(phase: number, cakeHeight: number): number {
  const p1 = Math.pow(0.5 + 0.5 * Math.sin(phase * 15 + 0.4), 3.2);
  const p2 = Math.pow(0.5 + 0.5 * Math.sin(phase * 23 - 1.1), 4.0);
  const p3 = Math.pow(0.5 + 0.5 * Math.cos(phase * 9 + 2.0), 2.2);
  const baseScallop = 0.045 + 0.025 * Math.sin(phase * 15 + 0.4);
  const drop = (p1 * 0.42 + p2 * 0.32 + p3 * 0.16) * cakeHeight * 0.62;
  return Math.min(cakeHeight * 0.78, baseScallop + drop);
}

/**
 * Genera una malla continua orgánica de drip de chocolate (tapa superior con borde redondeado + cortina continua de gotas viscosas).
 * Soporta torta redonda completa o porción/arco en cutaway (convención theta de CylinderGeometry: x=sin, z=cos).
 */
function createRoundChocolateDripGeometry(
  radius: number,
  cakeHeight: number,
  arcStart = 0,
  arcSpan = Math.PI * 2
): THREE.BufferGeometry {
  const isFull = arcSpan >= Math.PI * 1.999;
  const radialSegs = Math.max(36, Math.round(144 * (arcSpan / (Math.PI * 2))));
  const ySegs = 12;
  const topY = cakeHeight + 0.02;

  const positions: number[] = [];
  const indices: number[] = [];

  // 1. Tapa superior del ganache (centro en y = topY + anillo en borde interior)
  const centerIdx = 0;
  positions.push(0, topY, 0);

  const ringStart = 1;
  const innerRimR = Math.max(0.05, radius - 0.015);
  for (let s = 0; s <= radialSegs; s++) {
    const t = s / radialSegs;
    const th = arcStart + t * arcSpan;
    positions.push(Math.sin(th) * innerRimR, topY, Math.cos(th) * innerRimR);
  }
  for (let s = 0; s < radialSegs; s++) {
    indices.push(centerIdx, ringStart + s, ringStart + s + 1);
  }

  // 2. Cortina continua con borde redondeado y gotas viscosas abultadas en la punta
  const curtainStart = positions.length / 3;
  const stride = radialSegs + 1;

  for (let iy = 0; iy <= ySegs; iy++) {
    const v = iy / ySegs; // 0 = borde superior, 1 = punta inferior de la gota
    for (let s = 0; s <= radialSegs; s++) {
      const t = s / radialSegs;
      const th = arcStart + t * arcSpan;
      const dropLen = sampleDripLength(th, cakeHeight);

      // Perfil radial viscoso: sube un poco al desbordar y engrosa sutilmente la gota en la punta
      let rOffset = 0;
      if (v === 0) {
        rOffset = -0.015;
      } else if (v < 0.2) {
        const k = v / 0.2;
        rOffset = -0.015 + Math.sin(k * Math.PI * 0.5) * 0.038;
      } else if (v < 0.85) {
        rOffset = 0.02;
      } else {
        const k = (v - 0.85) / 0.15;
        const dropBulge = dropLen > 0.14 ? Math.sin(k * Math.PI) * 0.012 : 0;
        rOffset = 0.02 * (1 - k * 0.88) + dropBulge;
      }

      const r = radius + rOffset;
      const y = topY - Math.pow(v, 0.92) * (dropLen + 0.02);
      positions.push(Math.sin(th) * r, y, Math.cos(th) * r);
    }
  }

  for (let iy = 0; iy < ySegs; iy++) {
    const rowA = curtainStart + iy * stride;
    const rowB = curtainStart + (iy + 1) * stride;
    for (let s = 0; s < radialSegs; s++) {
      const a = rowA + s;
      const b = rowA + s + 1;
      const c = rowB + s;
      const d = rowB + s + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  // Si es arco parcial (cutaway), cerrar el borde si hace falta; no es necesario ya que el corte es plano
  void isFull;

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Genera malla continua orgánica de drip de chocolate para tortas rectangulares (entera o recortada en cutaway).
 */
function createRectChocolateDripGeometry(
  width: number,
  depth: number,
  cakeHeight: number,
  cutMask: { front?: boolean; back?: boolean; left?: boolean; right?: boolean } = {}
): THREE.BufferGeometry {
  const perimCount = 152;
  const ySegs = 12;
  const topY = cakeHeight + 0.02;
  const hw = width / 2;
  const hd = depth / 2;
  const cornerR = Math.min(width, depth) * 0.12;

  // Muestrear puntos ordenados CCW alrededor del rectángulo redondeado
  const pts: Array<{ x: number; z: number; nx: number; nz: number; isCut: boolean }> = [];
  const rawPts = samplePerimeter('rectangular', 1, width, depth, perimCount, 0);
  for (const p of rawPts) {
    // Suavizar esquinas al radio del slab
    let x = p.x;
    let z = p.z;
    const innerW = hw - cornerR;
    const innerD = hd - cornerR;
    const dx = Math.max(0, Math.abs(x) - innerW);
    const dz = Math.max(0, Math.abs(z) - innerD);
    if (dx > 0 && dz > 0) {
      const dist = Math.hypot(dx, dz);
      if (dist > cornerR) {
        const s = cornerR / dist;
        x = Math.sign(x) * (innerW + dx * s);
        z = Math.sign(z) * (innerD + dz * s);
      }
    }
    const isCut =
      (cutMask.front && z > hd - 0.02) ||
      (cutMask.back && z < -hd + 0.02) ||
      (cutMask.right && x > hw - 0.02) ||
      (cutMask.left && x < -hw + 0.02);
    pts.push({ x, z, nx: p.nx, nz: p.nz, isCut: Boolean(isCut) });
  }

  const positions: number[] = [];
  const indices: number[] = [];

  positions.push(0, topY, 0);
  const ringStart = 1;
  for (let i = 0; i <= pts.length; i++) {
    const p = pts[i % pts.length];
    positions.push(p.x * 0.985, topY, p.z * 0.985);
  }
  for (let i = 0; i < pts.length; i++) {
    indices.push(0, ringStart + i, ringStart + i + 1);
  }

  const curtainStart = positions.length / 3;
  const stride = pts.length + 1;

  for (let iy = 0; iy <= ySegs; iy++) {
    const v = iy / ySegs;
    for (let i = 0; i <= pts.length; i++) {
      const p = pts[i % pts.length];
      const phase = (i / pts.length) * Math.PI * 2;
      const dropLen = p.isCut ? 0.008 : sampleDripLength(phase, cakeHeight);

      let nOff = 0;
      if (p.isCut) {
        nOff = 0.002;
      } else if (v === 0) {
        nOff = -0.01;
      } else if (v < 0.2) {
        nOff = -0.01 + Math.sin((v / 0.2) * Math.PI * 0.5) * 0.032;
      } else if (v < 0.85) {
        nOff = 0.018;
      } else {
        const k = (v - 0.85) / 0.15;
        const bulge = dropLen > 0.14 ? Math.sin(k * Math.PI) * 0.011 : 0;
        nOff = 0.018 * (1 - k * 0.88) + bulge;
      }

      const y = topY - Math.pow(v, 0.92) * (dropLen + 0.02);
      positions.push(p.x + p.nx * nOff, y, p.z + p.nz * nOff);
    }
  }

  for (let iy = 0; iy < ySegs; iy++) {
    const rowA = curtainStart + iy * stride;
    const rowB = curtainStart + (iy + 1) * stride;
    for (let i = 0; i < pts.length; i++) {
      const a = rowA + i;
      const b = rowA + i + 1;
      const c = rowB + i;
      const d = rowB + i + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Construye una sola malla fusionada de motitas finas (cacao amargo o azúcar impalpable) en posiciones dadas
 */
function createMergedDustMesh(
  points: Array<{ x: number; y: number; z: number }>,
  mat: THREE.Material,
  rand: () => number,
  flakeSize = 0.0055
): THREE.Mesh {
  const positions: number[] = [];
  const indices: number[] = [];
  let vBase = 0;

  for (const pt of points) {
    const s = flakeSize * (0.65 + rand() * 0.8);
    const yaw = rand() * Math.PI * 2;
    const c = Math.cos(yaw);
    const sn = Math.sin(yaw);
    // Pequeño triángulo plano ligeramente inclinado para captar luz sin costo de polígonos
    const p0x = pt.x + c * s;
    const p0z = pt.z + sn * s;
    const p1x = pt.x - c * s * 0.7 - sn * s * 0.6;
    const p1z = pt.z - sn * s * 0.7 + c * s * 0.6;
    const p2x = pt.x - c * s * 0.5 + sn * s * 0.7;
    const p2z = pt.z - sn * s * 0.5 - c * s * 0.7;

    positions.push(p0x, pt.y + s * 0.25, p0z, p1x, pt.y, p1z, p2x, pt.y + s * 0.12, p2z);
    indices.push(vBase, vBase + 1, vBase + 2);
    vBase += 3;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mesh = new THREE.Mesh(geo, mat);
  mesh.userData.skipAO = true;
  return mesh;
}

function stripBoxFaces(geo: THREE.BoxGeometry, omitFaceIndices: number[]): THREE.BoxGeometry {
  const srcIndex = geo.getIndex()!;
  const keptIndices: number[] = [];
  const newGroups: Array<{ start: number; count: number; materialIndex: number }> = [];
  for (let gIdx = 0; gIdx < geo.groups.length; gIdx++) {
    const g = geo.groups[gIdx];
    if (omitFaceIndices.includes(gIdx)) continue;
    const start = keptIndices.length;
    for (let k = 0; k < g.count; k++) {
      keptIndices.push(srcIndex.getX(g.start + k));
    }
    newGroups.push({ start, count: g.count, materialIndex: g.materialIndex ?? gIdx });
  }
  geo.setIndex(keptIndices);
  geo.clearGroups();
  for (const ng of newGroups) {
    geo.addGroup(ng.start, ng.count, ng.materialIndex);
  }
  return geo;
}

/**
 * Construye la geometría 3D esculpida de una cara de corte transversal (sin plano rígido):
 * - Cobertura superior/lateral levemente saliente con filo de cuchillo
 * - Pisos de bizcochuelo apenas hundidos con micro-rugosidad 3D de miga porosa
 * - Capas de relleno acolchadas que sobresalen orgánicamente en 3D
 */
function createSculptedCutFaceGeometry(
  width: number,
  height: number,
  layers: 1 | 2,
  coatSides: { left?: boolean; right?: boolean },
  mirrorU = false
): THREE.BufferGeometry {
  const segX = Math.max(28, Math.round(width * 28));
  const segY = 48;
  const geo = new THREE.PlaneGeometry(width, height, segX, segY);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;

  const topCoatFrac = 28 / 512;
  const sideCoatFrac = 24 / 512;
  const vTopCoat = 1 - topCoatFrac;
  const innerHFrac = 1 - topCoatFrac;
  const fillingRatio = layers === 1 ? 0.22 : 0.17;
  const bandFrac = innerHFrac * fillingRatio;
  const spongeCount = layers === 1 ? 2 : 3;
  const spongeFrac = (innerHFrac - bandFrac * layers) / spongeCount;

  // Coordenadas verticales de cada banda (en espacio v: 0 = abajo, 1 = arriba)
  const bands: Array<{ v0: number; v1: number }> = [];
  if (layers === 1) {
    bands.push({ v0: spongeFrac, v1: spongeFrac + bandFrac });
  } else {
    bands.push({ v0: spongeFrac, v1: spongeFrac + bandFrac });
    bands.push({ v0: spongeFrac * 2 + bandFrac, v1: spongeFrac * 2 + bandFrac * 2 });
  }

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const uOrig = uv.getX(i);
    if (mirrorU) {
      uv.setX(i, 1 - uOrig);
    }

    const uNorm = x / width + 0.5; // 0 (izq) .. 1 (der)
    const vNorm = y / height + 0.5; // 0 (abajo) .. 1 (arriba)

    // Mantener perímetro exterior exactamente en z = 0 para unión hermética sin grietas
    const edgeX = Math.min(uNorm, 1 - uNorm) * 18;
    const edgeY = Math.min(vNorm, 1 - vNorm) * 20;
    const edgeFade = Math.min(1, Math.min(edgeX, edgeY));

    const inLeftCoat = coatSides.left && uNorm < sideCoatFrac;
    const inRightCoat = coatSides.right && uNorm > 1 - sideCoatFrac;
    const inTopCoat = vNorm > vTopCoat;

    let z = 0;
    if (inTopCoat || inLeftCoat || inRightCoat) {
      // Borde firme de cobertura exterior cortada con cuchillo
      z = 0.004 * edgeFade;
    } else {
      const hitBand = bands.find((b) => vNorm >= b.v0 && vNorm <= b.v1);
      if (hitBand) {
        const bandT = (vNorm - hitBand.v0) / bandFrac;
        const pillow = Math.sin(bandT * Math.PI);
        const smearWave = Math.sin(x * 16 + y * 24) * 0.0022;
        z = (0.015 * pillow + smearWave * pillow) * edgeFade;
      } else {
        // Miga porosa de bizcochuelo apenas hundida con rugosidad 3D real
        const crumb =
          Math.sin(x * 38 + y * 31) * Math.cos(x * 23 - y * 43) * 0.0048 +
          Math.sin(x * 63 + y * 55) * 0.0022;
        z = (-0.0055 + crumb) * edgeFade;
      }
    }

    pos.setZ(i, z);
  }

  geo.computeVertexNormals();
  return geo;
}

function getExteriorPrimaryFrostingColor(state: CakeConfigState): string {
  switch (state.design) {
    case 'choco_ganache':
      return '#3C1D11';
    case 'crema_frutas':
      return '#FFF8EE';
    case 'buttercream_mariposas':
      return '#F7F5F9';
    case 'liso_personalizado':
      return state.customBaseColor;
    case 'diseno_propio':
      return state.customImage?.primaryColor ?? '#F2E4D8';
  }
}

/**
 * Convierte mallas repetidas dentro de un grupo en InstancedMesh para reducir drásticamente draw calls
 * sin modificar los objetos originales referenciados por otras vistas (p. ej. exteriorDecorations -> cutaway).
 */
function convertRepeatedMeshesToInstanced(
  targetGroup: THREE.Group,
  track: <T extends { dispose: () => void }>(item: T) => T,
  minCount = 3
): void {
  targetGroup.updateMatrixWorld(true);
  const invTarget = new THREE.Matrix4().copy(targetGroup.matrixWorld).invert();

  interface LeafEntry {
    mesh: THREE.Mesh;
    topChild: THREE.Object3D;
    matrix: THREE.Matrix4;
  }

  const buckets = new Map<
    string,
    {
      geo: THREE.BufferGeometry;
      mat: THREE.Material;
      castShadow: boolean;
      receiveShadow: boolean;
      skipAO: boolean;
      entries: LeafEntry[];
    }
  >();

  const topChildTotalLeaves = new Map<THREE.Object3D, number>();
  const topChildBatchedLeaves = new Map<THREE.Object3D, number>();

  for (const topChild of targetGroup.children) {
    if (topChild instanceof THREE.InstancedMesh) continue;
    topChild.traverse((node) => {
      if (node instanceof THREE.Mesh && !(node instanceof THREE.InstancedMesh)) {
        topChildTotalLeaves.set(topChild, (topChildTotalLeaves.get(topChild) ?? 0) + 1);
        if (Array.isArray(node.material) || node.userData.noBatch) return;

        const mat = node.material;
        const skipAO = Boolean(node.userData.skipAO);
        const key = `${node.geometry.uuid}|${mat.uuid}|${node.castShadow ? 1 : 0}|${node.receiveShadow ? 1 : 0}|${skipAO ? 1 : 0}`;

        const relMatrix = new THREE.Matrix4().multiplyMatrices(invTarget, node.matrixWorld);
        let bucket = buckets.get(key);
        if (!bucket) {
          bucket = {
            geo: node.geometry,
            mat,
            castShadow: node.castShadow,
            receiveShadow: node.receiveShadow,
            skipAO,
            entries: [],
          };
          buckets.set(key, bucket);
        }
        bucket.entries.push({ mesh: node, topChild, matrix: relMatrix });
      }
    });
  }

  for (const bucket of buckets.values()) {
    if (bucket.entries.length < minCount) continue;
    const inst = track(new THREE.InstancedMesh(bucket.geo, bucket.mat, bucket.entries.length));
    inst.castShadow = bucket.castShadow;
    inst.receiveShadow = bucket.receiveShadow;
    if (bucket.skipAO) inst.userData.skipAO = true;

    for (let i = 0; i < bucket.entries.length; i++) {
      const entry = bucket.entries[i];
      inst.setMatrixAt(i, entry.matrix);
      topChildBatchedLeaves.set(
        entry.topChild,
        (topChildBatchedLeaves.get(entry.topChild) ?? 0) + 1
      );
    }
    inst.instanceMatrix.needsUpdate = true;
    targetGroup.add(inst);
  }

  for (const [topChild, total] of topChildTotalLeaves.entries()) {
    if (topChildBatchedLeaves.get(topChild) === total) {
      targetGroup.remove(topChild);
    }
  }
}

/**
 * Construye el modelo 3D completo de la torta:
 * - Plato / pie
 * - Interior con bizcochuelos fotográficos + rellenos PBR orgánicos y trozos 3D
 * - Cobertura exterior completa (5 diseños)
 * - Vista "Porción cortada" (Cutaway) construida bajo demanda con ensureCutaway()
 */
export function buildCakeRig(
  state: CakeConfigState,
  customImageElement: HTMLImageElement | null = null,
  options: BuildCakeOptions = {}
): CakeRig {
  const {
    includeCutaway = true,
    includeInterior = true,
    includeFillings = true,
    includeExterior = true,
  } = options;

  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    if ((item as { userData?: { cached?: boolean } }).userData?.cached) {
      return item;
    }
    disposables.push(item);
    return item;
  };

  const metrics = calculateCakeMetrics(state);
  const spongeOpt = SPONGE_OPTIONS.find((s) => s.id === state.sponge) ?? SPONGE_OPTIONS[0];
  const filling1Opt = FILLING_OPTIONS.find((f) => f.id === state.filling1) ?? FILLING_OPTIONS[0];
  const filling2Opt = FILLING_OPTIONS.find((f) => f.id === state.filling2) ?? FILLING_OPTIONS[0];

  const { sceneRadius: R, sceneWidth: W, sceneDepth: D, sceneHeight: H } = metrics;
  const shape = state.shape;

  const root = new THREE.Group();
  root.name = 'CakeRoot';

  const standGroup = new THREE.Group();
  standGroup.name = 'CakeStand';
  root.add(standGroup);

  const cakeBody = new THREE.Group();
  cakeBody.name = 'CakeBody';
  root.add(cakeBody);

  // ------------------------------------------------------------------
  // 1. PLATO / BASE DE TORTA
  // ------------------------------------------------------------------
  const standTopY = 0;
  const plateMargin = 0.36;
  const ceramicMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#FFFFFF',
      roughness: 0.14,
      metalness: 0.02,
      clearcoat: 0.85,
      clearcoatRoughness: 0.12,
    })
  );

  let standDoilyMesh: THREE.Mesh | null = null;

  if (shape === 'round') {
    const plateR = R + plateMargin;
    // Pie de torta torneado en cerámica artesanal (plato con labio curvo + cuello esbelto + base acampanada)
    const standProfile = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(plateR * 0.9, 0.0),
      new THREE.Vector2(plateR * 0.97, 0.012),
      new THREE.Vector2(plateR, 0.024),
      new THREE.Vector2(plateR * 1.01, 0.016),
      new THREE.Vector2(plateR * 0.985, -0.014),
      new THREE.Vector2(plateR * 0.88, -0.036),
      new THREE.Vector2(plateR * 0.36, -0.052),
      new THREE.Vector2(plateR * 0.23, -0.085),
      new THREE.Vector2(plateR * 0.19, -0.15),
      new THREE.Vector2(plateR * 0.27, -0.215),
      new THREE.Vector2(plateR * 0.43, -0.258),
      new THREE.Vector2(plateR * 0.45, -0.27),
      new THREE.Vector2(0.0, -0.27),
    ];
    const standGeo = track(new THREE.LatheGeometry(standProfile, 64));
    const standMesh = new THREE.Mesh(standGeo, ceramicMat);
    standMesh.castShadow = true;
    standMesh.receiveShadow = true;
    standGroup.add(standMesh);

    if (state.design === 'crema_frutas') {
      const doilyTex = track(createLaceDoilyTexture());
      const doilyMat = track(
        new THREE.MeshStandardMaterial({
          map: doilyTex,
          transparent: true,
          alphaTest: 0.25,
          roughness: 0.85,
        })
      );
      const doilyGeo = track(new THREE.PlaneGeometry(plateR * 2.15, plateR * 2.15));
      doilyGeo.rotateX(-Math.PI / 2);
      const doily = new THREE.Mesh(doilyGeo, doilyMat);
      doily.position.y = 0.004;
      doily.receiveShadow = true;
      doily.userData.skipAO = true;
      standGroup.add(doily);
      standDoilyMesh = doily;
    }
  } else {
    const boardW = W + plateMargin * 2;
    const boardD = D + plateMargin * 2;
    const boardGeo = track(createSlabGeometry('rectangular', R, boardW, boardD, 0.075, 0.018));
    const board = new THREE.Mesh(boardGeo, ceramicMat);
    board.position.y = -0.038;
    board.receiveShadow = true;
    board.castShadow = true;
    standGroup.add(board);

    const goldEdgeMat = track(
      new THREE.MeshStandardMaterial({ color: '#D8B36A', metalness: 0.78, roughness: 0.22 })
    );
    const baseGeo = track(
      createSlabGeometry('rectangular', R, boardW * 0.65, boardD * 0.65, 0.14, 0.015)
    );
    const baseFoot = new THREE.Mesh(baseGeo, goldEdgeMat);
    baseFoot.position.y = -0.14;
    standGroup.add(baseFoot);
  }

  // ------------------------------------------------------------------
  // 2. INTERIOR ULTRA-REALISTA: BIZCOCHUELOS FOTOGRÁFICOS + RELLENOS PBR + TROZOS 3D
  // ------------------------------------------------------------------
  const interiorGroup = new THREE.Group();
  interiorGroup.name = 'InteriorTiers';
  cakeBody.add(interiorGroup);

  let spongeTopMat: THREE.MeshStandardMaterial | null = null;
  const getSpongeTopMat = (): THREE.MeshStandardMaterial => {
    if (spongeTopMat) return spongeTopMat;
    const spongeTexBundle = createSpongeTextureBundle(spongeOpt);
    track(spongeTexBundle.crumbMap);
    track(spongeTexBundle.crumbNormal);
    track(spongeTexBundle.crumbRoughness);
    track(spongeTexBundle.crustMap);
    track(spongeTexBundle.crustNormal);
    spongeTopMat = track(
      new THREE.MeshStandardMaterial({
        map: spongeTexBundle.crustMap,
        normalMap: spongeTexBundle.crustNormal,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughness: 0.9,
        metalness: 0.0,
      })
    );
    return spongeTopMat;
  };

  const spongeCount = state.layers === 1 ? 2 : 3;
  const tiers: AnimatedTier[] = [];
  const innerInset = 0.04;
  const innerR = Math.max(0.2, R - innerInset);
  const innerW = Math.max(0.4, W - innerInset * 2);
  const innerD = Math.max(0.3, D - innerInset * 2);

  if (includeInterior) {
    const spongeTexBundle = createSpongeTextureBundle(spongeOpt);
    track(spongeTexBundle.crumbMap);
    track(spongeTexBundle.crumbNormal);
    track(spongeTexBundle.crumbRoughness);
    track(spongeTexBundle.crustMap);
    track(spongeTexBundle.crustNormal);

    const spongeSideMat = track(
      new THREE.MeshStandardMaterial({
        map: spongeTexBundle.crumbMap,
        normalMap: spongeTexBundle.crumbNormal,
        normalScale: new THREE.Vector2(1.0, 1.0),
        roughnessMap: spongeTexBundle.crumbRoughness,
        roughness: 1.0,
        metalness: 0.0,
      })
    );
    const sTopMat = getSpongeTopMat();

    const fillingRatio = state.layers === 1 ? 0.24 : 0.18;
    const totalFillingH = H * fillingRatio * state.layers;
    const eachFillingH = totalFillingH / state.layers;
    const eachSpongeH = (H - totalFillingH) / spongeCount;

    const spongeGeo = track(createOrganicSpongeGeometry(shape, innerR, innerW, innerD, eachSpongeH));

    let currentY = standTopY;
    const explodeStep = state.layers === 1 ? 0.34 : 0.26;
    let partIdx = 0;

    for (let sIdx = 0; sIdx < spongeCount; sIdx++) {
      const sGroup = new THREE.Group();
      const sMesh = new THREE.Mesh(
        spongeGeo,
        shape === 'round' ? [spongeSideMat, sTopMat, sTopMat] : [sTopMat, spongeSideMat]
      );
      sMesh.castShadow = true;
      sMesh.receiveShadow = true;
      sGroup.add(sMesh);

      const centerY = currentY + eachSpongeH / 2;
      sGroup.position.y = centerY;
      interiorGroup.add(sGroup);

      tiers.push({
        group: sGroup,
        baseY: centerY,
        explodeOffset: partIdx * explodeStep,
        layerIndex: sIdx,
        role: 'sponge',
      });

      currentY += eachSpongeH;
      partIdx++;

      if (sIdx < state.layers) {
        if (includeFillings) {
          const isSecond = sIdx === 1;
          const activeOpt = isSecond ? filling2Opt : filling1Opt;
          const builtFilling = buildRealisticFillingLayer(
            activeOpt,
            shape,
            innerR + 0.014,
            innerW + 0.028,
            innerD + 0.028,
            eachFillingH,
            sIdx + 1 + state.guests
          );
          track(builtFilling);

          const fCenterY = currentY + eachFillingH / 2;
          builtFilling.group.position.y = fCenterY;
          interiorGroup.add(builtFilling.group);

          tiers.push({
            group: builtFilling.group,
            baseY: fCenterY,
            explodeOffset: partIdx * explodeStep,
            layerIndex: sIdx,
            role: isSecond ? 'filling2' : 'filling1',
          });
        }

        currentY += eachFillingH;
        partIdx++;
      }
    }
  }

  // ------------------------------------------------------------------
  // 2B. MAQUETA BLANCA NEUTRA (PASO 1: TAMAÑO SIN DISEÑO)
  // ------------------------------------------------------------------
  const blankGroup = new THREE.Group();
  blankGroup.name = 'BlankSizeCake';
  blankGroup.visible = false;
  cakeBody.add(blankGroup);

  const blankSideBundle = createButtercreamTextureBundle('#FAF5EC', 'buttercream');
  track(blankSideBundle.map);
  track(blankSideBundle.normalMap);
  track(blankSideBundle.roughnessMap);

  const blankTopBundle = createTopSwirlTextureBundle('#FBF7F0', 'buttercream');
  track(blankTopBundle.map);
  track(blankTopBundle.normalMap);
  track(blankTopBundle.roughnessMap);

  const blankSideMat = track(
    new THREE.MeshPhysicalMaterial({
      map: blankSideBundle.map,
      normalMap: blankSideBundle.normalMap,
      normalScale: new THREE.Vector2(0.42, 0.42),
      roughnessMap: blankSideBundle.roughnessMap,
      roughness: 1.0,
      sheen: 0.3,
      sheenColor: new THREE.Color('#FFFBF5'),
    })
  );
  const blankTopMat = track(
    new THREE.MeshPhysicalMaterial({
      map: blankTopBundle.map,
      normalMap: blankTopBundle.normalMap,
      normalScale: new THREE.Vector2(0.38, 0.38),
      roughnessMap: blankTopBundle.roughnessMap,
      roughness: 1.0,
      sheen: 0.3,
      sheenColor: new THREE.Color('#FFFBF5'),
    })
  );
  const blankShellGeo = track(createSlabGeometry(shape, R, W, D, H, 0.022, 'soft'));
  const blankMesh = new THREE.Mesh(
    blankShellGeo,
    shape === 'round' ? [blankSideMat, blankTopMat, blankTopMat] : [blankTopMat, blankSideMat]
  );
  blankMesh.position.y = H / 2;
  blankMesh.castShadow = true;
  blankMesh.receiveShadow = true;
  blankGroup.add(blankMesh);

  // ------------------------------------------------------------------
  // 3. COBERTURA EXTERIOR Y DECORACIONES 3D (TORTA ENTERA)
  // ------------------------------------------------------------------
  const exteriorGroup = new THREE.Group();
  exteriorGroup.name = 'ExteriorDesign';
  cakeBody.add(exteriorGroup);

  const rand = mulberry32(state.guests * 31 + state.design.length * 97);

  // Guardamos los materiales de pared/tapa exterior y los adornos discretos para reutilizarlos en "Porción cortada"
  let extSideMat!: THREE.Material;
  let extTopMat!: THREE.Material;
  const exteriorDecorations: Array<{
    obj: THREE.Object3D;
    kind: 'wide' | 'fine';
  }> = [];
  const addExteriorDeco = (obj: THREE.Object3D, kind: 'wide' | 'fine' = 'fine') => {
    exteriorGroup.add(obj);
    exteriorDecorations.push({ obj, kind });
  };

  let dripMatForCutaway: THREE.MeshPhysicalMaterial | null = null;
  let sheetMatForCutaway: THREE.MeshStandardMaterial | null = null;
  let sheetFrameMatForCutaway: THREE.MeshStandardMaterial | null = null;
  let sliceRosetteTemplate: { geo: THREE.BufferGeometry; mat: THREE.Material } | null = null;
  let slicePeachTemplate: { geo: THREE.BufferGeometry; mat: THREE.Material } | null = null;

  if (includeExterior) {
    const useRawCrown =
      state.design === 'buttercream_mariposas' ||
      (state.design === 'liso_personalizado' && !state.hasChocolateDrip);
    const shellGeo = track(
      createSlabGeometry(shape, R, W, D, H, 0.02, useRawCrown ? 'raw_crown' : 'soft')
    );

    if (state.design === 'choco_ganache') {
    const { map: sideMap, normalMap: sideNormal, roughnessMap: sideRoughness } =
      createGanacheSideTexture();
    track(sideMap);
    track(sideNormal);
    track(sideRoughness);

    const topSwirl = createTopSwirlTextureBundle('#3B1C10', 'ganache');
    track(topSwirl.map);
    track(topSwirl.normalMap);
    track(topSwirl.roughnessMap);

    const ganacheTopMat = track(
      new THREE.MeshPhysicalMaterial({
        map: topSwirl.map,
        normalMap: topSwirl.normalMap,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: topSwirl.roughnessMap,
        roughness: 1.0,
        clearcoat: 0.68,
        clearcoatRoughness: 0.2,
      })
    );
    const ganacheSideMat = track(
      new THREE.MeshPhysicalMaterial({
        map: sideMap,
        normalMap: sideNormal,
        normalScale: new THREE.Vector2(0.95, 0.95),
        roughnessMap: sideRoughness,
        roughness: 1.0,
        clearcoat: 0.68,
        clearcoatRoughness: 0.22,
      })
    );
    const rosetteMat = track(
      new THREE.MeshPhysicalMaterial({
        color: '#432013',
        roughness: 0.24,
        clearcoat: 0.72,
        clearcoatRoughness: 0.18,
      })
    );
    extSideMat = ganacheSideMat;
    extTopMat = ganacheTopMat;

    const shellMesh = new THREE.Mesh(
      shellGeo,
      shape === 'round' ? [ganacheSideMat, ganacheTopMat, ganacheTopMat] : [ganacheTopMat, ganacheSideMat]
    );
    shellMesh.position.y = H / 2;
    shellMesh.castShadow = true;
    shellMesh.receiveShadow = true;
    exteriorGroup.add(shellMesh);

    const rosetteCount = Math.max(8, Math.round(shape === 'round' ? R * 10 : (W + D) * 3.8));
    const rosetteRadius = Math.min(0.19, (shape === 'round' ? R : Math.min(W, D) / 2) * 0.21);
    const rosetteGeo = track(createPipedRosetteGeometry(rosetteRadius, rosetteRadius * 0.95));
    sliceRosetteTemplate = { geo: rosetteGeo, mat: rosetteMat };
    const topPts = samplePerimeter(shape, R, W, D, rosetteCount, rosetteRadius * 0.92);

    for (const pt of topPts) {
      const mesh = new THREE.Mesh(rosetteGeo, rosetteMat);
      mesh.position.set(pt.x, H - 0.012, pt.z);
      mesh.rotation.y = -pt.angle + (rand() - 0.5) * 0.35;
      mesh.scale.setScalar(0.92 + rand() * 0.16);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.isRosette = true;
      addExteriorDeco(mesh, 'wide');
    }

    const baseCount = rosetteCount * 3;
    const tuftGeo = track(createShellTuftGeometry(0.072));
    const basePts = samplePerimeter(shape, R + 0.032, W + 0.064, D + 0.064, baseCount, 0.01);
    for (const pt of basePts) {
      const tuft = new THREE.Mesh(tuftGeo, rosetteMat);
      tuft.position.set(pt.x, 0.045, pt.z);
      tuft.rotation.y = Math.atan2(pt.nx, pt.nz);
      tuft.castShadow = true;
      addExteriorDeco(tuft, 'fine');
    }

    const shavingGeo = track(createCurvedShavingGeometry());
    const curlGeo = track(createChocolateCurlGeometry());
    const shavingMat1 = track(
      new THREE.MeshPhysicalMaterial({
        color: '#5C311C',
        roughness: 0.42,
        clearcoat: 0.35,
        clearcoatRoughness: 0.32,
        side: THREE.DoubleSide,
      })
    );
    const shavingMat2 = track(
      new THREE.MeshPhysicalMaterial({
        color: '#956443',
        roughness: 0.48,
        clearcoat: 0.28,
        clearcoatRoughness: 0.35,
        side: THREE.DoubleSide,
      })
    );
    const innerBoundR = Math.max(0.25, R - rosetteRadius * 2.05);
    const innerBoundW = Math.max(0.35, W - rosetteRadius * 4.1);
    const innerBoundD = Math.max(0.3, D - rosetteRadius * 4.1);

    const cocoaDustPts: Array<{ x: number; y: number; z: number }> = [];
    for (let i = 0; i < 108; i++) {
      let x = 0;
      let z = 0;
      if (shape === 'round') {
        const rr = Math.sqrt(rand()) * innerBoundR;
        const a = rand() * Math.PI * 2;
        x = Math.cos(a) * rr;
        z = Math.sin(a) * rr;
      } else {
        x = (rand() - 0.5) * innerBoundW;
        z = (rand() - 0.5) * innerBoundD;
      }
      const distNorm =
        shape === 'round'
          ? Math.hypot(x, z) / Math.max(0.1, innerBoundR)
          : Math.max(Math.abs(x) / (innerBoundW / 2), Math.abs(z) / (innerBoundD / 2));
      const moundY = H + 0.015 + (1 - distNorm * distNorm) * 0.078 * rand();

      const useCurl = i % 3 === 0;
      const glbCurl = useCurl ? cloneBakeryModel('chocolate_curl', 0.11 * (0.75 + rand() * 0.5)) : null;
      const shard =
        glbCurl ??
        new THREE.Mesh(
          useCurl ? curlGeo : shavingGeo,
          i % 4 === 0 ? shavingMat2 : shavingMat1
        );
      shard.position.set(x, moundY - (glbCurl ? 0.028 : 0), z);
      shard.rotation.set(rand() * 1.4, rand() * Math.PI * 2, rand() * 1.2);
      if (!glbCurl) {
        shard.scale.setScalar(0.7 + rand() * 0.85);
      }
      shard.castShadow = true;
      addExteriorDeco(shard, 'fine');

      if (i % 2 === 0) {
        cocoaDustPts.push({
          x: x + (rand() - 0.5) * 0.04,
          y: moundY + 0.022 + rand() * 0.015,
          z: z + (rand() - 0.5) * 0.04,
        });
      }
    }

    // Fino espolvoreado de cacao amargo sobre el montículo central
    const cocoaDustMat = track(
      new THREE.MeshStandardMaterial({
        color: '#5C301C',
        roughness: 0.94,
        side: THREE.DoubleSide,
      })
    );
    const cocoaDust = createMergedDustMesh(cocoaDustPts, cocoaDustMat, rand, 0.0052);
    track(cocoaDust.geometry);
    exteriorGroup.add(cocoaDust);
  } else if (state.design === 'crema_frutas') {
    const chantillyTex = createButtercreamTextureBundle('#F7EFE3', 'chantilly');
    track(chantillyTex.map);
    track(chantillyTex.normalMap);
    track(chantillyTex.roughnessMap);

    const chantillyTopTex = createTopSwirlTextureBundle('#F7EFE3', 'chantilly');
    track(chantillyTopTex.map);
    track(chantillyTopTex.normalMap);
    track(chantillyTopTex.roughnessMap);

    const creamMat = track(
      new THREE.MeshPhysicalMaterial({
        map: chantillyTex.map,
        normalMap: chantillyTex.normalMap,
        normalScale: new THREE.Vector2(0.75, 0.75),
        roughnessMap: chantillyTex.roughnessMap,
        roughness: 1.0,
        sheen: 0.65,
        sheenColor: new THREE.Color('#FFFDF8'),
      })
    );
    const creamTopMat = track(
      new THREE.MeshPhysicalMaterial({
        map: chantillyTopTex.map,
        normalMap: chantillyTopTex.normalMap,
        normalScale: new THREE.Vector2(0.75, 0.75),
        roughnessMap: chantillyTopTex.roughnessMap,
        roughness: 1.0,
        sheen: 0.65,
        sheenColor: new THREE.Color('#FFFDF8'),
      })
    );
    const creamPipingMat = track(
      new THREE.MeshPhysicalMaterial({
        color: '#FFFDF8',
        roughness: 0.44,
        sheen: 0.65,
        sheenColor: new THREE.Color('#FFFFFF'),
      })
    );
    extSideMat = creamMat;
    extTopMat = creamTopMat;

    const shellMesh = new THREE.Mesh(
      shellGeo,
      shape === 'round' ? [creamMat, creamTopMat, creamTopMat] : [creamTopMat, creamMat]
    );
    shellMesh.position.y = H / 2;
    shellMesh.castShadow = true;
    shellMesh.receiveShadow = true;
    exteriorGroup.add(shellMesh);

    const rosetteCount = Math.max(8, Math.round(shape === 'round' ? R * 7.8 : (W + D) * 3));
    const rosetteR = Math.min(0.19, (shape === 'round' ? R : Math.min(W, D) / 2) * 0.22);
    const rosetteGeo = track(createPipedRosetteGeometry(rosetteR, rosetteR * 1.05));
    sliceRosetteTemplate = { geo: rosetteGeo, mat: creamPipingMat };
    const topPts = samplePerimeter(shape, R, W, D, rosetteCount, rosetteR * 0.95);

    // Gajos curvos de durazno en almíbar con translucidez física (Subsurface) + textura fibrosa
    const peachTex = createPeachFleshBundle();
    track(peachTex.map);
    track(peachTex.normalMap);
    track(peachTex.roughnessMap);

    const peachMat = track(
      new THREE.MeshPhysicalMaterial({
        color: '#FF9A14',
        map: peachTex.map,
        normalMap: peachTex.normalMap,
        normalScale: new THREE.Vector2(0.7, 0.7),
        roughnessMap: peachTex.roughnessMap,
        roughness: 1.0,
        transmission: 0.18,
        thickness: 0.18,
        ior: 1.42,
        attenuationColor: new THREE.Color('#E05600'),
        attenuationDistance: 0.14,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
        sheen: 0.25,
        sheenColor: new THREE.Color('#FFD275'),
      })
    );
    const peachGeo = track(createCurvedPeachWedgeGeometry(rosetteR * 0.72));
    slicePeachTemplate = { geo: peachGeo, mat: peachMat };

    // Merenguitos rizados horneados (punta apenas tostada + textura crocante mate)
    const meringueTex = createMeringueTextureBundle();
    track(meringueTex.map);
    track(meringueTex.normalMap);
    track(meringueTex.roughnessMap);

    const meringueMat = track(
      new THREE.MeshStandardMaterial({
        map: meringueTex.map,
        normalMap: meringueTex.normalMap,
        normalScale: new THREE.Vector2(0.65, 0.65),
        roughnessMap: meringueTex.roughnessMap,
        roughness: 1.0,
      })
    );
    const meringueGeo = track(createFlutedMeringueGeometry(rosetteR * 0.44));

    const dewMat = track(
      new THREE.MeshPhysicalMaterial({
        color: '#FFFFFF',
        roughness: 0.03,
        transmission: 0.9,
        ior: 1.34,
        thickness: 0.03,
        clearcoat: 1.0,
      })
    );
    const dewGeo = track(new THREE.SphereGeometry(0.009, 7, 6));
    const sugarDustPts: Array<{ x: number; y: number; z: number }> = [];

    for (let i = 0; i < topPts.length; i++) {
      const pt = topPts[i];
      const ros = new THREE.Mesh(rosetteGeo, creamPipingMat);
      ros.position.set(pt.x, H - 0.008, pt.z);
      ros.rotation.y = -pt.angle + (rand() - 0.5) * 0.3;
      ros.scale.setScalar(0.93 + rand() * 0.14);
      ros.castShadow = true;
      ros.receiveShadow = true;
      ros.userData.isRosette = true;
      addExteriorDeco(ros, 'wide');

      const peachGlb = cloneBakeryModel('peach_wedge', rosetteR * 1.45);
      const peach = peachGlb ?? new THREE.Mesh(peachGeo, peachMat);
      peach.position.set(pt.x, H + rosetteR * (peachGlb ? 0.85 : 1.12), pt.z);
      peach.rotation.set(0.32, -pt.angle + 0.5, 0.22);
      peach.castShadow = true;
      addExteriorDeco(peach, 'wide');

      // Gotita brillante de almíbar sobre el gajo de durazno
      const pDew = new THREE.Mesh(dewGeo, dewMat);
      pDew.position.set(pt.x + (rand() - 0.5) * 0.03, H + rosetteR * 1.32, pt.z + (rand() - 0.5) * 0.03);
      pDew.userData.skipAO = true;
      addExteriorDeco(pDew, 'fine');

      const nextPt = topPts[(i + 1) % topPts.length];
      const mx = (pt.x + nextPt.x) * 0.5;
      const mz = (pt.z + nextPt.z) * 0.5;
      const mer = new THREE.Mesh(meringueGeo, meringueMat);
      mer.position.set(mx, H + rosetteR * 0.36, mz);
      mer.rotation.z = (rand() - 0.5) * 0.25;
      mer.castShadow = true;
      addExteriorDeco(mer, 'wide');

      sugarDustPts.push({ x: mx, y: H + rosetteR * 0.65, z: mz });
    }

    // Centro abundante con FRUTILLAS 3D ESCULPIDAS (piel con hoyuelos + pulpa húmeda) y HOJAS DE MENTA fresca
    const sliceBundle = createStrawberrySliceBundle();
    track(sliceBundle.map);
    track(sliceBundle.normalMap);
    const skinBundle = createStrawberrySkinBundle();
    track(skinBundle.map);
    track(skinBundle.normalMap);
    track(skinBundle.roughnessMap);

    const sliceFaceMat = track(
      new THREE.MeshPhysicalMaterial({
        map: sliceBundle.map,
        normalMap: sliceBundle.normalMap,
        normalScale: new THREE.Vector2(0.75, 0.75),
        transparent: true,
        alphaTest: 0.22,
        roughness: 0.16,
        clearcoat: 0.9,
        clearcoatRoughness: 0.08,
        side: THREE.DoubleSide,
      })
    );
    const skinBackMat = track(
      new THREE.MeshPhysicalMaterial({
        map: skinBundle.map,
        normalMap: skinBundle.normalMap,
        normalScale: new THREE.Vector2(1.0, 1.0),
        roughnessMap: skinBundle.roughnessMap,
        roughness: 1.0,
        clearcoat: 0.96,
        clearcoatRoughness: 0.05,
        sheen: 0.28,
        sheenColor: new THREE.Color('#FF808C'),
      })
    );
    const calyxMat = track(
      new THREE.MeshPhysicalMaterial({
        color: '#3F7D28',
        roughness: 0.45,
        sheen: 0.3,
        sheenColor: new THREE.Color('#78B852'),
      })
    );
    const mintMat = track(
      new THREE.MeshPhysicalMaterial({
        color: '#2F6F27',
        roughness: 0.36,
        clearcoat: 0.22,
        sheen: 0.35,
        sheenColor: new THREE.Color('#8ED06C'),
        side: THREE.DoubleSide,
      })
    );

    const halfBerryGeos = createSculptedHalfStrawberryGeometries();
    track(halfBerryGeos.backGeo);
    track(halfBerryGeos.cutFaceGeo);
    const wholeBerryGeo = track(createSculptedWholeStrawberryGeometry());
    const calyxGeo = track(createStrawberryCalyxGeometry());
    const mintGeo = track(createMintLeafGeometry());

    const berryCount = Math.round(28 + state.guests * 0.45);
    const innerRBound = Math.max(0.22, R - rosetteR * 2.0);
    const innerWBound = Math.max(0.32, W - rosetteR * 4.0);
    const innerDBound = Math.max(0.26, D - rosetteR * 4.0);

    for (let i = 0; i < berryCount; i++) {
      let x = 0;
      let z = 0;
      let radialAngle = rand() * Math.PI * 2;
      if (shape === 'round') {
        const rr = Math.sqrt((i + 0.5) / berryCount) * innerRBound;
        radialAngle = i * 2.39996 + (rand() - 0.5) * 0.35; // Distribución espiral áurea
        x = Math.cos(radialAngle) * rr;
        z = Math.sin(radialAngle) * rr;
      } else {
        x = (rand() - 0.5) * innerWBound;
        z = (rand() - 0.5) * innerDBound;
      }
      const distNorm =
        shape === 'round'
          ? Math.hypot(x, z) / Math.max(0.1, innerRBound)
          : Math.max(Math.abs(x) / (innerWBound / 2), Math.abs(z) / (innerDBound / 2));

      const baseY = H + 0.024 + (1 - distNorm * distNorm) * 0.125;

      // Alternar frutillas enteras 3D (con cáliz verde) y mitades 3D acorazonadas mostrando pulpa y semillas
      if (i % 4 === 0) {
        const glbWhole = cloneBakeryModel('strawberry_whole', 0.21 * (0.85 + rand() * 0.3));
        if (glbWhole) {
          glbWhole.position.set(x, baseY - 0.045, z);
          glbWhole.rotation.set((rand() - 0.5) * 0.48, rand() * Math.PI * 2, (rand() - 0.5) * 0.48);
          addExteriorDeco(glbWhole, 'fine');
        } else {
          const wholeGroup = new THREE.Group();
          const body = new THREE.Mesh(wholeBerryGeo, skinBackMat);
          body.castShadow = true;
          wholeGroup.add(body);
          const calyx = new THREE.Mesh(calyxGeo, calyxMat);
          calyx.position.y = 0.095;
          calyx.rotation.y = rand() * Math.PI;
          wholeGroup.add(calyx);
          wholeGroup.position.set(x, baseY + 0.032, z);
          wholeGroup.rotation.set((rand() - 0.5) * 0.65, rand() * Math.PI * 2, (rand() - 0.5) * 0.65);
          wholeGroup.scale.setScalar(0.85 + rand() * 0.32);
          addExteriorDeco(wholeGroup, 'fine');
        }

        // Gotita de rocío / almíbar sobre algunas frutillas enteras
        const dew = new THREE.Mesh(dewGeo, dewMat);
        dew.position.set(x + (rand() - 0.5) * 0.03, baseY + 0.095, z + (rand() - 0.5) * 0.03);
        dew.userData.skipAO = true;
        addExteriorDeco(dew, 'fine');
      } else {
        const showCutUp = i % 3 !== 0;
        const glbHalf = cloneBakeryModel('strawberry_half', 0.21 * (0.85 + rand() * 0.32));
        if (glbHalf) {
          glbHalf.position.set(x, baseY + (showCutUp ? 0.045 : -0.015), z);
          glbHalf.rotation.set(
            (showCutUp ? Math.PI : 0) + (rand() - 0.5) * 0.42 + 0.2,
            -radialAngle + Math.PI / 2,
            (rand() - 0.5) * 0.32
          );
          addExteriorDeco(glbHalf, 'fine');
        } else {
          const halfGroup = new THREE.Group();
          const back = new THREE.Mesh(halfBerryGeos.backGeo, skinBackMat);
          back.castShadow = true;
          halfGroup.add(back);

          const cutFace = new THREE.Mesh(halfBerryGeos.cutFaceGeo, sliceFaceMat);
          cutFace.position.y = -0.002;
          cutFace.userData.skipAO = true;
          halfGroup.add(cutFace);

          halfGroup.position.set(x, baseY + (showCutUp ? 0.015 : 0.004), z);
          halfGroup.rotation.set(
            (showCutUp ? Math.PI : 0) + (rand() - 0.5) * 0.42 + 0.22,
            -radialAngle + Math.PI / 2,
            (rand() - 0.5) * 0.32
          );
          halfGroup.scale.setScalar(0.88 + rand() * 0.34);
          addExteriorDeco(halfGroup, 'fine');
        }
      }

      if (i % 2 === 0) {
        sugarDustPts.push({
          x: x + (rand() - 0.5) * 0.04,
          y: baseY + 0.068,
          z: z + (rand() - 0.5) * 0.04,
        });
      }
    }

    // Sutil espolvoreado de azúcar impalpable sobre frutas y merenguitos
    const sugarDustMat = track(
      new THREE.MeshStandardMaterial({
        color: '#FFFDF8',
        roughness: 0.96,
        side: THREE.DoubleSide,
      })
    );
    const sugarDust = createMergedDustMesh(sugarDustPts, sugarDustMat, rand, 0.0045);
    track(sugarDust.geometry);
    exteriorGroup.add(sugarDust);

    // Hojas frescas de menta 3D intercaladas para contraste botánico natural
    const mintCount = Math.max(6, Math.round(topPts.length * 0.75));
    for (let m = 0; m < mintCount; m++) {
      const pt = topPts[Math.floor((m / mintCount) * topPts.length) % topPts.length];
      const glbMint = cloneBakeryModel('mint_leaf', 0.17);
      const leaf = glbMint ?? new THREE.Mesh(mintGeo, mintMat);
      leaf.position.set(pt.x * 0.78, H + 0.095, pt.z * 0.78);
      leaf.rotation.set(0.18 + rand() * 0.22, -pt.angle + (rand() - 0.5) * 0.6, (rand() - 0.5) * 0.3);
      leaf.scale.multiplyScalar(0.95 + rand() * 0.4);
      leaf.castShadow = true;
      addExteriorDeco(leaf, 'fine');
    }
  } else if (state.design === 'buttercream_mariposas') {
    const { map: sideMap, normalMap: sideNormal, roughnessMap: sideRoughness } =
      createButterflySpatulaSideTexture();
    track(sideMap);
    track(sideNormal);
    track(sideRoughness);

    const topButterTex = createTopSwirlTextureBundle('#F7F5F9', 'buttercream');
    track(topButterTex.map);
    track(topButterTex.normalMap);
    track(topButterTex.roughnessMap);

    const topWhiteMat = track(
      new THREE.MeshPhysicalMaterial({
        map: topButterTex.map,
        normalMap: topButterTex.normalMap,
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughnessMap: topButterTex.roughnessMap,
        roughness: 1.0,
        sheen: 0.35,
      })
    );
    const sideSpatulaMat = track(
      new THREE.MeshPhysicalMaterial({
        map: sideMap,
        normalMap: sideNormal,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: sideRoughness,
        roughness: 1.0,
        sheen: 0.32,
      })
    );
    extSideMat = sideSpatulaMat;
    extTopMat = topWhiteMat;

    const shellMesh = new THREE.Mesh(
      shellGeo,
      shape === 'round' ? [sideSpatulaMat, topWhiteMat, topWhiteMat] : [topWhiteMat, sideSpatulaMat]
    );
    shellMesh.position.y = H / 2;
    shellMesh.castShadow = true;
    shellMesh.receiveShadow = true;
    exteriorGroup.add(shellMesh);

    // Pinceladas 3D orgánicas de espátula lila/rosa en el tercio inferior (bordes redondeados a mano)
    const smearPalette = ['#C8A7DE', '#DCC2EC', '#E7CBE0', '#BA95D4'];
    const smearMats = smearPalette.map((hex) =>
      track(
        new THREE.MeshPhysicalMaterial({
          color: hex,
          roughness: 0.44,
          sheen: 0.38,
        })
      )
    );
    const smearPts = samplePerimeter(shape, R + 0.004, W + 0.008, D + 0.008, 30, 0);
    for (let i = 0; i < smearPts.length; i++) {
      const pt = smearPts[i];
      const smH = H * (0.22 + rand() * 0.22);
      const smW = 0.16 + rand() * 0.1;
      // Silueta redondeada de pincelada ascendente de espátula (no rectángulo recto)
      const smShape = new THREE.Shape();
      smShape.moveTo(-smW * 0.5, 0);
      smShape.lineTo(smW * 0.5, 0);
      smShape.quadraticCurveTo(smW * 0.54, smH * 0.65, smW * 0.22, smH * 0.94);
      smShape.quadraticCurveTo(0, smH * 1.05, -smW * 0.26, smH * 0.9);
      smShape.quadraticCurveTo(-smW * 0.54, smH * 0.6, -smW * 0.5, 0);
      const smGeo = track(
        new THREE.ExtrudeGeometry(smShape, {
          depth: 0.012,
          bevelEnabled: true,
          bevelThickness: 0.006,
          bevelSize: 0.006,
          bevelSegments: 2,
          curveSegments: 8,
        })
      );
      const sm = new THREE.Mesh(smGeo, smearMats[i % smearMats.length]);
      sm.position.set(pt.x, 0.004, pt.z);
      sm.rotation.y = Math.atan2(pt.nx, pt.nz);
      sm.castShadow = true;
      sm.receiveShadow = true;
      addExteriorDeco(sm, 'wide');
    }

    const goldMat = track(
      new THREE.MeshStandardMaterial({
        color: '#E3B959',
        metalness: 0.88,
        roughness: 0.18,
      })
    );
    const pearlGeo = track(new THREE.SphereGeometry(0.022, 10, 10));
    const rodGeo = track(new THREE.CapsuleGeometry(0.012, 0.085, 4, 8));
    const pearlPts = samplePerimeter(shape, R + 0.022, W + 0.044, D + 0.044, 38, 0);
    for (let i = 0; i < pearlPts.length; i++) {
      const pt = pearlPts[i];
      if (i % 9 === 0) {
        // Palitos dorados delicados como en la Foto 3
        const rod = new THREE.Mesh(rodGeo, goldMat);
        rod.position.set(pt.x, 0.08 + rand() * (H * 0.25), pt.z);
        rod.rotation.set(0.3, Math.atan2(pt.nx, pt.nz), 0.7 + rand() * 0.8);
        addExteriorDeco(rod, 'fine');
      } else {
        const pearl = new THREE.Mesh(pearlGeo, goldMat);
        pearl.position.set(pt.x, 0.06 + rand() * (H * 0.34), pt.z);
        pearl.scale.setScalar(0.7 + rand() * 0.65);
        addExteriorDeco(pearl, 'fine');
      }
    }

    const lilacPipingMat = track(
      new THREE.MeshPhysicalMaterial({
        color: '#C5A2DB',
        roughness: 0.42,
        sheen: 0.4,
      })
    );
    const crescentCount = 11;
    const rosR = Math.min(0.16, (shape === 'round' ? R : Math.min(W, D) / 2) * 0.19);
    const rosGeo = track(createPipedRosetteGeometry(rosR, rosR * 1.05));
    const crescentPts = samplePerimeter(
      shape,
      R,
      W,
      D,
      crescentCount,
      rosR * 0.95,
      Math.PI * 0.95,
      Math.PI * 1.15
    );
    for (let i = 0; i < crescentPts.length; i++) {
      const pt = crescentPts[i];
      const puff = new THREE.Mesh(rosGeo, lilacPipingMat);
      const scale = 0.72 + Math.sin((i / (crescentCount - 1)) * Math.PI) * 0.48;
      puff.scale.setScalar(scale);
      puff.position.set(pt.x, H - 0.008, pt.z);
      puff.rotation.y = -pt.angle + (rand() - 0.5) * 0.4;
      puff.castShadow = true;
      puff.receiveShadow = true;
      addExteriorDeco(puff, 'wide');
    }

    const wingTex1 = track(createButterflyWingTexture('#C69CE0', '#EBC4DC'));
    const wingTex2 = track(createButterflyWingTexture('#D7B5EB', '#F6D3E5'));
    const wingMat1 = track(
      new THREE.MeshStandardMaterial({
        map: wingTex1,
        transparent: true,
        alphaTest: 0.25,
        side: THREE.DoubleSide,
        roughness: 0.32,
        metalness: 0.15,
      })
    );
    const wingMat2 = track(
      new THREE.MeshStandardMaterial({
        map: wingTex2,
        transparent: true,
        alphaTest: 0.25,
        side: THREE.DoubleSide,
        roughness: 0.32,
        metalness: 0.15,
      })
    );
    const wingPlaneGeo = track(createCurvedButterflyWingGeometry());
    const bodyGeo = track(new THREE.CylinderGeometry(0.01, 0.008, 0.14, 6));
    const antennaGeo = track(new THREE.CylinderGeometry(0.0025, 0.0018, 0.06, 4));

    const createButterfly = (mat: THREE.MeshStandardMaterial, scale: number) => {
      const glbBf = cloneBakeryModel('butterfly', 0.45 * scale);
      if (glbBf) return glbBf;

      const bf = new THREE.Group();
      const rightWing = new THREE.Mesh(wingPlaneGeo, mat);
      rightWing.rotation.y = -0.46;
      rightWing.userData.skipAO = true;
      bf.add(rightWing);

      const leftWing = new THREE.Mesh(wingPlaneGeo, mat);
      leftWing.scale.x = -1;
      leftWing.rotation.y = 0.46;
      leftWing.userData.skipAO = true;
      bf.add(leftWing);

      const body = new THREE.Mesh(bodyGeo, goldMat);
      body.rotation.x = Math.PI / 2;
      bf.add(body);

      for (const side of [-1, 1]) {
        const ant = new THREE.Mesh(antennaGeo, goldMat);
        ant.position.set(side * 0.014, 0.018, 0.075);
        ant.rotation.set(0.65, 0, -side * 0.35);
        bf.add(ant);
      }

      bf.scale.setScalar(scale);
      return bf;
    };

    const bfAnchorIndices = [1, 4, 6, 9];
    const bfConfigs = [
      { elev: 0.26, tiltX: 0.45, rotY: 0.4, scale: 1.05 },
      { elev: 0.32, tiltX: 0.35, rotY: -0.2, scale: 1.15 },
      { elev: 0.22, tiltX: 0.65, rotY: 0.9, scale: 0.95 },
      { elev: 0.28, tiltX: 0.4, rotY: -0.7, scale: 1.0 },
    ];
    bfAnchorIndices.forEach((idx, bIdx) => {
      const pt = crescentPts[Math.min(idx, crescentPts.length - 1)];
      const cfg = bfConfigs[bIdx];
      const bf = createButterfly(bIdx % 2 === 0 ? wingMat1 : wingMat2, cfg.scale);
      bf.position.set(pt.x * 0.88, H + cfg.elev, pt.z * 0.88);
      bf.rotation.set(cfg.tiltX, -pt.angle + cfg.rotY, 0.12);
      addExteriorDeco(bf, 'wide');
    });
  } else if (state.design === 'liso_personalizado') {
    const smoothTex = createButtercreamTextureBundle(state.customBaseColor, 'buttercream');
    track(smoothTex.map);
    track(smoothTex.normalMap);
    track(smoothTex.roughnessMap);

    const smoothTopTex = createTopSwirlTextureBundle(state.customBaseColor, 'buttercream');
    track(smoothTopTex.map);
    track(smoothTopTex.normalMap);
    track(smoothTopTex.roughnessMap);

    const baseMat = track(
      new THREE.MeshPhysicalMaterial({
        map: smoothTex.map,
        normalMap: smoothTex.normalMap,
        normalScale: new THREE.Vector2(0.65, 0.65),
        roughnessMap: smoothTex.roughnessMap,
        roughness: 1.0,
        sheen: 0.35,
      })
    );
    const smoothTopMat = track(
      new THREE.MeshPhysicalMaterial({
        map: smoothTopTex.map,
        normalMap: smoothTopTex.normalMap,
        normalScale: new THREE.Vector2(0.65, 0.65),
        roughnessMap: smoothTopTex.roughnessMap,
        roughness: 1.0,
        sheen: 0.35,
      })
    );
    const accentMat = track(
      new THREE.MeshStandardMaterial({
        color: state.customAccentColor,
        roughness: 0.36,
      })
    );
    extSideMat = baseMat;
    extTopMat = smoothTopMat;

    const shellMesh = new THREE.Mesh(
      shellGeo,
      shape === 'round' ? [baseMat, smoothTopMat, smoothTopMat] : [smoothTopMat, baseMat]
    );
    shellMesh.position.y = H / 2;
    shellMesh.castShadow = true;
    shellMesh.receiveShadow = true;
    exteriorGroup.add(shellMesh);

    const pearlGeo = track(new THREE.SphereGeometry(0.052, 12, 12));
    const basePts = samplePerimeter(shape, R + 0.025, W + 0.05, D + 0.05, 36, 0);
    for (const pt of basePts) {
      const p = new THREE.Mesh(pearlGeo, accentMat);
      p.position.set(pt.x, 0.045, pt.z);
      addExteriorDeco(p, 'fine');
    }

    if (state.hasChocolateDrip) {
      const dripMat = track(
        new THREE.MeshPhysicalMaterial({
          color: '#2F1208',
          roughness: 0.14,
          clearcoat: 0.96,
          clearcoatRoughness: 0.07,
        })
      );
      dripMatForCutaway = dripMat;

      const dripGeo = track(
        shape === 'round'
          ? createRoundChocolateDripGeometry(R, H)
          : createRectChocolateDripGeometry(W, D, H)
      );
      const dripMesh = new THREE.Mesh(dripGeo, dripMat);
      dripMesh.castShadow = true;
      dripMesh.receiveShadow = true;
      exteriorGroup.add(dripMesh);
    } else {
      const goldMat = track(
        new THREE.MeshStandardMaterial({ color: '#DFB65F', metalness: 0.85, roughness: 0.2 })
      );
      const topPts = samplePerimeter(shape, R, W, D, 20, 0.12);
      const miniPearlGeo = track(new THREE.SphereGeometry(0.034, 10, 10));
      for (const pt of topPts) {
        const mp = new THREE.Mesh(miniPearlGeo, goldMat);
        mp.position.set(pt.x, H + 0.024, pt.z);
        addExteriorDeco(mp, 'fine');
      }
    }
  } else {
    const primaryHex = state.customImage?.primaryColor ?? '#F2E4D8';
    const secondaryHex = state.customImage?.secondaryColor ?? '#8C3B2B';
    const accentHex = state.customImage?.accentColor ?? '#D9B15F';
    const placement = state.customImage?.placement ?? 'top_sheet';

    const customButterTex = createButtercreamTextureBundle(primaryHex, 'buttercream');
    track(customButterTex.map);
    track(customButterTex.normalMap);
    track(customButterTex.roughnessMap);

    const primaryMat = track(
      new THREE.MeshPhysicalMaterial({
        map: customButterTex.map,
        normalMap: customButterTex.normalMap,
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughnessMap: customButterTex.roughnessMap,
        roughness: 1.0,
        sheen: 0.3,
      })
    );
    const secondaryMat = track(
      new THREE.MeshStandardMaterial({
        color: secondaryHex,
        roughness: 0.36,
      })
    );
    const accentMat = track(
      new THREE.MeshStandardMaterial({
        color: accentHex,
        roughness: 0.25,
        metalness: 0.5,
      })
    );
    extTopMat = primaryMat;
    extSideMat = primaryMat;

    if (customImageElement && placement === 'side_wrap') {
      const wrapTex = track(new THREE.Texture(customImageElement));
      wrapTex.needsUpdate = true;
      wrapTex.colorSpace = THREE.SRGBColorSpace;
      wrapTex.wrapS = THREE.RepeatWrapping;
      wrapTex.wrapT = THREE.ClampToEdgeWrapping;
      const sideWrapMat = track(
        new THREE.MeshStandardMaterial({
          map: wrapTex,
          roughness: 0.42,
        })
      );
      extSideMat = sideWrapMat;
      const shellMesh = new THREE.Mesh(
        shellGeo,
        shape === 'round' ? [sideWrapMat, primaryMat, primaryMat] : [primaryMat, sideWrapMat]
      );
      shellMesh.position.y = H / 2;
      shellMesh.castShadow = true;
      shellMesh.receiveShadow = true;
      exteriorGroup.add(shellMesh);
    } else {
      const shellMesh = new THREE.Mesh(shellGeo, primaryMat);
      shellMesh.position.y = H / 2;
      shellMesh.castShadow = true;
      shellMesh.receiveShadow = true;
      exteriorGroup.add(shellMesh);
    }

    if (customImageElement && placement === 'top_sheet') {
      const sheetTex = track(
        createEdibleSheetTexture(customImageElement, shape === 'round', secondaryHex)
      );
      const sheetMat = track(
        new THREE.MeshStandardMaterial({
          map: sheetTex,
          roughness: 0.35,
          metalness: 0.02,
        })
      );
      sheetMatForCutaway = sheetMat;
      sheetFrameMatForCutaway = secondaryMat;

      if (shape === 'round') {
        const sheetGeo = track(new THREE.CylinderGeometry(R * 0.78, R * 0.78, 0.014, 64));
        const sheet = new THREE.Mesh(sheetGeo, [secondaryMat, sheetMat, secondaryMat]);
        sheet.position.y = H + 0.01;
        exteriorGroup.add(sheet);
      } else {
        const sheetGeo = track(new THREE.PlaneGeometry(W * 0.78, D * 0.78));
        sheetGeo.rotateX(-Math.PI / 2);
        const sheet = new THREE.Mesh(sheetGeo, sheetMat);
        sheet.position.y = H + 0.016;
        exteriorGroup.add(sheet);
      }
    }

    const rosCount = Math.max(10, Math.round(shape === 'round' ? R * 9.5 : (W + D) * 3.5));
    const rosR = Math.min(0.14, (shape === 'round' ? R : Math.min(W, D) / 2) * 0.16);
    const rosGeo = track(createPipedRosetteGeometry(rosR, rosR * 0.9));
    sliceRosetteTemplate = { geo: rosGeo, mat: secondaryMat };
    const topPts = samplePerimeter(shape, R, W, D, rosCount, rosR * 0.82);
    for (const pt of topPts) {
      const ros = new THREE.Mesh(rosGeo, secondaryMat);
      ros.position.set(pt.x, H - 0.004, pt.z);
      ros.castShadow = true;
      ros.userData.isRosette = true;
      addExteriorDeco(ros, 'wide');
    }

    const basePts = samplePerimeter(shape, R + 0.025, W + 0.05, D + 0.05, 30, 0);
    const pearlGeo = track(new THREE.SphereGeometry(0.042, 10, 10));
    for (const pt of basePts) {
      const p = new THREE.Mesh(pearlGeo, accentMat);
      p.position.set(pt.x, 0.04, pt.z);
      addExteriorDeco(p, 'fine');
    }
  }

    // Agrupar adornos repetidos en InstancedMesh manteniendo intacto exteriorDecorations para cutaway
    convertRepeatedMeshesToInstanced(exteriorGroup, track, 3);
  }

  // ------------------------------------------------------------------
  // 4. VISTA "PORCIÓN CORTADA" (CUTAWAY BAJO DEMANDA CON CORTE 3D ESCULPIDO)
  // ------------------------------------------------------------------
  const cutawayGroup = new THREE.Group();
  cutawayGroup.name = 'CutawayView';
  cutawayGroup.visible = false;
  cakeBody.add(cutawayGroup);

  const cutSliceGroup = new THREE.Group();
  cutSliceGroup.name = 'CutSlice';
  cutawayGroup.add(cutSliceGroup);

  // Dirección en la que se desliza suavemente la porción cortada
  const cutSliceDir =
    shape === 'round'
      ? new THREE.Vector3(Math.sin(Math.PI * 0.245), 0, Math.cos(Math.PI * 0.245)).normalize()
      : new THREE.Vector3(0, 0, 1);

  let cutawayBuilt = false;
  const ensureCutaway = () => {
    if (cutawayBuilt || !includeExterior) return;
    cutawayBuilt = true;

    const crumbMatForCut = getSpongeTopMat();
    const frostingHex = getExteriorPrimaryFrostingColor(state);
  const crossSec = createCrossSectionTexture(
    spongeOpt,
    filling1Opt,
    filling2Opt,
    state.layers,
    frostingHex,
    { right: true }
  );
  track(crossSec.map);
  track(crossSec.normalMap);
  track(crossSec.roughnessMap);

  const cutFaceMat = track(
    new THREE.MeshStandardMaterial({
      map: crossSec.map,
      normalMap: crossSec.normalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: crossSec.roughnessMap,
      roughness: 1.0,
    })
  );

  // Alturas locales de bandas de relleno para trozos 3D incrustados y brillo cremoso
  const topCoatFrac = 28 / 512;
  const cutInnerH = H * (1 - topCoatFrac);
  const cutFillingRatio = state.layers === 1 ? 0.22 : 0.17;
  const cutBandH = cutInnerH * cutFillingRatio;
  const cutSpongeH = (cutInnerH - cutBandH * state.layers) / spongeCount;

  const cutBandSpecs: Array<{ localY: number; optId: string }> = [];
  if (state.layers === 1) {
    const yFromBottom = cutSpongeH + cutBandH / 2;
    cutBandSpecs.push({ localY: yFromBottom - H / 2, optId: filling1Opt.id });
  } else if (state.layers === 2) {
    const y1 = cutSpongeH + cutBandH / 2;
    const y2 = cutSpongeH * 2 + cutBandH * 1.5;
    cutBandSpecs.push({ localY: y1 - H / 2, optId: filling1Opt.id });
    cutBandSpecs.push({ localY: y2 - H / 2, optId: filling2Opt.id });
  }

  // Trozos 3D realistas incrustados en las caras del corte (frutillas cortadas, Oreo, semillas de maracuyá)
  const cutHalfBerryGeos = createSculptedHalfStrawberryGeometries();
  track(cutHalfBerryGeos.backGeo);
  track(cutHalfBerryGeos.cutFaceGeo);
  const cutBerrySkinBundle = createStrawberrySkinBundle();
  track(cutBerrySkinBundle.map);
  track(cutBerrySkinBundle.normalMap);
  track(cutBerrySkinBundle.roughnessMap);
  const cutBerrySliceBundle = createStrawberrySliceBundle();
  track(cutBerrySliceBundle.map);
  track(cutBerrySliceBundle.normalMap);
  const cutBerrySkinMat = track(
    new THREE.MeshPhysicalMaterial({
      map: cutBerrySkinBundle.map,
      normalMap: cutBerrySkinBundle.normalMap,
      roughnessMap: cutBerrySkinBundle.roughnessMap,
      roughness: 1.0,
      clearcoat: 0.96,
    })
  );
  const cutBerrySliceMat = track(
    new THREE.MeshPhysicalMaterial({
      map: cutBerrySliceBundle.map,
      normalMap: cutBerrySliceBundle.normalMap,
      transparent: true,
      alphaTest: 0.22,
      roughness: 0.16,
      clearcoat: 0.88,
      side: THREE.DoubleSide,
    })
  );
  const cutOreoBitGeo = track(new THREE.DodecahedronGeometry(cutBandH * 0.28, 0));
  cutOreoBitGeo.scale(1.25, 0.72, 0.55);
  const cutOreoBitMat = track(new THREE.MeshStandardMaterial({ color: '#211917', roughness: 0.84 }));
  const cutOreoCremeMat = track(new THREE.MeshStandardMaterial({ color: '#FAF6EE', roughness: 0.5 }));
  const cutSeedGeo = track(new THREE.SphereGeometry(0.015, 8, 6));
  cutSeedGeo.scale(1.3, 0.8, 0.55);
  const cutSeedMat = track(
    new THREE.MeshPhysicalMaterial({ color: '#28150B', roughness: 0.12, clearcoat: 0.92 })
  );

  const addCutFaceEmbeddedDetails = (
    faceGroup: THREE.Group,
    faceWidth: number,
    coatSides: { left?: boolean; right?: boolean }
  ) => {
    const leftPad = coatSides.left ? faceWidth * 0.08 : faceWidth * 0.04;
    const rightPad = coatSides.right ? faceWidth * 0.08 : faceWidth * 0.04;
    const xMin = -faceWidth / 2 + leftPad;
    const xMax = faceWidth / 2 - rightPad;
    const spanW = Math.max(0.1, xMax - xMin);

    for (const band of cutBandSpecs) {
      if (band.optId === 'crema_frutillas') {
        const count = Math.max(2, Math.round(spanW * 4.2));
        for (let k = 0; k < count; k++) {
          const rx = xMin + ((k + 0.5) / count) * spanW;
          const berry = new THREE.Group();
          const back = new THREE.Mesh(cutHalfBerryGeos.backGeo, cutBerrySkinMat);
          berry.add(back);
          const slice = new THREE.Mesh(cutHalfBerryGeos.cutFaceGeo, cutBerrySliceMat);
          slice.position.y = -0.001;
          slice.userData.skipAO = true;
          berry.add(slice);

          const scale = Math.min(0.52, (cutBandH / 0.16) * 0.48);
          berry.scale.setScalar(scale);
          // Semihundidas al ras del relleno como cortadas por el cuchillo
          berry.position.set(rx, band.localY + ((k % 2) - 0.5) * cutBandH * 0.16, 0.008);
          berry.rotation.set(Math.PI * 0.5, k * 1.15, (k % 2 === 0 ? 1 : -1) * 0.42);
          faceGroup.add(berry);
        }
      } else if (band.optId === 'crema_oreo') {
        const count = Math.max(3, Math.round(spanW * 6.5));
        for (let k = 0; k < count; k++) {
          const rx = xMin + ((k + 0.5) / count) * spanW;
          const bit = new THREE.Mesh(cutOreoBitGeo, k % 4 === 0 ? cutOreoCremeMat : cutOreoBitMat);
          bit.position.set(rx, band.localY + ((k % 2) - 0.5) * cutBandH * 0.2, 0.012);
          bit.rotation.set(k * 0.5, k * 0.9, k * 0.7);
          faceGroup.add(bit);
        }
      } else if (band.optId === 'mousse_maracuya') {
        const count = Math.max(4, Math.round(spanW * 8));
        for (let k = 0; k < count; k++) {
          const rx = xMin + ((k + 0.4) / count) * spanW;
          const seed = new THREE.Mesh(cutSeedGeo, cutSeedMat);
          seed.position.set(rx, band.localY + ((k % 3) - 1) * cutBandH * 0.18, 0.013);
          seed.rotation.z = k * 0.8;
          faceGroup.add(seed);
        }
      }
    }
  };

  // Dirección calculada antes para que exista aunque cutaway se construya bajo demanda

  if (shape === 'round') {
    // Ángulo de la porción real extraída (~45°, frente-derecha para lucirse en vista 3/4)
    const sliceSpan = Math.PI * 0.25;
    const sliceStart = Math.PI * 0.12; // theta Three.js (0 = +Z, PI/2 = +X)
    const sliceEnd = sliceStart + sliceSpan;
    const mainStart = sliceEnd;
    const mainSpan = Math.PI * 2 - sliceSpan;
    const midTheta = sliceStart + sliceSpan / 2;

    // Cuerpo principal sin la cuña
    const mainArcGeo = track(
      new THREE.CylinderGeometry(R, R, H, 64, 1, false, mainStart, mainSpan)
    );
    const mainArcMesh = new THREE.Mesh(mainArcGeo, [extSideMat, extTopMat, extTopMat]);
    mainArcMesh.position.y = H / 2;
    mainArcMesh.castShadow = true;
    mainArcMesh.receiveShadow = true;
    cutawayGroup.add(mainArcMesh);

    const cutGeoRightCoat = track(
      createSculptedCutFaceGeometry(R, H, state.layers, { right: true }, false)
    );
    const cutGeoLeftCoat = track(
      createSculptedCutFaceGeometry(R, H, state.layers, { left: true }, true)
    );

    const addRoundCutFace = (parent: THREE.Group, theta: number, pointIncreasingTheta: boolean) => {
      const faceGroup = new THREE.Group();
      const dirX = Math.sin(theta);
      const dirZ = Math.cos(theta);
      faceGroup.position.set((dirX * R) / 2, H / 2, (dirZ * R) / 2);
      // Local +Z apunta estrictamente hacia afuera de la cara cortada
      faceGroup.rotation.y = pointIncreasingTheta ? theta + Math.PI / 2 : theta - Math.PI / 2;

      const coatSides = pointIncreasingTheta ? { left: true } : { right: true };
      const face = new THREE.Mesh(
        pointIncreasingTheta ? cutGeoLeftCoat : cutGeoRightCoat,
        cutFaceMat
      );
      face.castShadow = true;
      face.receiveShadow = true;
      faceGroup.add(face);

      addCutFaceEmbeddedDetails(faceGroup, R, coatSides);
      parent.add(faceGroup);
    };

    addRoundCutFace(cutawayGroup, sliceStart, true);
    addRoundCutFace(cutawayGroup, mainStart, false);

    // PORCIÓN CORTADA (cuña de 65° con sus 2 caras de corte 3D + cobertura exterior)
    const sliceArcGeo = track(
      new THREE.CylinderGeometry(R, R, H, 24, 1, false, sliceStart, sliceSpan)
    );
    const sliceMesh = new THREE.Mesh(sliceArcGeo, [extSideMat, extTopMat, extTopMat]);
    sliceMesh.position.y = H / 2;
    sliceMesh.castShadow = true;
    sliceMesh.receiveShadow = true;
    cutSliceGroup.add(sliceMesh);

    addRoundCutFace(cutSliceGroup, sliceStart, false);
    addRoundCutFace(cutSliceGroup, mainStart, true);

    // Distribuir fielmente TODOS los adornos exteriores entre el cuerpo principal y la porción cortada
    let sliceHasRosette = false;
    for (const { obj, kind } of exteriorDecorations) {
      const rDist = Math.hypot(obj.position.x, obj.position.z);
      if (rDist < 0.06) {
        cutawayGroup.add(obj.clone());
        continue;
      }
      const theta = (Math.atan2(obj.position.x, obj.position.z) + Math.PI * 2) % (Math.PI * 2);
      const margin = kind === 'wide' ? Math.min(0.14, 0.14 / Math.max(0.4, rDist)) : 0.035;

      if (theta >= sliceStart + margin && theta <= sliceEnd - margin) {
        cutSliceGroup.add(obj.clone());
        if (obj.userData.isRosette) sliceHasRosette = true;
      } else if (theta < sliceStart - margin || theta > sliceEnd + margin) {
        cutawayGroup.add(obj.clone());
      }
    }

    // Asegurar al menos una roseta (y durazno si aplica) coronando la porción cortada
    if (!sliceHasRosette && sliceRosetteTemplate) {
      const rPos = R - Math.min(0.18, R * 0.2);
      const srx = Math.sin(midTheta) * rPos;
      const srz = Math.cos(midTheta) * rPos;
      const sliceRos = new THREE.Mesh(sliceRosetteTemplate.geo, sliceRosetteTemplate.mat);
      sliceRos.position.set(srx, H - 0.008, srz);
      sliceRos.castShadow = true;
      cutSliceGroup.add(sliceRos);

      if (slicePeachTemplate) {
        const sPeach = new THREE.Mesh(slicePeachTemplate.geo, slicePeachTemplate.mat);
        sPeach.position.set(srx, H + R * 0.2, srz);
        sPeach.rotation.set(0.28, midTheta, 0.2);
        sPeach.castShadow = true;
        cutSliceGroup.add(sPeach);
      }
    }

    // Drip continuo en cutaway para Diseño Liso con Drip
    if (dripMatForCutaway) {
      const mainDripGeo = track(createRoundChocolateDripGeometry(R, H, mainStart, mainSpan));
      const mainDrip = new THREE.Mesh(mainDripGeo, dripMatForCutaway);
      mainDrip.castShadow = true;
      cutawayGroup.add(mainDrip);

      const sliceDripGeo = track(createRoundChocolateDripGeometry(R, H, sliceStart, sliceSpan));
      const sliceDrip = new THREE.Mesh(sliceDripGeo, dripMatForCutaway);
      sliceDrip.castShadow = true;
      cutSliceGroup.add(sliceDrip);
    }

    // Lámina comestible partida limpiamente entre cuerpo principal y porción
    if (sheetMatForCutaway && sheetFrameMatForCutaway) {
      const mainSheetGeo = track(
        new THREE.CylinderGeometry(R * 0.78, R * 0.78, 0.014, 48, 1, false, mainStart, mainSpan)
      );
      const mainSheet = new THREE.Mesh(mainSheetGeo, [
        sheetFrameMatForCutaway,
        sheetMatForCutaway,
        sheetFrameMatForCutaway,
      ]);
      mainSheet.position.y = H + 0.01;
      cutawayGroup.add(mainSheet);

      const sliceSheetGeo = track(
        new THREE.CylinderGeometry(R * 0.78, R * 0.78, 0.014, 24, 1, false, sliceStart, sliceSpan)
      );
      const sliceSheet = new THREE.Mesh(sliceSheetGeo, [
        sheetFrameMatForCutaway,
        sheetMatForCutaway,
        sheetFrameMatForCutaway,
      ]);
      sliceSheet.position.y = H + 0.01;
      cutSliceGroup.add(sliceSheet);
    }

    // Miguitas reales de bizcochuelo sobre el plato en la zona del corte
    const crumbGeo = track(new THREE.DodecahedronGeometry(0.016, 0));
    for (let c = 0; c < 14; c++) {
      const th = sliceStart + rand() * sliceSpan;
      const rr = R * (0.3 + rand() * 0.75);
      const crumb = new THREE.Mesh(crumbGeo, crumbMatForCut);
      crumb.position.set(Math.sin(th) * rr, 0.011, Math.cos(th) * rr);
      crumb.scale.set(0.6 + rand() * 0.9, 0.45 + rand() * 0.4, 0.6 + rand() * 0.9);
      crumb.rotation.set(rand() * 3, rand() * 3, rand() * 3);
      cutawayGroup.add(crumb);
    }

    // Dirección exacta de la bisectriz de la porción
    cutSliceDir.set(Math.sin(midTheta), 0, Math.cos(midTheta)).normalize();
  } else {
    // Rectangular: corte transversal frontal 3D que revela las capas a lo ancho + porción frontal deslizada
    const sliceDepth = D * 0.28;
    const mainDepth = D - sliceDepth;
    const cutZ = D / 2 - sliceDepth;

    const mainBoxGeo = track(stripBoxFaces(new THREE.BoxGeometry(W, H, mainDepth), [4]));
    const mainBoxMats = [
      extSideMat, // 0: +x
      extSideMat, // 1: -x
      extTopMat, // 2: +y
      extTopMat, // 3: -y
      extSideMat, // 4: +z (omitida)
      extSideMat, // 5: -z
    ];
    const mainBox = new THREE.Mesh(mainBoxGeo, mainBoxMats);
    mainBox.position.set(0, H / 2, -sliceDepth / 2);
    mainBox.castShadow = true;
    mainBox.receiveShadow = true;
    cutawayGroup.add(mainBox);

    // Cara de corte frontal 3D del cuerpo principal (cobertura a izquierda y derecha)
    const bothCrossSec = createCrossSectionTexture(
      spongeOpt,
      filling1Opt,
      filling2Opt,
      state.layers,
      frostingHex,
      { left: true, right: true }
    );
    track(bothCrossSec.map);
    track(bothCrossSec.normalMap);
    track(bothCrossSec.roughnessMap);
    const bothCutMat = track(
      new THREE.MeshStandardMaterial({
        map: bothCrossSec.map,
        normalMap: bothCrossSec.normalMap,
        normalScale: new THREE.Vector2(0.95, 0.95),
        roughnessMap: bothCrossSec.roughnessMap,
        roughness: 1.0,
      })
    );
    const mainFrontFaceGroup = new THREE.Group();
    mainFrontFaceGroup.position.set(0, H / 2, cutZ);
    const mainFrontGeo = track(
      createSculptedCutFaceGeometry(W, H, state.layers, { left: true, right: true }, false)
    );
    const mainFrontMesh = new THREE.Mesh(mainFrontGeo, bothCutMat);
    mainFrontMesh.castShadow = true;
    mainFrontMesh.receiveShadow = true;
    mainFrontFaceGroup.add(mainFrontMesh);
    addCutFaceEmbeddedDetails(mainFrontFaceGroup, W, { left: true, right: true });
    cutawayGroup.add(mainFrontFaceGroup);

    // Porción rectangular cortada adelante (solo tapa, base y frente exterior; los 3 cortes van con malla 3D)
    const sliceW = W * 0.42;
    const sliceBoxGeo = track(stripBoxFaces(new THREE.BoxGeometry(sliceW, H, sliceDepth), [0, 1, 5]));
    const sliceBoxMats = [
      extSideMat, // 0: +x (omitida)
      extSideMat, // 1: -x (omitida)
      extTopMat, // 2: +y
      extTopMat, // 3: -y
      extSideMat, // 4: +z
      extSideMat, // 5: -z (omitida)
    ];
    const sliceBox = new THREE.Mesh(sliceBoxGeo, sliceBoxMats);
    sliceBox.position.set(0, H / 2, mainDepth / 2);
    sliceBox.castShadow = true;
    sliceBox.receiveShadow = true;
    cutSliceGroup.add(sliceBox);

    // Cara trasera de la porción (-Z, sin cobertura en los bordes izq/der cortados)
    const noSideCrossSec = createCrossSectionTexture(
      spongeOpt,
      filling1Opt,
      filling2Opt,
      state.layers,
      frostingHex,
      { left: false, right: false }
    );
    track(noSideCrossSec.map);
    track(noSideCrossSec.normalMap);
    track(noSideCrossSec.roughnessMap);
    const noSideCutMat = track(
      new THREE.MeshStandardMaterial({
        map: noSideCrossSec.map,
        normalMap: noSideCrossSec.normalMap,
        normalScale: new THREE.Vector2(0.95, 0.95),
        roughnessMap: noSideCrossSec.roughnessMap,
        roughness: 1.0,
      })
    );
    const sliceBackGroup = new THREE.Group();
    sliceBackGroup.position.set(0, H / 2, cutZ);
    sliceBackGroup.rotation.y = Math.PI;
    const sliceBackGeo = track(
      createSculptedCutFaceGeometry(sliceW, H, state.layers, { left: false, right: false }, false)
    );
    const sliceBackMesh = new THREE.Mesh(sliceBackGeo, noSideCutMat);
    sliceBackMesh.castShadow = true;
    sliceBackMesh.receiveShadow = true;
    sliceBackGroup.add(sliceBackMesh);
    addCutFaceEmbeddedDetails(sliceBackGroup, sliceW, { left: false, right: false });
    cutSliceGroup.add(sliceBackGroup);

    // Caras laterales derecha (+X) e izquierda (-X) de la porción (cobertura frontal en +Z)
    const sliceRightGroup = new THREE.Group();
    sliceRightGroup.position.set(sliceW / 2, H / 2, mainDepth / 2);
    sliceRightGroup.rotation.y = Math.PI / 2;
    const sliceRightGeo = track(
      createSculptedCutFaceGeometry(sliceDepth, H, state.layers, { left: true }, true)
    );
    const sliceRightMesh = new THREE.Mesh(sliceRightGeo, cutFaceMat);
    sliceRightMesh.castShadow = true;
    sliceRightMesh.receiveShadow = true;
    sliceRightGroup.add(sliceRightMesh);
    addCutFaceEmbeddedDetails(sliceRightGroup, sliceDepth, { left: true });
    cutSliceGroup.add(sliceRightGroup);

    const sliceLeftGroup = new THREE.Group();
    sliceLeftGroup.position.set(-sliceW / 2, H / 2, mainDepth / 2);
    sliceLeftGroup.rotation.y = -Math.PI / 2;
    const sliceLeftGeo = track(
      createSculptedCutFaceGeometry(sliceDepth, H, state.layers, { right: true }, false)
    );
    const sliceLeftMesh = new THREE.Mesh(sliceLeftGeo, cutFaceMat);
    sliceLeftMesh.castShadow = true;
    sliceLeftMesh.receiveShadow = true;
    sliceLeftGroup.add(sliceLeftMesh);
    addCutFaceEmbeddedDetails(sliceLeftGroup, sliceDepth, { right: true });
    cutSliceGroup.add(sliceLeftGroup);

    // Distribuir adornos exteriores en las caras no cortadas de la torta rectangular y la porción
    for (const { obj, kind } of exteriorDecorations) {
      const ox = obj.position.x;
      const oz = obj.position.z;
      const margin = kind === 'wide' ? 0.11 : 0.03;

      if (oz < cutZ - margin) {
        cutawayGroup.add(obj.clone());
      } else if (oz > cutZ + margin && Math.abs(ox) < sliceW / 2 - margin) {
        cutSliceGroup.add(obj.clone());
      }
    }

    // Drip continuo en cutaway rectangular
    if (dripMatForCutaway) {
      const mainDripGeo = track(
        createRectChocolateDripGeometry(W, mainDepth, H, { front: true })
      );
      const mainDrip = new THREE.Mesh(mainDripGeo, dripMatForCutaway);
      mainDrip.position.z = -sliceDepth / 2;
      mainDrip.castShadow = true;
      cutawayGroup.add(mainDrip);

      const sliceDripGeo = track(
        createRectChocolateDripGeometry(sliceW, sliceDepth, H, {
          back: true,
          left: true,
          right: true,
        })
      );
      const sliceDrip = new THREE.Mesh(sliceDripGeo, dripMatForCutaway);
      sliceDrip.position.z = mainDepth / 2;
      sliceDrip.castShadow = true;
      cutSliceGroup.add(sliceDrip);
    }

    // Lámina comestible en rectangular cutaway (recortada al cuerpo principal)
    if (sheetMatForCutaway) {
      const sheetW = W * 0.78;
      const sheetD = D * 0.78;
      const mainSheetMaxZ = Math.min(sheetD / 2, cutZ - 0.02);
      const mainSheetMinZ = -sheetD / 2;
      const mainSheetD = mainSheetMaxZ - mainSheetMinZ;
      if (mainSheetD > 0.05) {
        const uvFrac = mainSheetD / sheetD;
        const mSheetGeo = track(new THREE.PlaneGeometry(sheetW, mainSheetD));
        mSheetGeo.rotateX(-Math.PI / 2);
        const uv = mSheetGeo.attributes.uv;
        for (let i = 0; i < uv.count; i++) {
          uv.setY(i, 1 - (1 - uv.getY(i)) * uvFrac);
        }
        const mSheet = new THREE.Mesh(mSheetGeo, sheetMatForCutaway);
        mSheet.position.set(0, H + 0.016, (mainSheetMinZ + mainSheetMaxZ) / 2);
        cutawayGroup.add(mSheet);
      }
    }

    // Miguitas reales de bizcochuelo delante del corte
    const crumbGeo = track(new THREE.DodecahedronGeometry(0.016, 0));
    for (let c = 0; c < 12; c++) {
      const crumb = new THREE.Mesh(crumbGeo, crumbMatForCut);
      crumb.position.set((rand() - 0.5) * sliceW * 0.9, 0.011, cutZ + rand() * 0.14);
      crumb.scale.set(0.6 + rand() * 0.9, 0.45 + rand() * 0.4, 0.6 + rand() * 0.9);
      crumb.rotation.set(rand() * 3, rand() * 3, rand() * 3);
      cutawayGroup.add(crumb);
    }

    cutSliceDir.set(0, 0, 1);
  }

    convertRepeatedMeshesToInstanced(cutawayGroup, track, 3);
    convertRepeatedMeshesToInstanced(cutSliceGroup, track, 3);
  };

  if (includeCutaway && includeExterior) {
    ensureCutaway();
  }

  // ------------------------------------------------------------------
  // 4B. CAMPANA PASTELERA (ANIMACIÓN DE TAPADO Y REVELADO EN PASO DISEÑO)
  // ------------------------------------------------------------------
  const clocheGroup = new THREE.Group();
  clocheGroup.name = 'PastryCloche';
  clocheGroup.visible = false;
  root.add(clocheGroup);

  const clocheBaseR = shape === 'round' ? R + 0.25 : 1.0;
  const clocheScaleX = shape === 'round' ? 1 : W / 2 + 0.25;
  const clocheScaleZ = shape === 'round' ? 1 : D / 2 + 0.25;
  const clocheWallH = H + 0.2;
  const clocheApexH = H + 0.64;

  const clocheShellMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#FAF4EA',
      roughness: 0.22,
      metalness: 0.03,
      clearcoat: 0.62,
      clearcoatRoughness: 0.14,
      transparent: true,
      opacity: 1,
      side: THREE.DoubleSide,
    })
  );
  const clocheGoldMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#D4B06A',
      roughness: 0.24,
      metalness: 0.85,
      clearcoat: 0.4,
      transparent: true,
      opacity: 1,
    })
  );

  const clocheProfile: THREE.Vector2[] = [
    new THREE.Vector2(clocheBaseR * 1.04, 0.0),
    new THREE.Vector2(clocheBaseR * 1.045, 0.024),
    new THREE.Vector2(clocheBaseR * 1.0, 0.048),
    new THREE.Vector2(clocheBaseR * 0.99, clocheWallH * 0.65),
    new THREE.Vector2(clocheBaseR * 0.96, clocheWallH),
    new THREE.Vector2(clocheBaseR * 0.86, clocheWallH + (clocheApexH - clocheWallH) * 0.42),
    new THREE.Vector2(clocheBaseR * 0.64, clocheWallH + (clocheApexH - clocheWallH) * 0.76),
    new THREE.Vector2(clocheBaseR * 0.34, clocheWallH + (clocheApexH - clocheWallH) * 0.95),
    new THREE.Vector2(0.0, clocheApexH),
  ];
  const clocheDomeGeo = track(new THREE.LatheGeometry(clocheProfile, 64));
  const clocheDomeMesh = new THREE.Mesh(clocheDomeGeo, clocheShellMat);
  clocheDomeMesh.scale.set(clocheScaleX, 1, clocheScaleZ);
  clocheDomeMesh.castShadow = true;
  clocheDomeMesh.receiveShadow = true;
  clocheGroup.add(clocheDomeMesh);

  const clocheRimGeo = track(new THREE.TorusGeometry(clocheBaseR * 1.005, 0.015, 10, 64));
  clocheRimGeo.rotateX(Math.PI / 2);
  const clocheRimMesh = new THREE.Mesh(clocheRimGeo, clocheGoldMat);
  clocheRimMesh.position.y = 0.045;
  clocheRimMesh.scale.set(clocheScaleX, 1, clocheScaleZ);
  clocheGroup.add(clocheRimMesh);

  const knobProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.085, 0.0),
    new THREE.Vector2(0.072, 0.02),
    new THREE.Vector2(0.032, 0.038),
    new THREE.Vector2(0.036, 0.068),
    new THREE.Vector2(0.072, 0.11),
    new THREE.Vector2(0.065, 0.155),
    new THREE.Vector2(0.0, 0.175),
  ];
  const knobGeo = track(new THREE.LatheGeometry(knobProfile, 32));
  const knobMesh = new THREE.Mesh(knobGeo, clocheGoldMat);
  knobMesh.position.y = clocheApexH - 0.01;
  knobMesh.castShadow = true;
  clocheGroup.add(knobMesh);

  // ------------------------------------------------------------------
  // 5. PLAQUITA DE DEDICATORIA 3D SOBRE EL PLATO (ACTUALIZABLE EN VIVO SIN RECONSTRUIR LA TORTA)
  // ------------------------------------------------------------------
  let plaqueGroupRef: THREE.Group | null = null;
  let plaqueDisposables: Array<{ dispose: () => void }> = [];

  const updateDedication = (dedicationText: string) => {
    const wasVisible = plaqueGroupRef ? plaqueGroupRef.visible : true;
    if (plaqueGroupRef) {
      standGroup.remove(plaqueGroupRef);
      plaqueGroupRef = null;
    }
    for (const item of plaqueDisposables) {
      item.dispose();
    }
    plaqueDisposables = [];

    const clean = dedicationText.trim();
    if (clean.length === 0) return;

    const pTrack = <T extends { dispose: () => void }>(item: T): T => {
      if ((item as { userData?: { cached?: boolean } }).userData?.cached) return item;
      plaqueDisposables.push(item);
      return item;
    };

    const isDarkStyle = state.design === 'choco_ganache' || state.hasChocolateDrip;
    const plaqueTex = pTrack(createDedicationPlaqueTexture(clean, isDarkStyle));
    const plaqueW = Math.min(0.84, Math.max(0.54, (shape === 'round' ? R : W * 0.5) * 0.72));
    const plaqueH = plaqueW * 0.375;

    const plaqueBaseGeo = pTrack(
      createSlabGeometry('rectangular', 1, plaqueW, plaqueH, 0.022, 0.005)
    );
    const plaqueBaseMat = pTrack(
      new THREE.MeshPhysicalMaterial({
        color: isDarkStyle ? '#31150B' : '#F8EFE2',
        roughness: isDarkStyle ? 0.22 : 0.34,
        clearcoat: isDarkStyle ? 0.8 : 0.4,
      })
    );
    const plaqueFaceMat = pTrack(
      new THREE.MeshPhysicalMaterial({
        map: plaqueTex,
        roughness: 0.24,
        clearcoat: 0.55,
      })
    );
    const plaqueFaceGeo = pTrack(new THREE.PlaneGeometry(plaqueW - 0.012, plaqueH - 0.012));
    plaqueFaceGeo.rotateX(-Math.PI / 2);

    const plaqueGroup = new THREE.Group();
    const baseMesh = new THREE.Mesh(plaqueBaseGeo, plaqueBaseMat);
    baseMesh.castShadow = true;
    baseMesh.receiveShadow = true;
    plaqueGroup.add(baseMesh);

    const faceMesh = new THREE.Mesh(plaqueFaceGeo, plaqueFaceMat);
    faceMesh.position.y = 0.012;
    plaqueGroup.add(faceMesh);

    if (shape === 'round') {
      const th = -Math.PI * 0.16;
      const dist = R + 0.19;
      plaqueGroup.position.set(Math.sin(th) * dist, 0.078, Math.cos(th) * dist);
      plaqueGroup.rotation.set(0.95, th, 0);
    } else {
      plaqueGroup.position.set(-W * 0.28, 0.078, D / 2 + 0.18);
      plaqueGroup.rotation.set(0.95, -0.18, 0);
    }
    plaqueGroup.visible = wasVisible;
    standGroup.add(plaqueGroup);
    plaqueGroupRef = plaqueGroup;
  };

  updateDedication(state.dedication);

  const rig: CakeRig = {
    root,
    cakeBody,
    blankGroup,
    interiorGroup,
    exteriorGroup,
    clocheGroup,
    clocheMaterials: [clocheShellMat, clocheGoldMat],
    cutawayGroup,
    cutSliceGroup,
    cutSliceDir,
    standGroup,
    standDoilyMesh,
    get plaqueGroup() {
      return plaqueGroupRef;
    },
    tiers,
    cakeHeight: H,
    cakeRadiusOrHalfWidth: shape === 'round' ? R : Math.max(W, D) / 2,
    ensureCutaway,
    updateDedication,
    dispose: () => {
      for (const item of disposables) {
        item.dispose();
      }
      for (const item of plaqueDisposables) {
        item.dispose();
      }
    },
  };
  return rig;
}
