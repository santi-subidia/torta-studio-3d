import { useRef, useState } from 'react';
import {
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Layers,
  MessageCircle,
  Palette,
  RectangleHorizontal,
  Circle,
  Sparkles,
  Upload,
  Users,
  Wand2,
} from 'lucide-react';
import {
  buildWhatsAppMessage,
  CUSTOM_COLOR_SWATCHES,
  DESIGN_PRESETS,
  FILLING_OPTIONS,
  formatArs,
  SPONGE_OPTIONS,
  STORE_CONFIG,
  type CakeConfigState,
  type CustomImagePlacement,
  type QuoteSummary,
} from '../config/cakeConfig';
import { processUploadedDesignImage } from '../utils/imageAdapter';

export interface StepDefinition {
  id: number;
  shortTitle: string;
  title: string;
  subtitle: string;
}

export const WIZARD_STEPS: StepDefinition[] = [
  {
    id: 0,
    shortTitle: 'Tamaño',
    title: '¿Para cuántas personas es?',
    subtitle: 'Ajustá los invitados y la forma sobre la base blanca para ver las proporciones reales.',
  },
  {
    id: 1,
    shortTitle: 'Capas',
    title: 'Bizcochuelo y capas',
    subtitle: 'Elegí el sabor de la miga y si la querés cortada en 2 o 3 pisos antes de rellenar.',
  },
  {
    id: 2,
    shortTitle: 'Rellenos',
    title: 'Elegí los rellenos',
    subtitle: 'Seleccioná cada sabor y mirá en vivo cómo se rellena entre las capas de bizcochuelo.',
  },
  {
    id: 3,
    shortTitle: 'Diseño',
    title: 'Diseño y cobertura exterior',
    subtitle: 'Elegí un estilo, color personalizado o subí una imagen para cubrir y decorar la torta.',
  },
  {
    id: 4,
    shortTitle: 'Presupuesto',
    title: 'Tu presupuesto listo',
    subtitle: 'Revisá la ficha técnica, probala sobre tu mesa en AR o enviala directo por WhatsApp.',
  },
];

interface ConfiguratorPanelProps {
  step: number;
  onStepChange: (nextStep: number) => void;
  config: CakeConfigState;
  onChange: (patch: Partial<CakeConfigState>, highlight?: 'filling1' | 'filling2' | 'layers') => void;
  quote: QuoteSummary;
  onOpenCameraAR: () => void;
}

