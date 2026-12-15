"""
Generador headless en Blender 5.3.1 de modelos 3D esculpidos de pastelería
con texturas PBR horneadas (Base Color, Normal, Roughness) exportados a .glb
para public/models/.

Uso:
  blender --background --python scripts/generate_bakery_models.py
"""

import math
import os
import random
import bpy
import bmesh
from mathutils import Euler, Matrix, Vector

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT_DIR, 'public', 'models')
PREVIEW_PATH = os.path.join(ROOT_DIR, 'scripts', 'models_preview.png')
os.makedirs(OUT_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for col in list(bpy.data.collections):
        bpy.data.collections.remove(col)


def setup_cycles(samples=12):
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = samples
    scene.cycles.use_denoising = False
    scene.render.bake.use_pass_direct = False
    scene.render.bake.use_pass_indirect = False
    scene.render.bake.use_pass_color = True
    scene.render.bake.normal_space = 'TANGENT'
    scene.render.bake.margin = 6


def ensure_uv_unwrap(obj):
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    if not obj.data.uv_layers:
        obj.data.uv_layers.new(name='UVMap')
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.025)
    bpy.ops.object.mode_set(mode='OBJECT')
    obj.select_set(False)


def bake_object_pbr(
    obj,
    name_prefix,
    tex_size=512,
    bake_metallic=False,
    coat_weight=0.0,
    coat_roughness=0.1,
    ior=1.45,
):
    """Hornea los materiales procedurales de `obj` a BaseColor/Normal/Roughness y reemplaza con Principled BSDF limpio."""
    ensure_uv_unwrap(obj)

    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj

    def new_img(suffix, colorspace='sRGB'):
        img = bpy.data.images.new(f'{name_prefix}_{suffix}', tex_size, tex_size, alpha=False)
        img.colorspace_settings.name = colorspace
        return img

    img_albedo = new_img('albedo', 'sRGB')
    img_rough = new_img('rough', 'Non-Color')
    img_normal = new_img('normal', 'Non-Color')
    img_metal = new_img('metal', 'Non-Color') if bake_metallic else None

    def run_bake(bake_type, target_img):
        temp_nodes = []
        for mat in obj.data.materials:
            nt = mat.node_tree
            tex_node = nt.nodes.new('ShaderNodeTexImage')
            tex_node.image = target_img
            nt.nodes.active = tex_node
            temp_nodes.append((nt, tex_node))
        bpy.ops.object.bake(type=bake_type)
        for nt, node in temp_nodes:
            nt.nodes.remove(node)

    run_bake('DIFFUSE', img_albedo)
    run_bake('ROUGHNESS', img_rough)
    run_bake('NORMAL', img_normal)

    if bake_metallic and img_metal is not None:
        # Convertir Metallic a Emission temporalmente para hornear mapa metálico exacto
        saved_links = []
        for mat in obj.data.materials:
            nt = mat.node_tree
            out_node = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL')
            bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
            orig_link = out_node.inputs['Surface'].links[0].from_socket if out_node.inputs['Surface'].links else None
            saved_links.append((nt, out_node, orig_link))

            emit = nt.nodes.new('ShaderNodeEmission')
            m_inp = bsdf.inputs['Metallic']
            if m_inp.links:
                nt.links.new(m_inp.links[0].from_socket, emit.inputs['Color'])
            else:
                v = m_inp.default_value
                emit.inputs['Color'].default_value = (v, v, v, 1.0)
            nt.links.new(emit.outputs['Emission'], out_node.inputs['Surface'])

        run_bake('EMIT', img_metal)
        for nt, out_node, orig_link in saved_links:
            if orig_link:
                nt.links.new(orig_link, out_node.inputs['Surface'])

    # Empaquetar imágenes en memoria para que GLTFExporter las incluya en el .glb
    for im in [img_albedo, img_rough, img_normal, img_metal]:
        if im is not None:
            im.pack()

    # Reemplazar materiales por un único Principled BSDF limpio optimizado para glTF 2.0
    export_mat = bpy.data.materials.new(f'{name_prefix}_PBR')
    nt = export_mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    bsdf.inputs['IOR'].default_value = ior
    bsdf.inputs['Coat Weight'].default_value = coat_weight
    bsdf.inputs['Coat Roughness'].default_value = coat_roughness
    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])

    tex_col = nt.nodes.new('ShaderNodeTexImage')
    tex_col.image = img_albedo
    nt.links.new(tex_col.outputs['Color'], bsdf.inputs['Base Color'])

    tex_r = nt.nodes.new('ShaderNodeTexImage')
    tex_r.image = img_rough
    nt.links.new(tex_r.outputs['Color'], bsdf.inputs['Roughness'])

    tex_n = nt.nodes.new('ShaderNodeTexImage')
    tex_n.image = img_normal
    nmap = nt.nodes.new('ShaderNodeNormalMap')
    nmap.inputs['Strength'].default_value = 1.0
    nt.links.new(tex_n.outputs['Color'], nmap.inputs['Color'])
    nt.links.new(nmap.outputs['Normal'], bsdf.inputs['Normal'])

    if img_metal is not None:
        tex_m = nt.nodes.new('ShaderNodeTexImage')
        tex_m.image = img_metal
        nt.links.new(tex_m.outputs['Color'], bsdf.inputs['Metallic'])

    obj.data.materials.clear()
    obj.data.materials.append(export_mat)
    obj.select_set(False)


