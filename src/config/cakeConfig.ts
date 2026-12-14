/**
 * CONFIGURACIÓN CENTRAL DE PASTELERÍA Y PRESUPUESTOS
 * --------------------------------------------------
 * Editá este archivo para cambiar tu marca, número de WhatsApp,
 * precios por kilo, rellenos disponibles o diseños preestablecidos.
 */

export type CakeShape = 'round' | 'rectangular';
export type LayerCount = 1 | 2;
export type SpongeId = 'vainilla' | 'chocolate' | 'marmolado' | 'red_velvet';
export type FillingId =
  | 'dulce_de_leche'
  | 'crema_bariloche'
  | 'ganache_chocolate'
  | 'crema_frutillas'
  | 'mousse_maracuya'
  | 'crema_oreo';
export type DesignPresetId =
  | 'choco_ganache'
  | 'crema_frutas'
  | 'buttercream_mariposas'
  | 'liso_personalizado'
  | 'diseno_propio';

export type CustomImagePlacement = 'top_sheet' | 'side_wrap' | 'palette_only';

export interface SpongeOption {
  id: SpongeId;
  name: string;
  description: string;
  color: string;
  secondaryColor?: string;
  extraPerKgArs: number;
}

export interface FillingOption {
  id: FillingId;
  name: string;
  shortName: string;
  description: string;
  color: string;
  accentColor?: string;
  pattern: 'smooth' | 'chunks_red' | 'chunks_dark' | 'swirl';
  roughness: number;
  extraArs: number;
  badge?: string;
}

export interface DesignPreset {
  id: DesignPresetId;
  name: string;
  subtitle: string;
  description: string;
  extraArs: number;
  isTallStyle?: boolean;
  previewGradient: string;
  previewSwatches: string[];
  tag?: string;
}

export interface CustomImageDesign {
  dataUrl: string;
  fileName: string;
  placement: CustomImagePlacement;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
}

export interface CakeConfigState {
  guests: number;
  shape: CakeShape;
  sponge: SpongeId;
  layers: LayerCount;
  filling1: FillingId;
  filling2: FillingId;
  design: DesignPresetId;
  customBaseColor: string;
  customAccentColor: string;
  hasChocolateDrip: boolean;
  customImage: CustomImageDesign | null;
  customerName: string;
  eventDate: string;
  dedication: string;
}

export const STORE_CONFIG = {
  brandName: 'Dulce Studio',
  tagline: 'Pastelería Artesanal · Presupuestador 3D',
  // Formato internacional sin "+" ni espacios (ej: Argentina 54911XXXXXXXX)
  whatsappNumber: '5491100000000',
  currencySymbol: '$',
  currencyCode: 'ARS',
  // Referencia de pastelería: ~115g por persona (rinde porciones generosas)
  gramsPerGuest: 115,
  // Precio base por kilo de torta terminada (con 1 capa clásica)
  basePricePerKgArs: 24500,
  // Recargo porcentual leve en rectangulares por mayor estructura/cobertura
  rectangularMultiplier: 1.06,
  // Plus por sumar una segunda capa de relleno (3 pisos de bizcochuelo + más altura)
  secondLayerExtraArs: 3800,
  // Plus por drip de chocolate en el diseño liso personalizable
  dripExtraArs: 2200,
  minGuests: 8,
  maxGuests: 60,
  quickGuestPresets: [10, 15, 20, 30, 45, 60],
};

export const SPONGE_OPTIONS: SpongeOption[] = [
  {
    id: 'vainilla',
    name: 'Vainilla Artesanal',
    description: 'Esponjoso, húmedo con esencia natural de vainilla.',
    color: '#F3DC9E',
    extraPerKgArs: 0,
  },
  {
    id: 'chocolate',
    name: 'Chocolate Intenso',
    description: 'Cacao amargo 70%, miga tierna y húmeda.',
    color: '#4F2D1D',
    extraPerKgArs: 1800,
  },
  {
    id: 'marmolado',
    name: 'Marmolado',
    description: 'Veteado clásico de vainilla y cacao.',
    color: '#EDD397',
    secondaryColor: '#563120',
    extraPerKgArs: 1500,
  },
  {
    id: 'red_velvet',
    name: 'Red Velvet',
    description: 'Suave cacao aterciopelado con tono rubí.',
    color: '#961F2E',
    extraPerKgArs: 2600,
  },
];