export function ConfiguratorPanel({
  step,
  onStepChange,
  config,
  onChange,
  quote,
  onOpenCameraAR,
}: ConfiguratorPanelProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isProcessingImg, setIsProcessingImg] = useState(false);
  const [copiedSummary, setCopiedSummary] = useState(false);

  const currentStepDef = WIZARD_STEPS[step];

  // Porcentaje para el fallback CSS --progress en navegadores sin accent-color
  const guestProgressPct =
    ((config.guests - STORE_CONFIG.minGuests) / (STORE_CONFIG.maxGuests - STORE_CONFIG.minGuests)) * 100;

  const handleImageUpload = async (file: File | undefined) => {
    if (!file) return;
    setUploadError(null);
    setIsProcessingImg(true);
    try {
      const placement: CustomImagePlacement = config.customImage?.placement ?? 'top_sheet';
      const adapted = await processUploadedDesignImage(file, placement);
      onChange({
        design: 'diseno_propio',
        customImage: adapted,
      });
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Error al procesar la imagen.');
    } finally {
      setIsProcessingImg(false);
    }
  };

  const handleCopySummary = async () => {
    const msg = buildWhatsAppMessage(config, quote);
    try {
      await navigator.clipboard.writeText(msg);
      setCopiedSummary(true);
      setTimeout(() => setCopiedSummary(false), 2600);
    } catch {
      setCopiedSummary(false);
    }
  };

  const handleSendWhatsApp = () => {
    const msg = buildWhatsAppMessage(config, quote);
    const url = `https://wa.me/${STORE_CONFIG.whatsappNumber}?text=${encodeURIComponent(msg)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  return (
    <aside className="configurator-container flex h-full flex-col border-t border-[#E6DACB] bg-white lg:border-t-0 lg:border-l">
      {/* Stepper superior interactivo */}
      <nav
        aria-label="Pasos del diseñador de torta"
        className="border-b border-[#E6DACB] bg-[#FAF6F0]/80 px-4 py-3 sm:px-6"
      >
        <ol className="grid grid-cols-5 gap-1.5">
          {WIZARD_STEPS.map((s) => {
            const isActive = s.id === step;
            const isDone = s.id < step;
            return (
              <li key={s.id}>
                <button
                  type="button"
                  onClick={() => onStepChange(s.id)}
                  aria-current={isActive ? 'step' : undefined}
                  className={`flex w-full cursor-pointer flex-col items-center gap-1 rounded-xl px-1 py-1.5 text-center transition ${
                    isActive
                      ? 'bg-[#8C3B2B] text-white shadow-sm'
                      : isDone
                        ? 'bg-[#F3E2DC] text-[#8C3B2B] hover:bg-[#ebd3ca]'
                        : 'text-[#68554E] hover:bg-[#F3ECE2]'
                  }`}
                >
                  <span className="flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-bold">
                    {isDone ? <Check className="h-3.5 w-3.5" /> : s.id + 1}
                  </span>
                  <span className="truncate text-[10px] font-semibold sm:text-[11px]">{s.shortTitle}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      {/* Contenido scrollable del paso activo */}
      <div className="custom-scroll flex-1 overflow-y-auto px-4 py-5 sm:px-6">
        <header className="mb-5">
          <p className="mb-1 text-xs font-semibold tracking-wide text-[#8C3B2B] uppercase">
            Paso {step + 1} de {WIZARD_STEPS.length}
          </p>
          <h2 className="heading-hero font-display font-semibold text-[#2B1E1A]">
            {currentStepDef.title}
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-[#68554E] sm:text-sm">
            {currentStepDef.subtitle}
          </p>
        </header>

        {/* ================= PASO 1: INVITADOS Y FORMA ================= */}
        {step === 0 && (
          <div className="space-y-6">
            {/* Cantidad de invitados */}
            <section className="rounded-2xl border border-[#E6DACB] bg-[#FAF6F0] p-4">
              <div className="mb-3 flex items-baseline justify-between">
                <label htmlFor="guests-slider" className="inline-flex items-center gap-2 text-sm font-semibold text-[#2B1E1A]">
                  <Users className="h-4 w-4 text-[#8C3B2B]" />
                  <span>Cantidad de invitados</span>
                </label>
                <div className="text-right">
                  <span className="font-display text-2xl font-bold text-[#8C3B2B]">{config.guests}</span>
                  <span className="ml-1 text-xs font-medium text-[#68554E]">personas</span>
                </div>
              </div>

              <input
                id="guests-slider"
                type="range"
                className="brand-slider"
                min={STORE_CONFIG.minGuests}
                max={STORE_CONFIG.maxGuests}
                step={1}
                value={config.guests}
                style={{ '--progress': `${guestProgressPct}%` } as React.CSSProperties}
                onChange={(e) => onChange({ guests: Number(e.target.value) })}
              />

              <div className="mt-1 flex justify-between text-[11px] text-[#68554E]">
                <span>{STORE_CONFIG.minGuests} pers.</span>
                <span>~{quote.metrics.estimatedWeightKg} kg estimados</span>
                <span>{STORE_CONFIG.maxGuests} pers.</span>
              </div>

              {/* Atajos rápidos */}
              <div className="mt-3.5 flex flex-wrap gap-1.5">
                {STORE_CONFIG.quickGuestPresets.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => onChange({ guests: preset })}
                    className={`cursor-pointer rounded-full px-3 py-1 text-xs font-semibold transition ${
                      config.guests === preset
                        ? 'bg-[#2B1E1A] text-white'
                        : 'border border-[#E6DACB] bg-white text-[#5B4942] hover:border-[#8C3B2B]'
                    }`}
                  >
                    {preset} pers.
                  </button>
                ))}
              </div>
            </section>

            {/* Forma de la torta */}
            <section>
              <h3 className="mb-2.5 text-sm font-semibold text-[#2B1E1A]">Forma de la torta</h3>
              <div className="option-grid-2">
                <button
                  type="button"
                  onClick={() => onChange({ shape: 'round' })}
                  className={`flex cursor-pointer flex-col items-start gap-2 rounded-2xl border-2 p-4 text-left transition ${
                    config.shape === 'round'
                      ? 'border-[#8C3B2B] bg-[#FAF6F0] shadow-sm'
                      : 'border-[#E6DACB] bg-white hover:border-[#C9B7A2]'
                  }`}
                >
                  <div className="flex w-full items-center justify-between">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#F3E2DC] text-[#8C3B2B]">
                      <Circle className="h-5 w-5" />
                    </span>
                    {config.shape === 'round' && (
                      <span className="rounded-full bg-[#8C3B2B] px-2 py-0.5 text-[10px] font-bold text-white">
                        Elegida
                      </span>
                    )}
                  </div>
                  <div>
                    <div className="text-sm font-bold text-[#2B1E1A]">Redonda</div>
                    <div className="text-xs text-[#68554E]">
                      Clásica · Ø {quote.metrics.diameterCm} cm
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => onChange({ shape: 'rectangular' })}
                  className={`flex cursor-pointer flex-col items-start gap-2 rounded-2xl border-2 p-4 text-left transition ${
                    config.shape === 'rectangular'
                      ? 'border-[#8C3B2B] bg-[#FAF6F0] shadow-sm'
                      : 'border-[#E6DACB] bg-white hover:border-[#C9B7A2]'
                  }`}
                >
                  <div className="flex w-full items-center justify-between">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#F3E2DC] text-[#8C3B2B]">
                      <RectangleHorizontal className="h-5 w-5" />
                    </span>
                    {config.shape === 'rectangular' && (
                      <span className="rounded-full bg-[#8C3B2B] px-2 py-0.5 text-[10px] font-bold text-white">
                        Elegida
                      </span>
                    )}
                  </div>
                  <div>
                    <div className="text-sm font-bold text-[#2B1E1A]">Rectangular</div>
                    <div className="text-xs text-[#68554E]">
                      Ideal eventos · {quote.metrics.widthCm}×{quote.metrics.depthCm} cm
                    </div>
                  </div>
                </button>
              </div>
            </section>

            {/* Tarjeta de rendimiento en vivo */}
            <div className="rounded-2xl border border-[#E6DACB] bg-[#FFFDF9] p-3.5 text-xs text-[#5B4942]">
              <strong className="text-[#2B1E1A]">Cálculo pastelero:</strong> Calculamos ~
              {STORE_CONFIG.gramsPerGuest}g por porción para que nadie se quede corto. Para{' '}
              <strong>{config.guests} personas</strong> recomendamos una torta de{' '}
              <strong>{quote.metrics.estimatedWeightKg} kg</strong> ({quote.metrics.dimensionsLabel}).
            </div>
          </div>
        )}

        {/* ================= PASO 2: BIZCOCHUELO Y CAPAS ================= */}
        {step === 1 && (
          <div className="space-y-6">
            {/* Cantidad de capas de relleno */}
            <section>
              <h3 className="mb-2.5 flex items-center gap-2 text-sm font-semibold text-[#2B1E1A]">
                <Layers className="h-4 w-4 text-[#8C3B2B]" />
                <span>¿Cuántas capas de relleno querés?</span>
              </h3>
              <div className="option-grid-2">
                <button
                  type="button"
                  onClick={() => onChange({ layers: 1 }, 'layers')}
                  className={`flex cursor-pointer flex-col gap-2 rounded-2xl border-2 p-4 text-left transition ${
                    config.layers === 1
                      ? 'border-[#8C3B2B] bg-[#FAF6F0] shadow-sm'
                      : 'border-[#E6DACB] bg-white hover:border-[#C9B7A2]'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-display text-lg font-bold text-[#2B1E1A]">1 Capa</span>
                    <span className="rounded-full bg-[#F3ECE2] px-2 py-0.5 text-[11px] font-semibold text-[#5B4942]">
                      Incluido
                    </span>
                  </div>
                  <p className="text-xs text-[#68554E]">
                    Se parte al medio (2 pisos de bizcochuelo + 1 relleno generoso).
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => onChange({ layers: 2 }, 'layers')}
                  className={`flex cursor-pointer flex-col gap-2 rounded-2xl border-2 p-4 text-left transition ${
                    config.layers === 2
                      ? 'border-[#8C3B2B] bg-[#FAF6F0] shadow-sm'
                      : 'border-[#E6DACB] bg-white hover:border-[#C9B7A2]'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-display text-lg font-bold text-[#2B1E1A]">2 Capas</span>
                    <span className="rounded-full bg-[#F3E2DC] px-2 py-0.5 text-[11px] font-semibold text-[#8C3B2B]">
                      +{formatArs(STORE_CONFIG.secondLayerExtraArs)}
                    </span>
                  </div>
                  <p className="text-xs text-[#68554E]">
                    Se parte en 3 pisos de bizcochuelo para combinar 2 rellenos.
                  </p>
                </button>
              </div>
            </section>

            {/* Sabor del bizcochuelo */}
            <section>
              <h3 className="mb-2.5 text-sm font-semibold text-[#2B1E1A]">Sabor del bizcochuelo</h3>
              <div className="option-grid-2">
                {SPONGE_OPTIONS.map((sp) => {
                  const selected = config.sponge === sp.id;
                  return (
                    <button
                      key={sp.id}
                      type="button"
                      onClick={() => onChange({ sponge: sp.id })}
                      className={`flex cursor-pointer flex-col gap-2 rounded-2xl border-2 p-3.5 text-left transition ${
                        selected
                          ? 'border-[#8C3B2B] bg-[#FAF6F0] shadow-sm'
                          : 'border-[#E6DACB] bg-white hover:border-[#C9B7A2]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className="h-7 w-7 rounded-full border border-black/15 shadow-inner"
                          style={{
                            background: sp.secondaryColor
                              ? `linear-gradient(135deg, ${sp.color} 45%, ${sp.secondaryColor} 55%)`
                              : sp.color,
                          }}
                        />
                        <span className="text-[11px] font-semibold text-[#68554E]">
                          {sp.extraPerKgArs === 0 ? 'Incluido' : `+${formatArs(sp.extraPerKgArs)}/kg`}
                        </span>
                      </div>
                      <div>
                        <div className="text-sm font-bold text-[#2B1E1A]">{sp.name}</div>
                        <div className="mt-0.5 text-[11px] leading-snug text-[#68554E]">{sp.description}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          </div>
        )}

        {/* ================= PASO 3: RELLENOS ================= */}
        {step === 2 && (
          <div className="space-y-6">
            {/* Relleno 1 */}
            <section>
              <div className="mb-2.5 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-[#2B1E1A]">
                  {config.layers === 1 ? 'Elegí el relleno central' : 'Relleno Capa 1 (inferior)'}
                </h3>
                <span className="rounded-full bg-[#F3ECE2] px-2.5 py-0.5 text-[11px] font-semibold text-[#5B4942]">
                  Visible en 3D
                </span>
              </div>

              <div className="grid grid-cols-1 gap-2.5">
                {FILLING_OPTIONS.map((f) => {
                  const selected = config.filling1 === f.id;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => onChange({ filling1: f.id }, 'filling1')}
                      className={`flex cursor-pointer items-center gap-3 rounded-2xl border-2 p-3 text-left transition ${
                        selected
                          ? 'border-[#8C3B2B] bg-[#FAF6F0] shadow-sm'
                          : 'border-[#E6DACB] bg-white hover:border-[#C9B7A2]'
                      }`}
                    >
                      <span
                        className="h-9 w-9 shrink-0 rounded-xl border border-black/15 shadow-inner"
                        style={{
                          background: f.accentColor
                            ? `radial-gradient(circle at 30% 30%, ${f.accentColor} 0%, ${f.color} 68%)`
                            : f.color,
                        }}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-sm font-bold text-[#2B1E1A]">{f.name}</span>
                          {f.badge && (
                            <span className="rounded-full bg-[#F3E2DC] px-2 py-0.5 text-[10px] font-bold text-[#8C3B2B]">
                              {f.badge}
                            </span>
                          )}
                        </div>
                        <p className="truncate text-xs text-[#68554E]">{f.description}</p>
                      </div>
                      <span className="shrink-0 text-xs font-semibold text-[#5B4942]">
                        {f.extraArs === 0 ? 'Incluido' : `+${formatArs(f.extraArs)}`}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Relleno 2 (solo si eligió 2 capas) */}
            {config.layers === 2 && (
              <section className="border-t border-[#E6DACB] pt-5">
                <div className="mb-2.5 flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-[#2B1E1A]">Relleno Capa 2 (superior)</h3>
                  <span className="rounded-full bg-[#F3E2DC] px-2.5 py-0.5 text-[11px] font-semibold text-[#8C3B2B]">
                    2ª capa
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-2.5">
                  {FILLING_OPTIONS.map((f) => {
                    const selected = config.filling2 === f.id;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => onChange({ filling2: f.id }, 'filling2')}
                        className={`flex cursor-pointer items-center gap-3 rounded-2xl border-2 p-3 text-left transition ${
                          selected
                            ? 'border-[#8C3B2B] bg-[#FAF6F0] shadow-sm'
                            : 'border-[#E6DACB] bg-white hover:border-[#C9B7A2]'
                        }`}
                      >
                        <span
                          className="h-9 w-9 shrink-0 rounded-xl border border-black/15 shadow-inner"
                          style={{
                            background: f.accentColor
                              ? `radial-gradient(circle at 30% 30%, ${f.accentColor} 0%, ${f.color} 68%)`
                              : f.color,
                          }}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-bold text-[#2B1E1A]">{f.name}</div>
                          <p className="truncate text-xs text-[#68554E]">{f.description}</p>
                        </div>
                        <span className="shrink-0 text-xs font-semibold text-[#5B4942]">
                          {f.extraArs === 0 ? 'Incluido' : `+${formatArs(f.extraArs)}`}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}
          </div>
        )}

        {/* ================= PASO 4: DISEÑO EXTERIOR ================= */}
        {step === 3 && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3">
              {DESIGN_PRESETS.map((preset) => {
                const selected = config.design === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onChange({ design: preset.id })}
                    className={`flex cursor-pointer items-start gap-3.5 rounded-2xl border-2 p-3.5 text-left transition ${
                      selected
                        ? 'border-[#8C3B2B] bg-[#FAF6F0] shadow-sm'
                        : 'border-[#E6DACB] bg-white hover:border-[#C9B7A2]'
                    }`}
                  >
                    <div
                      className="flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-xl border border-black/10 shadow-inner"
                      style={{ background: preset.previewGradient }}
                    >
                      {preset.id === 'diseno_propio' ? (
                        <Upload className="h-5 w-5 text-[#2B1E1A]" />
                      ) : (
                        <div className="flex -space-x-1">
                          {preset.previewSwatches.map((hex) => (
                            <span
                              key={hex}
                              className="h-3.5 w-3.5 rounded-full border border-white/80"
                              style={{ backgroundColor: hex }}
                            />
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-1">
                        <span className="text-sm font-bold text-[#2B1E1A]">{preset.name}</span>
                        <span className="text-xs font-bold text-[#8C3B2B]">
                          +{formatArs(preset.extraArs)}
                        </span>
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[11px] font-medium text-[#7C5A4C]">
                        <span>{preset.subtitle}</span>
                        {preset.tag && (
                          <span className="rounded-full bg-[#F3E2DC] px-2 py-0.5 text-[10px] font-bold text-[#8C3B2B]">
                            {preset.tag}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs leading-snug text-[#68554E]">{preset.description}</p>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Sub-controles: Diseño Liso Personalizable */}
            {config.design === 'liso_personalizado' && (
              <div className="space-y-4 rounded-2xl border border-[#E6DACB] bg-[#FAF6F0] p-4">
                <div>
                  <div className="mb-2 flex items-center justify-between text-xs font-semibold text-[#2B1E1A]">
                    <span className="inline-flex items-center gap-1.5">
                      <Palette className="h-3.5 w-3.5 text-[#8C3B2B]" /> Color de cobertura
                    </span>
                    <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-[#68554E]">
                      <span>Personalizado:</span>
                      <input
                        type="color"
                        value={config.customBaseColor}
                        onChange={(e) => onChange({ customBaseColor: e.target.value })}
                        className="h-6 w-6 cursor-pointer rounded border border-[#D5C6B4] bg-transparent p-0"
                      />
                    </label>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {CUSTOM_COLOR_SWATCHES.map((sw) => (
                      <button
                        key={sw.hex}
                        type="button"
                        onClick={() => onChange({ customBaseColor: sw.hex })}
                        title={sw.name}
                        className={`h-8 w-8 cursor-pointer rounded-full border-2 transition ${
                          config.customBaseColor.toLowerCase() === sw.hex.toLowerCase()
                            ? 'scale-110 border-[#8C3B2B] ring-2 ring-[#8C3B2B]/30'
                            : 'border-white shadow-sm'
                        }`}
                        style={{ backgroundColor: sw.hex }}
                      />
                    ))}
                  </div>
                </div>

                <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-[#E6DACB] bg-white px-3.5 py-2.5">
                  <div>
                    <div className="text-xs font-bold text-[#2B1E1A]">Agregar Drip de Chocolate</div>
                    <div className="text-[11px] text-[#68554E]">
                      Baño brillante chorreado (+{formatArs(STORE_CONFIG.dripExtraArs)})
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={config.hasChocolateDrip}
                    onChange={(e) => onChange({ hasChocolateDrip: e.target.checked })}
                    className="h-5 w-5 cursor-pointer"
                  />
                </label>
              </div>
            )}

            {/* Sub-controles: Diseño Propio Subido + Adaptación automática */}
            {config.design === 'diseno_propio' && (
              <div className="space-y-4 rounded-2xl border-2 border-dashed border-[#C99A4E] bg-[#FFFDF9] p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h4 className="inline-flex items-center gap-1.5 text-sm font-bold text-[#2B1E1A]">
                      <Wand2 className="h-4 w-4 text-[#8C3B2B]" />
                      <span>Adaptador automático de imagen</span>
                    </h4>
                    <p className="mt-0.5 text-xs text-[#68554E]">
                      Subí una foto, ilustración o torta de referencia: detectamos los colores dominantes y la
                      adaptamos al 3D al instante.
                    </p>
                  </div>
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => handleImageUpload(e.target.files?.[0])}
                />

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isProcessingImg}
                  className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#2B1E1A] px-4 py-3 text-xs font-semibold text-white transition hover:bg-[#8C3B2B] disabled:opacity-60"
                >
                  <Upload className="h-4 w-4" />
                  <span>
                    {isProcessingImg
                      ? 'Analizando colores...'
                      : config.customImage
                        ? `Cambiar imagen (${config.customImage.fileName})`
                        : 'Subir foto o diseño desde tu dispositivo'}
                  </span>
                </button>

                {uploadError && <p className="text-xs font-medium text-red-700">{uploadError}</p>}

                {config.customImage && (
                  <div className="space-y-3 border-t border-[#E6DACB] pt-3">
                    <div className="flex items-center gap-3">
                      <img
                        src={config.customImage.dataUrl}
                        alt="Vista previa del diseño subido"
                        className="h-14 w-14 rounded-xl border border-[#E6DACB] object-cover"
                      />
                      <div className="flex-1 text-xs">
                        <div className="font-semibold text-[#2B1E1A]">Paleta extraída automáticamente</div>
                        <div className="mt-1.5 flex items-center gap-2">
                          <label className="flex items-center gap-1 text-[11px] text-[#68554E]">
                            <input
                              type="color"
                              value={config.customImage.primaryColor}
                              onChange={(e) =>
                                onChange({
                                  customImage: { ...config.customImage!, primaryColor: e.target.value },
                                })
                              }
                              className="h-6 w-6 cursor-pointer rounded border border-[#D5C6B4]"
                            />
                            Base
                          </label>
                          <label className="flex items-center gap-1 text-[11px] text-[#68554E]">
                            <input
                              type="color"
                              value={config.customImage.secondaryColor}
                              onChange={(e) =>
                                onChange({
                                  customImage: { ...config.customImage!, secondaryColor: e.target.value },
                                })
                              }
                              className="h-6 w-6 cursor-pointer rounded border border-[#D5C6B4]"
                            />
                            Borde
                          </label>
                          <label className="flex items-center gap-1 text-[11px] text-[#68554E]">
                            <input
                              type="color"
                              value={config.customImage.accentColor}
                              onChange={(e) =>
                                onChange({
                                  customImage: { ...config.customImage!, accentColor: e.target.value },
                                })
                              }
                              className="h-6 w-6 cursor-pointer rounded border border-[#D5C6B4]"
                            />
                            Acento
                          </label>
                        </div>
                      </div>
                    </div>

                    {/* Modo de aplicación sobre la torta 3D */}
                    <div>
                      <div className="mb-1.5 text-xs font-semibold text-[#2B1E1A]">
                        ¿Cómo aplicamos la imagen en la torta?
                      </div>
                      <div className="grid grid-cols-3 gap-1.5">
                        {(
                          [
                            { id: 'top_sheet', label: 'Lámina arriba' },
                            { id: 'side_wrap', label: 'Envolvente' },
                            { id: 'palette_only', label: 'Solo paleta' },
                          ] as const
                        ).map((mode) => (
                          <button
                            key={mode.id}
                            type="button"
                            onClick={() =>
                              onChange({
                                customImage: { ...config.customImage!, placement: mode.id },
                              })
                            }
                            className={`cursor-pointer rounded-xl border px-2 py-2 text-[11px] font-semibold transition ${
                              config.customImage?.placement === mode.id
                                ? 'border-[#8C3B2B] bg-[#8C3B2B] text-white'
                                : 'border-[#E6DACB] bg-white text-[#5B4942] hover:bg-[#F3ECE2]'
                            }`}
                          >
                            {mode.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* ================= PASO 5: PRESUPUESTO Y WHATSAPP ================= */}
        {step === 4 && (
          <div className="space-y-5">
            {/* Ficha técnica de la torta */}
            <section className="rounded-2xl border border-[#E6DACB] bg-[#FAF6F0] p-4">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="font-display text-base font-semibold text-[#2B1E1A]">Ficha técnica</h3>
                <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#8C3B2B] shadow-xs">
                  {quote.metrics.guests} porciones
                </span>
              </div>

              <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs">
                <div>
                  <dt className="text-[#68554E]">Medidas reales</dt>
                  <dd className="font-semibold text-[#2B1E1A]">{quote.metrics.dimensionsLabel}</dd>
                </div>
                <div>
                  <dt className="text-[#68554E]">Peso estimado</dt>
                  <dd className="font-semibold text-[#2B1E1A]">~{quote.metrics.estimatedWeightKg} kg</dd>
                </div>
                <div>
                  <dt className="text-[#68554E]">Bizcochuelo</dt>
                  <dd className="font-semibold text-[#2B1E1A]">
                    {SPONGE_OPTIONS.find((s) => s.id === config.sponge)?.name}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#68554E]">Capas y rellenos</dt>
                  <dd className="font-semibold text-[#2B1E1A]">
                    {FILLING_OPTIONS.find((f) => f.id === config.filling1)?.shortName}
                    {config.layers === 2
                      ? ` + ${FILLING_OPTIONS.find((f) => f.id === config.filling2)?.shortName}`
                      : ''}
                  </dd>
                </div>
              </dl>
            </section>

            {/* Desglose del presupuesto */}
            <section className="rounded-2xl border border-[#E6DACB] bg-white p-4">
              <h3 className="mb-3 font-display text-base font-semibold text-[#2B1E1A]">
                Desglose estimado ({STORE_CONFIG.currencyCode})
              </h3>
              <ul className="space-y-2 text-xs">
                {quote.breakdown.map((item, idx) => (
                  <li key={idx} className="flex items-start justify-between gap-3">
                    <div>
                      <div className="font-medium text-[#2B1E1A]">{item.label}</div>
                      {item.detail && <div className="text-[11px] text-[#68554E]">{item.detail}</div>}
                    </div>
                    <span className="shrink-0 font-semibold text-[#2B1E1A]">
                      {formatArs(item.amountArs)}
                    </span>
                  </li>
                ))}
              </ul>

              <div className="mt-3.5 flex items-baseline justify-between border-t border-[#E6DACB] pt-3">
                <div>
                  <div className="text-xs font-semibold text-[#68554E]">Total estimado</div>
                  <div className="text-[11px] text-[#8C3B2B]">
                    ~{formatArs(quote.pricePerGuestArs)} por invitado
                  </div>
                </div>
                <div className="price-display font-display font-bold text-[#2B1E1A]">
                  {formatArs(quote.totalArs)}
                </div>
              </div>
            </section>

            {/* Datos opcionales para WhatsApp */}
            <section className="space-y-3 rounded-2xl border border-[#E6DACB] bg-[#FFFDF9] p-4">
              <h3 className="text-xs font-semibold tracking-wide text-[#68554E] uppercase">
                Datos opcionales para tu consulta
              </h3>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <label className="block text-xs">
                  <span className="mb-1 block font-medium text-[#2B1E1A]">Tu nombre</span>
                  <input
                    type="text"
                    placeholder="Ej. Sofía"
                    value={config.customerName}
                    onChange={(e) => onChange({ customerName: e.target.value })}
                    className="w-full rounded-xl border border-[#D5C6B4] bg-white px-3 py-2 text-xs text-[#2B1E1A] outline-none focus:border-[#8C3B2B]"
                  />
                </label>
                <label className="block text-xs">
                  <span className="mb-1 block font-medium text-[#2B1E1A]">Fecha del evento</span>
                  <input
                    type="date"
                    value={config.eventDate}
                    onChange={(e) => onChange({ eventDate: e.target.value })}
                    className="w-full rounded-xl border border-[#D5C6B4] bg-white px-3 py-2 text-xs text-[#2B1E1A] outline-none focus:border-[#8C3B2B]"
                  />
                </label>
              </div>
              <label className="block text-xs">
                <span className="mb-1 block font-medium text-[#2B1E1A]">Dedicatoria o nota especial</span>
                <input
                  type="text"
                  placeholder="Ej. ¡Feliz Cumple Martina! / Sin frutos secos"
                  value={config.dedication}
                  onChange={(e) => onChange({ dedication: e.target.value })}
                  className="w-full rounded-xl border border-[#D5C6B4] bg-white px-3 py-2 text-xs text-[#2B1E1A] outline-none focus:border-[#8C3B2B]"
                />
              </label>
            </section>

            {/* Acciones principales */}
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={handleSendWhatsApp}
                className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#1E8E4A] px-5 py-3.5 text-sm font-bold text-white shadow-md transition hover:bg-[#17773D] active:scale-[0.99]"
              >
                <MessageCircle className="h-5 w-5" />
                <span>Enviar presupuesto por WhatsApp</span>
              </button>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={onOpenCameraAR}
                  className="flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[#2B1E1A] bg-[#2B1E1A] px-3 py-2.5 text-xs font-semibold text-white transition hover:bg-[#8C3B2B] hover:border-[#8C3B2B]"
                >
                  <Camera className="h-4 w-4" />
                  <span>Ver en tu mesa (AR)</span>
                </button>

                <button
                  type="button"
                  onClick={handleCopySummary}
                  className="flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[#D5C6B4] bg-white px-3 py-2.5 text-xs font-semibold text-[#2B1E1A] transition hover:bg-[#FAF6F0]"
                >
                  {copiedSummary ? (
                    <>
                      <Check className="h-4 w-4 text-[#1E8E4A]" />
                      <span>¡Copiado!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4" />
                      <span>Copiar resumen</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Footer fijo con precio en vivo y navegación */}
      <div className="border-t border-[#E6DACB] bg-[#FAF6F0] px-4 py-3.5 sm:px-6">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[11px] font-medium text-[#68554E]">Presupuesto estimado</div>
            <div className="flex flex-wrap items-baseline gap-x-1.5">
              <span className="whitespace-nowrap font-display text-xl font-bold text-[#2B1E1A]">
                {formatArs(quote.totalArs)}
              </span>
              <span className="whitespace-nowrap text-[11px] text-[#68554E]">
                ({formatArs(quote.pricePerGuestArs)}/pers.)
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {step > 0 && (
              <button
                type="button"
                onClick={() => onStepChange(step - 1)}
                className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-[#D5C6B4] bg-white px-3 py-2.5 text-xs font-semibold text-[#2B1E1A] transition hover:bg-[#F3ECE2]"
              >
                <ChevronLeft className="h-4 w-4" />
                <span>Atrás</span>
              </button>
            )}

            {step < WIZARD_STEPS.length - 1 ? (
              <button
                type="button"
                onClick={() => onStepChange(step + 1)}
                className="inline-flex cursor-pointer items-center gap-1 rounded-xl bg-[#8C3B2B] px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-[#722E20] active:scale-95"
              >
                <span>Siguiente</span>
                <ChevronRight className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSendWhatsApp}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#1E8E4A] px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-[#17773D]"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Pedir</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </aside>
  );
}