def export_active_glb(objects, filename):
    bpy.ops.object.select_all(action='DESELECT')
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]

    out_path = os.path.join(OUT_DIR, filename)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        use_selection=True,
        export_format='GLB',
        export_apply=True,
        export_materials='EXPORT',
        export_image_format='AUTO',
        export_draco_mesh_compression_enable=False,
    )
    size_kb = os.path.getsize(out_path) / 1024
    print(f'Exported {filename}: {size_kb:.1f} KB')


def make_strawberry_skin_material(name='BerrySkinMat'):
    mat = bpy.data.materials.new(name)
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])

    tex_coord = nt.nodes.new('ShaderNodeTexCoord')

    # Gradiente vertical del rojo maduro en espacio lineal (evita tonos rosados en sRGB)
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(tex_coord.outputs['Generated'], sep.inputs['Vector'])

    grad_ramp = nt.nodes.new('ShaderNodeValToRGB')
    grad_ramp.color_ramp.elements[0].position = 0.05
    grad_ramp.color_ramp.elements[0].color = (0.19, 0.004, 0.008, 1.0)
    e_mid = grad_ramp.color_ramp.elements.new(0.45)
    e_mid.color = (0.38, 0.008, 0.012, 1.0)
    grad_ramp.color_ramp.elements[2].position = 0.92
    grad_ramp.color_ramp.elements[2].color = (0.56, 0.018, 0.022, 1.0)
    nt.links.new(sep.outputs['Z'], grad_ramp.inputs['Fac'])

    # Semillas en hoyuelos Voronoi (F1)
    vor = nt.nodes.new('ShaderNodeTexVoronoi')
    vor.feature = 'F1'
    vor.inputs['Scale'].default_value = 18.0
    vor.inputs['Randomness'].default_value = 0.32
    nt.links.new(tex_coord.outputs['Object'], vor.inputs['Vector'])

    # Máscara de semilla (centro del Voronoi)
    seed_ramp = nt.nodes.new('ShaderNodeValToRGB')
    seed_ramp.color_ramp.elements[0].position = 0.085
    seed_ramp.color_ramp.elements[0].color = (1.0, 1.0, 1.0, 1.0)
    seed_ramp.color_ramp.elements[1].position = 0.135
    seed_ramp.color_ramp.elements[1].color = (0.0, 0.0, 0.0, 1.0)
    nt.links.new(vor.outputs['Distance'], seed_ramp.inputs['Fac'])

    # Sombra suave en el borde del hoyuelo
    pit_ramp = nt.nodes.new('ShaderNodeValToRGB')
    pit_ramp.color_ramp.elements[0].position = 0.12
    pit_ramp.color_ramp.elements[0].color = (0.28, 0.004, 0.006, 1.0)
    pit_ramp.color_ramp.elements[1].position = 0.34
    pit_ramp.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)
    nt.links.new(vor.outputs['Distance'], pit_ramp.inputs['Fac'])

    mix_pit = nt.nodes.new('ShaderNodeMix')
    mix_pit.data_type = 'RGBA'
    mix_pit.blend_type = 'MULTIPLY'
    mix_pit.inputs['Factor'].default_value = 0.65
    nt.links.new(grad_ramp.outputs['Color'], mix_pit.inputs['A'])
    nt.links.new(pit_ramp.outputs['Color'], mix_pit.inputs['B'])

    mix_seed = nt.nodes.new('ShaderNodeMix')
    mix_seed.data_type = 'RGBA'
    nt.links.new(seed_ramp.outputs['Color'], mix_seed.inputs['Factor'])
    nt.links.new(mix_pit.outputs['Result'], mix_seed.inputs['A'])
    mix_seed.inputs['B'].default_value = (0.76, 0.45, 0.10, 1.0)
    nt.links.new(mix_seed.outputs['Result'], bsdf.inputs['Base Color'])

    # Roughness: piel húmeda ~0.12 vs semilla ~0.44
    mix_rough = nt.nodes.new('ShaderNodeMix')
    mix_rough.data_type = 'FLOAT'
    nt.links.new(seed_ramp.outputs['Color'], mix_rough.inputs['Factor'])
    mix_rough.inputs['A'].default_value = 0.12
    mix_rough.inputs['B'].default_value = 0.44
    nt.links.new(mix_rough.outputs['Result'], bsdf.inputs['Roughness'])

    # Relieve de hoyuelos + semilla central en el Bump
    dimple_ramp = nt.nodes.new('ShaderNodeValToRGB')
    dimple_ramp.color_ramp.elements[0].position = 0.0
    dimple_ramp.color_ramp.elements[0].color = (0.78, 0.78, 0.78, 1.0)
    e_s = dimple_ramp.color_ramp.elements.new(0.11)
    e_s.color = (0.12, 0.12, 0.12, 1.0)
    e_rim = dimple_ramp.color_ramp.elements.new(0.36)
    e_rim.color = (0.85, 0.85, 0.85, 1.0)
    dimple_ramp.color_ramp.elements[3].position = 1.0
    dimple_ramp.color_ramp.elements[3].color = (0.92, 0.92, 0.92, 1.0)
    nt.links.new(vor.outputs['Distance'], dimple_ramp.inputs['Fac'])

    bump = nt.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = 0.55
    bump.inputs['Distance'].default_value = 0.02
    nt.links.new(dimple_ramp.outputs['Color'], bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
    return mat


def make_strawberry_pulp_material(name='BerryPulpMat'):
    mat = bpy.data.materials.new(name)
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])

    tex_coord = nt.nodes.new('ShaderNodeTexCoord')
    # Coordenadas del objeto centradas en (0, 0) para forma radial del corte
    mapping = nt.nodes.new('ShaderNodeMapping')
    mapping.inputs['Scale'].default_value = (1.15, 0.95, 1.0)
    nt.links.new(tex_coord.outputs['Object'], mapping.inputs['Vector'])

    grad = nt.nodes.new('ShaderNodeTexGradient')
    grad.gradient_type = 'QUADRATIC_SPHERE'
    nt.links.new(mapping.outputs['Vector'], grad.inputs['Vector'])

    # Invertir para que 0 = centro crema, 1 = borde rojo intenso
    inv = nt.nodes.new('ShaderNodeMath')
    inv.operation = 'SUBTRACT'
    inv.inputs[0].default_value = 1.0
    nt.links.new(grad.outputs['Fac'], inv.inputs[1])

    # Líneas fibrosas radiales
    noise = nt.nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = 18.0
    noise.inputs['Detail'].default_value = 6.0
    nt.links.new(tex_coord.outputs['Object'], noise.inputs['Vector'])

    mix_f = nt.nodes.new('ShaderNodeMath')
    mix_f.operation = 'ADD'
    nt.links.new(inv.outputs['Value'], mix_f.inputs[0])
    mul_n = nt.nodes.new('ShaderNodeMath')
    mul_n.operation = 'MULTIPLY'
    mul_n.inputs[1].default_value = 0.14
    nt.links.new(noise.outputs['Fac'], mul_n.inputs[0])
    nt.links.new(mul_n.outputs['Value'], mix_f.inputs[1])

    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position = 0.16
    ramp.color_ramp.elements[0].color = (0.94, 0.72, 0.72, 1.0)
    e1 = ramp.color_ramp.elements.new(0.42)
    e1.color = (0.76, 0.14, 0.18, 1.0)
    e2 = ramp.color_ramp.elements.new(0.72)
    e2.color = (0.50, 0.015, 0.025, 1.0)
    ramp.color_ramp.elements[3].position = 0.95
    ramp.color_ramp.elements[3].color = (0.28, 0.005, 0.01, 1.0)
    nt.links.new(mix_f.outputs['Value'], ramp.inputs['Fac'])

    nt.links.new(ramp.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.18

    bump = nt.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = 0.2
    bump.inputs['Distance'].default_value = 0.008
    nt.links.new(noise.outputs['Fac'], bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
    return mat


def make_leaf_material(name='LeafMat', dark_hex=(0.06, 0.24, 0.04), light_hex=(0.18, 0.46, 0.09)):
    mat = bpy.data.materials.new(name)
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])

    tex_coord = nt.nodes.new('ShaderNodeTexCoord')
    noise = nt.nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = 14.0
    noise.inputs['Detail'].default_value = 5.0
    nt.links.new(tex_coord.outputs['Object'], noise.inputs['Vector'])

    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position = 0.3
    ramp.color_ramp.elements[0].color = (*dark_hex, 1.0)
    ramp.color_ramp.elements[1].position = 0.72
    ramp.color_ramp.elements[1].color = (*light_hex, 1.0)
    nt.links.new(noise.outputs['Fac'], ramp.inputs['Fac'])

    nt.links.new(ramp.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.36

    bump = nt.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = 0.18
    bump.inputs['Distance'].default_value = 0.006
    nt.links.new(noise.outputs['Fac'], bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
    return mat


def build_strawberry_whole():
    clear_scene()
    setup_cycles(12)

    # 1. Cuerpo cónico-acorazonado de frutilla en Blender (+Z arriba, -Z punta)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=36, ring_count=24, radius=0.45, location=(0, 0, 0))
    berry = bpy.context.active_object
    berry.name = 'StrawberryBody'

    bm = bmesh.new()
    bm.from_mesh(berry.data)
    for v in bm.verts:
        x, y, z = v.co.x, v.co.y, v.co.z
        zn = z / 0.45  # -1 punta .. +1 hombro
        taper = 0.50 + 0.56 * math.pow((zn + 1.0) * 0.5, 0.58)
        angle = math.atan2(y, x)
        lobe = 1.0 + 0.045 * math.sin(angle * 5.0 + 0.4) + 0.025 * math.cos(angle * 3.0)
        collar = 0.03 * max(0.0, zn - 0.65)
        v.co.x = x * taper * lobe * 0.96
        v.co.y = y * taper * lobe * 0.92
        v.co.z = z * 1.15 - collar
    bm.to_mesh(berry.data)
    bm.free()

    bpy.ops.object.shade_smooth()
    skin_mat = make_strawberry_skin_material()
    berry.data.materials.append(skin_mat)

    # 2. Cáliz de 6 sépalos verdes curvados + cabito central
    calyx_bm = bmesh.new()
    sepals = 6
    for s_idx in range(sepals):
        base_angle = (s_idx / sepals) * math.pi * 2.0 + 0.2
        segs = 6
        prev_l = prev_r = None
        for k in range(segs + 1):
            t = k / segs
            r = 0.04 + t * 0.30
            half_w = math.sin(math.pow(t, 0.65) * math.pi) * 0.085 + 0.012 * (1.0 - t)
            z_h = 0.495 + math.sin(t * math.pi * 0.8) * 0.045 - t * t * 0.075
            ca = math.cos(base_angle)
            sa = math.sin(base_angle)
            nx, ny = -sa, ca

            vl = calyx_bm.verts.new((ca * r + nx * half_w, sa * r + ny * half_w, z_h))
            vr = calyx_bm.verts.new((ca * r - nx * half_w, sa * r - ny * half_w, z_h))
            if prev_l is not None:
                calyx_bm.faces.new((prev_l, vl, vr, prev_r))
            prev_l, prev_r = vl, vr

    calyx_mesh = bpy.data.meshes.new('CalyxMesh')
    calyx_bm.to_mesh(calyx_mesh)
    calyx_bm.free()
    calyx_obj = bpy.data.objects.new('Calyx', calyx_mesh)
    bpy.context.collection.objects.link(calyx_obj)

    bpy.context.view_layer.objects.active = calyx_obj
    sol = calyx_obj.modifiers.new('Solidify', 'SOLIDIFY')
    sol.thickness = 0.014
    bpy.ops.object.modifier_apply(modifier='Solidify')

    # Cabito corto
    bpy.ops.mesh.primitive_cylinder_add(vertices=10, radius=0.028, depth=0.14, location=(0, 0, 0.56))
    stem = bpy.context.active_object
    stem.rotation_euler = (0.12, 0.1, 0.0)

    leaf_mat = make_leaf_material('CalyxMat', (0.025, 0.12, 0.015), (0.07, 0.25, 0.03))
    calyx_obj.data.materials.append(leaf_mat)
    stem.data.materials.append(leaf_mat)

    # Unir todo en un solo objeto limpio para hornear UV unificado
    bpy.ops.object.select_all(action='DESELECT')
    berry.select_set(True)
    calyx_obj.select_set(True)
    stem.select_set(True)
    bpy.context.view_layer.objects.active = berry
    bpy.ops.object.join()
    bpy.ops.object.shade_smooth()

    bake_object_pbr(berry, 'strawberry_whole', tex_size=512, coat_weight=0.88, coat_roughness=0.05)
    export_active_glb([berry], 'strawberry_whole.glb')


def build_strawberry_half():
    clear_scene()
    setup_cycles(12)

    # Media frutilla: cúpula hacia +Z (Blender) = +Y (glTF), cara cortada en Z=0 mirando -Z (Blender) = -Y (glTF), largo en Y (Blender) = Z (glTF)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=36, ring_count=24, radius=0.46, location=(0, 0, 0))
    half = bpy.context.active_object
    half.name = 'StrawberryHalf'

    bm = bmesh.new()
    bm.from_mesh(half.data)
    for v in bm.verts:
        x, y, z = v.co.x, v.co.y, v.co.z
        # Aplastar Z < 0 exactamente al plano de corte (Z = 0)
        if z < 0.0:
            z = 0.0
        yn = y / 0.46  # -1 punta .. +1 hombro ancho
        width_scale = 0.98 - max(0.0, -yn) * 0.54 + (0.07 if yn > 0.25 else 0.0)
        # Leve hendidura acorazonada en el hombro
        heart_indent = max(0.0, yn - 0.72) * (1.0 - min(1.0, abs(x) / 0.16)) * 0.22
        v.co.x = x * width_scale
        v.co.y = y * 1.18 - heart_indent
        v.co.z = z * 0.56
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.002)
    bm.to_mesh(half.data)
    bm.free()

    bpy.ops.object.shade_smooth()

    skin_mat = make_strawberry_skin_material('HalfSkinMat')
    pulp_mat = make_strawberry_pulp_material('HalfPulpMat')
    half.data.materials.append(skin_mat)
    half.data.materials.append(pulp_mat)

    # Asignar pulp_mat a las caras en el plano inferior Z ≈ 0
    for poly in half.data.polygons:
        if poly.normal.z < -0.65:
            poly.material_index = 1
        else:
            poly.material_index = 0

    bake_object_pbr(half, 'strawberry_half', tex_size=512, coat_weight=0.88, coat_roughness=0.06)
    export_active_glb([half], 'strawberry_half.glb')


def build_peach_wedge():
    clear_scene()
    setup_cycles(12)

    # Gajo curvo de durazno en plano XZ (Blender) = XY (glTF)
    bm = bmesh.new()
    arc_segs = 22
    prof_segs = 10
    r_outer = 0.50
    r_inner = 0.24
    thickness = 0.22

    rings = []
    for i in range(arc_segs + 1):
        t = i / arc_segs
        ang = math.radians(14 + t * 152)  # arco de ~152°
        taper_end = math.sin(t * math.pi) ** 0.42
        ca, sa = math.cos(ang), math.sin(ang)

        ring = []
        for j in range(prof_segs):
            u = (j / prof_segs) * math.pi * 2.0
            # Sección transversal orgánica de gajo (borde exterior redondeado, borde interior más fino)
            radial_frac = (math.cos(u) + 1.0) * 0.5
            r = r_inner + radial_frac * (r_outer - r_inner) * (0.45 + 0.55 * taper_end)
            y_thick = math.sin(u) * thickness * 0.5 * taper_end * (0.55 + 0.45 * radial_frac)
            ring.append(bm.verts.new((ca * r, y_thick, sa * r)))
        rings.append(ring)

    for i in range(arc_segs):
        for j in range(prof_segs):
            jn = (j + 1) % prof_segs
            bm.faces.new((rings[i][j], rings[i + 1][j], rings[i + 1][jn], rings[i][jn]))

    # Cerrar puntas suavemente
    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    mesh = bpy.data.meshes.new('PeachWedgeMesh')
    bm.to_mesh(mesh)
    bm.free()

    peach = bpy.data.objects.new('PeachWedge', mesh)
    bpy.context.collection.objects.link(peach)
    bpy.context.view_layer.objects.active = peach
    sub = peach.modifiers.new('Subsurf', 'SUBSURF')
    sub.levels = 1
    sub.render_levels = 1
    bpy.ops.object.modifier_apply(modifier='Subsurf')
    bpy.ops.object.shade_smooth()

    mat = bpy.data.materials.new('PeachMat')
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])

    tex_coord = nt.nodes.new('ShaderNodeTexCoord')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(tex_coord.outputs['Generated'], sep.inputs['Vector'])

    # Gradiente cálido de durazno en almíbar en espacio lineal (dorado-ámbar intenso con rubor en el carozo)
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position = 0.05
    ramp.color_ramp.elements[0].color = (0.72, 0.10, 0.010, 1.0)
    em = ramp.color_ramp.elements.new(0.45)
    em.color = (0.90, 0.27, 0.012, 1.0)
    ramp.color_ramp.elements[2].position = 0.9
    ramp.color_ramp.elements[2].color = (0.98, 0.38, 0.022, 1.0)
    nt.links.new(sep.outputs['Z'], ramp.inputs['Fac'])

    noise = nt.nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = 26.0
    noise.inputs['Detail'].default_value = 6.0
    nt.links.new(tex_coord.outputs['Object'], noise.inputs['Vector'])

    mix = nt.nodes.new('ShaderNodeMix')
    mix.data_type = 'RGBA'
    mix.blend_type = 'SOFT_LIGHT'
    mix.inputs['Factor'].default_value = 0.25
    nt.links.new(ramp.outputs['Color'], mix.inputs['A'])
    nt.links.new(noise.outputs['Color'], mix.inputs['B'])
    nt.links.new(mix.outputs['Result'], bsdf.inputs['Base Color'])

    bsdf.inputs['Roughness'].default_value = 0.11
    bump = nt.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = 0.14
    bump.inputs['Distance'].default_value = 0.006
    nt.links.new(noise.outputs['Fac'], bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])

    peach.data.materials.append(mat)
    bake_object_pbr(peach, 'peach_wedge', tex_size=512, coat_weight=0.95, coat_roughness=0.04, ior=1.42)
    export_active_glb([peach], 'peach_wedge.glb')


