import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { CakeSlice, Camera, Eye, Layers, RotateCcw, RotateCw, Ruler, Sparkles } from 'lucide-react';
import {
  calculateCakeMetrics,
  FILLING_OPTIONS,
  SPONGE_OPTIONS,
  type CakeConfigState,
} from '../config/cakeConfig';
import { createBakeryStudioEnvMap, createWindowGoboTexture } from '../three/bakeryEnvironment';
import { preloadBakeryModels } from '../three/bakeryAssets';
import { buildCakeRig, type CakeRig } from '../three/buildCake';
import { preloadAllPhotoTextures } from '../three/textures';
import { buildTableStage, type TableStageRig, type TableStyleId } from '../three/tableEnvironment';

export type CakeViewMode = 'whole' | 'cutaway' | 'exploded';
export type CakeAssemblyStage = 'blank_size' | 'sponge_only' | 'filled_naked' | 'designed';

export interface FillAnimationRequest {
  nonce: number;
  target: 'all' | 'layer2';
}

export interface CoverAnimationRequest {
  nonce: number;
  fromNaked?: boolean;
}

interface CakeViewport3DProps {
  config: CakeConfigState;
  customImageEl: HTMLImageElement | null;
  viewMode: CakeViewMode;
  assemblyStage: CakeAssemblyStage;
  step: number;
  fillAnimRequest: FillAnimationRequest;
  coverAnimRequest: CoverAnimationRequest;
  onReplayFill: () => void;
  onReplayCover: () => void;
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
  assemblyStage,
  step,
  fillAnimRequest,
  coverAnimRequest,
  onReplayFill,
  onReplayCover,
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
  const [builtConfig, setBuiltConfig] = useState<CakeConfigState>(config);

  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const rigRef = useRef<CakeRig | null>(null);
  const outgoingRigRef = useRef<CakeRig | null>(null);
  const tableStageRef = useRef<TableStageRig | null>(null);
  const viewModeRef = useRef<CakeViewMode>(viewMode);
  const assemblyStageRef = useRef<CakeAssemblyStage>(assemblyStage);
  const explodeProgressRef = useRef(viewMode === 'exploded' ? 1 : 0);
  const sliceSlideProgressRef = useRef(viewMode === 'cutaway' ? 1 : 0);
  const autoRotateRef = useRef(autoRotate);
  const desiredCamPosRef = useRef<THREE.Vector3 | null>(null);
  const desiredTargetRef = useRef<THREE.Vector3 | null>(null);
  const targetRootScaleRef = useRef(new THREE.Vector3(1, 1, 1));
  const isOrbitingRef = useRef(false);
  const emaFrameMsRef = useRef(16.7);
  const pulseTimerRef = useRef<{ role: string | null; progress: number }>({
    role: null,
    progress: 0,
  });
  const fillAnimRef = useRef<{
    active: boolean;
    elapsed: number;
    duration: number;
    target: 'all' | 'layer2';
  }>({ active: false, elapsed: 0, duration: 1.45, target: 'all' });
  const coverAnimRef = useRef<{
    active: boolean;
    elapsed: number;
    duration: number;
    swapped: boolean;
  }>({ active: false, elapsed: 0, duration: 1.25, swapped: false });
  const lastHandledFillNonceRef = useRef(fillAnimRequest.nonce);
  const lastHandledCoverNonceRef = useRef(coverAnimRequest.nonce);
  const prevDesignSigRef = useRef(
    `${config.design}|${config.hasChocolateDrip}|${config.customImage?.dataUrl ?? ''}|${config.customImage?.placement ?? ''}`
  );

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

  const prevAssemblyStageRef = useRef<CakeAssemblyStage>(assemblyStage);
  const coverFromNakedRef = useRef(false);

  useEffect(() => {
    assemblyStageRef.current = assemblyStage;
  }, [assemblyStage]);

  useEffect(() => {
    if (fillAnimRequest.nonce !== lastHandledFillNonceRef.current) {
      lastHandledFillNonceRef.current = fillAnimRequest.nonce;
      fillAnimRef.current = {
        active: true,
        elapsed: 0,
        duration: 1.45,
        target: fillAnimRequest.target,
      };
    }
  }, [fillAnimRequest]);

