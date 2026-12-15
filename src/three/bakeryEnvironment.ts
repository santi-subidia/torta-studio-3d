import * as THREE from 'three';

function createSoftboxGradientTexture(
  coreHex: string,
  edgeHex: string,
  withWindowMullion = false
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(128, 128, 16, 128, 128, 128);
  grad.addColorStop(0, coreHex);
  grad.addColorStop(0.68, coreHex);
  grad.addColorStop(0.92, edgeHex);
  grad.addColorStop(1, '#000000');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  if (withWindowMullion) {
    // Sutil cruce de marco de ventana para reflejos naturales en cristal y ganache
    ctx.fillStyle = 'rgba(30, 22, 16, 0.42)';
    ctx.fillRect(123, 0, 10, 256);
    ctx.fillRect(0, 124, 256, 8);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createStudioDomeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  // Gradiente vertical continuo: techo crema suave -> pared cálida -> rebote de mesa madera/lino
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, '#D8CFC4');
  grad.addColorStop(0.32, '#E8DFD3');
  grad.addColorStop(0.5, '#EFE6DA');
  grad.addColorStop(0.62, '#BFA489');
  grad.addColorStop(1.0, '#7A5E46');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 256);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Genera un entorno HDRI de estudio de fotografía gastronómica (ventana natural difusa,
 * relleno frío de cielo, softbox cenital, contraluz cálido y rebote de mesa).
 */
export function createBakeryStudioEnvMap(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
  const envScene = new THREE.Scene();
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  // 1. Domo envolvente continuo (sin esquinas duras de caja)
  const domeTex = track(createStudioDomeTexture());
  const domeGeo = track(new THREE.SphereGeometry(24, 32, 24));
  const domeMat = track(
    new THREE.MeshBasicMaterial({
      map: domeTex,
      side: THREE.BackSide,
      toneMapped: false,
    })
  );
  envScene.add(new THREE.Mesh(domeGeo, domeMat));

  const addSoftbox = (
    w: number,
    h: number,
    pos: [number, number, number],
    colorHex: string,
    intensity: number,
    withWindowMullion = false
  ) => {
    const tex = track(createSoftboxGradientTexture('#FFFFFF', '#999999', withWindowMullion));
    const geo = track(new THREE.PlaneGeometry(w, h));
    const mat = track(
      new THREE.MeshLambertMaterial({
        color: 0x000000,
        emissive: new THREE.Color(colorHex),
        emissiveMap: tex,
        emissiveIntensity: intensity,
        toneMapped: false,
      })
    );
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(...pos);
    mesh.lookAt(0, 0, 0);
    envScene.add(mesh);
  };

  // 2. Ventana principal amplia (Key light cálido-natural desde derecha-frente)
  addSoftbox(12, 10, [11, 6.8, 9.2], '#FFF6E8', 7.5, true);

  // 3. Relleno difuso de cielo desde el lado opuesto (contraste cálido/frío)
  addSoftbox(13, 9, [-12, 5.2, 3.2], '#DCEBFF', 2.2, false);

  // 4. Softbox cenital amplio para brillo uniforme en frutas, glaseados y platos
  addSoftbox(14, 14, [0, 14, 0.8], '#FFF9F2', 3.4, false);

  // 5. Tira de contraluz cálido para perfilar rosetas, duraznos y mariposas
  addSoftbox(10, 4.5, [-2.4, 6.2, -11.5], '#FFE0BA', 5.2, false);

  // 6. Tarjeta de rebote inferior cálido (evita sombras grises debajo del pie de torta)
  addSoftbox(18, 18, [0, -8, 0], '#CFAF8D', 0.85, false);

  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  const envRT = pmremGenerator.fromScene(envScene, 0.035);

  pmremGenerator.dispose();
  for (const item of disposables) {
    item.dispose();
  }

  return envRT;
}

/**
 * Textura suave de ventana soleada con sombras difusas de hojas para proyectar con SpotLight (gobo natural)
 */
export function createWindowGoboTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#181410';
  ctx.fillRect(0, 0, size, size);

  ctx.save();
  ctx.filter = 'blur(8px)';

  // Cuadrícula cálida de ventana luminosa
  const grad = ctx.createRadialGradient(size * 0.5, size * 0.48, 18, size * 0.5, size * 0.5, size * 0.48);
  grad.addColorStop(0, '#FFFFFF');
  grad.addColorStop(0.65, '#E8DCC8');
  grad.addColorStop(1, '#181410');
  ctx.fillStyle = grad;
  ctx.fillRect(28, 28, size - 56, size - 56);

  // Travesaños suaves del marco de ventana
  ctx.fillStyle = '#2B221A';
  ctx.fillRect(size * 0.48, 18, 12, size - 36);
  ctx.fillRect(18, size * 0.46, size - 36, 12);

  // Siluetas difusas de ramitas/hojas proyectando luz moteada de tarde
  ctx.fillStyle = 'rgba(24, 18, 14, 0.58)';
  const leaves: Array<[number, number, number, number, number]> = [
    [68, 72, 26, 11, 0.5],
    [94, 96, 22, 10, 0.9],
    [180, 165, 28, 12, -0.4],
    [156, 188, 22, 9, -0.8],
  ];
  for (const [lx, ly, rx, ry, rot] of leaves) {
    ctx.beginPath();
    ctx.ellipse(lx, ly, rx, ry, rot, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