def build_chocolate_curl():
    clear_scene()
    setup_cycles(12)

    bm = bmesh.new()
    turns = 1.65
    l_segs = 56
    w_segs = 6
    ribbon_w = 0.56
    base_r = 0.14

    rows = []
    for i in range(l_segs + 1):
        t = i / l_segs
        ang = t * math.pi * 2.0 * turns
        r = base_r * (0.65 + t * 0.65)
        cx = math.cos(ang) * r
        cz = math.sin(ang) * r
        y_shift = (t - 0.5) * 0.28

        row = []
        for j in range(w_segs + 1):
            u = j / w_segs - 0.5
            # Bordes irregulares tipo viruta raspada de mármol
            jagged = 1.0 + 0.12 * math.sin(t * 17.0 + u * 5.0) - (t * 2.0 - 1.0) ** 4 * 0.25
            ridge = 0.008 * math.sin(u * math.pi * 6.0)
            row.append(bm.verts.new((cx + ridge, y_shift + u * ribbon_w * jagged, cz)))
        rows.append(row)

    for i in range(l_segs):
        for j in range(w_segs):
            bm.faces.new((rows[i][j], rows[i + 1][j], rows[i + 1][j + 1], rows[i][j + 1]))

    mesh = bpy.data.meshes.new('ChocolateCurlMesh')
    bm.to_mesh(mesh)
    bm.free()

    curl = bpy.data.objects.new('ChocolateCurl', mesh)
    bpy.context.collection.objects.link(curl)
    bpy.context.view_layer.objects.active = curl

    sol = curl.modifiers.new('Solidify', 'SOLIDIFY')
    sol.thickness = 0.026
    bpy.ops.object.modifier_apply(modifier='Solidify')
    bpy.ops.object.shade_smooth()

    mat = bpy.data.materials.new('ChocolateCurlMat')
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])

    tex_coord = nt.nodes.new('ShaderNodeTexCoord')
    wave = nt.nodes.new('ShaderNodeTexWave')
    wave.wave_type = 'BANDS'
    wave.bands_direction = 'Y'
    wave.inputs['Scale'].default_value = 9.0
    wave.inputs['Distortion'].default_value = 3.5
    nt.links.new(tex_coord.outputs['Object'], wave.inputs['Vector'])

    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position = 0.2
    ramp.color_ramp.elements[0].color = (0.038, 0.012, 0.005, 1.0)
    ramp.color_ramp.elements[1].position = 0.85
    ramp.color_ramp.elements[1].color = (0.088, 0.030, 0.012, 1.0)
    nt.links.new(wave.outputs['Fac'], ramp.inputs['Fac'])
    nt.links.new(ramp.outputs['Color'], bsdf.inputs['Base Color'])

    rough_ramp = nt.nodes.new('ShaderNodeValToRGB')
    rough_ramp.color_ramp.elements[0].color = (0.18, 0.18, 0.18, 1.0)
    rough_ramp.color_ramp.elements[1].color = (0.34, 0.34, 0.34, 1.0)
    nt.links.new(wave.outputs['Fac'], rough_ramp.inputs['Fac'])
    nt.links.new(rough_ramp.outputs['Color'], bsdf.inputs['Roughness'])

    bump = nt.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = 0.14
    bump.inputs['Distance'].default_value = 0.008
    nt.links.new(wave.outputs['Fac'], bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])

    curl.data.materials.append(mat)
    bake_object_pbr(curl, 'chocolate_curl', tex_size=512, coat_weight=0.45, coat_roughness=0.22)
    export_active_glb([curl], 'chocolate_curl.glb')