  useEffect(() => {
    if (coverAnimRequest.nonce !== lastHandledCoverNonceRef.current) {
      lastHandledCoverNonceRef.current = coverAnimRequest.nonce;
      coverFromNakedRef.current =
        Boolean(coverAnimRequest.fromNaked) || prevAssemblyStageRef.current !== 'designed';
      coverAnimRef.current = {
        active: true,
        elapsed: 0,
        duration: 1.25,
        swapped: false,
      };
    }
    prevAssemblyStageRef.current = assemblyStage;
  }, [coverAnimRequest, assemblyStage]);

  // Debounce inteligente para controles continuos (invitados / color picker) + escalado GPU instantáneo a 60 FPS
  useEffect(() => {
    const structuralChanged =
      config.shape !== builtConfig.shape ||
      config.sponge !== builtConfig.sponge ||
      config.layers !== builtConfig.layers ||
      config.filling1 !== builtConfig.filling1 ||
      config.filling2 !== builtConfig.filling2 ||
      config.design !== builtConfig.design ||
      config.hasChocolateDrip !== builtConfig.hasChocolateDrip ||
      config.customImage?.dataUrl !== builtConfig.customImage?.dataUrl ||
      config.customImage?.placement !== builtConfig.customImage?.placement;

    if (!structuralChanged && config.guests !== builtConfig.guests) {
      const liveM = calculateCakeMetrics(config);
      const builtM = calculateCakeMetrics(builtConfig);
      const rx =
        config.shape === 'round'
          ? liveM.sceneRadius / Math.max(0.1, builtM.sceneRadius)
          : liveM.sceneWidth / Math.max(0.1, builtM.sceneWidth);
      const rz =
        config.shape === 'round'
          ? rx
          : liveM.sceneDepth / Math.max(0.1, builtM.sceneDepth);
      const ry = liveM.sceneHeight / Math.max(0.1, builtM.sceneHeight);
      targetRootScaleRef.current.set(rx, ry, rz);
    } else if (structuralChanged) {
      targetRootScaleRef.current.set(1, 1, 1);
    }

    const continuousOnly =
      !structuralChanged &&
      (config.guests !== builtConfig.guests ||
        config.customBaseColor !== builtConfig.customBaseColor ||
        config.customAccentColor !== builtConfig.customAccentColor ||
        config.customImage?.primaryColor !== builtConfig.customImage?.primaryColor ||
        config.customImage?.secondaryColor !== builtConfig.customImage?.secondaryColor ||
        config.customImage?.accentColor !== builtConfig.customImage?.accentColor);

    const timer = window.setTimeout(
      () => setBuiltConfig(config),
      continuousOnly ? 110 : 0
    );
    return () => window.clearTimeout(timer);
  }, [config, builtConfig]);

  // Construcción bajo demanda de la vista "Porción cortada" sin reconstruir el resto de la torta
  useEffect(() => {
    viewModeRef.current = viewMode;
    if (viewMode === 'cutaway' && rigRef.current) {
      rigRef.current.ensureCutaway();
      const h = rigRef.current.cakeHeight;
      const r = rigRef.current.cakeRadiusOrHalfWidth;
      const dist = Math.max(4.8, r * 4.4 + 1.5);
      // Desplazar la cámara ~50° respecto a la dirección de salida de la porción para abrir la vista del interior 3D
      const dir = rigRef.current.cutSliceDir;
      const isStraightForward = Math.abs(dir.x) < 0.1;
      const sideAngle = isStraightForward ? 0.68 : 0.85;
      const cosA = Math.cos(sideAngle);
      const sinA = Math.sin(sideAngle);
      const vx = dir.x * cosA - dir.z * sinA;
      const vz = dir.x * sinA + dir.z * cosA;
      desiredCamPosRef.current = new THREE.Vector3(vx * dist, h + dist * 0.42, vz * dist);
      desiredTargetRef.current = new THREE.Vector3(dir.x * 0.12, h * 0.5, dir.z * 0.12);
    }
  }, [viewMode]);