export const FILLING_OPTIONS: FillingOption[] = [
  {
    id: 'dulce_de_leche',
    name: 'Dulce de Leche Repostero',
    shortName: 'Dulce de Leche',
    description: 'Clásico repostero bien firme y cremoso.',
    color: '#9B5320',
    pattern: 'smooth',
    roughness: 0.28,
    extraArs: 0,
    badge: 'Clásico',
  },
  {
    id: 'crema_bariloche',
    name: 'Crema Bariloche',
    shortName: 'Crema Bariloche',
    description: 'Dulce de leche batido con chocolate semiamargo.',
    color: '#5A2D18',
    accentColor: '#7E4223',
    pattern: 'swirl',
    roughness: 0.35,
    extraArs: 2400,
    badge: 'Favorito',
  },
  {
    id: 'ganache_chocolate',
    name: 'Ganache de Chocolate',
    shortName: 'Ganache Choco',
    description: 'Chocolate cobertura semiamargo emulsionado con crema.',
    color: '#341910',
    pattern: 'smooth',
    roughness: 0.22,
    extraArs: 3400,
  },
  {
    id: 'crema_frutillas',
    name: 'Chantilly con Frutillas',
    shortName: 'Crema y Frutillas',
    description: 'Crema chantilly fresca con trozos de frutilla natural.',
    color: '#FFF6EC',
    accentColor: '#D62839',
    pattern: 'chunks_red',
    roughness: 0.52,
    extraArs: 3900,
    badge: 'Fresco',
  },
  {
    id: 'crema_oreo',
    name: 'Crema Cookies & Oreo',
    shortName: 'Crema Oreo',
    description: 'Crema americana con trocitos crocantes de galletita.',
    color: '#F3EFE8',
    accentColor: '#26201E',
    pattern: 'chunks_dark',
    roughness: 0.55,
    extraArs: 3500,
  },
  {
    id: 'mousse_maracuya',
    name: 'Mousse de Maracuyá',
    shortName: 'Mousse Maracuyá',
    description: 'Suave, aireada y equilibradamente frutal.',
    color: '#F3B83F',
    accentColor: '#D98B1B',
    pattern: 'swirl',
    roughness: 0.42,
    extraArs: 3600,
  },
];