def build_mint_leaf():
    clear_scene()
    setup_cycles(12)

    bm = bmesh.new()
    l_segs = 36
    w_segs = 12
    length = 0.95
    max_half_w = 0.34

    rows = []
    for i in range(l_segs + 1):
        t = i / l_segs  # 0 pecíolo -> 1 punta
        y = -t * length  # Blender -Y = glTF +Z
        profile = math.sin(math.pow(t, 0.72) * math.pi)
        serration = 1.0 + 0.045 * abs(math.sin(t * math.pi * 10.0)) * (1.0 - (t * 2.0 - 1.0) ** 4)
        hw = max_half_w * profile * serration
        arch_z = math.sin(t * math.pi * 0.85) * 0.14 - math.pow(t, 2.2) * 0.08

        row = []
        for j in range(w_segs + 1):
            u = (j / w_segs) * 2.0 - 1.0  # -1..+1
            x = u * hw
            # Pliegue en V en la nervadura central + leve corrugado de venas laterales
            v_fold = abs(u) * 0.065 * profile
            vein_rib = 0.010 * math.sin(t * math.pi * 14.0 - abs(u) * 3.5) * (1.0 - abs(u) * 0.5) * profile
            row.append(bm.verts.new((x, y, arch_z + v_fold + vein_rib)))
        rows.append(row)

    for i in range(l_segs):
        for j in range(w_segs):
            bm.faces.new((rows[i][j], rows[i + 1][j], rows[i + 1][j + 1], rows[i][j + 1]))

    mesh = bpy.data.meshes.new('MintLeafMesh')
    bm.to_mesh(mesh)
    bm.free()

    leaf = bpy.data.objects.new('MintLeaf', mesh)
    bpy.context.collection.objects.link(leaf)
    bpy.context.view_layer.objects.active = leaf

    sol = leaf.modifiers.new('Solidify', 'SOLIDIFY')
    sol.thickness = 0.012
    bpy.ops.object.modifier_apply(modifier='Solidify')
    bpy.ops.object.shade_smooth()

    mat = make_leaf_material('MintLeafMat', (0.018, 0.11, 0.015), (0.065, 0.27, 0.032))
    leaf.data.materials.append(mat)
    bake_object_pbr(leaf, 'mint_leaf', tex_size=512, coat_weight=0.22, coat_roughness=0.28)
    export_active_glb([leaf], 'mint_leaf.glb')


