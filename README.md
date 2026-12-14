# Dulce Studio 3D — Presupuestador Interactivo de Tortas 3D

Aplicación web interactiva construida con **React + TypeScript + Three.js + Tailwind CSS** para diseñar tortas en 3D en tiempo real, calcular presupuestos por porciones/peso y visualizarlas sobre una mesa real o con cámara/Realidad Aumentada.

## Funcionalidades del MVP

- **Visor 3D interactivo 360° sobre mesa real:**
  - Elegí superficie de mesa (**Madera**, **Mármol** o **Mantel de lino**) con iluminación natural de comedor y sombras de contacto.
  - Objetos de **escala real** en cm (copa de cristal, taza de café, plato de postre y tenedor) que se reacomodan automáticamente al cambiar la cantidad de invitados.
  - Tres modos de visualización en cualquier momento: **Entera**, **Porción cortada (Cutaway con relieve 3D)** y **Capas abiertas**.
- **Flujo guiado en 5 pasos:**
  1. **Tamaño y forma:** Control de 8 a 60 personas + Redonda o Rectangular, recalculando diámetro/medidas reales en cm y peso en kg.
  2. **Bizcochuelo y capas:** 1 o 2 capas de relleno (se parte en 2 o 3 pisos) con texturas fotográficas PBR de miga (**Vainilla**, **Chocolate Intenso**, **Marmolado** y **Red Velvet**).
  3. **Rellenos esculpidos en 3D:** **Dulce de Leche Repostero**, **Crema Bariloche**, **Ganache de Chocolate**, **Chantilly con Frutillas** (mitades 3D reales), **Crema Cookies & Oreo** (trozos 3D reales) y **Mousse de Maracuyá** (coulis brillante + semillas).
  4. **Diseño exterior:** 3 estilos inspirados en pastelería artesanal (**Choco Ganache & Rosetas**, **Clásica Crema & Frutas**, **Buttercream Alta & Mariposas**), **Buttercream Liso a tu color (+ Drip opcional)** y **Subir Tu Propio Diseño** (extrae la paleta automáticamente en el navegador y aplica la foto como lámina comestible o envolvente lateral).
  5. **Presupuesto y WhatsApp:** Ficha técnica, desglose estimado en ARS `$`, copia rápida y envío prearmado directo por WhatsApp.
- **Modo Cámara + Realidad Aumentada (AR):**
  - **Filtro de cámara en vivo** (WebRTC + Three.js transparente con captura de foto descargable y mesa virtual de respaldo en escritorio).
  - **AR Nativo a escala real** exportando la torta exacta en `.glb` / `.usdz` (1 unidad = 10 cm) con `<model-viewer>` para WebXR, Android Scene Viewer y Apple AR Quick Look.

## Cómo ejecutarlo localmente

```bash
npm install
npm run dev
```

Para generar el build de producción:

```bash
npm run build
```

## Personalización rápida

Todos los parámetros del negocio (nombre de marca, número de WhatsApp, precio base por kilo, sabores, rellenos y diseños) se editan desde un único archivo:

- `src/config/cakeConfig.ts`
