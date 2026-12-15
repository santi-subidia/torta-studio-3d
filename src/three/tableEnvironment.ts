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

  // Tenedor pastelero metálico (15 cm = 1.5 unidades) apoyado al costado del plato
  const forkGroup = new THREE.Group();
  const handleGeo = track(new THREE.BoxGeometry(0.07, 0.022, 0.95));
  const handle = new THREE.Mesh(handleGeo, silverMat);
  handle.position.set(0, 0.025, 0.25);
  handle.castShadow = true;
  forkGroup.add(handle);

  const neckGeo = track(new THREE.BoxGeometry(0.16, 0.02, 0.16));
  const neck = new THREE.Mesh(neckGeo, silverMat);
  neck.position.set(0, 0.025, -0.26);
  forkGroup.add(neck);

  const tineGeo = track(new THREE.BoxGeometry(0.022, 0.016, 0.34));
  for (let t = -1; t <= 1; t++) {
    const tine = new THREE.Mesh(tineGeo, silverMat);
    tine.position.set(t * 0.055, 0.028, -0.48);
    tine.castShadow = true;
    forkGroup.add(tine);
  }
  forkGroup.position.set(1.12, 0, 0.05);
  forkGroup.rotation.y = -0.08;
  dessertSetGroup.add(forkGroup);

  const plateShadow = new THREE.Mesh(track(new THREE.PlaneGeometry(2.15, 2.15)), contactShadowMat);
  plateShadow.rotation.x = -Math.PI / 2;
  plateShadow.position.y = 0.004;
  plateShadow.userData.skipAO = true;
  dessertSetGroup.add(plateShadow);
  dessertSetGroup.position.y = tableY;
  propsGroup.add(dessertSetGroup);

  // C) Taza de cerámica de café/té (Ø 8.5 cm, alto 8.5 cm = 0.85 unidades) en el otro costado
  const mugGroup = new THREE.Group();
  const mugGeo = track(new THREE.CylinderGeometry(0.41, 0.36, 0.84, 32));
  const mug = new THREE.Mesh(mugGeo, propCeramicMat);
  mug.position.y = 0.42;
  mug.castShadow = true;
  mug.receiveShadow = true;
  mugGroup.add(mug);

  const coffeeMat = track(
    new THREE.MeshPhysicalMaterial({ color: '#381F12', roughness: 0.12, clearcoat: 0.9 })
  );
  const coffeeGeo = track(new THREE.CylinderGeometry(0.37, 0.37, 0.02, 24));
  const coffee = new THREE.Mesh(coffeeGeo, coffeeMat);
  coffee.position.y = 0.78;
  mugGroup.add(coffee);

  const earGeo = track(new THREE.TorusGeometry(0.21, 0.042, 10, 20, Math.PI));
  const ear = new THREE.Mesh(earGeo, propCeramicMat);
  ear.position.set(0.38, 0.44, 0);
  ear.rotation.z = -Math.PI / 2;
  mugGroup.add(ear);

  const mugShadow = new THREE.Mesh(track(new THREE.PlaneGeometry(1.15, 1.15)), contactShadowMat);
  mugShadow.rotation.x = -Math.PI / 2;
  mugShadow.position.y = 0.004;
  mugShadow.userData.skipAO = true;
  mugGroup.add(mugShadow);
  mugGroup.position.y = tableY;
  propsGroup.add(mugGroup);

  const updateLayout = (cakeFootprintRadius: number, showProps: boolean) => {
    // Escalar la sombra de contacto del pie de torta según su diámetro real
    const standShadowSize = Math.max(2.2, (cakeFootprintRadius + 0.42) * 2.45);
    standContactShadow.scale.set(standShadowSize / 3.2, standShadowSize / 3.2, 1);

    propsGroup.visible = showProps;
    // Posicionar los objetos de escala real cerca pero sin colisionar, bien encuadrados en cámara 3/4
    const clearDist = cakeFootprintRadius + 0.56;
    gobletGroup.position.set(-clearDist - 0.28, tableY, -clearDist * 0.38);
    gobletGroup.scale.setScalar(0.86);
    mugGroup.position.set(-clearDist - 0.24, tableY, clearDist * 0.48);
    dessertSetGroup.position.set(clearDist + 0.48, tableY, clearDist * 0.26);
    dessertSetGroup.rotation.y = -0.45;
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
