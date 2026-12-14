import type { CustomImageDesign, CustomImagePlacement } from '../config/cakeConfig';

interface RGB {
  r: number;
  g: number;
  b: number;
}

function rgbToHex({ r, g, b }: RGB): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

function colorDistance(a: RGB, b: RGB): number {
  const dr = a.r - b.r;
  const dg = a.g - b.g;
  const db = a.b - b.b;
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

function getSaturation({ r, g, b }: RGB): number {
  const max = Math.max(r, g, b) / 255;
  const min = Math.min(r, g, b) / 255;
  if (max === min) return 0;
  const l = (max + min) / 2;
  return l > 0.5 ? (max - min) / (2 - max - min) : (max - min) / (max + min);
}

function softenForFrosting({ r, g, b }: RGB, amount = 0.25): RGB {
  // Mezcla suave hacia marfil crema para que se vea natural como cobertura de pastelería
  return {
    r: r + (250 - r) * amount,
    g: g + (244 - g) * amount,
    b: b + (238 - b) * amount,
  };
}

/**
 * Analiza una imagen subida por el usuario 100% en el navegador:
 * - Redimensiona para textura WebGL nítida (máx 1024px)
 * - Extrae 3 colores armónicos (cobertura base, borde/rosetas y acento)
 */
export async function processUploadedDesignImage(
  file: File,
  placement: CustomImagePlacement = 'top_sheet'
): Promise<CustomImageDesign> {
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('No pudimos leer el archivo de imagen.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('El archivo no es una imagen válida.'));
    image.src = rawDataUrl;
  });

  // 1. Normalizar tamaño para textura WebGL rápida y liviana
  const maxDim = 1024;
  let targetW = img.naturalWidth || img.width;
  let targetH = img.naturalHeight || img.height;
  if (targetW > maxDim || targetH > maxDim) {
    const scale = maxDim / Math.max(targetW, targetH);
    targetW = Math.round(targetW * scale);
    targetH = Math.round(targetH * scale);
  }

  const texCanvas = document.createElement('canvas');
  texCanvas.width = targetW;
  texCanvas.height = targetH;
  const texCtx = texCanvas.getContext('2d');
  if (texCtx) {
    texCtx.drawImage(img, 0, 0, targetW, targetH);
  }
  const optimizedDataUrl = texCanvas.toDataURL('image/jpeg', 0.9);

  // 2. Muestreo en baja resolución (64x64) para extracción rápida de paleta
  const sampleSize = 64;
  const sampleCanvas = document.createElement('canvas');
  sampleCanvas.width = sampleSize;
  sampleCanvas.height = sampleSize;
  const ctx = sampleCanvas.getContext('2d', { willReadFrequently: true });

  let primaryColor = '#F5E6DC';
  let secondaryColor = '#C97A63';
  let accentColor = '#D4AF37';

  if (ctx) {
    ctx.drawImage(img, 0, 0, sampleSize, sampleSize);
    const { data } = ctx.getImageData(0, 0, sampleSize, sampleSize);

    // Cuantización por buckets de 24 niveles para agrupar colores dominantes
    const buckets = new Map<string, { r: number; g: number; b: number; count: number; satSum: number }>();

    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3];
      if (a < 180) continue;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];

      // Ignorar negros o blancos puros de fondo
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      if (lum < 18 || lum > 250) continue;

      const qr = Math.floor(r / 24);
      const qg = Math.floor(g / 24);
      const qb = Math.floor(b / 24);
      const key = `${qr}-${qg}-${qb}`;
      const sat = getSaturation({ r, g, b });

      const existing = buckets.get(key);
      if (existing) {
        existing.r += r;
        existing.g += g;
        existing.b += b;
        existing.count += 1;
        existing.satSum += sat;
      } else {
        buckets.set(key, { r, g, b, count: 1, satSum: sat });
      }
    }

    const clusters = Array.from(buckets.values())
      .map((b) => ({
        rgb: { r: b.r / b.count, g: b.g / b.count, b: b.b / b.count },
        count: b.count,
        avgSat: b.satSum / b.count,
      }))
      .sort((a, b) => b.count - a.count);

    if (clusters.length > 0) {
      // Base: el color más dominante suavizado ligeramente para cobertura
      const baseRgb = softenForFrosting(clusters[0].rgb, 0.22);
      primaryColor = rgbToHex(baseRgb);

      // Secundario: color suficientemente distinto al primario, priorizando saturación
      const distinctForSecondary = clusters
        .slice(1)
        .filter((c) => colorDistance(c.rgb, clusters[0].rgb) > 48)
        .sort((a, b) => b.count * (0.6 + b.avgSat * 1.4) - a.count * (0.6 + a.avgSat * 1.4));

      const secRgb = distinctForSecondary[0]?.rgb ?? {
        r: Math.max(0, clusters[0].rgb.r * 0.72),
        g: Math.max(0, clusters[0].rgb.g * 0.72),
        b: Math.max(0, clusters[0].rgb.b * 0.72),
      };
      secondaryColor = rgbToHex(secRgb);

      // Acento: el más vibrante que contraste con ambos
      const distinctForAccent = clusters
        .filter(
          (c) =>
            colorDistance(c.rgb, clusters[0].rgb) > 60 &&
            colorDistance(c.rgb, secRgb) > 45
        )
        .sort((a, b) => b.avgSat * Math.sqrt(b.count) - a.avgSat * Math.sqrt(a.count));

      if (distinctForAccent[0]) {
        accentColor = rgbToHex(distinctForAccent[0].rgb);
      } else {
        accentColor = '#D9B15F';
      }
    }
  }

  return {
    dataUrl: optimizedDataUrl,
    fileName: file.name,
    placement,
    primaryColor,
    secondaryColor,
    accentColor,
  };
}