def build_butterfly():
    clear_scene()
    setup_cycles(12)

    # Mariposa 3D con cuerpo dorado, antenas y alas esculpidas con venas doradas metálicas
    wing_bm = bmesh.new()

    def add_wing_pair(side_sign):
        # Silueta orgánica suave de mariposa (ala anterior redondeada + ala posterior delicada)
        u_segs = 18
        v_segs = 16
        grid = []
        for iu in range(u_segs + 1):
            u = iu / u_segs  # 0 cuerpo -> 1 borde exterior
            row = []
            for iv in range(v_segs + 1):
                v = iv / v_segs  # 0 borde posterior -> 1 borde anterior
                # Contorno redondeado: máximo ancho en el medio del ala anterior, suave estrechamiento arriba y abajo
                front_arch = math.sin(math.pow(v, 0.85) * math.pi)
                notch = 1.0 - 0.34 * math.exp(-((v - 0.40) ** 2) / 0.008)
                tip_round = math.sin(u * math.pi * 0.5) ** 0.55 if u < 1.0 else 1.0
                span = 0.44 * (0.28 + 0.72 * front_arch) * notch * (1.0 if v > 0.40 else 0.76)

                x = side_sign * (0.018 + u * span)
                y_front = 0.34 * (0.15 + 0.85 * tip_round) * (1.0 - max(0.0, u - 0.75) * 0.65)
                y_back = -0.32 * (0.20 + 0.80 * math.sin(u * math.pi * 0.78))
                y = y_back + v * (y_front - y_back)
                z = 0.03 + u * 0.19 + math.sin(u * math.pi) * 0.045
                row.append(wing_bm.verts.new((x, y, z)))
            grid.append(row)

        for iu in range(u_segs):
            for iv in range(v_segs):
                v00, v10 = grid[iu][iv], grid[iu + 1][iv]
                v11, v01 = grid[iu + 1][iv + 1], grid[iu][iv + 1]
                if side_sign > 0:
                    wing_bm.faces.new((v00, v10, v11, v01))
                else:
                    wing_bm.faces.new((v00, v01, v11, v10))

    add_wing_pair(1.0)
    add_wing_pair(-1.0)

    wing_mesh = bpy.data.meshes.new('ButterflyWingsMesh')
    wing_bm.to_mesh(wing_mesh)
    wing_bm.free()

    wings = bpy.data.objects.new('ButterflyWings', wing_mesh)
    bpy.context.collection.objects.link(wings)
    bpy.context.view_layer.objects.active = wings
    sol = wings.modifiers.new('Solidify', 'SOLIDIFY')
    sol.thickness = 0.008
    bpy.ops.object.modifier_apply(modifier='Solidify')

    # Cuerpo metálico dorado + antenas
    bpy.ops.mesh.primitive_uv_sphere_add(segments=14, ring_count=10, radius=0.026, location=(0, 0, 0.04))
    body = bpy.context.active_object
    body.scale = (1.0, 5.2, 0.9)
    bpy.ops.object.transform_apply(scale=True)

    ant_bm = bmesh.new()
    for s in (-1.0, 1.0):
        pts = [
            Vector((s * 0.01, 0.11, 0.05)),
            Vector((s * 0.035, 0.19, 0.095)),
            Vector((s * 0.06, 0.26, 0.12)),
        ]
        for idx in range(len(pts) - 1):
            m = Matrix.Translation((pts[idx] + pts[idx + 1]) * 0.5)
            d = pts[idx + 1] - pts[idx]
            rot = Vector((0, 0, 1)).rotation_difference(d.normalized()).to_matrix().to_4x4()
            bmesh.ops.create_cone(
                ant_bm,
                cap_ends=True,
                segments=6,
                radius1=0.005,
                radius2=0.004,
                depth=d.length,
                matrix=m @ rot,
            )
    ant_mesh = bpy.data.meshes.new('AntennaeMesh')
    ant_bm.to_mesh(ant_mesh)
    ant_bm.free()
    antennae = bpy.data.objects.new('Antennae', ant_mesh)
    bpy.context.collection.objects.link(antennae)

    # Material pastel lila-rosa con borde y venas doradas metálicas
    wing_mat = bpy.data.materials.new('ButterflyWingMat')
    nt = wing_mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])

    tc = nt.nodes.new('ShaderNodeTexCoord')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(tc.outputs['Object'], sep.inputs['Vector'])

    abs_x = nt.nodes.new('ShaderNodeMath')
    abs_x.operation = 'ABSOLUTE'
    nt.links.new(sep.outputs['X'], abs_x.inputs[0])

    # Gradiente lila suave -> rosa empolvado en el ala (colores lineales suaves)
    wing_ramp = nt.nodes.new('ShaderNodeValToRGB')
    wing_ramp.color_ramp.elements[0].position = 0.04
    wing_ramp.color_ramp.elements[0].color = (0.46, 0.24, 0.68, 1.0)
    em = wing_ramp.color_ramp.elements.new(0.22)
    em.color = (0.76, 0.50, 0.74, 1.0)
    wing_ramp.color_ramp.elements[2].position = 0.42
    wing_ramp.color_ramp.elements[2].color = (0.90, 0.70, 0.80, 1.0)
    nt.links.new(abs_x.outputs['Value'], wing_ramp.inputs['Fac'])

    # Borde dorado sutil en el contorno exterior del ala (sin rayas cebra)
    edge_ramp = nt.nodes.new('ShaderNodeValToRGB')
    edge_ramp.color_ramp.elements[0].position = 0.34
    edge_ramp.color_ramp.elements[0].color = (0.0, 0.0, 0.0, 1.0)
    edge_ramp.color_ramp.elements[1].position = 0.41
    edge_ramp.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)
    nt.links.new(abs_x.outputs['Value'], edge_ramp.inputs['Fac'])

    # Nervaduras finas orgánicas
    vor = nt.nodes.new('ShaderNodeTexVoronoi')
    vor.feature = 'DISTANCE_TO_EDGE'
    vor.inputs['Scale'].default_value = 6.0
    vor.inputs['Randomness'].default_value = 0.45
    nt.links.new(tc.outputs['Object'], vor.inputs['Vector'])

    vein_ramp = nt.nodes.new('ShaderNodeValToRGB')
    vein_ramp.color_ramp.elements[0].position = 0.0
    vein_ramp.color_ramp.elements[0].color = (1.0, 1.0, 1.0, 1.0)
    vein_ramp.color_ramp.elements[1].position = 0.032
    vein_ramp.color_ramp.elements[1].color = (0.0, 0.0, 0.0, 1.0)
    nt.links.new(vor.outputs['Distance'], vein_ramp.inputs['Fac'])

    gold_mask = nt.nodes.new('ShaderNodeMath')
    gold_mask.operation = 'MAXIMUM'
    nt.links.new(edge_ramp.outputs['Color'], gold_mask.inputs[0])
    nt.links.new(vein_ramp.outputs['Color'], gold_mask.inputs[1])

    mix_gold = nt.nodes.new('ShaderNodeMix')
    mix_gold.data_type = 'RGBA'
    nt.links.new(gold_mask.outputs['Value'], mix_gold.inputs['Factor'])
    nt.links.new(wing_ramp.outputs['Color'], mix_gold.inputs['A'])
    mix_gold.inputs['B'].default_value = (0.82, 0.54, 0.12, 1.0)
    nt.links.new(mix_gold.outputs['Result'], bsdf.inputs['Base Color'])

    mul_metal = nt.nodes.new('ShaderNodeMath')
    mul_metal.operation = 'MULTIPLY'
    mul_metal.inputs[1].default_value = 0.72
    nt.links.new(gold_mask.outputs['Value'], mul_metal.inputs[0])
    nt.links.new(mul_metal.outputs['Value'], bsdf.inputs['Metallic'])

    mix_r = nt.nodes.new('ShaderNodeMix')
    mix_r.data_type = 'FLOAT'
    nt.links.new(gold_mask.outputs['Value'], mix_r.inputs['Factor'])
    mix_r.inputs['A'].default_value = 0.36
    mix_r.inputs['B'].default_value = 0.22
    nt.links.new(mix_r.outputs['Result'], bsdf.inputs['Roughness'])

    gold_mat = bpy.data.materials.new('ButterflyGoldMat')
    gnt = gold_mat.node_tree
    gbsdf = next(n for n in gnt.nodes if n.type == 'BSDF_PRINCIPLED')
    gbsdf.inputs['Base Color'].default_value = (0.88, 0.67, 0.22, 1.0)
    gbsdf.inputs['Metallic'].default_value = 0.92
    gbsdf.inputs['Roughness'].default_value = 0.18

    wings.data.materials.append(wing_mat)
    body.data.materials.append(gold_mat)
    antennae.data.materials.append(gold_mat)

    bpy.ops.object.select_all(action='DESELECT')
    wings.select_set(True)
    body.select_set(True)
    antennae.select_set(True)
    bpy.context.view_layer.objects.active = wings
    bpy.ops.object.join()
    bpy.ops.object.shade_smooth()

    bake_object_pbr(wings, 'butterfly', tex_size=512, bake_metallic=True, coat_weight=0.2, coat_roughness=0.2)
    export_active_glb([wings], 'butterfly.glb')


