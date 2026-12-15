import * as THREE from 'three';
import type { CakeShape, FillingId, FillingOption } from '../config/cakeConfig';
import {
  cloneBakeryModel,
  createSculptedHalfStrawberryGeometries,
} from './bakeryAssets';
import {
  createFillingTextureBundle,
  createStrawberrySkinBundle,
  createStrawberrySliceBundle,
} from './textures';

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Calcula la elevación orgánica en la cara superior según la consistencia real de cada relleno.
 */
function sampleTopRelief(
  fillingId: FillingId,
  x: number,
  z: number,
  rNorm: number,
  angle: number,
  height: number
): number {
  const edgeFade = Math.max(0, 1 - Math.pow(rNorm, 5));

  switch (fillingId) {
    case 'dulce_de_leche': {
      // Espiral densa de espátula pastelera + ligera ondulación hacia el borde
      const spiral = Math.sin(rNorm * 15.5 - angle * 2) * 0.14;
      const scoop = Math.cos(rNorm * 7 + angle) * 0.06;
      return (spiral + scoop) * height * edgeFade;
    }
    case 'ganache_chocolate': {
      // Anillos suaves y satinados de espátula densa
      const rings = Math.sin(rNorm * 11.5) * 0.095 + Math.cos(angle * 3 + rNorm * 5) * 0.04;
      return rings * height * edgeFade;
    }
    case 'crema_bariloche': {
      // Ondas de crema batida densa + relieve de manga
      const waves =
        Math.sin(rNorm * 16 + angle) * 0.12 +
        Math.cos(angle * 12) * 0.07 * Math.min(1, rNorm * 1.4);
      return waves * height * edgeFade;
    }
    case 'crema_frutillas':
    case 'crema_oreo': {
      // Picos y nubes aireadas de crema chantilly recién batida
      const fluffy =
        Math.sin(x * 8.5 + z * 4.2) * Math.cos(z * 8.2 - x * 3.5) * 0.19 +
        Math.sin((x - z) * 14.5) * 0.08 +
        Math.cos(rNorm * 12 - angle * 3) * 0.06;
      return fluffy * height * edgeFade;
    }
    case 'mousse_maracuya': {
      // Cúpula suave y aireada con ligeras ondas
      const airy = Math.sin(x * 6) * Math.cos(z * 6) * 0.075 + (1 - rNorm * rNorm) * 0.08;
      return airy * height * edgeFade;
    }
  }
}

/**
 * Construye una malla 3D esculpida y continua para un relleno (redonda o rectangular):
 * - Cara superior con 16 anillos concéntricos esculpidos en 3D (ondas de espátula / picos de chantilly)
 * - Borde lateral continuo, acolchado y orgánico (cero bolitas repetidas ni aristas filosas)
 */
