import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  Camera,
  Download,
  RefreshCw,
  RotateCw,
  Smartphone,
  Sparkles,
  SwitchCamera,
  X,
} from 'lucide-react';
import {
  calculateCakeMetrics,
  STORE_CONFIG,
  type CakeConfigState,
} from '../config/cakeConfig';
import { buildCakeRig, type CakeRig } from '../three/buildCake';
import { exportCakeForNativeAR, type ARExportResult } from '../three/exportAR';

interface CameraARModalProps {
  open: boolean;
  onClose: () => void;
  config: CakeConfigState;
  customImageEl: HTMLImageElement | null;
}

type ARTab = 'camera_filter' | 'native_ar';

export function CameraARModal({
  open,
  onClose,
  config,
  customImageEl,
}: CameraARModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const overlayCanvasHostRef = useRef<HTMLDivElement>(null);

  const [tab, setTab] = useState<ARTab>('camera_filter');
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraStatus, setCameraStatus] = useState<'idle' | 'active' | 'fallback'>('idle');
  const [cameraHint, setCameraHint] = useState<string>('');

  // Controles táctiles del filtro de cámara (estilo TikTok)
  const [cakeScale, setCakeScale] = useState(0.92);
  const [cakeRotDeg, setCakeRotDeg] = useState(25);
  const [tableTilt, setTableTilt] = useState(28);
  const [posOffset, setPosOffset] = useState({ x: 0, y: -0.28 });
  const [photoSavedMsg, setPhotoSavedMsg] = useState<string | null>(null);

  // Estado para AR Nativo (<model-viewer> GLB / USDZ)
  const [arExport, setArExport] = useState<ARExportResult | null>(null);
  const [arLoading, setArLoading] = useState(false);
  const [arError, setArError] = useState<string | null>(null);

  // Referencias mutables para el loop WebGL del filtro
  const filterStateRef = useRef({ cakeScale, cakeRotDeg, tableTilt, posOffset });
  const filterRendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const dragRef = useRef<{ active: boolean; startX: number; startY: number; origX: number; origY: number }>({
    active: false,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
  });

  const metrics = calculateCakeMetrics(config);

  useEffect(() => {
    filterStateRef.current = { cakeScale, cakeRotDeg, tableTilt, posOffset };
  }, [cakeScale, cakeRotDeg, tableTilt, posOffset]);

  // Sincronizar apertura/cierre con el <dialog> nativo + fallback de light-dismiss para Safari
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = '';
      onClose();
    };
    dialog.addEventListener('close', handleClose);

    // Fallback de light-dismiss según Modern Web Guidance si el navegador no soporta closedby
    let cleanupLightDismiss: (() => void) | undefined;
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      const outside = (e: PointerEvent) => {
        const r = dialog.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      let pressedOutside = false;
      const onDown = (e: PointerEvent) => {
        pressedOutside = outside(e);
      };
      const onUp = (e: PointerEvent) => {
        if (pressedOutside && outside(e)) {
          dialog.close();
        }
      };
      dialog.addEventListener('pointerdown', onDown);
      dialog.addEventListener('pointerup', onUp);
      cleanupLightDismiss = () => {
        dialog.removeEventListener('pointerdown', onDown);
        dialog.removeEventListener('pointerup', onUp);
      };
    }

    return () => {
      dialog.removeEventListener('close', handleClose);
      cleanupLightDismiss?.();
    };
  }, [onClose]);

  // Iniciar / detener cámara trasera en modo filtro en vivo
  useEffect(() => {
    if (!open || tab !== 'camera_filter') return;

    let stream: MediaStream | null = null;
    let cancelled = false;

    const startCamera = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraStatus('fallback');
        setCameraHint('Tu navegador no expone cámara aquí (usando mesa virtual de prueba).');
        return;
      }

      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: facingMode },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setCameraStatus('active');
        setCameraHint('');
      } catch {
        if (!cancelled) {
          setCameraStatus('fallback');
          setCameraHint(
            'No se pudo acceder a la cámara (o estás en PC sin webcam). Podés probar el filtro igual sobre esta mesa virtual.'
          );
        }
      }
    };

    startCamera();

    return () => {
      cancelled = true;
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
      }
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
    };
  }, [open, tab, facingMode]);

  // Escena Three.js transparente superpuesta al video / mesa virtual
  useEffect(() => {
    if (!open || tab !== 'camera_filter') return;
    const host = overlayCanvasHostRef.current;
    if (!host) return;

    const scene = new THREE.Scene();
    const w = Math.max(host.clientWidth, 300);
    const h = Math.max(host.clientHeight, 300);

    const camera = new THREE.PerspectiveCamera(40, w / h, 0.1, 40);
    camera.position.set(0, 2.2, 4.4);
    camera.lookAt(0, 0.5, 0);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(w, h);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    host.appendChild(renderer.domElement);
    filterRendererRef.current = renderer;

    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envRT = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.6;
    roomEnv.dispose();
    pmrem.dispose();

    const hemi = new THREE.HemisphereLight('#FFFFFF', '#B59B82', 0.9);
    scene.add(hemi);

    const dir = new THREE.DirectionalLight('#FFF6EA', 1.55);
    dir.position.set(3.5, 7, 4.5);
    dir.castShadow = true;
    dir.shadow.mapSize.set(1024, 1024);
    scene.add(dir);

    const anchorGroup = new THREE.Group();
    scene.add(anchorGroup);

    // Sombra suave realista sobre la mesa real
    const shadowGeo = new THREE.CircleGeometry(3.2, 40);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.ShadowMaterial({ color: '#1E110B', opacity: 0.36 });
    const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
    shadowMesh.position.y = -0.27;
    shadowMesh.receiveShadow = true;
    anchorGroup.add(shadowMesh);

    const rig: CakeRig = buildCakeRig(config, customImageEl);
    rig.interiorGroup.visible = false;
    rig.cutawayGroup.visible = false;
    rig.exteriorGroup.visible = true;
    anchorGroup.add(rig.root);

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const nw = Math.max(entry.contentRect.width, 200);
        const nh = Math.max(entry.contentRect.height, 200);
        camera.aspect = nw / nh;
        camera.updateProjectionMatrix();
        renderer.setSize(nw, nh);
      }
    });
    ro.observe(host);

    let rafId = 0;
    const renderLoop = () => {
      rafId = requestAnimationFrame(renderLoop);
      const st = filterStateRef.current;

      const tiltRad = THREE.MathUtils.degToRad(st.tableTilt);
      const dist = 5.4;
      camera.position.set(0, Math.sin(tiltRad) * dist + 0.55, Math.cos(tiltRad) * dist);
      camera.lookAt(0, 0.55, 0);

      anchorGroup.position.set(st.posOffset.x * 2.1, st.posOffset.y * 1.4, 0);
      anchorGroup.scale.setScalar(st.cakeScale);
      rig.root.rotation.y = THREE.MathUtils.degToRad(st.cakeRotDeg);

      renderer.render(scene, camera);
    };
    renderLoop();

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      envRT.dispose();
      rig.dispose();
      shadowGeo.dispose();
      shadowMat.dispose();
      renderer.dispose();
      filterRendererRef.current = null;
      if (renderer.domElement.parentNode === host) {
        host.removeChild(renderer.domElement);
      }
    };
  }, [open, tab, config, customImageEl]);

  // Exportar modelo GLB + USDZ al entrar en la pestaña de AR Nativo
  useEffect(() => {
    if (!open || tab !== 'native_ar') return;
    let cancelled = false;
    let currentExport: ARExportResult | null = null;

    const prepareNativeAR = async () => {
      setArLoading(true);
      setArError(null);
      try {
        await import('@google/model-viewer');
        const exported = await exportCakeForNativeAR(config, customImageEl);
        if (cancelled) {
          exported.cleanup();
          return;
        }
        currentExport = exported;
        setArExport(exported);
      } catch {
        if (!cancelled) {
          setArError('No pudimos generar el modelo 3D para AR nativo. Probá el modo Filtro Cámara en vivo.');
        }
      } finally {
        if (!cancelled) setArLoading(false);
      }
    };

    prepareNativeAR();

    return () => {
      cancelled = true;
      currentExport?.cleanup();
      setArExport(null);
    };
  }, [open, tab, config, customImageEl]);

  // Arrastrar la torta sobre la mesa con el dedo o mouse
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: posOffset.x,
      origY: posOffset.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const dx = ((e.clientX - dragRef.current.startX) / Math.max(rect.width, 1)) * 2;
    const dy = -((e.clientY - dragRef.current.startY) / Math.max(rect.height, 1)) * 2;
    setPosOffset({
      x: Math.max(-0.85, Math.min(0.85, dragRef.current.origX + dx)),
      y: Math.max(-0.8, Math.min(0.75, dragRef.current.origY + dy)),
    });
  };

  const handlePointerUp = () => {
    dragRef.current.active = false;
  };

  // Sacar foto combinada (Cámara o Mesa virtual + Torta 3D + Sello)
  const handleTakeSnapshot = () => {
    const webglCanvas = filterRendererRef.current?.domElement;
    if (!webglCanvas) return;

    const out = document.createElement('canvas');
    out.width = webglCanvas.width;
    out.height = webglCanvas.height;
    const ctx = out.getContext('2d');
    if (!ctx) return;

    const video = videoRef.current;
    if (cameraStatus === 'active' && video && video.readyState >= 2) {
      // Cover-fit del stream de video en el canvas final
      const vRatio = video.videoWidth / Math.max(video.videoHeight, 1);
      const cRatio = out.width / Math.max(out.height, 1);
      let sw = video.videoWidth;
      let sh = video.videoHeight;
      let sx = 0;
      let sy = 0;
      if (vRatio > cRatio) {
        sw = video.videoHeight * cRatio;
        sx = (video.videoWidth - sw) / 2;
      } else {
        sh = video.videoWidth / cRatio;
        sy = (video.videoHeight - sh) / 2;
      }
      ctx.drawImage(video, sx, sy, sw, sh, 0, 0, out.width, out.height);
    } else {
      // Dibujar mesa cálida virtual para la captura en modo fallback
      const bgGrad = ctx.createLinearGradient(0, 0, 0, out.height);
      bgGrad.addColorStop(0, '#E9DFD3');
      bgGrad.addColorStop(0.55, '#D9C8B4');
      bgGrad.addColorStop(0.56, '#A67C59');
      bgGrad.addColorStop(1, '#7D583B');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, out.width, out.height);
    }

    // Superponer torta 3D con sombra
    ctx.drawImage(webglCanvas, 0, 0, out.width, out.height);

    // Sello discreto con datos de la torta
    const label = `${STORE_CONFIG.brandName} · ${metrics.guests} porciones · ${metrics.dimensionsLabel}`;
    ctx.font = `600 ${Math.max(14, Math.round(out.width * 0.024))}px "Plus Jakarta Sans", sans-serif`;
    const tw = ctx.measureText(label).width;
    const padX = 20;
    const boxH = Math.max(34, Math.round(out.width * 0.055));
    const bx = (out.width - (tw + padX * 2)) / 2;
    const by = out.height - boxH - 18;
    ctx.fillStyle = 'rgba(43, 30, 26, 0.78)';
    ctx.beginPath();
    ctx.roundRect(bx, by, tw + padX * 2, boxH, 999);
    ctx.fill();
    ctx.fillStyle = '#FAF6F0';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, bx + padX, by + boxH / 2);

    const dataUrl = out.toDataURL('image/png');
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = `mi-torta-${metrics.guests}-porciones.png`;
    link.click();

    setPhotoSavedMsg('¡Foto guardada en tus descargas!');
    setTimeout(() => setPhotoSavedMsg(null), 3000);
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="ar-modal-title"
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      {/* Cabecera */}
      <div className="flex items-center justify-between gap-3 border-b border-[#E6DACB] px-4 py-3.5 sm:px-6">
        <div>
          <h1 id="ar-modal-title" className="font-display text-lg font-semibold text-[#2B1E1A] sm:text-xl">
            Probá tu torta sobre la mesa
          </h1>
          <p className="text-xs text-[#68554E]">
            Escala real: {metrics.dimensionsLabel} (~{metrics.estimatedWeightKg} kg)
          </p>
        </div>

        <button
          type="button"
          onClick={() => dialogRef.current?.close()}
          aria-label="Cerrar vista de cámara y realidad aumentada"
          className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-[#E6DACB] text-[#2B1E1A] transition hover:bg-[#F3ECE2]"
          autoFocus
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Selector de modo híbrido */}
      <div className="flex gap-2 border-b border-[#E6DACB] bg-[#FAF6F0] px-4 py-2.5 sm:px-6">
        <button
          type="button"
          onClick={() => setTab('camera_filter')}
          className={`flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition sm:text-sm ${
            tab === 'camera_filter'
              ? 'bg-[#8C3B2B] text-white shadow-sm'
              : 'bg-white text-[#5B4942] hover:bg-[#F3ECE2]'
          }`}
        >
          <Camera className="h-4 w-4" />
          <span>Filtro Cámara en Vivo</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('native_ar')}
          className={`flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition sm:text-sm ${
            tab === 'native_ar'
              ? 'bg-[#8C3B2B] text-white shadow-sm'
              : 'bg-white text-[#5B4942] hover:bg-[#F3ECE2]'
          }`}
        >
          <Smartphone className="h-4 w-4" />
          <span>AR Nativo (Escala real)</span>
        </button>
      </div>

      {/* Cuerpo del modal */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-5">
        {tab === 'camera_filter' ? (
          <div className="space-y-4">
            {/* Visor estilo filtro de TikTok */}
            <div
              className="relative aspect-[4/3] max-h-[52dvh] w-full overflow-hidden rounded-2xl border border-[#E6DACB] bg-[#2B1E1A] shadow-inner select-none sm:aspect-[16/9]"
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
            >
              {/* Video de cámara trasera */}
              <video
                ref={videoRef}
                playsInline
                muted
                className={`h-full w-full object-cover ${cameraStatus === 'active' ? 'block' : 'hidden'}`}
              />

              {/* Fondo de mesa virtual si no hay cámara disponible */}
              {cameraStatus !== 'active' && (
                <div className="absolute inset-0 flex flex-col">
                  <div className="h-[54%] w-full bg-[linear-gradient(180deg,#EFE6DA_0%,#DDD0BF_100%)]" />
                  <div className="h-[46%] w-full border-t-2 border-[#B98D69] bg-[repeating-linear-gradient(90deg,#9E7351_0px,#9E7351_42px,#926847_42px,#926847_84px)] opacity-95" />
                </div>
              )}

              {/* Canvas 3D transparente encima */}
              <div
                ref={overlayCanvasHostRef}
                className="absolute inset-0 cursor-move touch-none"
              />

              {/* Controles superiores flotantes */}
              <div className="pointer-events-none absolute inset-x-3 top-3 flex items-start justify-between gap-2">
                <div className="rounded-full bg-black/55 px-3 py-1 text-[11px] font-medium text-white backdrop-blur-sm">
                  Arrastrá la torta para ubicarla sobre la mesa
                </div>

                {cameraStatus === 'active' && (
                  <button
                    type="button"
                    onClick={() => setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))}
                    className="pointer-events-auto inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-black/60 px-3 py-1.5 text-xs font-medium text-white backdrop-blur-sm hover:bg-black/80"
                  >
                    <SwitchCamera className="h-3.5 w-3.5" />
                    <span>Girar cámara</span>
                  </button>
                )}
              </div>

              {/* Aviso de foto guardada */}
              {photoSavedMsg && (
                <div className="absolute inset-x-0 bottom-16 flex justify-center">
                  <span className="rounded-full bg-[#2B1E1A] px-4 py-1.5 text-xs font-semibold text-white shadow-lg">
                    {photoSavedMsg}
                  </span>
                </div>
              )}

              {/* Botón disparador de foto */}
              <div className="absolute inset-x-0 bottom-3 flex items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setPosOffset({ x: 0, y: -0.28 });
                    setCakeScale(0.92);
                    setTableTilt(28);
                  }}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-black/55 px-3 py-2 text-xs font-medium text-white backdrop-blur-sm hover:bg-black/75"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Centrar</span>
                </button>

                <button
                  type="button"
                  onClick={handleTakeSnapshot}
                  className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-white px-5 py-2.5 text-xs font-bold text-[#2B1E1A] shadow-lg transition hover:bg-[#FAF6F0] active:scale-95"
                >
                  <Camera className="h-4 w-4 text-[#8C3B2B]" />
                  <span>Sacar Foto</span>
                </button>
              </div>
            </div>

            {cameraHint && (
              <p className="rounded-xl bg-[#FAF6F0] px-3.5 py-2 text-xs text-[#68554E]">
                {cameraHint}
              </p>
            )}

            {/* Sliders de ajuste rápido para calzarla perfecto en la mesa */}
            <div className="grid grid-cols-1 gap-3 rounded-2xl border border-[#E6DACB] bg-[#FAF6F0] p-3.5 sm:grid-cols-3">
              <label className="block text-xs">
                <div className="mb-1 flex justify-between font-medium text-[#2B1E1A]">
                  <span>Tamaño en pantalla</span>
                  <span className="text-[#8C3B2B]">{Math.round(cakeScale * 100)}%</span>
                </div>
                <input
                  type="range"
                  className="brand-slider"
                  min={0.45}
                  max={1.75}
                  step={0.05}
                  value={cakeScale}
                  onChange={(e) => setCakeScale(Number(e.target.value))}
                />
              </label>

              <label className="block text-xs">
                <div className="mb-1 flex justify-between font-medium text-[#2B1E1A]">
                  <span>Ángulo de la mesa</span>
                  <span className="text-[#8C3B2B]">{tableTilt}°</span>
                </div>
                <input
                  type="range"
                  className="brand-slider"
                  min={10}
                  max={68}
                  step={1}
                  value={tableTilt}
                  onChange={(e) => setTableTilt(Number(e.target.value))}
                />
              </label>

              <label className="block text-xs">
                <div className="mb-1 flex justify-between font-medium text-[#2B1E1A]">
                  <span className="inline-flex items-center gap-1">
                    <RotateCw className="h-3 w-3" /> Girar torta
                  </span>
                  <span className="text-[#8C3B2B]">{cakeRotDeg}°</span>
                </div>
                <input
                  type="range"
                  className="brand-slider"
                  min={0}
                  max={360}
                  step={5}
                  value={cakeRotDeg}
                  onChange={(e) => setCakeRotDeg(Number(e.target.value))}
                />
              </label>
            </div>
          </div>
        ) : (
          /* PESTAÑA 2: AR NATIVO A ESCALA REAL (WEBXR / QUICK LOOK) */
          <div className="space-y-4">
            <div className="relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-2xl border border-[#E6DACB] bg-[radial-gradient(circle_at_50%_40%,#FFFDF9,#EFE5D8)] sm:aspect-[16/10]">
              {arLoading && (
                <div className="flex flex-col items-center gap-2 text-sm text-[#68554E]">
                  <Sparkles className="h-6 w-6 animate-pulse text-[#8C3B2B]" />
                  <span>Preparando modelo 3D a escala real ({metrics.dimensionsLabel})...</span>
                </div>
              )}

              {arError && !arLoading && (
                <div className="max-w-md p-6 text-center text-sm text-[#8C3B2B]">{arError}</div>
              )}

              {!arLoading && !arError && arExport && (
                <model-viewer
                  src={arExport.glbUrl}
                  ios-src={arExport.usdzUrl ?? undefined}
                  alt={`Torta 3D para ${metrics.guests} personas`}
                  ar
                  ar-modes="webxr scene-viewer quick-look"
                  ar-scale="fixed"
                  camera-controls
                  auto-rotate
                  shadow-intensity="1"
                  exposure="1.05"
                  style={{ width: '100%', height: '100%' }}
                >
                  <button
                    slot="ar-button"
                    type="button"
                    className="absolute right-4 bottom-4 inline-flex cursor-pointer items-center gap-2 rounded-full bg-[#8C3B2B] px-4 py-2.5 text-xs font-semibold text-white shadow-lg hover:bg-[#722E20]"
                  >
                    <Smartphone className="h-4 w-4" />
                    <span>Colocar en mi mesa (AR Real)</span>
                  </button>
                </model-viewer>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E6DACB] bg-[#FAF6F0] p-3.5 text-xs text-[#5B4942]">
              <p className="max-w-lg">
                <strong>AR a escala real:</strong> El modelo se exporta con las dimensiones físicas exactas (
                <strong>{metrics.dimensionsLabel}</strong>). En Android (Chrome) e iPhone (Safari), tocá el botón{' '}
                <em>Colocar en mi mesa</em> para detectar la superficie con la cámara.
              </p>

              {arExport && (
                <a
                  href={arExport.glbUrl}
                  download={`torta-${metrics.guests}-porciones.glb`}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#D5C6B4] bg-white px-3.5 py-2 font-semibold text-[#2B1E1A] hover:bg-[#F3ECE2]"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Descargar .GLB</span>
                </a>
              )}
            </div>
          </div>
        )}
      </div>
    </dialog>
  );
}