export const DESIGN_PRESETS: DesignPreset[] = [
  {
    id: 'choco_ganache',
    name: 'Choco Ganache & Rosetas',
    subtitle: 'Estilo chocolatería clásica',
    description: 'Cobertura de ganache rayada, corona de rosetas de chocolate, virutas en el centro y guarda inferior.',
    extraArs: 6500,
    previewGradient: 'linear-gradient(135deg, #4B2516 0%, #2C130B 100%)',
    previewSwatches: ['#3E1E12', '#5F321E', '#9C6B49'],
    tag: 'Más pedido',
  },
  {
    id: 'crema_frutas',
    name: 'Clásica Crema & Frutas',
    subtitle: 'Chantilly, frutillas y duraznos',
    description: 'Crema chantilly blanca, rosetas con gajos de durazno en almíbar, centro repleto de frutillas y merenguitos.',
    extraArs: 5800,
    previewGradient: 'linear-gradient(135deg, #FFF7EB 0%, #FDE3C3 55%, #F4B3B3 100%)',
    previewSwatches: ['#FFF7ED', '#E02E38', '#F6A81D'],
    tag: 'Fresca',
  },
  {
    id: 'buttercream_mariposas',
    name: 'Buttercream Alta & Mariposas',
    subtitle: 'Tendencia moderna pastel',
    description: 'Torta alta en buttercream blanco liso, espatulado lila y rosa con perlas doradas, picos lilas y mariposas 3D.',
    extraArs: 9800,
    isTallStyle: true,
    previewGradient: 'linear-gradient(135deg, #FBF9FC 0%, #DFC7EA 55%, #B98BD1 100%)',
    previewSwatches: ['#F9F6FA', '#C59ED8', '#E2B75B'],
    tag: 'Tendencia',
  },
  {
    id: 'liso_personalizado',
    name: 'Buttercream Liso a Tu Color',
    subtitle: 'Minimalista personalizable',
    description: 'Cobertura lisa satinada del color que elijas, con opción de drip de chocolate y perlas.',
    extraArs: 2800,
    previewGradient: 'linear-gradient(135deg, #F8DDD7 0%, #F2C1B6 100%)',
    previewSwatches: ['#F6D4CC', '#D7E8DF', '#D9D3EC'],
  },
  {
    id: 'diseno_propio',
    name: 'Subir Tu Propio Diseño',
    subtitle: 'Adaptación automática 3D',
    description: 'Subí una foto o diseño: extraemos la paleta de colores automáticamente y lo aplicamos en lámina o lateral.',
    extraArs: 8500,
    previewGradient: 'linear-gradient(135deg, #F4ECE1 0%, #E5C8B8 50%, #C99A4E 100%)',
    previewSwatches: ['#8C3B2B', '#C99A4E', '#3A6B6E'],
    tag: 'Personalizado',
  },
];

export const CUSTOM_COLOR_SWATCHES = [
  { name: 'Marfil', hex: '#FAF3E8' },
  { name: 'Rosa Pastel', hex: '#F3C6CF' },
  { name: 'Lila Suave', hex: '#D3BBE3' },
  { name: 'Celeste Nube', hex: '#BDD9EE' },
  { name: 'Verde Salvia', hex: '#C2D9C4' },
  { name: 'Durazno', hex: '#F7C9AC' },
  { name: 'Terracota', hex: '#C77761' },
  { name: 'Chocolate', hex: '#4B281B' },
];

export interface CakePhysicalMetrics {
  guests: number;
  estimatedWeightKg: number;
  diameterCm: number;
  widthCm: number;
  depthCm: number;
  heightCm: number;
  // Dimensiones normalizadas para el visor 3D (unidades de escena ~1 unidad = 10 cm)
  sceneRadius: number;
  sceneWidth: number;
  sceneDepth: number;
  sceneHeight: number;
  dimensionsLabel: string;
}

/**
 * Calcula medidas reales en cm y peso en kg según invitados, forma, capas y estilo.
 */
export function calculateCakeMetrics(state: CakeConfigState): CakePhysicalMetrics {
  const guests = Math.max(STORE_CONFIG.minGuests, Math.min(STORE_CONFIG.maxGuests, state.guests));
  const rawKg = (guests * STORE_CONFIG.gramsPerGuest) / 1000;
  const estimatedWeightKg = Math.round(rawKg * 10) / 10;

  const isTallPreset =
    DESIGN_PRESETS.find((d) => d.id === state.design)?.isTallStyle ?? false;

  // Altura real en cm según cantidad de capas y estilo
  const baseHeightCm = state.layers === 2 ? 12.5 : 9.5;
  const heightCm = isTallPreset ? baseHeightCm + 3.5 : baseHeightCm;

  // Volumen aproximado proporcional al peso (~1150 cm3 por kg de torta rellena)
  const targetVolumeCm3 = estimatedWeightKg * 1150;
  const areaCm2 = targetVolumeCm3 / heightCm;

  // Redonda: A = pi * r^2
  const rawDiameter = 2 * Math.sqrt(areaCm2 / Math.PI);
  const diameterCm = Math.round(Math.max(14, Math.min(34, rawDiameter)));

  // Rectangular: proporción 4:3
  const rawWidth = Math.sqrt(areaCm2 * (4 / 3));
  const widthCm = Math.round(Math.max(16, Math.min(40, rawWidth)));
  const depthCm = Math.round(widthCm * 0.72);

  // Escala para el escenario 3D (1 unidad = 10 cm)
  const scale = 0.1;
  const sceneRadius = (diameterCm / 2) * scale;
  const sceneWidth = widthCm * scale;
  const sceneDepth = depthCm * scale;
  const sceneHeight = heightCm * scale;

  const dimensionsLabel =
    state.shape === 'round'
      ? `Ø ${diameterCm} cm × ${heightCm.toFixed(1).replace('.0', '')} cm alto`
      : `${widthCm} × ${depthCm} cm × ${heightCm.toFixed(1).replace('.0', '')} cm alto`;

  return {
    guests,
    estimatedWeightKg,
    diameterCm,
    widthCm,
    depthCm,
    heightCm,
    sceneRadius,
    sceneWidth,
    sceneDepth,
    sceneHeight,
    dimensionsLabel,
  };
}

