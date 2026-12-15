import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { CakeSlice, Camera, Eye, Layers, RotateCw, Ruler, Sparkles } from 'lucide-react';
import {
  calculateCakeMetrics,
  FILLING_OPTIONS,
  SPONGE_OPTIONS,
  type CakeConfigState,
} from '../config/cakeConfig';
import { createBakeryStudioEnvMap } from '../three/bakeryEnvironment';
import { preloadBakeryModels } from '../three/bakeryAssets';
import { buildCakeRig, type CakeRig } from '../three/buildCake';
import { preloadAllPhotoTextures } from '../three/textures';
import { buildTableStage, type TableStageRig, type TableStyleId } from '../three/tableEnvironment';

export type CakeViewMode = 'whole' | 'cutaway' | 'exploded';

interface CakeViewport3DProps {
  config: CakeConfigState;
  customImageEl: HTMLImageElement | null;
  viewMode: CakeViewMode;
  onChangeViewMode: (mode: CakeViewMode) => void;
  onOpenCameraAR: () => void;
  highlightRole: 'filling1' | 'filling2' | 'layers' | null;
}

type CameraPreset = 'classic' | 'top' | 'side';

const TABLE_STYLE_OPTIONS: Array<{ id: TableStyleId; label: string; swatch: string }> = [
  { id: 'wood', label: 'Madera', swatch: '#C29A72' },
  { id: 'marble', label: 'Mármol', swatch: '#EAE6E1' },
  { id: 'linen', label: 'Mantel', swatch: '#EAE1D2' },
];

