import { useEffect, useMemo, useState } from 'react';
import { CakeSlice, Sparkles } from 'lucide-react';
import {
  calculateQuote,
  INITIAL_CAKE_STATE,
  STORE_CONFIG,
  type CakeConfigState,
} from './config/cakeConfig';
import { CakeViewport3D, type CakeViewMode } from './components/CakeViewport3D';
import { ConfiguratorPanel } from './components/ConfiguratorPanel';
import { CameraARModal } from './components/CameraARModal';

export function App() {
  const [step, setStep] = useState(0);
  const [config, setConfig] = useState<CakeConfigState>(INITIAL_CAKE_STATE);
  const [viewMode, setViewMode] = useState<CakeViewMode>('whole');
  const [highlightRole, setHighlightRole] = useState<'filling1' | 'filling2' | 'layers' | null>(null);
  const [arModalOpen, setArModalOpen] = useState(false);
  const [customImageEl, setCustomImageEl] = useState<HTMLImageElement | null>(null);

  const quote = useMemo(() => calculateQuote(config), [config]);

  useEffect(() => {
    const dataUrl = config.customImage?.dataUrl;
    if (!dataUrl) {
      setCustomImageEl(null);
      return;
    }
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (!cancelled) setCustomImageEl(img);
    };
    img.src = dataUrl;
    return () => {
      cancelled = true;
    };
  }, [config.customImage?.dataUrl]);

  // Sincronización inteligente del flujo 3D:
  // - Paso 1 (Tamaño): torta entera para apreciar volumen real
  // - Paso 2 (Capas) y Paso 3 (Rellenos): capas abiertas para ver bizcochuelos y rellenos fotográficos
  // - Paso 4 (Diseño) y Paso 5 (Presupuesto): torta entera (el usuario puede alternar a "Porción cortada" o "Capas" cuando quiera)
  const handleStepChange = (nextStep: number) => {
    setStep(nextStep);
    if (nextStep === 1 || nextStep === 2) {
      setViewMode('exploded');
    } else {
      setViewMode('whole');
    }
  };

  const handleConfigChange = (
    patch: Partial<CakeConfigState>,
    highlight?: 'filling1' | 'filling2' | 'layers'
  ) => {
    setConfig((prev) => ({ ...prev, ...patch }));
    if (highlight) {
      setHighlightRole(highlight);
      if (viewMode === 'whole') {
        setViewMode('exploded');
      }
    }
  };

  return (
    <div className="app-shell flex flex-col bg-[#FAF6F0]">
      {/* Barra superior minimalista de marca */}
      <header className="flex shrink-0 items-center justify-between border-b border-[#E6DACB] bg-white/90 px-4 py-2.5 backdrop-blur-md sm:px-6">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#8C3B2B] text-[#FAF6F0] shadow-xs">
            <CakeSlice className="h-5 w-5" />
          </span>
          <div>
            <h1 className="font-display text-base font-bold leading-tight text-[#2B1E1A] sm:text-lg">
              {STORE_CONFIG.brandName}
            </h1>
            <p className="text-[11px] font-medium text-[#68554E]">{STORE_CONFIG.tagline}</p>
          </div>
        </div>

        <div className="hidden items-center gap-2 rounded-full border border-[#E6DACB] bg-[#FAF6F0] px-3 py-1 text-xs font-medium text-[#5B4942] sm:flex">
          <Sparkles className="h-3.5 w-3.5 text-[#C99A4E]" />
          <span>Tocá y girá la torta en 3D · Probá la vista &quot;Porción cortada&quot;</span>
        </div>
      </header>

      {/* Layout dividido responsivo */}
      <main className="grid flex-1 grid-cols-1 lg:min-h-0 lg:grid-cols-[1.25fr_0.95fr] xl:grid-cols-[1.35fr_0.9fr]">
        <section
          aria-label="Escenario 3D de la torta"
          className="relative h-[46dvh] min-h-[320px] lg:h-full lg:min-h-0"
        >
          <CakeViewport3D
            config={config}
            customImageEl={customImageEl}
            viewMode={viewMode}
            onChangeViewMode={setViewMode}
            onOpenCameraAR={() => setArModalOpen(true)}
            highlightRole={highlightRole}
          />
        </section>

        <section aria-label="Configurador y presupuesto" className="lg:min-h-0">
          <ConfiguratorPanel
            step={step}
            onStepChange={handleStepChange}
            config={config}
            onChange={handleConfigChange}
            quote={quote}
            onOpenCameraAR={() => setArModalOpen(true)}
          />
        </section>
      </main>

      {/* Modal nativo <dialog> para Filtro Cámara en vivo + AR Nativo */}
      <CameraARModal
        open={arModalOpen}
        onClose={() => setArModalOpen(false)}
        config={config}
        customImageEl={customImageEl}
      />
    </div>
  );
}

export default App;