export interface QuoteLineItem {
  label: string;
  detail?: string;
  amountArs: number;
}

export interface QuoteSummary {
  metrics: CakePhysicalMetrics;
  breakdown: QuoteLineItem[];
  totalArs: number;
  pricePerGuestArs: number;
}

export function formatArs(amount: number): string {
  const rounded = Math.round(amount / 100) * 100;
  return `${STORE_CONFIG.currencySymbol} ${rounded.toLocaleString('es-AR')}`;
}

export function calculateQuote(state: CakeConfigState): QuoteSummary {
  const metrics = calculateCakeMetrics(state);
  const sponge = SPONGE_OPTIONS.find((s) => s.id === state.sponge) ?? SPONGE_OPTIONS[0];
  const filling1 = FILLING_OPTIONS.find((f) => f.id === state.filling1) ?? FILLING_OPTIONS[0];
  const filling2 = FILLING_OPTIONS.find((f) => f.id === state.filling2) ?? FILLING_OPTIONS[0];
  const design = DESIGN_PRESETS.find((d) => d.id === state.design) ?? DESIGN_PRESETS[0];

  const breakdown: QuoteLineItem[] = [];

  // 1. Base por peso y forma
  const shapeFactor = state.shape === 'rectangular' ? STORE_CONFIG.rectangularMultiplier : 1;
  const baseTotal = metrics.estimatedWeightKg * STORE_CONFIG.basePricePerKgArs * shapeFactor;
  breakdown.push({
    label: `Torta ${state.shape === 'round' ? 'Redonda' : 'Rectangular'} (~${metrics.estimatedWeightKg} kg)`,
    detail: `${metrics.guests} porciones · ${metrics.dimensionsLabel}`,
    amountArs: baseTotal,
  });

  // 2. Bizcochuelo especial
  if (sponge.extraPerKgArs > 0) {
    breakdown.push({
      label: `Bizcochuelo ${sponge.name}`,
      detail: `+${formatArs(sponge.extraPerKgArs)}/kg`,
      amountArs: sponge.extraPerKgArs * metrics.estimatedWeightKg,
    });
  }

  // 3. Segunda capa
  if (state.layers === 2) {
    breakdown.push({
      label: 'Doble capa de relleno (3 pisos)',
      detail: 'Mayor altura y estructura',
      amountArs: STORE_CONFIG.secondLayerExtraArs,
    });
  }

  // 4. Rellenos
  if (filling1.extraArs > 0) {
    breakdown.push({
      label: `Relleno 1: ${filling1.shortName}`,
      amountArs: filling1.extraArs,
    });
  }
  if (state.layers === 2 && filling2.extraArs > 0) {
    breakdown.push({
      label: `Relleno 2: ${filling2.shortName}`,
      amountArs: filling2.extraArs,
    });
  }

  // 5. Diseño exterior
  if (design.extraArs > 0) {
    breakdown.push({
      label: `Diseño: ${design.name}`,
      detail:
        state.design === 'diseno_propio' && state.customImage
          ? `Adaptado de "${state.customImage.fileName}"`
          : undefined,
      amountArs: design.extraArs,
    });
  }

  // 6. Drip opcional en diseño liso
  if (state.design === 'liso_personalizado' && state.hasChocolateDrip) {
    breakdown.push({
      label: 'Extra: Drip de chocolate',
      amountArs: STORE_CONFIG.dripExtraArs,
    });
  }

  const rawTotal = breakdown.reduce((sum, item) => sum + item.amountArs, 0);
  const totalArs = Math.round(rawTotal / 100) * 100;
  const pricePerGuestArs = Math.round(totalArs / metrics.guests);

  return {
    metrics,
    breakdown,
    totalArs,
    pricePerGuestArs,
  };
}