export function CakeViewport3D({
  config,
  customImageEl,
  viewMode,
  onChangeViewMode,
  onOpenCameraAR,
  highlightRole,
}: CakeViewport3DProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [autoRotate, setAutoRotate] = useState(true);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('classic');
  const [tableStyle, setTableStyle] = useState<TableStyleId>('wood');
  const [showScaleProps, setShowScaleProps] = useState(true);
  const [texturesVersion, setTexturesVersion] = useState(0);

  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const rigRef = useRef<CakeRig | null>(null);
  const tableStageRef = useRef<TableStageRig | null>(null);
  const viewModeRef = useRef<CakeViewMode>(viewMode);
  const explodeProgressRef = useRef(viewMode === 'exploded' ? 1 : 0);
  const sliceSlideProgressRef = useRef(viewMode === 'cutaway' ? 1 : 0);
  const autoRotateRef = useRef(autoRotate);
  const desiredCamPosRef = useRef<THREE.Vector3 | null>(null);
  const desiredTargetRef = useRef<THREE.Vector3 | null>(null);
  const pulseTimerRef = useRef<{ role: string | null; progress: number }>({
    role: null,
    progress: 0,
  });

  const metrics = calculateCakeMetrics(config);
  const sponge = SPONGE_OPTIONS.find((s) => s.id === config.sponge);
  const filling1 = FILLING_OPTIONS.find((f) => f.id === config.filling1);
  const filling2 = FILLING_OPTIONS.find((f) => f.id === config.filling2);

  useEffect(() => {
    let active = true;
    Promise.all([preloadAllPhotoTextures(), preloadBakeryModels()]).then(() => {
      if (active) setTexturesVersion((v) => v + 1);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    viewModeRef.current = viewMode;
    if (viewMode === 'cutaway' && rigRef.current) {
      const h = rigRef.current.cakeHeight;
      const r = rigRef.current.cakeRadiusOrHalfWidth;
      const dist = Math.max(4.6, r * 4.3 + 1.5);
      desiredCamPosRef.current = new THREE.Vector3(dist * 0.68, h + dist * 0.4, dist * 0.85);
      desiredTargetRef.current = new THREE.Vector3(0.08, h * 0.52, 0.08);
    }
  }, [viewMode]);

  useEffect(() => {
    autoRotateRef.current = autoRotate;
    if (controlsRef.current) {
      controlsRef.current.autoRotate = autoRotate;
    }
  }, [autoRotate]);

  useEffect(() => {
    tableStageRef.current?.setTableStyle(tableStyle);
  }, [tableStyle]);

  useEffect(() => {
    const r = rigRef.current?.cakeRadiusOrHalfWidth ?? 1.0;
    tableStageRef.current?.updateLayout(r, showScaleProps);
  }, [showScaleProps, config.guests, config.shape]);

  useEffect(() => {
    if (highlightRole) {
      pulseTimerRef.current = { role: highlightRole, progress: 1 };
    }
  }, [highlightRole, config.filling1, config.filling2, config.layers]);

  // Inicializar escena WebGL + mesa de comedor real + iluminación natural de ventana
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#FCF6EE');
    // Niebla suave alejada para no lavar el primer plano y fundir el borde lejano de la mesa
    scene.fog = new THREE.Fog('#FCF6EE', 11.5, 20.5);
    sceneRef.current = scene;

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 300);
    const pixelRatio = Math.min(window.devicePixelRatio, 2);

    // Lente editorial de fotografía gastronómica (26°) con near/far ajustados para alta precisión de profundidad en GTAO
    const camera = new THREE.PerspectiveCamera(26, width / height, 0.25, 28);
    camera.position.set(5.95, 4.05, 6.95);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.AgXToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(renderer.domElement);

    // Entorno HDRI de estudio pastelero (ventana natural difusa, relleno frío, softbox cenital y contraluz)
    const envRT = createBakeryStudioEnvMap(renderer);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.72;

    // Iluminación natural de pastelería calibrada con AgX + GTAO (contraste limpio sin lavar los cremas)
    const hemiLight = new THREE.HemisphereLight('#FFFBF5', '#C2A384', 0.62);
    hemiLight.position.set(0, 8, 0);
    scene.add(hemiLight);

    const windowSunLight = new THREE.DirectionalLight('#FFF3E2', 1.75);
    windowSunLight.position.set(5.4, 7.4, 4.8);
    windowSunLight.castShadow = true;
    windowSunLight.shadow.mapSize.set(2048, 2048);
    windowSunLight.shadow.camera.near = 1;
    windowSunLight.shadow.camera.far = 22;
    const d = 5.5;
    windowSunLight.shadow.camera.left = -d;
    windowSunLight.shadow.camera.right = d;
    windowSunLight.shadow.camera.top = d;
    windowSunLight.shadow.camera.bottom = -d;
    windowSunLight.shadow.bias = -0.0002;
    windowSunLight.shadow.normalBias = 0.014;
    windowSunLight.shadow.radius = 3.2;
    scene.add(windowSunLight);

    // Luz de relleno fría sutil (cielo por ventana opuesta)
    const skyFillLight = new THREE.DirectionalLight('#DCEBFF', 0.38);
    skyFillLight.position.set(-5.5, 4.0, -3.0);
    scene.add(skyFillLight);

    // Contraluz cálido para separar los bordes de las rosetas, frutas y mariposas
    const rimLight = new THREE.DirectionalLight('#FFE4C4', 0.68);
    rimLight.position.set(-1.5, 4.2, -5.8);
    scene.add(rimLight);

    // Mesa real + objetos de referencia de escala (copa, plato de postre, tenedor, taza)
    const tableStage = buildTableStage('wood');
    scene.add(tableStage.group);
    tableStageRef.current = tableStage;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.enablePan = false;
    controls.minDistance = 2.6;
    controls.maxDistance = 12.5;
    controls.minPolarAngle = 0.14;
    controls.maxPolarAngle = Math.PI / 2 - 0.06;
    controls.target.set(0.05, 0.48, 0);
    controls.autoRotate = autoRotateRef.current;
    controls.autoRotateSpeed = 0.65;
    controlsRef.current = controls;

    // Post-procesado: MSAA + GTAO (oclusión de contacto real en rosetas, frutas y base) + OutputPass (AgX + sRGB)
    const composerTarget = new THREE.WebGLRenderTarget(width, height, {
      type: THREE.HalfFloatType,
      samples: 4,
    });
    const composer = new EffectComposer(renderer, composerTarget);
    composer.setPixelRatio(pixelRatio);
    composer.setSize(width, height);

    const renderPass = new RenderPass(scene, camera);
    composer.addPass(renderPass);

    const gtaoPass = new GTAOPass(scene, camera, width, height);
    gtaoPass.output = GTAOPass.OUTPUT.Default;
    gtaoPass.blendIntensity = 0.56;
    gtaoPass.updateGtaoMaterial({
      radius: 0.22,
      distanceExponent: 1.35,
      thickness: 0.85,
      distanceFallOff: 1.0,
      scale: 1.0,
      samples: 16,
    });
    gtaoPass.updatePdMaterial({
      lumaPhi: 10,
      depthPhi: 2,
      normalPhi: 3,
      radius: 6,
      rings: 2,
      samples: 16,
    });

    // Ocultar planos transparentes/alphaTest y vidrio en el G-buffer de GTAO para evitar artefactos cuadrados
    const originalGtaoRender = gtaoPass.render.bind(gtaoPass);
    gtaoPass.render = (ren, writeBuf, readBuf, deltaTime, maskActive) => {
      const hiddenForAO: THREE.Object3D[] = [];
      scene.traverse((obj) => {
        if (obj.visible && obj.userData.skipAO) {
          obj.visible = false;
          hiddenForAO.push(obj);
        }
      });
      try {
        originalGtaoRender(ren, writeBuf, readBuf, deltaTime, maskActive);
      } finally {
        for (const obj of hiddenForAO) {
          obj.visible = true;
        }
      }
    };
    composer.addPass(gtaoPass);

    const outputPass = new OutputPass();
    composer.addPass(outputPass);

    const onControlStart = () => {
      desiredCamPosRef.current = null;
      desiredTargetRef.current = null;
    };
    controls.addEventListener('start', onControlStart);

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(entry.contentRect.width, 200);
        const h = Math.max(entry.contentRect.height, 200);
        const pr = Math.min(window.devicePixelRatio, 2);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setPixelRatio(pr);
        renderer.setSize(w, h);
        composer.setPixelRatio(pr);
        composer.setSize(w, h);
      }
    });
    resizeObserver.observe(container);

    let rafId = 0;
    const clock = new THREE.Clock();

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.05);

      const mode = viewModeRef.current;
      const targetEx = mode === 'exploded' ? 1 : 0;
      const targetSlice = mode === 'cutaway' ? 1 : 0;

      explodeProgressRef.current += (targetEx - explodeProgressRef.current) * Math.min(1, dt * 7.5);
      sliceSlideProgressRef.current +=
        (targetSlice - sliceSlideProgressRef.current) * Math.min(1, dt * 6.5);

      const ex = explodeProgressRef.current;
      const sl = sliceSlideProgressRef.current;

      const rig = rigRef.current;
      if (rig) {
        const curScale = rig.root.scale.x;
        const nextScale = curScale + (1 - curScale) * Math.min(1, dt * 10);
        rig.root.scale.setScalar(nextScale);

        if (pulseTimerRef.current.progress > 0.001) {
          pulseTimerRef.current.progress = Math.max(0, pulseTimerRef.current.progress - dt * 2.6);
        }

        if (mode === 'cutaway') {
          rig.cutawayGroup.visible = true;
          rig.interiorGroup.visible = false;
          rig.exteriorGroup.visible = false;

          const easeSl = sl * sl * (3 - 2 * sl);
          const slideDist = 0.34 * easeSl;
          rig.cutSliceGroup.position.set(
            rig.cutSliceDir.x * slideDist,
            0,
            rig.cutSliceDir.z * slideDist
          );
        } else {
          rig.cutawayGroup.visible = false;
          const showInterior = ex > 0.06;
          rig.interiorGroup.visible = showInterior;
          rig.exteriorGroup.visible = !showInterior;

          if (!showInterior) {
            rig.exteriorGroup.position.y = ex * 0.4;
          }

          for (const tier of rig.tiers) {
            const smoothEx = ex * ex * (3 - 2 * ex);
            tier.group.position.y = tier.baseY + tier.explodeOffset * smoothEx;

            let scaleBoost = 1;
            if (
              pulseTimerRef.current.progress > 0 &&
              (pulseTimerRef.current.role === tier.role || pulseTimerRef.current.role === 'layers')
            ) {
              scaleBoost = 1 + Math.sin(pulseTimerRef.current.progress * Math.PI) * 0.065;
            }
            tier.group.scale.set(scaleBoost, 1, scaleBoost);
          }
        }

        const idealTargetY = rig.cakeHeight * 0.5 + ex * (rig.tiers.length * 0.14);
        if (!desiredTargetRef.current) {
          controls.target.y += (idealTargetY - controls.target.y) * Math.min(1, dt * 5);
        }
      }

      if (desiredCamPosRef.current && desiredTargetRef.current) {
        camera.position.lerp(desiredCamPosRef.current, Math.min(1, dt * 6));
        controls.target.lerp(desiredTargetRef.current, Math.min(1, dt * 6));
        if (camera.position.distanceTo(desiredCamPosRef.current) < 0.04) {
          desiredCamPosRef.current = null;
          desiredTargetRef.current = null;
        }
      }

      controls.update();
      composer.render();
    };

    animate();

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      controls.removeEventListener('start', onControlStart);
      controls.dispose();
      gtaoPass.dispose();
      outputPass.dispose();
      composer.dispose();
      envRT.dispose();
      tableStage.dispose();
      tableStageRef.current = null;
      if (rigRef.current) {
        scene.remove(rigRef.current.root);
        rigRef.current.dispose();
        rigRef.current = null;
      }
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Reconstruir el rig 3D y reacomodar los objetos de escala real en la mesa
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;

    const prevRotY = rigRef.current?.root.rotation.y ?? 0;
    if (rigRef.current) {
      scene.remove(rigRef.current.root);
      rigRef.current.dispose();
    }

    const newRig = buildCakeRig(config, customImageEl);
    newRig.root.rotation.y = prevRotY;
    newRig.root.scale.setScalar(0.97);
    scene.add(newRig.root);
    rigRef.current = newRig;

    tableStageRef.current?.updateLayout(newRig.cakeRadiusOrHalfWidth, showScaleProps);
  }, [
    config.guests,
    config.shape,
    config.sponge,
    config.layers,
    config.filling1,
    config.filling2,
    config.design,
    config.customBaseColor,
    config.customAccentColor,
    config.hasChocolateDrip,
    config.customImage,
    config.dedication,
    customImageEl,
    texturesVersion,
    showScaleProps,
  ]);

  const applyCameraPreset = (preset: CameraPreset) => {
    setCameraPreset(preset);
    const rig = rigRef.current;
    const h = rig?.cakeHeight ?? 1.1;
    const r = rig?.cakeRadiusOrHalfWidth ?? 1.1;
    const extraForProps = showScaleProps ? 0.85 : 0;
    const dist = Math.max(4.5, r * 4.2 + 1.55 + extraForProps);
    const isExp = viewMode === 'exploded';

    if (preset === 'classic') {
      desiredCamPosRef.current = new THREE.Vector3(dist * 0.72, h + dist * 0.4, dist * 0.78);
      desiredTargetRef.current = new THREE.Vector3(0, h * 0.52, 0);
    } else if (preset === 'top') {
      desiredCamPosRef.current = new THREE.Vector3(0.01, h + dist * 1.05, 0.72);
      desiredTargetRef.current = new THREE.Vector3(0, h * 0.65, 0);
    } else {
      desiredCamPosRef.current = new THREE.Vector3(0, h * 0.7 + (isExp ? 0.65 : 0.1), dist * 1.02);
      desiredTargetRef.current = new THREE.Vector3(0, h * 0.52 + (isExp ? 0.35 : 0), 0);
    }
  };

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden bg-[#F3ECE2]">
      {/* Encabezado flotante sobre el escenario 3D */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex flex-wrap items-start justify-between gap-2 p-3 sm:p-4">
        <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
          <div className="rounded-full border border-[#E6DACB] bg-white/90 px-3 py-1.5 text-xs font-semibold text-[#2B1E1A] shadow-sm backdrop-blur-md">
            {metrics.guests} porciones · {metrics.dimensionsLabel} · ~{metrics.estimatedWeightKg} kg
          </div>
          {viewMode !== 'whole' && (
            <div className="inline-flex items-center gap-1.5 rounded-full bg-[#8C3B2B] px-3 py-1.5 text-xs font-semibold text-white shadow-sm">
              {viewMode === 'cutaway' ? (
                <>
                  <CakeSlice className="h-3.5 w-3.5" />
                  <span>Corte real</span>
                </>
              ) : (
                <>
                  <Layers className="h-3.5 w-3.5" />
                  <span>Capas abiertas</span>
                </>
              )}
            </div>
          )}
        </div>

        <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
          {/* Selector de superficie de mesa + toggle de objetos de escala real */}
          <div className="hidden items-center gap-1 rounded-full border border-[#E6DACB] bg-white/90 p-1 shadow-sm backdrop-blur-md sm:flex">
            {TABLE_STYLE_OPTIONS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTableStyle(t.id)}
                title={`Mesa: ${t.label}`}
                className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-1 text-[11px] font-semibold transition ${
                  tableStyle === t.id
                    ? 'bg-[#2B1E1A] text-white'
                    : 'text-[#5B4942] hover:bg-[#F3ECE2]'
                }`}
              >
                <span
                  className="h-2.5 w-2.5 rounded-full border border-black/20"
                  style={{ backgroundColor: t.swatch }}
                />
                <span className="hidden xl:inline">{t.label}</span>
              </button>
            ))}

            <button
              type="button"
              onClick={() => setShowScaleProps((v) => !v)}
              title="Mostrar u ocultar copa, taza y plato de postre a escala real"
              className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                showScaleProps
                  ? 'bg-[#F3E2DC] text-[#8C3B2B]'
                  : 'text-[#68554E] hover:bg-[#F3ECE2]'
              }`}
            >
              <Ruler className="h-3 w-3" />
              <span>Escala real</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onOpenCameraAR}
            className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-[#8C3B2B]/20 bg-[#2B1E1A] px-3.5 py-1.5 text-xs font-semibold text-[#FAF6F0] shadow-md transition hover:bg-[#8C3B2B] active:scale-95"
          >
            <Camera className="h-3.5 w-3.5" />
            <span>Ver en tu mesa (AR)</span>
          </button>
        </div>
      </div>

      {/* Contenedor WebGL interactivo */}
      <div
        ref={containerRef}
        className="h-full w-full cursor-grab touch-none active:cursor-grabbing"
        aria-label="Visor 3D interactivo de la torta sobre una mesa a escala real. Arrastrá para girar y pellizcá para hacer zoom."
      />

      {/* Leyenda viva de capas en modo corte o capas abiertas */}
      {viewMode !== 'whole' && (
        <div className="pointer-events-none absolute right-3 bottom-16 z-10 hidden max-w-[220px] rounded-2xl border border-[#E6DACB] bg-white/92 p-3 text-xs shadow-md backdrop-blur-md sm:block">
          <div className="mb-1.5 font-semibold text-[#2B1E1A]">Interior de tu torta</div>
          <div className="space-y-1.5 text-[11px] text-[#5B4942]">
            <div className="flex items-center gap-2">
              <span
                className="h-3 w-3 shrink-0 rounded-full border border-black/15"
                style={{ backgroundColor: sponge?.color }}
              />
              <span>Bizcochuelo {sponge?.name}</span>
            </div>
            <div className="flex items-center gap-2">
              <span
                className="h-3 w-3 shrink-0 rounded-full border border-black/15"
                style={{ backgroundColor: filling1?.color }}
              />
              <span>Capa 1: {filling1?.shortName}</span>
            </div>
            {config.layers === 2 && (
              <div className="flex items-center gap-2">
                <span
                  className="h-3 w-3 shrink-0 rounded-full border border-black/15"
                  style={{ backgroundColor: filling2?.color }}
                />
                <span>Capa 2: {filling2?.shortName}</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Barra inferior de 3 modos de vista + controles de cámara */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex flex-wrap items-center justify-between gap-2 p-3 sm:p-4">
        <div className="pointer-events-auto flex flex-wrap items-center gap-1 rounded-full border border-[#E6DACB] bg-white/92 p-1 shadow-sm backdrop-blur-md">
          <button
            type="button"
            onClick={() => onChangeViewMode('whole')}
            className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-semibold transition ${
              viewMode === 'whole'
                ? 'bg-[#8C3B2B] text-white'
                : 'text-[#2B1E1A] hover:bg-[#F3ECE2]'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Entera</span>
          </button>

          <button
            type="button"
            onClick={() => onChangeViewMode('cutaway')}
            className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-semibold transition ${
              viewMode === 'cutaway'
                ? 'bg-[#8C3B2B] text-white'
                : 'text-[#2B1E1A] hover:bg-[#F3ECE2]'
            }`}
          >
            <CakeSlice className="h-3.5 w-3.5" />
            <span>Porción cortada</span>
          </button>

          <button
            type="button"
            onClick={() => onChangeViewMode('exploded')}
            className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-semibold transition ${
              viewMode === 'exploded'
                ? 'bg-[#8C3B2B] text-white'
                : 'text-[#2B1E1A] hover:bg-[#F3ECE2]'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            <span>Capas</span>
          </button>

          <button
            type="button"
            onClick={() => setAutoRotate((v) => !v)}
            className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-1.5 text-xs font-medium transition ${
              autoRotate ? 'bg-[#F3E2DC] text-[#8C3B2B]' : 'text-[#68554E] hover:bg-[#F3ECE2]'
            }`}
            title="Activar o pausar rotación automática"
          >
            <RotateCw
              className={`h-3.5 w-3.5 ${autoRotate ? 'animate-spin' : ''}`}
              style={{ animationDuration: '6s' }}
            />
          </button>
        </div>

        <div className="pointer-events-auto flex items-center gap-1 rounded-full border border-[#E6DACB] bg-white/92 p-1 text-xs shadow-sm backdrop-blur-md">
          <span className="hidden items-center gap-1 pl-2 pr-1 text-[11px] text-[#68554E] md:inline-flex">
            <Eye className="h-3 w-3" /> Vista:
          </span>
          {(
            [
              { id: 'classic', label: '3/4' },
              { id: 'top', label: 'Arriba' },
              { id: 'side', label: 'Frente' },
            ] as const
          ).map((btn) => (
            <button
              key={btn.id}
              type="button"
              onClick={() => applyCameraPreset(btn.id)}
              className={`cursor-pointer rounded-full px-2.5 py-1 text-xs font-medium transition ${
                cameraPreset === btn.id
                  ? 'bg-[#2B1E1A] text-white'
                  : 'text-[#5B4942] hover:bg-[#F3ECE2]'
              }`}
            >
              {btn.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