def render_preview_sheet():
    """Carga los 6 .glb en una escena limpia y renderiza una lámina de control en Cycles."""
    clear_scene()
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 24
    scene.render.resolution_x = 1200
    scene.render.resolution_y = 700
    scene.render.filepath = PREVIEW_PATH

    world = bpy.data.worlds.new('StudioWorld')
    scene.world = world
    wnt = world.node_tree
    bg = wnt.nodes['Background']
    bg.inputs['Color'].default_value = (0.92, 0.88, 0.83, 1.0)
    bg.inputs['Strength'].default_value = 0.9

    files = [
        ('strawberry_whole.glb', (-1.5, 0.5, 0.0)),
        ('strawberry_half.glb', (0.0, 0.5, 0.0)),
        ('peach_wedge.glb', (1.5, 0.5, 0.0)),
        ('chocolate_curl.glb', (-1.5, -0.8, 0.0)),
        ('mint_leaf.glb', (0.0, -0.8, 0.0)),
        ('butterfly.glb', (1.5, -0.8, 0.0)),
    ]
    for fname, pos in files:
        fpath = os.path.join(OUT_DIR, fname)
        bpy.ops.import_scene.gltf(filepath=fpath)
        imported = [o for o in bpy.context.selected_objects if o.type == 'MESH']
        # Normalizar para el preview
        for o in imported:
            o.location = pos

    bpy.ops.object.light_add(type='AREA', location=(3.0, -3.5, 4.0))
    key = bpy.context.active_object
    key.data.energy = 320
    key.data.size = 3.5
    key.rotation_euler = (math.radians(45), 0, math.radians(38))

    bpy.ops.object.camera_add(location=(0.0, -4.4, 3.3))
    cam = bpy.context.active_object
    cam.rotation_euler = (math.radians(53), 0, 0)
    scene.camera = cam

    bpy.ops.render.render(write_still=True)
    print(f'Rendered preview: {PREVIEW_PATH}')


if __name__ == '__main__':
    random.seed(42)
    build_strawberry_whole()
    build_strawberry_half()
    build_peach_wedge()
    build_chocolate_curl()
    build_mint_leaf()
    build_butterfly()
    render_preview_sheet()
