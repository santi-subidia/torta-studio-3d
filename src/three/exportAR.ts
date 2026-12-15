import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { USDZExporter } from 'three/examples/jsm/exporters/USDZExporter.js';
import { buildCakeRig } from './buildCake';
import type { CakeConfigState } from '../config/cakeConfig';

export interface ARExportResult {
  glbUrl: string;
  usdzUrl: string | null;
  cleanup: () => void;
}

/**
 * Exporta la torta armada exactamente a escala física real en metros (1 unidad de escena = 10 cm = 0.1 m)
 * para Android (WebXR / Scene Viewer .glb) y iPhone/iPad (Apple Quick Look .usdz).
 */
export async function exportCakeForNativeAR(
  state: CakeConfigState,
  customImageElement: HTMLImageElement | null
): Promise<ARExportResult> {
  const rig = buildCakeRig(state, customImageElement, {
    includeCutaway: false,
    includeInterior: false,
    includeExterior: true,
  });

  // En AR nativo queremos la torta cerrada con su diseño exterior completo y plato
  rig.interiorGroup.visible = false;
  rig.cutawayGroup.visible = false;
  rig.exteriorGroup.visible = true;

  // 1 unidad de nuestra escena = 10 cm = 0.1 metros reales
  const exportScene = new THREE.Scene();
  const cloneRoot = rig.root;
  cloneRoot.scale.setScalar(0.1);
  // Apoyar la base del plato exactamente en y = 0 para que pose sobre la mesa
  cloneRoot.position.y = 0.025;
  cloneRoot.updateMatrixWorld(true);
  exportScene.add(cloneRoot);

  // 1. Exportar GLB (universal WebXR / Android Scene Viewer / <model-viewer>)
  const gltfExporter = new GLTFExporter();
  const glbBuffer = await new Promise<ArrayBuffer>((resolve, reject) => {
    gltfExporter.parse(
      exportScene,
      (result) => {
        if (result instanceof ArrayBuffer) {
          resolve(result);
        } else {
          const json = JSON.stringify(result);
          resolve(new TextEncoder().encode(json).buffer);
        }
      },
      (err) => reject(err),
      { binary: true, onlyVisible: true }
    );
  });

  const glbBlob = new Blob([glbBuffer], { type: 'model/gltf-binary' });
  const glbUrl = URL.createObjectURL(glbBlob);

  // 2. Exportar USDZ para iOS AR Quick Look (best-effort)
  let usdzUrl: string | null = null;
  try {
    const usdzExporter = new USDZExporter();
    const usdzBytes = await usdzExporter.parseAsync(exportScene);
    const usdzBlob = new Blob([usdzBytes], { type: 'model/vnd.usdz+zip' });
    usdzUrl = URL.createObjectURL(usdzBlob);
  } catch {
    usdzUrl = null;
  }

  rig.dispose();

  return {
    glbUrl,
    usdzUrl,
    cleanup: () => {
      URL.revokeObjectURL(glbUrl);
      if (usdzUrl) URL.revokeObjectURL(usdzUrl);
    },
  };
}