  // Actualización instantánea de la plaquita de dedicatoria sin reconstruir la torta
  useEffect(() => {
    const rig = rigRef.current;
    if (!rig) return;
    rig.updateDedication(config.dedication);
    if (rig.plaqueGroup) {
      rig.plaqueGroup.visible = assemblyStage === 'designed';
    }
  }, [config.dedication, assemblyStage]);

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
    const pixelRatio = Math.min(window.devicePixelRatio, 1.5);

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

    const windowSunLight = new THREE.DirectionalLight('#FFF3E2', 1.52);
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

    // Proyección suave de luz de ventana soleada sobre la mesa y pared de fondo (gobo)
    const goboTex = createWindowGoboTexture();
    const goboLight = new THREE.SpotLight('#FFE5C2', 22, 28, Math.PI * 0.34, 0.72, 1.35);
    goboLight.position.set(7.2, 6.4, 5.2);
    goboLight.target.position.set(-1.2, 0.5, -2.4);
    goboLight.map = goboTex;
    scene.add(goboLight);
    scene.add(goboLight.target);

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
      samples: 8,
    });
    gtaoPass.updatePdMaterial({
      lumaPhi: 10,
      depthPhi: 2,
      normalPhi: 3,
      radius: 6,
      rings: 2,
      samples: 8,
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
      isOrbitingRef.current = true;
      desiredCamPosRef.current = null;
      desiredTargetRef.current = null;
    };
    const onControlEnd = () => {
      isOrbitingRef.current = false;
    };
    controls.addEventListener('start', onControlStart);
    controls.addEventListener('end', onControlEnd);

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(entry.contentRect.width, 200);
        const h = Math.max(entry.contentRect.height, 200);
        const pr = Math.min(window.devicePixelRatio, 1.5);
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

    const smoothstep = (edge0: number, edge1: number, x: number) => {
      const k = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
      return k * k * (3 - 2 * k);
    };

    const easeOutCubic = (u: number) => 1 - Math.pow(1 - Math.max(0, Math.min(1, u)), 3);

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.05);

      const mode = viewModeRef.current;
      const stage = assemblyStageRef.current;
      const targetEx = mode === 'exploded' ? 1 : 0;
      const targetSlice = mode === 'cutaway' && stage === 'designed' ? 1 : 0;

      explodeProgressRef.current += (targetEx - explodeProgressRef.current) * Math.min(1, dt * 7.5);
      sliceSlideProgressRef.current +=
        (targetSlice - sliceSlideProgressRef.current) * Math.min(1, dt * 6.5);

      const ex = explodeProgressRef.current;
      const sl = sliceSlideProgressRef.current;

      const fillAnim = fillAnimRef.current;
      if (fillAnim.active) {
        fillAnim.elapsed += dt;
        if (fillAnim.elapsed >= fillAnim.duration) {
          fillAnim.active = false;
        }
      }

      const coverAnim = coverAnimRef.current;
      if (coverAnim.active) {
        coverAnim.elapsed += dt;
        if (coverAnim.elapsed >= coverAnim.duration) {
          coverAnim.active = false;
        }
      }

      const rig = rigRef.current;
      if (rig) {
        rig.root.scale.lerp(targetRootScaleRef.current, Math.min(1, dt * 14));

        if (pulseTimerRef.current.progress > 0.001) {
          pulseTimerRef.current.progress = Math.max(0, pulseTimerRef.current.progress - dt * 2.6);
        }

        // Controlar la campana pastelera (Opción B: tapa y revela el diseño)
        if (coverAnim.active) {
          const ct = Math.min(1, coverAnim.elapsed / coverAnim.duration);
          const liftH = rig.cakeHeight + 1.65;
          let clocheY = 0;
          let clocheOpacity = 1;

          if (ct < 0.38) {
            const downK = 1 - Math.pow(1 - ct / 0.38, 2.4);
            clocheY = liftH * (1 - downK);
            clocheOpacity = smoothstep(0.0, 0.14, ct);
          } else if (ct < 0.56) {
            clocheY = 0;
            clocheOpacity = 1;
          } else {
            const upK = smoothstep(0.56, 1.0, ct);
            clocheY = liftH * upK;
            clocheOpacity = 1 - smoothstep(0.76, 1.0, ct);
          }

          if (ct >= 0.46 && !coverAnim.swapped) {
            coverAnim.swapped = true;
            if (outgoingRigRef.current) {
              scene.remove(outgoingRigRef.current.root);
              outgoingRigRef.current.dispose();
              outgoingRigRef.current = null;
            }
            rig.cakeBody.visible = true;
            rig.standGroup.visible = true;
          }

          rig.clocheGroup.visible = clocheOpacity > 0.015;
          rig.clocheGroup.position.y = clocheY;
          const isOpaque = clocheOpacity >= 0.99;
          for (const mat of rig.clocheMaterials) {
            mat.transparent = !isOpaque;
            mat.depthWrite = isOpaque;
            mat.opacity = clocheOpacity;
          }
          rig.clocheGroup.traverse((obj) => {
            if (obj !== rig.clocheGroup) {
              obj.userData.skipAO = !isOpaque;
            }
          });
        } else {
          if (outgoingRigRef.current) {
            scene.remove(outgoingRigRef.current.root);
            outgoingRigRef.current.dispose();
            outgoingRigRef.current = null;
          }
          rig.cakeBody.visible = true;
          rig.standGroup.visible = true;
          rig.clocheGroup.visible = false;
        }

        const isPreSwapCover = coverAnim.active && !coverAnim.swapped;
        const effectiveStage: CakeAssemblyStage =
          isPreSwapCover && coverFromNakedRef.current ? 'filled_naked' : stage;

        const showDesignExtras = effectiveStage === 'designed';
        if (rig.standDoilyMesh) rig.standDoilyMesh.visible = showDesignExtras;
        if (rig.plaqueGroup) rig.plaqueGroup.visible = showDesignExtras;

        if (effectiveStage === 'blank_size') {
          rig.blankGroup.visible = true;
          rig.interiorGroup.visible = false;
          rig.exteriorGroup.visible = false;
          rig.cutawayGroup.visible = false;
        } else if (effectiveStage === 'sponge_only') {
          rig.blankGroup.visible = false;
          rig.interiorGroup.visible = true;
          rig.exteriorGroup.visible = false;
          rig.cutawayGroup.visible = false;

          const firstSponge = rig.tiers.find((t) => t.role === 'sponge');
          const baseSpongeCenterY = firstSponge?.baseY ?? 0.2;
          const spongeH = baseSpongeCenterY * 2;
          const smoothEx = ex * ex * (3 - 2 * ex);
          const cutGap = 0.11 + smoothEx * 0.16;

          for (const tier of rig.tiers) {
            if (tier.role !== 'sponge') {
              tier.group.visible = false;
              continue;
            }
            tier.group.visible = true;
            tier.group.position.y = baseSpongeCenterY + tier.layerIndex * (spongeH + cutGap);
            let scaleBoost = 1;
            if (pulseTimerRef.current.progress > 0 && pulseTimerRef.current.role === 'layers') {
              scaleBoost = 1 + Math.sin(pulseTimerRef.current.progress * Math.PI) * 0.055;
            }
            tier.group.scale.set(scaleBoost, 1, scaleBoost);
          }
        } else if (effectiveStage === 'filled_naked' || mode === 'exploded' || (mode === 'whole' && effectiveStage !== 'designed')) {
          rig.blankGroup.visible = false;
          rig.cutawayGroup.visible = false;
          rig.interiorGroup.visible = true;
          rig.exteriorGroup.visible = false;

          const ft = fillAnim.active ? Math.min(1, fillAnim.elapsed / fillAnim.duration) : 1;
          const smoothEx = ex * ex * (3 - 2 * ex);
          const upRamp = fillAnim.active ? smoothstep(0.0, 0.24, ft) : 0;
          const downRamp = fillAnim.active ? smoothstep(0.7, 0.94, ft) : 1;
          const isExploded = mode === 'exploded';

          for (const tier of rig.tiers) {
            if (tier.role === 'sponge') {
              tier.group.visible = true;
              const explodedY = tier.baseY + tier.explodeOffset * smoothEx;
              if (fillAnim.active) {
                const activeBelow =
                  fillAnim.target === 'layer2' ? (tier.layerIndex >= 2 ? 1 : 0) : tier.layerIndex;
                const openLift = activeBelow * 0.36;
                const yDuringFill = isExploded
                  ? tier.baseY + openLift * upRamp + (explodedY - (tier.baseY + openLift)) * downRamp
                  : tier.baseY + openLift * Math.max(0, upRamp - downRamp);
                tier.group.position.y = yDuringFill;
              } else {
                tier.group.position.y = explodedY;
              }

              let scaleBoost = 1;
              if (pulseTimerRef.current.progress > 0 && pulseTimerRef.current.role === 'layers') {
                scaleBoost = 1 + Math.sin(pulseTimerRef.current.progress * Math.PI) * 0.06;
              }
              tier.group.scale.set(scaleBoost, 1, scaleBoost);
            } else {
              // Rellenos: animación de esparcido en espiral + caída de trocitos + compresión al apoyar bizcochuelo
              const isTargeted =
                !fillAnim.active
                  ? false
                  : fillAnim.target === 'layer2'
                    ? tier.role === 'filling2'
                    : true;

              const explodedY = tier.baseY + tier.explodeOffset * smoothEx;

              if (isTargeted && fillAnim.active) {
                const t0 = fillAnim.target === 'layer2' ? 0.2 : tier.role === 'filling1' ? 0.18 : 0.34;
                const t1 = fillAnim.target === 'layer2' ? 0.66 : tier.role === 'filling1' ? 0.54 : 0.7;
                const u = Math.max(0, Math.min(1, (ft - t0) / (t1 - t0)));

                if (u <= 0.005) {
                  tier.group.visible = false;
                } else {
                  tier.group.visible = true;
                  const spread = easeOutCubic(u);
                  const puffY = 0.35 + 0.65 * Math.sin(Math.min(1, u * 1.15) * Math.PI * 0.5);
                  const landPulse = isExploded ? 0 : Math.sin(smoothstep(0.75, 0.96, ft) * Math.PI);
                  const squishY = 1 - landPulse * 0.085;
                  const squishXZ = 1 + landPulse * 0.032;

                  const fillingOpenLift =
                    fillAnim.target === 'all' && tier.role === 'filling2'
                      ? 0.24 * Math.max(0, upRamp - downRamp)
                      : 0;
                  tier.group.position.y = isExploded ? explodedY : tier.baseY + fillingOpenLift;
                  tier.group.scale.set(
                    Math.max(0.05, spread) * squishXZ,
                    puffY * squishY,
                    Math.max(0.05, spread) * squishXZ
                  );
                  tier.group.rotation.y = (1 - spread) * -0.45;

                  const dropProgress = smoothstep(0.42, 0.95, u);
                  for (const child of tier.group.children) {
                    if (child.userData.isFillingTopping) {
                      child.visible = u > 0.4;
                      const baseChildY = (child.userData.baseY as number) ?? child.position.y;
                      const baseChildScale = (child.userData.baseScale as number) ?? 1;
                      child.position.y = baseChildY + (1 - dropProgress) * 0.15;
                      child.scale.setScalar(baseChildScale * (0.3 + 0.7 * dropProgress));
                    }
                  }
                }
              } else {
                tier.group.visible = true;
                tier.group.position.y = explodedY;
                tier.group.rotation.y = 0;

                let scaleBoost = 1;
                if (
                  pulseTimerRef.current.progress > 0 &&
                  (pulseTimerRef.current.role === tier.role || pulseTimerRef.current.role === 'layers')
                ) {
                  scaleBoost = 1 + Math.sin(pulseTimerRef.current.progress * Math.PI) * 0.065;
                }
                tier.group.scale.set(scaleBoost, 1, scaleBoost);

                for (const child of tier.group.children) {
                  if (child.userData.isFillingTopping) {
                    child.visible = true;
                    if (typeof child.userData.baseY === 'number') {
                      child.position.y = child.userData.baseY;
                    }
                    const baseChildScale = (child.userData.baseScale as number) ?? 1;
                    child.scale.setScalar(baseChildScale);
                  }
                }
              }
            }
          }
        } else if (mode === 'cutaway') {
          rig.blankGroup.visible = false;
          rig.cutawayGroup.visible = true;
          rig.interiorGroup.visible = false;
          rig.exteriorGroup.visible = false;

          const easeSl = sl * sl * (3 - 2 * sl);
          const slideDist = 0.56 * easeSl;
          rig.cutSliceGroup.position.set(
            rig.cutSliceDir.x * slideDist,
            0,
            rig.cutSliceDir.z * slideDist
          );
        } else {
          // Modo 'whole' con diseño terminado
          rig.blankGroup.visible = false;
          rig.cutawayGroup.visible = false;
          rig.interiorGroup.visible = false;
          rig.exteriorGroup.visible = true;
          rig.exteriorGroup.position.y = 0;

          if (coverAnim.active && coverAnim.swapped) {
            const revealK = smoothstep(0.46, 0.85, coverAnim.elapsed / coverAnim.duration);
            const popScale = 0.965 + 0.035 * revealK;
            rig.exteriorGroup.scale.set(popScale, 1, popScale);
          } else {
            rig.exteriorGroup.scale.setScalar(1);
          }
        }

        const extraY =
          effectiveStage === 'sponge_only'
            ? 0.14 + ex * 0.18
            : effectiveStage === 'filled_naked' || mode === 'exploded'
              ? ex * (rig.tiers.length * 0.14) + (fillAnim.active ? 0.14 : 0)
              : 0;
        const idealTargetY = rig.cakeHeight * 0.5 + extraY;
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

      const tRenderStart = performance.now();
      const isBusy = isOrbitingRef.current || fillAnim.active || coverAnim.active;
      gtaoPass.enabled = !(isBusy && emaFrameMsRef.current > 24);
      composer.render();
      const renderMs = performance.now() - tRenderStart;
      emaFrameMsRef.current = emaFrameMsRef.current * 0.88 + renderMs * 0.12;
    };

    animate();

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      controls.removeEventListener('start', onControlStart);
      controls.removeEventListener('end', onControlEnd);
      controls.dispose();
      gtaoPass.dispose();
      outputPass.dispose();
      composer.dispose();
      goboTex.dispose();
      envRT.dispose();
      tableStage.dispose();
      tableStageRef.current = null;
      if (outgoingRigRef.current) {
        scene.remove(outgoingRigRef.current.root);
        outgoingRigRef.current.dispose();
        outgoingRigRef.current = null;
      }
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

  // Reconstruir el rig 3D de forma modular y diferida (según la etapa activa)
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;

    const prevRig = rigRef.current;
    const prevRotY = prevRig?.root.rotation.y ?? 0;
    const designSig = `${builtConfig.design}|${builtConfig.hasChocolateDrip}|${builtConfig.customImage?.dataUrl ?? ''}|${builtConfig.customImage?.placement ?? ''}`;
    const designChanged = designSig !== prevDesignSigRef.current;
    prevDesignSigRef.current = designSig;

    const wantsDeferredCoverSwap =
      designChanged &&
      prevRig !== null &&
      coverAnimRef.current.active &&
      !coverAnimRef.current.swapped;

    const newRig = buildCakeRig(builtConfig, customImageEl, {
      includeInterior: assemblyStage !== 'blank_size',
      includeFillings: assemblyStage === 'filled_naked' || assemblyStage === 'designed',
      includeExterior: assemblyStage === 'designed',
      includeCutaway: assemblyStage === 'designed' && viewModeRef.current === 'cutaway',
    });
    newRig.root.rotation.y = prevRotY;
    targetRootScaleRef.current.set(1, 1, 1);

    if (wantsDeferredCoverSwap && prevRig) {
      // Mantener visible el rig anterior hasta que la campana termine de tapar la torta
      if (outgoingRigRef.current) {
        scene.remove(outgoingRigRef.current.root);
        outgoingRigRef.current.dispose();
      }
      outgoingRigRef.current = prevRig;
      newRig.cakeBody.visible = false;
      newRig.standGroup.visible = false;
    } else {
      if (outgoingRigRef.current) {
        scene.remove(outgoingRigRef.current.root);
        outgoingRigRef.current.dispose();
        outgoingRigRef.current = null;
      }
      if (prevRig) {
        scene.remove(prevRig.root);
        prevRig.dispose();
      }
      newRig.root.scale.setScalar(0.985);
    }

    if (newRig.plaqueGroup) {
      newRig.plaqueGroup.visible = assemblyStage === 'designed';
    }

    scene.add(newRig.root);
    rigRef.current = newRig;

    tableStageRef.current?.updateLayout(newRig.cakeRadiusOrHalfWidth, showScaleProps);
  }, [
    builtConfig.guests,
    builtConfig.shape,
    builtConfig.sponge,
    builtConfig.layers,
    builtConfig.filling1,
    builtConfig.filling2,
    builtConfig.design,
    builtConfig.customBaseColor,
    builtConfig.customAccentColor,
    builtConfig.hasChocolateDrip,
    builtConfig.customImage,
    assemblyStage,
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
          {assemblyStage === 'blank_size' && (
            <div className="inline-flex items-center gap-1.5 rounded-full bg-[#2B1E1A] px-3 py-1.5 text-xs font-semibold text-[#FAF6F0] shadow-sm">
              <span>Base blanca · Tamaño real</span>
            </div>
          )}
          {assemblyStage === 'sponge_only' && (
            <div className="inline-flex items-center gap-1.5 rounded-full bg-[#8C3B2B] px-3 py-1.5 text-xs font-semibold text-white shadow-sm">
              <Layers className="h-3.5 w-3.5" />
              <span>Bizcochuelo solo (sin relleno)</span>
            </div>
          )}
          {assemblyStage === 'filled_naked' && (
            <div className="inline-flex items-center gap-1.5 rounded-full bg-[#8C3B2B] px-3 py-1.5 text-xs font-semibold text-white shadow-sm">
              <Layers className="h-3.5 w-3.5" />
              <span>{viewMode === 'exploded' ? 'Capas abiertas' : 'Torta rellena (sin cubrir)'}</span>
            </div>
          )}
          {assemblyStage === 'designed' && viewMode !== 'whole' && (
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

      {/* Leyenda viva de capas en modo corte, capas abiertas o armado de bizcochuelo/rellenos */}
      {(viewMode !== 'whole' || assemblyStage === 'sponge_only' || assemblyStage === 'filled_naked') && (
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
            {assemblyStage !== 'sponge_only' && (
              <>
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
              </>
            )}
          </div>
        </div>
      )}

      {/* Barra inferior de modos de vista + controles de cámara */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex flex-wrap items-center justify-between gap-2 p-3 sm:p-4">
        <div className="pointer-events-auto flex flex-wrap items-center gap-1 rounded-full border border-[#E6DACB] bg-white/92 p-1 shadow-sm backdrop-blur-md">
          {assemblyStage === 'blank_size' && (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#2B1E1A] px-2.5 py-1.5 text-xs font-semibold text-white">
              <Sparkles className="h-3.5 w-3.5" />
              <span>Tamaño base</span>
            </span>
          )}

          {assemblyStage === 'sponge_only' && (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#8C3B2B] px-2.5 py-1.5 text-xs font-semibold text-white">
              <Layers className="h-3.5 w-3.5" />
              <span>{config.layers === 1 ? '2 pisos sin relleno' : '3 pisos sin relleno'}</span>
            </span>
          )}

          {(assemblyStage === 'filled_naked' || assemblyStage === 'designed') && (
            <>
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
                <span>{assemblyStage === 'filled_naked' ? 'Armada' : 'Entera'}</span>
              </button>

              {assemblyStage === 'designed' && (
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
              )}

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
            </>
          )}

          {step === 2 && (assemblyStage === 'filled_naked' || assemblyStage === 'designed') && (
            <button
              type="button"
              onClick={onReplayFill}
              title="Volver a reproducir la animación de rellenado"
              className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-semibold text-[#8C3B2B] transition hover:bg-[#F3E2DC]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Animar relleno</span>
            </button>
          )}

          {step === 3 && assemblyStage === 'designed' && (
            <button
              type="button"
              onClick={onReplayCover}
              title="Volver a reproducir la animación de tapado y revelado"
              className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-semibold text-[#8C3B2B] transition hover:bg-[#F3E2DC]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Animar tapado</span>
            </button>
          )}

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