function createSculptedFillingGeometry(
  shape: CakeShape,
  radius: number,
  width: number,
  depth: number,
  height: number,
  fillingId: FillingId
): THREE.BufferGeometry {
  if (shape === 'round') {
    const radialSegs = 80;
    const topRings = 16;
    const sideSegs = 12;

    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    const halfH = height / 2;

    // 1. Malla superior esculpida (centro + 16 anillos concéntricos)
    const centerRelief = sampleTopRelief(fillingId, 0, 0, 0, 0, height);
    positions.push(0, halfH + centerRelief, 0);
    uvs.push(0.5, 0.5);

    for (let ring = 1; ring <= topRings; ring++) {
      const rNorm = ring / topRings;
      // Redondeo suave cerca del borde superior (efecto crema densa que se curva al caer)
      const lipRound = rNorm > 0.85 ? Math.pow((rNorm - 0.85) / 0.15, 2) * height * 0.22 : 0;

      for (let s = 0; s <= radialSegs; s++) {
        const u = s / radialSegs;
        const angle = u * Math.PI * 2;
        const ooze =
          Math.sin(angle * 5 + 0.4) * 0.02 +
          Math.cos(angle * 11 - 0.8) * 0.013 +
          Math.sin(angle * 17) * 0.006;
        const effR = radius * rNorm * (1 + ooze * rNorm);
        const x = Math.cos(angle) * effR;
        const z = Math.sin(angle) * effR;
        const relief = sampleTopRelief(fillingId, x, z, rNorm, angle, height);
        const y = halfH + relief - lipRound;

        positions.push(x, y, z);
        uvs.push(0.5 + (x / (radius * 2)) * 1.15, 0.5 + (z / (radius * 2)) * 1.15);
      }
    }

    // Triángulos del centro al anillo 1
    for (let s = 0; s < radialSegs; s++) {
      indices.push(0, 1 + s + 1, 1 + s);
    }
    // Quads entre anillos superiores
    const ringStride = radialSegs + 1;
    for (let ring = 1; ring < topRings; ring++) {
      const startA = 1 + (ring - 1) * ringStride;
      const startB = 1 + ring * ringStride;
      for (let s = 0; s < radialSegs; s++) {
        const a = startA + s;
        const b = startA + s + 1;
        const c = startB + s;
        const d = startB + s + 1;
        indices.push(a, b, d);
        indices.push(a, d, c);
      }
    }

    // 2. Pared lateral orgánica abombada (crema comprimida entre bizcochuelos)
    const sideStartIdx = positions.length / 3;
    const bulgeStrength =
      fillingId === 'dulce_de_leche' || fillingId === 'ganache_chocolate' ? 0.085 : 0.065;

    for (let iy = 0; iy <= sideSegs; iy++) {
      const v = iy / sideSegs; // 0 = arriba, 1 = abajo
      // Curva acolchada continua que nace exactamente en el borde de la tapa superior (v = 0) sin grietas
      const topLipY = halfH - height * 0.22;
      const yBase = topLipY + (-halfH - topLipY) * v;
      const pillow = Math.sin(v * Math.PI);
      const bottomTuck = Math.pow(v, 3) * 0.035;

      for (let s = 0; s <= radialSegs; s++) {
        const u = s / radialSegs;
        const angle = u * Math.PI * 2;
        const ooze =
          Math.sin(angle * 5 + 0.4) * 0.02 +
          Math.cos(angle * 11 - 0.8) * 0.013 +
          Math.sin(angle * 17) * 0.006;
        const rSide = radius * (1 + ooze + pillow * bulgeStrength - bottomTuck);
        const x = Math.cos(angle) * rSide;
        const z = Math.sin(angle) * rSide;

        positions.push(x, yBase, z);
        uvs.push(u * 3.0, 1 - v);
      }
    }

    for (let iy = 0; iy < sideSegs; iy++) {
      const rowA = sideStartIdx + iy * ringStride;
      const rowB = sideStartIdx + (iy + 1) * ringStride;
      for (let s = 0; s < radialSegs; s++) {
        const a = rowA + s;
        const b = rowA + s + 1;
        const c = rowB + s;
        const d = rowB + s + 1;
        // Winding CCW visto desde afuera para normales salientes sólidas
        indices.push(a, d, c);
        indices.push(a, b, d);
      }
    }

    // 3. Tapa inferior limpia
    const botCenterIdx = positions.length / 3;
    positions.push(0, -halfH, 0);
    uvs.push(0.5, 0.5);
    const botRowStart = sideStartIdx + sideSegs * ringStride;
    for (let s = 0; s < radialSegs; s++) {
      indices.push(botCenterIdx, botRowStart + s, botRowStart + s + 1);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  // Rectangular subdividida con esquinas suaves, top esculpido y bordes acolchados
  const geo = new THREE.BoxGeometry(width, height, depth, 28, 10, 22);
  const pos = geo.attributes.position;
  const hw = width / 2;
  const hd = depth / 2;
  const hh = height / 2;
  const cornerR = Math.min(width, depth) * 0.11;

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    // Redondear esquinas suavemente
    const innerW = hw - cornerR;
    const innerD = hd - cornerR;
    const dx = Math.max(0, Math.abs(x) - innerW);
    const dz = Math.max(0, Math.abs(z) - innerD);
    if (dx > 0 && dz > 0) {
      const dist = Math.hypot(dx, dz);
      if (dist > cornerR) {
        const scale = cornerR / dist;
        x = Math.sign(x) * (innerW + dx * scale);
        z = Math.sign(z) * (innerD + dz * scale);
      }
    }

    const rNorm = Math.min(1, Math.max(Math.abs(x) / hw, Math.abs(z) / hd));
    const angle = Math.atan2(z, x);
    const yNorm = y / Math.max(0.01, hh);

    // Abombamiento lateral suave
    const pillow = Math.max(0, 1 - yNorm * yNorm);
    const ooze = (Math.sin(x * 7 + z * 5) * 0.012 + Math.cos(z * 11 - x * 6) * 0.008) * rNorm;
    x *= 1 + pillow * 0.045 + ooze;
    z *= 1 + pillow * 0.045 + ooze;

    // Relieve 3D en la cara superior
    if (yNorm > 0.7) {
      const relief = sampleTopRelief(fillingId, x, z, rNorm, angle, height);
      const lipRound = rNorm > 0.88 ? ((rNorm - 0.88) / 0.12) * height * 0.16 : 0;
      y += relief - lipRound;
    }

    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Crea una mitad real de frutilla fresca en 3D (piel roja con semillitas + cara cortada rosada/blanca)
 */
function createHalvedStrawberry(
  skinMat: THREE.Material,
  sliceMat: THREE.Material,
  halfGeos: { backGeo: THREE.BufferGeometry; cutFaceGeo: THREE.BufferGeometry },
  scale = 1
): THREE.Group {
  const glbClone = cloneBakeryModel('strawberry_half', 0.21 * scale);
  if (glbClone) return glbClone;

  const g = new THREE.Group();

  const backMesh = new THREE.Mesh(halfGeos.backGeo, skinMat);
  backMesh.castShadow = true;
  g.add(backMesh);

  const cutMesh = new THREE.Mesh(halfGeos.cutFaceGeo, sliceMat);
  cutMesh.position.y = -0.002;
  cutMesh.userData.skipAO = true;
  g.add(cutMesh);

  g.scale.setScalar(scale);
  return g;
}

/**
 * Crea un trozo irregular de galletita Oreo partida en 3D (tapa oscura + sutil trazo de crema blanca)
 */
function createBrokenOreoChunk(
  waferMat: THREE.Material,
  cremeMat: THREE.Material,
  rand: () => number
): THREE.Group {
  const g = new THREE.Group();
  const shape = new THREE.Shape();
  const r = 0.055 + rand() * 0.032;
  const verts = 5 + Math.floor(rand() * 3);
  for (let i = 0; i < verts; i++) {
    const a = (i / verts) * Math.PI * 2;
    const rr = r * (0.62 + rand() * 0.45);
    const px = Math.cos(a) * rr;
    const py = Math.sin(a) * rr;
    if (i === 0) shape.moveTo(px, py);
    else shape.lineTo(px, py);
  }
  shape.closePath();

  const waferGeo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.016,
    bevelEnabled: true,
    bevelThickness: 0.003,
    bevelSize: 0.003,
    bevelSegments: 1,
  });
  waferGeo.rotateX(-Math.PI / 2);
  const wafer = new THREE.Mesh(waferGeo, waferMat);
  wafer.castShadow = true;
  g.add(wafer);

  // En la mitad de los trozos, dejar un poquito de crema blanca adherida a la tapa rota
  if (rand() > 0.45) {
    const crGeo = new THREE.CylinderGeometry(r * 0.52, r * 0.55, 0.009, 8);
    const cr = new THREE.Mesh(crGeo, cremeMat);
    cr.position.y = 0.02;
    g.add(cr);
  }

  return g;
}

export interface BuiltFillingLayer {
  group: THREE.Group;
  material: THREE.MeshPhysicalMaterial;
  dispose: () => void;
}

/**
 * Construye una capa de relleno 3D completa, esculpida según la consistencia auténtica de cada sabor.
 */
export function buildRealisticFillingLayer(
  opt: FillingOption,
  shape: CakeShape,
  radius: number,
  width: number,
  depth: number,
  height: number,
  seed: number
): BuiltFillingLayer {
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    if ((item as { userData?: { cached?: boolean } }).userData?.cached) {
      return item;
    }
    disposables.push(item);
    return item;
  };

  const rand = mulberry32(seed * 919 + opt.id.length * 37);
  const group = new THREE.Group();
  group.name = `Filling_${opt.id}`;

  const bundle = createFillingTextureBundle(opt);
  track(bundle.map);
  track(bundle.normalMap);
  track(bundle.roughnessMap);

  const mainMat = track(
    new THREE.MeshPhysicalMaterial({
      map: bundle.map,
      normalMap: bundle.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: bundle.roughnessMap,
      roughness: bundle.roughness,
      metalness: 0.01,
      clearcoat: bundle.clearcoat,
      clearcoatRoughness: bundle.clearcoatRoughness,
      sheen: bundle.sheen,
      sheenColor: new THREE.Color(bundle.sheenColor),
    })
  );

  // 1. Cuerpo principal esculpido en 3D (top con ondas/picos + borde orgánico continuo)
  const bodyGeo = track(createSculptedFillingGeometry(shape, radius, width, depth, height, opt.id));
  const bodyMesh = new THREE.Mesh(bodyGeo, mainMat);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  group.add(bodyMesh);

  const halfH = height / 2;

  // 2. Detalles 3D propios de cada sabor
  if (opt.id === 'dulce_de_leche') {
    // Espiral continua gruesa de dulce de leche repostero aplicada con manga (semihundida en la masa)
    const pts: THREE.Vector3[] = [];
    const maxR = shape === 'round' ? radius * 0.84 : Math.min(width, depth) * 0.4;
    const turns = 2.4;
    const steps = 64;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const a = t * Math.PI * 2 * turns;
      const r = maxR * (1 - t * 0.88);
      const y = halfH + 0.008 + Math.sin(t * Math.PI * 5) * 0.007;
      pts.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const swirlGeo = track(new THREE.TubeGeometry(curve, 72, Math.min(0.052, height * 0.24), 8, false));
    swirlGeo.scale(1, 0.55, 1);
    const swirlMesh = new THREE.Mesh(swirlGeo, mainMat);
    swirlMesh.position.y = halfH * 0.45;
    swirlMesh.castShadow = true;
    swirlMesh.receiveShadow = true;
    group.add(swirlMesh);
  } else if (opt.id === 'crema_bariloche') {
    // Cordón continuo ondulado tipo manga rizada en el borde superior del relleno
    const pts: THREE.Vector3[] = [];
    const segs = 72;
    const rimR = radius * 0.9;
    const rimW = width * 0.44;
    const rimD = depth * 0.44;
    for (let i = 0; i < segs; i++) {
      const t = i / segs;
      const a = t * Math.PI * 2;
      const ripple = Math.sin(t * Math.PI * 2 * 18) * 0.025;
      let px = 0;
      let pz = 0;
      if (shape === 'round') {
        px = Math.cos(a) * (rimR + ripple);
        pz = Math.sin(a) * (rimR + ripple);
      } else {
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const denom = Math.max(Math.abs(ca) / rimW, Math.abs(sa) / rimD);
        px = (ca / denom) * (1 + ripple * 0.6);
        pz = (sa / denom) * (1 + ripple * 0.6);
      }
      pts.push(new THREE.Vector3(px, halfH * 0.72 + Math.cos(t * Math.PI * 2 * 18) * 0.01, pz));
    }
    const ringCurve = new THREE.CatmullRomCurve3(pts, true);
    const ringGeo = track(new THREE.TubeGeometry(ringCurve, 96, Math.min(0.05, height * 0.28), 8, true));
    const ringMesh = new THREE.Mesh(ringGeo, mainMat);
    ringMesh.castShadow = true;
    group.add(ringMesh);
  } else if (opt.id === 'crema_frutillas') {
    // Frutillas reales cortadas al medio (piel con hoyuelos 3D + pulpa fibrosa) incrustadas arriba y en el borde
    const skinBundle = createStrawberrySkinBundle();
    track(skinBundle.map);
    track(skinBundle.normalMap);
    track(skinBundle.roughnessMap);
    const sliceBundle = createStrawberrySliceBundle();
    track(sliceBundle.map);
    track(sliceBundle.normalMap);

    const skinMat = track(
      new THREE.MeshPhysicalMaterial({
        map: skinBundle.map,
        normalMap: skinBundle.normalMap,
        normalScale: new THREE.Vector2(1.0, 1.0),
        roughnessMap: skinBundle.roughnessMap,
        roughness: 1.0,
        clearcoat: 0.96,
        clearcoatRoughness: 0.06,
        sheen: 0.25,
        sheenColor: new THREE.Color('#FF808E'),
      })
    );
    const sliceMat = track(
      new THREE.MeshPhysicalMaterial({
        map: sliceBundle.map,
        normalMap: sliceBundle.normalMap,
        normalScale: new THREE.Vector2(0.75, 0.75),
        transparent: true,
        alphaTest: 0.25,
        roughness: 0.2,
        clearcoat: 0.85,
        clearcoatRoughness: 0.08,
        side: THREE.DoubleSide,
      })
    );

    // 1. Mitades de frutillas semihundidas en toda la superficie superior de la chantilly
    const halfBerryGeos = createSculptedHalfStrawberryGeometries();
    track(halfBerryGeos.backGeo);
    track(halfBerryGeos.cutFaceGeo);

    const topCount = Math.max(12, Math.round(radius * 14));
    for (let i = 0; i < topCount; i++) {
      let bx = 0;
      let bz = 0;
      if (shape === 'round') {
        const rr = Math.sqrt(rand()) * radius * 0.74;
        const a = rand() * Math.PI * 2;
        bx = Math.cos(a) * rr;
        bz = Math.sin(a) * rr;
      } else {
        bx = (rand() - 0.5) * width * 0.74;
        bz = (rand() - 0.5) * depth * 0.72;
      }
      const berry = createHalvedStrawberry(skinMat, sliceMat, halfBerryGeos, 0.7 + rand() * 0.25);
      // Orientar algunas boca arriba mostrando el corte interior blanco-rosado, otras boca abajo mostrando la piel roja
      const showCutFace = i % 2 === 0;
      const baseBerryY = halfH + (showCutFace ? 0.012 : 0.004);
      berry.position.set(bx, baseBerryY, bz);
      berry.userData.isFillingTopping = true;
      berry.userData.baseY = baseBerryY;
      berry.userData.baseScale = berry.scale.x;
      berry.rotation.set(
        showCutFace ? Math.PI + (rand() - 0.5) * 0.35 : (rand() - 0.5) * 0.35,
        rand() * Math.PI * 2,
        (rand() - 0.5) * 0.3
      );
      group.add(berry);
    }

    // 2. Frutillas cortadas asomando limpiamente por el costado de la crema
    const sideCount = Math.max(10, Math.round((shape === 'round' ? radius * 12 : (width + depth) * 4.2)));
    for (let i = 0; i < sideCount; i++) {
      const a = (i / sideCount) * Math.PI * 2 + (rand() - 0.5) * 0.18;
      let sx = 0;
      let sz = 0;
      if (shape === 'round') {
        sx = Math.cos(a) * (radius * 0.96);
        sz = Math.sin(a) * (radius * 0.96);
      } else {
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const denom = Math.max(Math.abs(ca) / (width * 0.46), Math.abs(sa) / (depth * 0.46));
        sx = ca / denom;
        sz = sa / denom;
      }
      const edgeBerry = createHalvedStrawberry(skinMat, sliceMat, halfBerryGeos, 0.52 + rand() * 0.18);
      edgeBerry.position.set(sx, (rand() - 0.5) * height * 0.24, sz);
      // Orientar la cara cortada mirando suavemente hacia afuera
      edgeBerry.lookAt(sx * 2, 0, sz * 2);
      edgeBerry.rotateX(Math.PI / 2);
      group.add(edgeBerry);
    }
  } else if (opt.id === 'crema_oreo') {
    // Trozos irregulares de galletita Oreo real incrustados en la crema (arriba y borde)
    const waferMat = track(
      new THREE.MeshStandardMaterial({
        color: '#211917',
        roughness: 0.85,
      })
    );
    const cremeMat = track(
      new THREE.MeshStandardMaterial({
        color: '#FAF6EE',
        roughness: 0.52,
      })
    );

    const topChunks = Math.max(16, Math.round(radius * 18));
    for (let i = 0; i < topChunks; i++) {
      let ox = 0;
      let oz = 0;
      if (shape === 'round') {
        const rr = Math.sqrt(rand()) * radius * 0.84;
        const a = rand() * Math.PI * 2;
        ox = Math.cos(a) * rr;
        oz = Math.sin(a) * rr;
      } else {
        ox = (rand() - 0.5) * width * 0.82;
        oz = (rand() - 0.5) * depth * 0.8;
      }
      const chunk = createBrokenOreoChunk(waferMat, cremeMat, rand);
      const baseChunkY = halfH + 0.005;
      chunk.position.set(ox, baseChunkY, oz);
      chunk.userData.isFillingTopping = true;
      chunk.userData.baseY = baseChunkY;
      chunk.userData.baseScale = chunk.scale.x;
      chunk.rotation.set((rand() - 0.5) * 0.75, rand() * Math.PI * 2, (rand() - 0.5) * 0.75);
      group.add(chunk);
    }

    // Trozos asomando parcialmente en el costado
    const edgeChunks = 14;
    for (let i = 0; i < edgeChunks; i++) {
      const a = (i / edgeChunks) * Math.PI * 2 + (rand() - 0.5) * 0.2;
      let ex = 0;
      let ez = 0;
      if (shape === 'round') {
        ex = Math.cos(a) * (radius * 1.0);
        ez = Math.sin(a) * (radius * 1.0);
      } else {
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const denom = Math.max(Math.abs(ca) / (width * 0.5), Math.abs(sa) / (depth * 0.5));
        ex = ca / denom;
        ez = sa / denom;
      }
      const chunk = createBrokenOreoChunk(waferMat, cremeMat, rand);
      chunk.position.set(ex, (rand() - 0.5) * height * 0.28, ez);
      chunk.rotation.set(rand() * 1.4, a, rand() * 1.1);
      group.add(chunk);
    }
  } else if (opt.id === 'mousse_maracuya') {
    // Capa fina de coulis / reducción brillante translúcida con refracción real de almíbar
    const coulisMat = track(
      new THREE.MeshPhysicalMaterial({
        color: '#F29D00',
        roughness: 0.06,
        transmission: 0.64,
        thickness: 0.09,
        ior: 1.38,
        attenuationColor: new THREE.Color('#D96B00'),
        attenuationDistance: 0.14,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
      })
    );
    const poolGeo = track(
      shape === 'round'
        ? new THREE.CylinderGeometry(radius * 0.78, radius * 0.82, 0.016, 48)
        : new THREE.BoxGeometry(width * 0.78, 0.016, depth * 0.76)
    );
    const poolMesh = new THREE.Mesh(poolGeo, coulisMat);
    const poolBaseY = halfH + 0.016;
    poolMesh.position.y = poolBaseY;
    poolMesh.userData.isFillingTopping = true;
    poolMesh.userData.baseY = poolBaseY;
    poolMesh.userData.baseScale = poolMesh.scale.x;
    poolMesh.userData.skipAO = true;
    group.add(poolMesh);

    const seedMat = track(
      new THREE.MeshPhysicalMaterial({ color: '#2B180E', roughness: 0.12, clearcoat: 0.9 })
    );
    const seedGeo = track(new THREE.SphereGeometry(0.016, 8, 6));
    seedGeo.scale(1.4, 0.55, 0.85);
    for (let i = 0; i < 26; i++) {
      let sx = 0;
      let sz = 0;
      if (shape === 'round') {
        const rr = Math.sqrt(rand()) * radius * 0.72;
        const a = rand() * Math.PI * 2;
        sx = Math.cos(a) * rr;
        sz = Math.sin(a) * rr;
      } else {
        sx = (rand() - 0.5) * width * 0.7;
        sz = (rand() - 0.5) * depth * 0.68;
      }
      const sMesh = new THREE.Mesh(seedGeo, seedMat);
      const seedBaseY = halfH + 0.026;
      sMesh.position.set(sx, seedBaseY, sz);
      sMesh.userData.isFillingTopping = true;
      sMesh.userData.baseY = seedBaseY;
      sMesh.userData.baseScale = sMesh.scale.x;
      sMesh.rotation.y = rand() * Math.PI;
      group.add(sMesh);
    }
  }

  return {
    group,
    material: mainMat,
    dispose: () => {
      // Liberar geometrías creadas dentro de subgrupos (frutillas/Oreos)
      group.traverse((obj) => {
        if (obj instanceof THREE.Mesh && obj.geometry) {
          obj.geometry.dispose();
        }
      });
      for (const item of disposables) {
        item.dispose();
      }
    },
  };
}