export function buildWhatsAppMessage(state: CakeConfigState, quote: QuoteSummary): string {
  const sponge = SPONGE_OPTIONS.find((s) => s.id === state.sponge);
  const filling1 = FILLING_OPTIONS.find((f) => f.id === state.filling1);
  const filling2 = FILLING_OPTIONS.find((f) => f.id === state.filling2);
  const design = DESIGN_PRESETS.find((d) => d.id === state.design);

  const lines = [
    `Hola *${STORE_CONFIG.brandName}*! Armé mi torta en el presupuestador 3D y quiero consultar disponibilidad:`,
    '',
    `*Resumen de la torta:*`,
    `• Invitados: *${state.guests} personas* (~${quote.metrics.estimatedWeightKg} kg)`,
    `• Forma y medidas: *${state.shape === 'round' ? 'Redonda' : 'Rectangular'}* (${quote.metrics.dimensionsLabel})`,
    `• Bizcochuelo: *${sponge?.name}*`,
    `• Capas de relleno: *${state.layers} ${state.layers === 1 ? 'capa' : 'capas'}*`,
    `  - Relleno 1: ${filling1?.name}`,
  ];

  if (state.layers === 2) {
    lines.push(`  - Relleno 2: ${filling2?.name}`);
  }

  lines.push(`• Diseño exterior: *${design?.name}*`);
  if (state.design === 'liso_personalizado') {
    lines.push(`  - Color elegido: ${state.customBaseColor}${state.hasChocolateDrip ? ' + Drip de chocolate' : ''}`);
  }
  if (state.design === 'diseno_propio' && state.customImage) {
    const modeLabel =
      state.customImage.placement === 'top_sheet'
        ? 'Lámina comestible arriba'
        : state.customImage.placement === 'side_wrap'
          ? 'Envolvente lateral'
          : 'Paleta de colores + referencia';
    lines.push(`  - Modo de adaptación: ${modeLabel}`);
    lines.push(`  - Paleta detectada: ${state.customImage.primaryColor} / ${state.customImage.secondaryColor}`);
    lines.push(`  - (Te envío ahora por acá la foto de referencia: ${state.customImage.fileName})`);
  }

  if (state.customerName.trim()) {
    lines.push(`• Mi nombre: ${state.customerName.trim()}`);
  }
  if (state.eventDate) {
    lines.push(`• Fecha del evento: ${state.eventDate}`);
  }
  if (state.dedication.trim()) {
    lines.push(`• Dedicatoria / Nota: "${state.dedication.trim()}"`);
  }

  lines.push('');
  lines.push(`*Presupuesto estimado:* ${formatArs(quote.totalArs)} (${formatArs(quote.pricePerGuestArs)} por persona)`);

  return lines.join('\n');
}

export const INITIAL_CAKE_STATE: CakeConfigState = {
  guests: 20,
  shape: 'round',
  sponge: 'vainilla',
  layers: 2,
  filling1: 'dulce_de_leche',
  filling2: 'crema_frutillas',
  design: 'choco_ganache',
  customBaseColor: '#F3C6CF',
  customAccentColor: '#D47B8F',
  hasChocolateDrip: false,
  customImage: null,
  customerName: '',
  eventDate: '',
  dedication: '',
};
