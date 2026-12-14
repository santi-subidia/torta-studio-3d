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
  createButterflySpatulaSideTexture,
  createButterflyWingTexture,
  createCrossSectionTexture,
  createEdibleSheetTexture,
  createFillingTextureBundle,
  createGanacheSideTexture,
  createLaceDoilyTexture,
  createSpongeTextureBundle,
  createStrawberrySkinTexture,
  createStrawberrySliceTexture,
} from './textures';

export interface AnimatedTier {
  group: THREE.Group;
  baseY: number;
  explodeOffset: number;
  role: 'sponge' | 'filling1' | 'filling2';
}

export interface CakeRig {
  root: THREE.Group;
  cakeBody: THREE.Group;
  interiorGroup: THREE.Group;
  exteriorGroup: THREE.Group;
  cutawayGroup: THREE.Group;
  cutSliceGroup: THREE.Group;
  cutSliceDir: THREE.Vector3;
  standGroup: THREE.Group;
  tiers: AnimatedTier[];
  cakeHeight: number;
  cakeRadiusOrHalfWidth: number;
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
  bevel = 0.012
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
      if (rDist > radius * 0.85) {
        const angle = Math.atan2(z, x);
        // Borde superior suavemente redondeado como cobertura espatulada a mano (no filo CAD de 90°)
        let topSoften = 0;
        if (y > halfH - bevelZone) {
          const t = (y - (halfH - bevelZone)) / bevelZone;
          topSoften = t * t * 0.022;
        }
        // Micro-variación artesanal imperceptible pero que rompe el aspecto "cilindro de fábrica"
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
 * Construye el modelo 3D completo de la torta:
 * - Plato / pie
 * - Interior con bizcochuelos fotográficos + rellenos PBR orgánicos y trozos 3D
 * - Cobertura exterior completa (5 diseños)
 * - Vista "Porción cortada" (Cutaway) con porción real deslizada hacia afuera
 */
export function buildCakeRig(
  state: CakeConfigState,
  customImageElement: HTMLImageElement | null = null
): CakeRig {
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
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

  if (shape === 'round') {
    const plateR = R + plateMargin;
    const plateGeo = track(new THREE.CylinderGeometry(plateR, plateR * 0.88, 0.07, 64));
    const plate = new THREE.Mesh(plateGeo, ceramicMat);
    plate.position.y = -0.035;
    plate.receiveShadow = true;
    plate.castShadow = true;
    standGroup.add(plate);

    const rimGeo = track(new THREE.TorusGeometry(plateR - 0.02, 0.022, 12, 64));
    rimGeo.rotateX(Math.PI / 2);
    const rim = new THREE.Mesh(rimGeo, ceramicMat);
    rim.position.y = 0.002;
    standGroup.add(rim);

    const footGeo = track(new THREE.CylinderGeometry(plateR * 0.34, plateR * 0.44, 0.2, 40));
    const foot = new THREE.Mesh(footGeo, ceramicMat);
    foot.position.y = -0.17;
    foot.receiveShadow = true;
    standGroup.add(foot);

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
      standGroup.add(doily);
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

  const spongeTexBundle = createSpongeTextureBundle(spongeOpt);
  track(spongeTexBundle.crumbMap);
  track(spongeTexBundle.crumbBump);
  track(spongeTexBundle.crustMap);

  const spongeSideMat = track(
    new THREE.MeshStandardMaterial({
      map: spongeTexBundle.crumbMap,
      bumpMap: spongeTexBundle.crumbBump,
      bumpScale: 0.045,
      roughness: 0.92,
      metalness: 0.0,
    })
  );
  const spongeTopMat = track(
    new THREE.MeshStandardMaterial({
      map: spongeTexBundle.crustMap,
      bumpMap: spongeTexBundle.crumbBump,
      bumpScale: 0.035,
      roughness: 0.88,
      metalness: 0.0,
    })
  );

  const tiers: AnimatedTier[] = [];
  const innerInset = 0.04;
  const innerR = Math.max(0.2, R - innerInset);
  const innerW = Math.max(0.4, W - innerInset * 2);
  const innerD = Math.max(0.3, D - innerInset * 2);

  const spongeCount = state.layers === 1 ? 2 : 3;
  const fillingRatio = state.layers === 1 ? 0.24 : 0.18;
  const totalFillingH = H * fillingRatio * state.layers;
  const eachFillingH = totalFillingH / state.layers;
  const eachSpongeH = (H - totalFillingH) / spongeCount;

  const spongeGeo = track(createOrganicSpongeGeometry(shape, innerR, innerW, innerD, eachSpongeH));

  let filling1MatForCutaway: THREE.MeshPhysicalMaterial | null = null;
  let filling2MatForCutaway: THREE.MeshPhysicalMaterial | null = null;

  let currentY = standTopY;
  const explodeStep = state.layers === 1 ? 0.34 : 0.26;
  let partIdx = 0;

  for (let sIdx = 0; sIdx < spongeCount; sIdx++) {
    const sGroup = new THREE.Group();
    const sMesh = new THREE.Mesh(
      spongeGeo,
      shape === 'round' ? [spongeSideMat, spongeTopMat, spongeTopMat] : [spongeTopMat, spongeSideMat]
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
      role: 'sponge',
    });

    currentY += eachSpongeH;
    partIdx++;

    if (sIdx < state.layers) {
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

      if (isSecond) {
        filling2MatForCutaway = builtFilling.material;
      } else {
        filling1MatForCutaway = builtFilling.material;
      }

      const fCenterY = currentY + eachFillingH / 2;
      builtFilling.group.position.y = fCenterY;
      interiorGroup.add(builtFilling.group);

      tiers.push({
        group: builtFilling.group,
        baseY: fCenterY,
        explodeOffset: partIdx * explodeStep,
        role: isSecond ? 'filling2' : 'filling1',
      });

      currentY += eachFillingH;
      partIdx++;
    }
  }

  // ------------------------------------------------------------------
  // 3. COBERTURA EXTERIOR Y DECORACIONES 3D (TORTA ENTERA)
  // ------------------------------------------------------------------
  const exteriorGroup = new THREE.Group();
  exteriorGroup.name = 'ExteriorDesign';
  cakeBody.add(exteriorGroup);

  const shellGeo = track(createSlabGeometry(shape, R, W, D, H, 0.02));
  const rand = mulberry32(state.guests * 31 + state.design.length * 97);

  // Guardamos los materiales de pared/tapa exterior para reutilizarlos en la vista "Porción cortada"
  let extSideMat: THREE.Material;
  let extTopMat: THREE.Material;

  if (state.design === 'choco_ganache') {
    const { map: sideMap, bumpMap: sideBump } = createGanacheSideTexture();
    track(sideMap);
    track(sideBump);

    const ganacheTopMat = track(
      new THREE.MeshPhysicalMaterial({
        color: '#3B1C10',
        roughness: 0.28,
        clearcoat: 0.65,
        clearcoatRoughness: 0.22,
      })
    );
    const ganacheSideMat = track(
      new THREE.MeshPhysicalMaterial({
        map: sideMap,
        bumpMap: sideBump,
        bumpScale: 0.04,
        roughness: 0.28,
        clearcoat: 0.68,
        clearcoatRoughness: 0.24,
      })
    );
    const rosetteMat = track(
      new THREE.MeshPhysicalMaterial({
        color: '#432013',
        roughness: 0.25,
        clearcoat: 0.72,
        clearcoatRoughness: 0.2,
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
    const topPts = samplePerimeter(shape, R, W, D, rosetteCount, rosetteRadius * 0.92);

    for (const pt of topPts) {
      const mesh = new THREE.Mesh(rosetteGeo, rosetteMat);
      mesh.position.set(pt.x, H - 0.012, pt.z);
      mesh.rotation.y = -pt.angle + (rand() - 0.5) * 0.35;
      mesh.scale.setScalar(0.92 + rand() * 0.16);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      exteriorGroup.add(mesh);
    }

    const baseCount = rosetteCount * 3;
    const tuftGeo = track(createShellTuftGeometry(0.072));
    const basePts = samplePerimeter(shape, R + 0.032, W + 0.064, D + 0.064, baseCount, 0.01);
    for (const pt of basePts) {
      const tuft = new THREE.Mesh(tuftGeo, rosetteMat);
      tuft.position.set(pt.x, 0.045, pt.z);
      tuft.rotation.y = Math.atan2(pt.nx, pt.nz);
      tuft.castShadow = true;
      exteriorGroup.add(tuft);
    }

    const shavingGeo = track(createCurvedShavingGeometry());
    const shavingMat1 = track(
      new THREE.MeshStandardMaterial({ color: '#633821', roughness: 0.58, side: THREE.DoubleSide })
    );
    const shavingMat2 = track(
      new THREE.MeshStandardMaterial({ color: '#9D6D4C', roughness: 0.65, side: THREE.DoubleSide })
    );
    const innerBoundR = Math.max(0.25, R - rosetteRadius * 2.05);
    const innerBoundW = Math.max(0.35, W - rosetteRadius * 4.1);
    const innerBoundD = Math.max(0.3, D - rosetteRadius * 4.1);

    for (let i = 0; i < 120; i++) {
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
      const moundY = H + 0.012 + (1 - distNorm * distNorm) * 0.072 * rand();

      const shard = new THREE.Mesh(shavingGeo, i % 3 === 0 ? shavingMat2 : shavingMat1);
      shard.position.set(x, moundY, z);
      shard.rotation.set(rand() * 1.1, rand() * Math.PI * 2, rand() * 0.9);
      shard.scale.setScalar(0.65 + rand() * 0.9);
      exteriorGroup.add(shard);
    }
  } else if (state.design === 'crema_frutas') {
    const chantillyBundle = createFillingTextureBundle(
      FILLING_OPTIONS.find((f) => f.id === 'crema_frutillas')!
    );
    chantillyBundle.map.dispose();
    const creamMat = track(
      new THREE.MeshPhysicalMaterial({
        color: '#F7EFE3',
        bumpMap: track(chantillyBundle.bumpMap),
        bumpScale: 0.022,
        roughness: 0.54,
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
    extTopMat = creamMat;

    const shellMesh = new THREE.Mesh(shellGeo, creamMat);
    shellMesh.position.y = H / 2;
    shellMesh.castShadow = true;
    shellMesh.receiveShadow = true;
    exteriorGroup.add(shellMesh);

    const rosetteCount = Math.max(8, Math.round(shape === 'round' ? R * 7.8 : (W + D) * 3));
    const rosetteR = Math.min(0.19, (shape === 'round' ? R : Math.min(W, D) / 2) * 0.22);
    const rosetteGeo = track(createPipedRosetteGeometry(rosetteR, rosetteR * 1.05));
    const topPts = samplePerimeter(shape, R, W, D, rosetteCount, rosetteR * 0.95);

    // Gajos curvos reales de durazno en almíbar con brillo translúcido
    const peachMat = track(
      new THREE.MeshPhysicalMaterial({
        color: '#F7A214',
        roughness: 0.12,
        clearcoat: 0.95,
        clearcoatRoughness: 0.08,
        sheen: 0.2,
        sheenColor: new THREE.Color('#FFD275'),
      })
    );
    const peachGeo = track(createCurvedPeachWedgeGeometry(rosetteR * 0.72));

    // Merenguitos rizados artesanales con tono vainilla tostado suave para buen contraste
    const meringueMat = track(
      new THREE.MeshStandardMaterial({
        color: '#EBD9C3',
        roughness: 0.82,
      })
    );
    const meringueGeo = track(createFlutedMeringueGeometry(rosetteR * 0.44));

    for (let i = 0; i < topPts.length; i++) {
      const pt = topPts[i];
      const ros = new THREE.Mesh(rosetteGeo, creamPipingMat);
      ros.position.set(pt.x, H - 0.008, pt.z);
      ros.rotation.y = -pt.angle + (rand() - 0.5) * 0.3;
      ros.scale.setScalar(0.93 + rand() * 0.14);
      ros.castShadow = true;
      ros.receiveShadow = true;
      exteriorGroup.add(ros);

      const peach = new THREE.Mesh(peachGeo, peachMat);
      peach.position.set(pt.x, H + rosetteR * 1.12, pt.z);
      peach.rotation.set(0.32, -pt.angle + 0.5, 0.22);
      peach.castShadow = true;
      exteriorGroup.add(peach);

      const nextPt = topPts[(i + 1) % topPts.length];
      const mx = (pt.x + nextPt.x) * 0.5;
      const mz = (pt.z + nextPt.z) * 0.5;
      const mer = new THREE.Mesh(meringueGeo, meringueMat);
      mer.position.set(mx, H + rosetteR * 0.36, mz);
      mer.rotation.z = (rand() - 0.5) * 0.25;
      mer.castShadow = true;
      exteriorGroup.add(mer);
    }

    // Centro abundante con LÁMINAS FINAS DE FRUTILLAS FRESCAS en abanico (Foto 2)
    const sliceTex = track(createStrawberrySliceTexture());
    const skinTex = track(createStrawberrySkinTexture());
    const sliceFaceMat = track(
      new THREE.MeshPhysicalMaterial({
        map: sliceTex,
        transparent: true,
        alphaTest: 0.22,
        roughness: 0.18,
        clearcoat: 0.85,
        clearcoatRoughness: 0.1,
        side: THREE.DoubleSide,
      })
    );
    const skinBackMat = track(
      new THREE.MeshPhysicalMaterial({
        map: skinTex,
        roughness: 0.15,
        clearcoat: 0.92,
      })
    );
    const slicePlaneGeo = track(new THREE.PlaneGeometry(0.24, 0.28));
    const backDomeGeo = track(new THREE.SphereGeometry(0.095, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.45));
    backDomeGeo.scale(0.95, 0.38, 1.25);

    const berryCount = Math.round(30 + state.guests * 0.5);
    const innerRBound = Math.max(0.22, R - rosetteR * 2.0);
    const innerWBound = Math.max(0.32, W - rosetteR * 4.0);
    const innerDBound = Math.max(0.26, D - rosetteR * 4.0);

    for (let i = 0; i < berryCount; i++) {
      let x = 0;
      let z = 0;
      let radialAngle = rand() * Math.PI * 2;
      if (shape === 'round') {
        const rr = Math.sqrt((i + 0.5) / berryCount) * innerRBound;
        radialAngle = i * 2.39996 + (rand() - 0.5) * 0.35; // Distribución espiral áurea (abanico natural)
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

      const sliceGroup = new THREE.Group();
      const frontSlice = new THREE.Mesh(slicePlaneGeo, sliceFaceMat);
      frontSlice.rotation.x = -Math.PI / 2;
      frontSlice.castShadow = true;
      sliceGroup.add(frontSlice);

      // Algunas láminas muestran el dorso con semillitas para variedad fotorrealista
      if (i % 3 === 0) {
        const back = new THREE.Mesh(backDomeGeo, skinBackMat);
        back.position.y = 0.008;
        sliceGroup.add(back);
      }

      sliceGroup.position.set(x, H + 0.025 + (1 - distNorm * distNorm) * 0.13, z);
      // Inclinar las láminas en abanico suave desde el centro hacia afuera
      sliceGroup.rotation.set(
        (rand() - 0.5) * 0.45 + 0.25,
        -radialAngle + Math.PI / 2,
        (rand() - 0.5) * 0.35
      );
      sliceGroup.scale.setScalar(0.82 + rand() * 0.36);
      exteriorGroup.add(sliceGroup);
    }
  } else if (state.design === 'buttercream_mariposas') {
    const { map: sideMap, bumpMap: sideBump } = createButterflySpatulaSideTexture();
    track(sideMap);
    track(sideBump);

    const topWhiteMat = track(
      new THREE.MeshPhysicalMaterial({
        color: '#F7F5F9',
        roughness: 0.38,
        sheen: 0.35,
      })
    );
    const sideSpatulaMat = track(
      new THREE.MeshPhysicalMaterial({
        map: sideMap,
        bumpMap: sideBump,
        bumpScale: 0.032,
        roughness: 0.42,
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
          roughness: 0.46,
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
      exteriorGroup.add(sm);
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
        exteriorGroup.add(rod);
      } else {
        const pearl = new THREE.Mesh(pearlGeo, goldMat);
        pearl.position.set(pt.x, 0.06 + rand() * (H * 0.34), pt.z);
        pearl.scale.setScalar(0.7 + rand() * 0.65);
        exteriorGroup.add(pearl);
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
      exteriorGroup.add(puff);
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
    const wingPlaneGeo = track(new THREE.PlaneGeometry(0.28, 0.3));
    wingPlaneGeo.translate(0.14, 0, 0);
    const bodyGeo = track(new THREE.CylinderGeometry(0.01, 0.008, 0.14, 6));

    const createButterfly = (mat: THREE.MeshStandardMaterial, scale: number) => {
      const bf = new THREE.Group();
      const rightWing = new THREE.Mesh(wingPlaneGeo, mat);
      rightWing.rotation.y = -0.48;
      bf.add(rightWing);

      const leftWing = new THREE.Mesh(wingPlaneGeo, mat);
      leftWing.scale.x = -1;
      leftWing.rotation.y = 0.48;
      bf.add(leftWing);

      const body = new THREE.Mesh(bodyGeo, goldMat);
      body.rotation.x = Math.PI / 2;
      bf.add(body);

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
      exteriorGroup.add(bf);
    });
  } else if (state.design === 'liso_personalizado') {
    const baseMat = track(
      new THREE.MeshPhysicalMaterial({
        color: state.customBaseColor,
        roughness: 0.38,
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
    extTopMat = baseMat;

    const shellMesh = new THREE.Mesh(shellGeo, baseMat);
    shellMesh.position.y = H / 2;
    shellMesh.castShadow = true;
    shellMesh.receiveShadow = true;
    exteriorGroup.add(shellMesh);

    const pearlGeo = track(new THREE.SphereGeometry(0.052, 12, 12));
    const basePts = samplePerimeter(shape, R + 0.025, W + 0.05, D + 0.05, 36, 0);
    for (const pt of basePts) {
      const p = new THREE.Mesh(pearlGeo, accentMat);
      p.position.set(pt.x, 0.045, pt.z);
      exteriorGroup.add(p);
    }

    if (state.hasChocolateDrip) {
      const dripMat = track(
        new THREE.MeshPhysicalMaterial({
          color: '#32140A',
          roughness: 0.14,
          clearcoat: 0.95,
          clearcoatRoughness: 0.08,
        })
      );
      const topDripGeo = track(
        createSlabGeometry(shape, R + 0.012, W + 0.024, D + 0.024, 0.036, 0.014)
      );
      const topDrip = new THREE.Mesh(topDripGeo, dripMat);
      topDrip.position.y = H + 0.008;
      exteriorGroup.add(topDrip);

      const dripPts = samplePerimeter(shape, R + 0.012, W + 0.024, D + 0.024, 28, 0);
      const dropTipGeo = track(new THREE.SphereGeometry(0.036, 10, 10));

      for (const pt of dripPts) {
        const dropLen = H * (0.18 + rand() * 0.44);
        const dropStemGeo = track(new THREE.CylinderGeometry(0.032, 0.026, dropLen, 8));
        const stem = new THREE.Mesh(dropStemGeo, dripMat);
        stem.position.set(pt.x, H - dropLen / 2, pt.z);
        exteriorGroup.add(stem);

        const tip = new THREE.Mesh(dropTipGeo, dripMat);
        tip.position.set(pt.x, H - dropLen, pt.z);
        exteriorGroup.add(tip);
      }
    } else {
      const goldMat = track(
        new THREE.MeshStandardMaterial({ color: '#DFB65F', metalness: 0.85, roughness: 0.2 })
      );
      const topPts = samplePerimeter(shape, R, W, D, 20, 0.12);
      const miniPearlGeo = track(new THREE.SphereGeometry(0.034, 10, 10));
      for (const pt of topPts) {
        const mp = new THREE.Mesh(miniPearlGeo, goldMat);
        mp.position.set(pt.x, H + 0.024, pt.z);
        exteriorGroup.add(mp);
      }
    }
  } else {
    const primaryHex = state.customImage?.primaryColor ?? '#F2E4D8';
    const secondaryHex = state.customImage?.secondaryColor ?? '#8C3B2B';
    const accentHex = state.customImage?.accentColor ?? '#D9B15F';
    const placement = state.customImage?.placement ?? 'top_sheet';

    const primaryMat = track(
      new THREE.MeshPhysicalMaterial({
        color: primaryHex,
        roughness: 0.4,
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
    const topPts = samplePerimeter(shape, R, W, D, rosCount, rosR * 0.82);
    for (const pt of topPts) {
      const ros = new THREE.Mesh(rosGeo, secondaryMat);
      ros.position.set(pt.x, H - 0.004, pt.z);
      ros.castShadow = true;
      exteriorGroup.add(ros);
    }

    const basePts = samplePerimeter(shape, R + 0.025, W + 0.05, D + 0.05, 30, 0);
    const pearlGeo = track(new THREE.SphereGeometry(0.042, 10, 10));
    for (const pt of basePts) {
      const p = new THREE.Mesh(pearlGeo, accentMat);
      p.position.set(pt.x, 0.04, pt.z);
      exteriorGroup.add(p);
    }
  }

  // ------------------------------------------------------------------
  // 4. VISTA "PORCIÓN CORTADA" (CUTAWAY CON PORCIÓN DESLIZADA)
  // ------------------------------------------------------------------
  const cutawayGroup = new THREE.Group();
  cutawayGroup.name = 'CutawayView';
  cutawayGroup.visible = false;
  cakeBody.add(cutawayGroup);

  const cutSliceGroup = new THREE.Group();
  cutSliceGroup.name = 'CutSlice';
  cutawayGroup.add(cutSliceGroup);

  const frostingHex = getExteriorPrimaryFrostingColor(state);
  const crossSec = createCrossSectionTexture(
    spongeOpt,
    filling1Opt,
    filling2Opt,
    state.layers,
    frostingHex
  );
  track(crossSec.map);
  track(crossSec.bumpMap);

  const cutFaceMat = track(
    new THREE.MeshStandardMaterial({
      map: crossSec.map,
      bumpMap: crossSec.bumpMap,
      bumpScale: 0.04,
      roughness: 0.72,
      side: THREE.DoubleSide,
    })
  );

  // Dirección en la que se desliza suavemente la porción cortada
  const cutSliceDir = new THREE.Vector3(0.7, 0, 0.7).normalize();

  if (shape === 'round') {
    // Ángulo de la cuña extraída (frente-derecha para que se luzca en vista 3/4)
    const sliceSpan = Math.PI * 0.36; // ~65°
    const sliceStart = Math.PI * 0.08; // theta Three.js (0 = +Z, PI/2 = +X)
    const mainStart = sliceStart + sliceSpan;
    const mainSpan = Math.PI * 2 - sliceSpan;

    // Cuerpo principal sin la cuña
    const mainArcGeo = track(
      new THREE.CylinderGeometry(R, R, H, 64, 1, false, mainStart, mainSpan)
    );
    const mainArcMesh = new THREE.Mesh(mainArcGeo, [extSideMat, extTopMat, extTopMat]);
    mainArcMesh.position.y = H / 2;
    mainArcMesh.castShadow = true;
    mainArcMesh.receiveShadow = true;
    cutawayGroup.add(mainArcMesh);

    // 2 caras de corte internas del cuerpo principal + bandas 3D cremosas en relieve
    const cutPlaneGeo = track(new THREE.PlaneGeometry(R, H));
    const topCoatFrac = 28 / 512;
    const cutInnerH = H * (1 - topCoatFrac);
    const cutFillingRatio = state.layers === 1 ? 0.22 : 0.17;
    const cutBandH = cutInnerH * cutFillingRatio;
    const cutSpongeH = (cutInnerH - cutBandH * state.layers) / spongeCount;

    // Alturas locales (desde y = -H/2 abajo hasta +H/2 arriba) de cada banda de relleno en el corte
    const cutBandSpecs: Array<{ localY: number; mat: THREE.Material; optId: string }> = [];
    if (state.layers === 1 && filling1MatForCutaway) {
      const yFromBottom = cutSpongeH + cutBandH / 2;
      cutBandSpecs.push({ localY: yFromBottom - H / 2, mat: filling1MatForCutaway, optId: filling1Opt.id });
    } else if (state.layers === 2 && filling1MatForCutaway && filling2MatForCutaway) {
      const y1 = cutSpongeH + cutBandH / 2;
      const y2 = cutSpongeH * 2 + cutBandH * 1.5;
      cutBandSpecs.push({ localY: y1 - H / 2, mat: filling1MatForCutaway, optId: filling1Opt.id });
      cutBandSpecs.push({ localY: y2 - H / 2, mat: filling2MatForCutaway, optId: filling2Opt.id });
    }

    const reliefBandGeo = track(new THREE.CylinderGeometry(cutBandH * 0.46, cutBandH * 0.46, R * 0.91, 12));
    reliefBandGeo.rotateZ(Math.PI / 2);
    reliefBandGeo.scale(1, 1, 0.22); // relieve cremoso sutil (~2–3 mm) que sobresale del corte

    const cutBerryBitGeo = track(new THREE.SphereGeometry(cutBandH * 0.34, 10, 8));
    cutBerryBitGeo.scale(1.1, 0.8, 0.35);
    const cutBerryBitMat = track(
      new THREE.MeshPhysicalMaterial({ color: '#CC1928', roughness: 0.16, clearcoat: 0.85 })
    );
    const cutOreoBitGeo = track(new THREE.BoxGeometry(cutBandH * 0.44, cutBandH * 0.32, 0.018));
    const cutOreoBitMat = track(new THREE.MeshStandardMaterial({ color: '#211917', roughness: 0.84 }));

    const addCutFace = (parent: THREE.Group, theta: number, pointIncreasingTheta: boolean) => {
      const faceGroup = new THREE.Group();
      const dirX = Math.sin(theta);
      const dirZ = Math.cos(theta);
      faceGroup.position.set((dirX * R) / 2, H / 2, (dirZ * R) / 2);
      // Local +Z apunta estrictamente hacia afuera de la cara cortada
      faceGroup.rotation.y = pointIncreasingTheta ? theta + Math.PI / 2 : theta - Math.PI / 2;

      const face = new THREE.Mesh(cutPlaneGeo, cutFaceMat);
      // Asegurar que el borde de cobertura lateral (x = +R/2 en la textura) siempre quede en el borde exterior (r = R)
      if (pointIncreasingTheta) {
        face.scale.x = -1;
      }
      face.receiveShadow = true;
      faceGroup.add(face);

      // Bandas 3D de relleno que sobresalen hacia afuera (+Z local) en la cara cortada
      const stripOffsetX = pointIncreasingTheta ? R * 0.025 : -R * 0.025;
      for (const band of cutBandSpecs) {
        const strip = new THREE.Mesh(reliefBandGeo, band.mat);
        strip.position.set(stripOffsetX, band.localY, 0.005);
        strip.castShadow = true;
        strip.receiveShadow = true;
        faceGroup.add(strip);

        if (band.optId === 'crema_frutillas') {
          for (let k = 0; k < 4; k++) {
            const bit = new THREE.Mesh(cutBerryBitGeo, cutBerryBitMat);
            const rx = -R * 0.36 + (k / 3) * (R * 0.68);
            bit.position.set(rx + stripOffsetX, band.localY + ((k % 2) - 0.5) * cutBandH * 0.22, 0.017);
            faceGroup.add(bit);
          }
        } else if (band.optId === 'crema_oreo') {
          for (let k = 0; k < 5; k++) {
            const bit = new THREE.Mesh(cutOreoBitGeo, cutOreoBitMat);
            const rx = -R * 0.38 + (k / 4) * (R * 0.72);
            bit.position.set(rx + stripOffsetX, band.localY + ((k % 2) - 0.5) * cutBandH * 0.25, 0.015);
            bit.rotation.z = k * 0.7;
            faceGroup.add(bit);
          }
        }
      }

      parent.add(faceGroup);
    };

    addCutFace(cutawayGroup, sliceStart, true);
    addCutFace(cutawayGroup, mainStart, false);

    // Decoración superior fiel sobre la torta cortada (rosetas + frutas / virutas según diseño)
    const decoRosR = Math.min(0.16, R * 0.19);
    const decoRosGeo = track(createPipedRosetteGeometry(decoRosR, decoRosR * 0.95));
    const decoRosMat =
      state.design === 'buttercream_mariposas'
        ? track(new THREE.MeshPhysicalMaterial({ color: '#C5A2DB', roughness: 0.42 }))
        : extTopMat;
    const cutPeachMat = track(
      new THREE.MeshPhysicalMaterial({
        color: '#F8A918',
        roughness: 0.14,
        clearcoat: 0.9,
      })
    );
    const cutPeachGeo = track(createCurvedPeachWedgeGeometry(decoRosR * 0.72));
    const cutBerryMat = track(
      new THREE.MeshPhysicalMaterial({ color: '#C81926', roughness: 0.15, clearcoat: 0.9 })
    );
    const cutBerryGeo = track(new THREE.SphereGeometry(0.105, 14, 10));
    cutBerryGeo.scale(0.88, 1.28, 0.46);

    const partialRosCount = 9;
    for (let i = 0; i < partialRosCount; i++) {
      const th = mainStart + 0.18 + (i / (partialRosCount - 1)) * (mainSpan - 0.36);
      const rx = Math.sin(th) * (R - decoRosR * 0.95);
      const rz = Math.cos(th) * (R - decoRosR * 0.95);
      const rMesh = new THREE.Mesh(decoRosGeo, decoRosMat);
      rMesh.position.set(rx, H - 0.008, rz);
      rMesh.castShadow = true;
      cutawayGroup.add(rMesh);

      if (state.design === 'crema_frutas') {
        const peach = new THREE.Mesh(cutPeachGeo, cutPeachMat);
        peach.position.set(rx, H + decoRosR * 1.1, rz);
        peach.rotation.set(0.2, th, 0.18);
        cutawayGroup.add(peach);
      }
    }

    // Frutillas en el centro de la parte principal cortada si es Clásica Crema & Frutas
    if (state.design === 'crema_frutas') {
      const innerCutR = Math.max(0.2, R - decoRosR * 2.1);
      for (let i = 0; i < 16; i++) {
        const th = mainStart + 0.25 + rand() * (mainSpan - 0.5);
        const rr = 0.14 + Math.sqrt(rand()) * (innerCutR - 0.14);
        const berry = new THREE.Mesh(cutBerryGeo, cutBerryMat);
        berry.position.set(Math.sin(th) * rr, H + 0.055, Math.cos(th) * rr);
        berry.rotation.set(0.75 + rand() * 0.8, rand() * Math.PI * 2, 0.2);
        cutawayGroup.add(berry);
      }
    }

    // PORCIÓN CORTADA (cuña de 65° con sus 2 caras de capas + cobertura exterior)
    const sliceArcGeo = track(
      new THREE.CylinderGeometry(R, R, H, 24, 1, false, sliceStart, sliceSpan)
    );
    const sliceMesh = new THREE.Mesh(sliceArcGeo, [extSideMat, extTopMat, extTopMat]);
    sliceMesh.position.y = H / 2;
    sliceMesh.castShadow = true;
    sliceMesh.receiveShadow = true;
    cutSliceGroup.add(sliceMesh);

    addCutFace(cutSliceGroup, sliceStart, false);
    addCutFace(cutSliceGroup, mainStart, true);

    // Roseta (+ durazno y frutilla si es Crema & Frutas) coronando la porción cortada
    const midTheta = sliceStart + sliceSpan / 2;
    const srx = Math.sin(midTheta) * (R - decoRosR * 0.95);
    const srz = Math.cos(midTheta) * (R - decoRosR * 0.95);
    const sliceRos = new THREE.Mesh(decoRosGeo, decoRosMat);
    sliceRos.position.set(srx, H - 0.008, srz);
    sliceRos.castShadow = true;
    cutSliceGroup.add(sliceRos);

    if (state.design === 'crema_frutas') {
      const sPeach = new THREE.Mesh(cutPeachGeo, cutPeachMat);
      sPeach.position.set(srx, H + decoRosR * 1.1, srz);
      sPeach.rotation.set(0.2, midTheta, 0.18);
      cutSliceGroup.add(sPeach);

      const sBerry = new THREE.Mesh(cutBerryGeo, cutBerryMat);
      sBerry.position.set(Math.sin(midTheta) * (R * 0.56), H + 0.055, Math.cos(midTheta) * (R * 0.56));
      sBerry.rotation.set(0.85, midTheta, 0.25);
      cutSliceGroup.add(sBerry);
    }

    // Dirección exacta de la bisectriz de la porción
    cutSliceDir.set(Math.sin(midTheta), 0, Math.cos(midTheta)).normalize();
  } else {
    // Rectangular: corte transversal frontal que revela las capas a lo ancho + porción frontal deslizada
    const sliceDepth = D * 0.28;
    const mainDepth = D - sliceDepth;

    const mainBoxGeo = track(new THREE.BoxGeometry(W, H, mainDepth));
    const mainBoxMats = [
      extSideMat, // +x
      extSideMat, // -x
      extTopMat,  // +y
      extTopMat,  // -y
      cutFaceMat, // +z (cara cortada frontal expuesta!)
      extSideMat, // -z
    ];
    const mainBox = new THREE.Mesh(mainBoxGeo, mainBoxMats);
    mainBox.position.set(0, H / 2, -sliceDepth / 2);
    mainBox.castShadow = true;
    mainBox.receiveShadow = true;
    cutawayGroup.add(mainBox);

    // Porción rectangular cortada adelante
    const sliceW = W * 0.42;
    const sliceBoxGeo = track(new THREE.BoxGeometry(sliceW, H, sliceDepth));
    const sliceBoxMats = [
      cutFaceMat, // +x
      cutFaceMat, // -x
      extTopMat,  // +y
      extTopMat,  // -y
      extSideMat, // +z
      cutFaceMat, // -z (cara cortada trasera!)
    ];
    const sliceBox = new THREE.Mesh(sliceBoxGeo, sliceBoxMats);
    sliceBox.position.set(0, H / 2, mainDepth / 2);
    sliceBox.castShadow = true;
    sliceBox.receiveShadow = true;
    cutSliceGroup.add(sliceBox);

    cutSliceDir.set(0, 0, 1);
  }

  return {
    root,
    cakeBody,
    interiorGroup,
    exteriorGroup,
    cutawayGroup,
    cutSliceGroup,
    cutSliceDir,
    standGroup,
    tiers,
    cakeHeight: H,
    cakeRadiusOrHalfWidth: shape === 'round' ? R : Math.max(W, D) / 2,
    dispose: () => {
      for (const item of disposables) {
        item.dispose();
      }
    },
  };
}
