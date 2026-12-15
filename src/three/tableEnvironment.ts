import * as THREE from 'three';

export type TableStyleId = 'wood' | 'marble' | 'linen';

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

function createRadialShadowTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  const grad = ctx.createRadialGradient(128, 128, 16, 128, 128, 124);
  grad.addColorStop(0, 'rgba(32, 18, 10, 0.48)');
  grad.addColorStop(0.55, 'rgba(32, 18, 10, 0.22)');
  grad.addColorStop(0.85, 'rgba(32, 18, 10, 0.05)');
  grad.addColorStop(1, 'rgba(32, 18, 10, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(canvas);
  return tex;
}

function createLatteArtTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  const rad = ctx.createRadialGradient(128, 128, 14, 128, 128, 126);
  rad.addColorStop(0, '#9E6236');
  rad.addColorStop(0.72, '#854D26');
  rad.addColorStop(1, '#66381A');
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, 256, 256);

  // Espuma cremosa en forma de corazón/tulipán de latte art
  ctx.fillStyle = '#F7EFE2';
  for (let i = 0; i < 3; i++) {
    const y = 104 + i * 24;
    const rx = 44 - i * 10;
    const ry = 20 - i * 3;
    ctx.beginPath();
    ctx.ellipse(128, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Tallo vertical suave de crema
  ctx.strokeStyle = '#F7EFE2';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(128, 74);
  ctx.lineTo(128, 178);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createStudioWallTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 512);
  const rand = mulberry32(419);
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, '#EBE3D7');
  grad.addColorStop(0.55, '#F5EFE6');
  grad.addColorStop(1, '#EADFD1');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 1600; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(130,108,86,0.028)';
    ctx.fillRect(rand() * 512, rand() * 512, 2 + rand() * 5, 2 + rand() * 5);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createTableSurfaceTextures(style: TableStyleId): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughness: number;
  clearcoat: number;
} {
  const size = 1024;
  const [canvas, ctx] = makeCanvas(size, size);
  const [bCanvas, bCtx] = makeCanvas(size, size);
  const rand = mulberry32(style === 'wood' ? 101 : style === 'marble' ? 202 : 303);

  if (style === 'wood') {
    // Mesa de madera natural de roble claro cálido (estilo comedor real)
    ctx.fillStyle = '#C9A47E';
    ctx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, size, size);

    const planks = 6;
    const plankH = size / planks;
    for (let p = 0; p < planks; p++) {
      const y0 = p * plankH;
      const toneShift = (rand() - 0.5) * 16;
      ctx.fillStyle = `rgb(${198 + toneShift}, ${160 + toneShift * 0.85}, ${122 + toneShift * 0.7})`;
      ctx.fillRect(0, y0, size, plankH);

      // Vetas orgánicas de madera
      for (let g = 0; g < 65; g++) {
        const gy = y0 + rand() * plankH;
        const alpha = 0.04 + rand() * 0.1;
        ctx.strokeStyle = rand() > 0.35 ? `rgba(110, 68, 34, ${alpha})` : `rgba(235, 206, 174, ${alpha})`;
        ctx.lineWidth = 1 + rand() * 3.5;
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.bezierCurveTo(
          size * 0.33,
          gy + (rand() - 0.5) * 16,
          size * 0.66,
          gy + (rand() - 0.5) * 16,
          size,
          gy + (rand() - 0.5) * 6
        );
        ctx.stroke();

        bCtx.strokeStyle = `rgba(160, 160, 160, ${alpha * 1.4})`;
        bCtx.lineWidth = 1.5;
        bCtx.stroke();
      }

      // Unión sutil entre tablas
      ctx.fillStyle = 'rgba(78, 48, 24, 0.34)';
      ctx.fillRect(0, y0, size, 2.5);
      bCtx.fillStyle = '#262626';
      bCtx.fillRect(0, y0, size, 3);
    }

    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(2, 2);

    const bumpMap = new THREE.CanvasTexture(bCanvas);
    bumpMap.wrapS = THREE.RepeatWrapping;
    bumpMap.wrapT = THREE.RepeatWrapping;
    bumpMap.repeat.set(2, 2);

    return { map, bumpMap, roughness: 0.56, clearcoat: 0.22 };
  }

  if (style === 'marble') {
    // Mesada / mesa de mármol Carrara blanco cálido con vetas suaves grises y doradas
    const baseGrad = ctx.createLinearGradient(0, 0, size, size);
    baseGrad.addColorStop(0, '#F7F5F2');
    baseGrad.addColorStop(0.5, '#F0ECE7');
    baseGrad.addColorStop(1, '#F6F3EE');
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, size, size);

    // Nubes minerales suaves
    for (let i = 0; i < 45; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 60 + rand() * 180;
      const g = ctx.createRadialGradient(x, y, 5, x, y, r);
      g.addColorStop(0, 'rgba(182, 174, 166, 0.14)');
      g.addColorStop(1, 'rgba(182, 174, 166, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }

    // Vetas finas de mármol
    for (let v = 0; v < 22; v++) {
      let x = rand() * size;
      let y = rand() * size;
      ctx.beginPath();
      ctx.moveTo(x, y);
      const isWarm = v % 5 === 0;
      ctx.strokeStyle = isWarm ? 'rgba(186, 158, 118, 0.22)' : 'rgba(138, 134, 132, 0.24)';
      ctx.lineWidth = 0.8 + rand() * 2.8;
      for (let step = 0; step < 12; step++) {
        x += (rand() - 0.3) * 110;
        y += (rand() - 0.35) * 95;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(1.5, 1.5);

    const bumpMap = new THREE.CanvasTexture(bCanvas);
    return { map, bumpMap, roughness: 0.22, clearcoat: 0.65 };
  }

  // Mantel de lino natural crudo tejido (estilo mesa festiva / cumpleaños)
  ctx.fillStyle = '#EFE8DC';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Trama entrecruzada de lino
  for (let i = 0; i < size; i += 4) {
    const a1 = 0.04 + rand() * 0.05;
    ctx.fillStyle = `rgba(145, 128, 108, ${a1})`;
    ctx.fillRect(0, i, size, 1.4);
    ctx.fillRect(i, 0, 1.4, size);

    bCtx.fillStyle = `rgba(165, 165, 165, ${a1 * 3})`;
    bCtx.fillRect(0, i, size, 1.5);
    bCtx.fillRect(i, 0, 1.5, size);
  }
  // Leves pliegues suaves de tela
  for (let f = 0; f < 5; f++) {
    const fy = rand() * size;
    const fg = ctx.createLinearGradient(0, fy - 40, 0, fy + 40);
    fg.addColorStop(0, 'rgba(0,0,0,0)');
    fg.addColorStop(0.5, 'rgba(120, 102, 82, 0.07)');
    fg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = fg;
    ctx.fillRect(0, fy - 40, size, 80);
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2.5, 2.5);

  const bumpMap = new THREE.CanvasTexture(bCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(2.5, 2.5);

  return { map, bumpMap, roughness: 0.92, clearcoat: 0.0 };
}

export interface TableStageRig {
  group: THREE.Group;
  propsGroup: THREE.Group;
  updateLayout: (cakeFootprintRadius: number, showProps: boolean) => void;
  setTableStyle: (style: TableStyleId) => void;
  dispose: () => void;
}

/**
 * Construye una mesa de comedor real (madera / mármol / mantel de lino) a escala exacta
 * (1 unidad = 10 cm) junto con objetos cotidianos de referencia real:
 * - Copa de cristal (21 cm de alto)
 * - Plato de postre (18 cm de diámetro) + tenedor de pastelería (15 cm)
 * - Taza de café/té de cerámica (9 cm de alto)
 */
export function buildTableStage(initialStyle: TableStyleId = 'wood'): TableStageRig {
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const group = new THREE.Group();
  group.name = 'DiningTableStage';
  const tableY = -0.27; // Base exacta del pie de torta

  // ------------------------------------------------------------------
  // 1. SUPERFICIE DE MESA REAL (con leve desvanecimiento en el borde lejano)
  // ------------------------------------------------------------------
  const tableGeo = track(new THREE.CylinderGeometry(9.5, 9.5, 0.14, 72));
  const initialTex = createTableSurfaceTextures(initialStyle);
  let currentMap = initialTex.map;
  let currentBump = initialTex.bumpMap;

  const tableMat = track(
    new THREE.MeshPhysicalMaterial({
      map: currentMap,
      bumpMap: currentBump,
      bumpScale: 0.015,
      roughness: initialTex.roughness,
      clearcoat: initialTex.clearcoat,
      clearcoatRoughness: 0.32,
    })
  );

  const tableMesh = new THREE.Mesh(tableGeo, tableMat);
  tableMesh.position.y = tableY - 0.07;
  tableMesh.receiveShadow = true;
  group.add(tableMesh);

  // Ciclorama curvo de yeso cálido detrás de la mesa (recibe luz y sombra de ventana)
  const wallTex = track(createStudioWallTexture());
  const wallMat = track(
    new THREE.MeshStandardMaterial({
      map: wallTex,
      roughness: 0.92,
      metalness: 0.0,
      side: THREE.BackSide,
    })
  );
  const wallGeo = track(new THREE.CylinderGeometry(11.2, 11.2, 10.5, 64, 1, true));
  const wallMesh = new THREE.Mesh(wallGeo, wallMat);
  wallMesh.position.y = tableY + 4.4;
  wallMesh.receiveShadow = true;
  wallMesh.userData.skipAO = true;
  group.add(wallMesh);

  // Sombra de contacto fija debajo del pie de torta para "asentarla" con peso real
  const shadowTex = track(createRadialShadowTexture());
  const contactShadowMat = track(
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.72,
    })
  );
  const standShadowGeo = track(new THREE.PlaneGeometry(3.2, 3.2));
  standShadowGeo.rotateX(-Math.PI / 2);
  const standContactShadow = new THREE.Mesh(standShadowGeo, contactShadowMat);
  standContactShadow.position.y = tableY + 0.003;
  standContactShadow.userData.skipAO = true;
  group.add(standContactShadow);

  // ------------------------------------------------------------------
  // 2. OBJETOS COTIDIANOS DE REFERENCIA DE ESCALA REAL (1 unidad = 10 cm)
  // ------------------------------------------------------------------
  const propsGroup = new THREE.Group();
  propsGroup.name = 'ScaleReferenceProps';
  group.add(propsGroup);

  const propCeramicMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#FCF9F4',
      roughness: 0.16,
      clearcoat: 0.82,
      clearcoatRoughness: 0.12,
    })
  );
  const goldRimMat = track(
    new THREE.MeshStandardMaterial({
      color: '#D4AD5A',
      metalness: 0.85,
      roughness: 0.22,
    })
  );
  const silverMat = track(
    new THREE.MeshStandardMaterial({
      color: '#DADDE0',
      metalness: 0.92,
      roughness: 0.16,
    })
  );
  const glassMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#F7FBFF',
      roughness: 0.06,
      metalness: 0.02,
      transmission: 0.88,
      thickness: 0.12,
      ior: 1.5,
      transparent: true,
      opacity: 0.55,
      clearcoat: 1.0,
    })
  );
  const wineMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#F4DFAA',
      roughness: 0.08,
      transparent: true,
      opacity: 0.65,
      clearcoat: 1.0,
    })
  );

  // A) Copa de cristal real (20.5 cm de altura = 2.05 unidades)
  const gobletGroup = new THREE.Group();
  const gobletPoints = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.36, 0.0),
    new THREE.Vector2(0.34, 0.03),
    new THREE.Vector2(0.055, 0.09),
    new THREE.Vector2(0.042, 0.88),
    new THREE.Vector2(0.09, 0.98),
    new THREE.Vector2(0.34, 1.25),
    new THREE.Vector2(0.39, 1.62),
    new THREE.Vector2(0.34, 2.02),
    new THREE.Vector2(0.315, 2.02),
    new THREE.Vector2(0.36, 1.62),
    new THREE.Vector2(0.3, 1.26),
    new THREE.Vector2(0.05, 1.0),
  ];
  const gobletGeo = track(new THREE.LatheGeometry(gobletPoints, 32));
  const gobletMesh = new THREE.Mesh(gobletGeo, glassMat);
  gobletMesh.castShadow = true;
  gobletMesh.userData.skipAO = true;
  gobletGroup.add(gobletMesh);

  // Líquido (champagne / sidra) adentro para hacer la copa súper legible contra fondos claros
  const liquidPoints = [
    new THREE.Vector2(0.0, 1.05),
    new THREE.Vector2(0.27, 1.26),
    new THREE.Vector2(0.33, 1.54),
    new THREE.Vector2(0.0, 1.54),
  ];
  const liquidGeo = track(new THREE.LatheGeometry(liquidPoints, 28));
  const liquidMesh = new THREE.Mesh(liquidGeo, wineMat);
  liquidMesh.userData.skipAO = true;
  gobletGroup.add(liquidMesh);

  const gobletShadow = new THREE.Mesh(track(new THREE.PlaneGeometry(1.05, 1.05)), contactShadowMat);
  gobletShadow.rotation.x = -Math.PI / 2;
  gobletShadow.position.y = 0.004;
  gobletShadow.userData.skipAO = true;
  gobletGroup.add(gobletShadow);
  gobletGroup.position.y = tableY;
  propsGroup.add(gobletGroup);

  // B) Plato de postre real (Ø 18 cm = radio 0.9) + Servilleta de lino + Tenedor pastelero (15 cm)
  const dessertSetGroup = new THREE.Group();
  const plateProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.56, 0.0),
    new THREE.Vector2(0.86, 0.075),
    new THREE.Vector2(0.9, 0.095),
    new THREE.Vector2(0.87, 0.105),
    new THREE.Vector2(0.54, 0.032),
    new THREE.Vector2(0.0, 0.025),
  ];
  const dPlateGeo = track(new THREE.LatheGeometry(plateProfile, 40));
  const dPlate = new THREE.Mesh(dPlateGeo, propCeramicMat);
  dPlate.castShadow = true;
  dPlate.receiveShadow = true;
  dessertSetGroup.add(dPlate);

  // Filete dorado en el plato de postre
  const dRimGeo = track(new THREE.TorusGeometry(0.885, 0.008, 8, 44));
  dRimGeo.rotateX(Math.PI / 2);
  const dRim = new THREE.Mesh(dRimGeo, goldRimMat);
  dRim.position.y = 0.1;
  dessertSetGroup.add(dRim);

  // Servilleta de lino natural doblada apoyada sobre el plato de postre + tenedor encima (todo dentro del encuadre)
  const linenTex = createTableSurfaceTextures('linen');
  track(linenTex.map);
  track(linenTex.bumpMap);
  const napkinMat = track(
    new THREE.MeshPhysicalMaterial({
      map: linenTex.map,
      bumpMap: linenTex.bumpMap,
      bumpScale: 0.012,
      color: '#F5EFE4',
      roughness: 0.92,
      sheen: 0.35,
      sheenColor: new THREE.Color('#FFFBF5'),
    })
  );
  const napW = 0.54;
  const napD = 0.92;
  const napShape = new THREE.Shape();
  napShape.moveTo(-napW / 2 + 0.04, -napD / 2);
  napShape.lineTo(napW / 2 - 0.04, -napD / 2);
  napShape.quadraticCurveTo(napW / 2, -napD / 2, napW / 2, -napD / 2 + 0.04);
  napShape.lineTo(napW / 2, napD / 2 - 0.04);
  napShape.quadraticCurveTo(napW / 2, napD / 2, napW / 2 - 0.04, napD / 2);
  napShape.lineTo(-napW / 2 + 0.04, napD / 2);
  napShape.quadraticCurveTo(-napW / 2, napD / 2, -napW / 2, napD / 2 - 0.04);
  napShape.lineTo(-napW / 2, -napD / 2 + 0.04);
  napShape.quadraticCurveTo(-napW / 2, -napD / 2, -napW / 2 + 0.04, -napD / 2);
  const napGeo = track(
    new THREE.ExtrudeGeometry(napShape, {
      depth: 0.024,
      bevelEnabled: true,
      bevelThickness: 0.01,
      bevelSize: 0.01,
      bevelSegments: 2,
    })
  );
  napGeo.rotateX(-Math.PI / 2);
  const napkin = new THREE.Mesh(napGeo, napkinMat);
  napkin.position.set(0.24, 0.036, 0.04);
  napkin.rotation.set(0.03, -0.22, -0.04);
  napkin.castShadow = true;
  napkin.receiveShadow = true;
  dessertSetGroup.add(napkin);

  // Tenedor pastelero metálico (14 cm) apoyado con naturalidad sobre la servilleta
  const forkGroup = new THREE.Group();
  const handleGeo = track(new THREE.BoxGeometry(0.065, 0.018, 0.82));
  const handle = new THREE.Mesh(handleGeo, silverMat);
  handle.position.set(0, 0.025, 0.22);
  handle.castShadow = true;
  forkGroup.add(handle);

  const neckGeo = track(new THREE.BoxGeometry(0.145, 0.018, 0.14));
  const neck = new THREE.Mesh(neckGeo, silverMat);
  neck.position.set(0, 0.025, -0.24);
  forkGroup.add(neck);

  const tineGeo = track(new THREE.BoxGeometry(0.02, 0.014, 0.3));
  for (let t = -1; t <= 1; t++) {
    const tine = new THREE.Mesh(tineGeo, silverMat);
    tine.position.set(t * 0.05, 0.028, -0.44);
    tine.castShadow = true;
    forkGroup.add(tine);
  }
  forkGroup.position.set(0.25, 0.052, 0.05);
  forkGroup.rotation.set(0.03, -0.24, -0.04);
  dessertSetGroup.add(forkGroup);

  const plateShadow = new THREE.Mesh(track(new THREE.PlaneGeometry(2.15, 2.15)), contactShadowMat);
  plateShadow.rotation.x = -Math.PI / 2;
  plateShadow.position.y = 0.004;
  plateShadow.userData.skipAO = true;
  dessertSetGroup.add(plateShadow);
  dessertSetGroup.position.y = tableY;
  propsGroup.add(dessertSetGroup);

  // C) Taza hueca real de cerámica con platito y latte art en espuma
  const mugGroup = new THREE.Group();
  const saucerProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.36, 0.0),
    new THREE.Vector2(0.58, 0.06),
    new THREE.Vector2(0.61, 0.078),
    new THREE.Vector2(0.59, 0.088),
    new THREE.Vector2(0.34, 0.028),
    new THREE.Vector2(0.0, 0.024),
  ];
  const saucerGeo = track(new THREE.LatheGeometry(saucerProfile, 40));
  const saucer = new THREE.Mesh(saucerGeo, propCeramicMat);
  saucer.castShadow = true;
  saucer.receiveShadow = true;
  mugGroup.add(saucer);

  const cupProfile = [
    new THREE.Vector2(0.0, 0.025),
    new THREE.Vector2(0.26, 0.028),
    new THREE.Vector2(0.36, 0.24),
    new THREE.Vector2(0.41, 0.58),
    new THREE.Vector2(0.42, 0.78),
    new THREE.Vector2(0.4, 0.81),
    new THREE.Vector2(0.37, 0.78),
    new THREE.Vector2(0.34, 0.52),
    new THREE.Vector2(0.25, 0.16),
    new THREE.Vector2(0.0, 0.12),
  ];
  const cupGeo = track(new THREE.LatheGeometry(cupProfile, 40));
  const cup = new THREE.Mesh(cupGeo, propCeramicMat);
  cup.castShadow = true;
  cup.receiveShadow = true;
  mugGroup.add(cup);

  const latteTex = track(createLatteArtTexture());
  const coffeeMat = track(
    new THREE.MeshPhysicalMaterial({
      map: latteTex,
      roughness: 0.24,
      clearcoat: 0.55,
      clearcoatRoughness: 0.18,
    })
  );
  const coffeeGeo = track(new THREE.CircleGeometry(0.35, 32));
  coffeeGeo.rotateX(-Math.PI / 2);
  const coffee = new THREE.Mesh(coffeeGeo, coffeeMat);
  coffee.position.y = 0.68;
  mugGroup.add(coffee);

  const earGeo = track(new THREE.TorusGeometry(0.19, 0.038, 10, 22, Math.PI));
  const ear = new THREE.Mesh(earGeo, propCeramicMat);
  ear.position.set(0.39, 0.45, 0);
  ear.rotation.z = -Math.PI / 2;
  ear.castShadow = true;
  mugGroup.add(ear);

  const mugShadow = new THREE.Mesh(track(new THREE.PlaneGeometry(1.45, 1.45)), contactShadowMat);
  mugShadow.rotation.x = -Math.PI / 2;
  mugShadow.position.y = 0.004;
  mugShadow.userData.skipAO = true;
  mugGroup.add(mugShadow);
  mugGroup.position.y = tableY;
  mugGroup.rotation.y = 0.28;
  propsGroup.add(mugGroup);

  const updateLayout = (cakeFootprintRadius: number, showProps: boolean) => {
    // Escalar la sombra de contacto del pie de torta según su diámetro real
    const standShadowSize = Math.max(2.2, (cakeFootprintRadius + 0.42) * 2.45);
    standContactShadow.scale.set(standShadowSize / 3.2, standShadowSize / 3.2, 1);

    propsGroup.visible = showProps;
    // Posicionar los objetos de escala real cerca pero sin colisionar, bien encuadrados en cámara 3/4
    const clearDist = cakeFootprintRadius + 0.54;
    gobletGroup.position.set(-clearDist - 0.25, tableY, -clearDist * 0.4);
    gobletGroup.scale.setScalar(0.86);
    mugGroup.position.set(-clearDist - 0.24, tableY, clearDist * 0.46);
    dessertSetGroup.position.set(clearDist + 0.34, tableY, clearDist * 0.14);
    dessertSetGroup.rotation.y = -0.35;
  };

  const setTableStyle = (style: TableStyleId) => {
    const next = createTableSurfaceTextures(style);
    currentMap.dispose();
    currentBump.dispose();
    currentMap = next.map;
    currentBump = next.bumpMap;
    tableMat.map = currentMap;
    tableMat.bumpMap = currentBump;
    tableMat.roughness = next.roughness;
    tableMat.clearcoat = next.clearcoat;
    tableMat.needsUpdate = true;
  };

  updateLayout(1.1, true);

  return {
    group,
    propsGroup,
    updateLayout,
    setTableStyle,
    dispose: () => {
      currentMap.dispose();
      currentBump.dispose();
      for (const item of disposables) {
        item.dispose();
      }
    },
  };
}
