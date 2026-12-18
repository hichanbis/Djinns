import os
import sys
import math
import bpy
from mathutils import Vector

in_path = sys.argv[-2]
out_path = sys.argv[-1]

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=in_path)

meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
if not meshes:
    raise RuntimeError("No meshes found in imported GLB")

# Join all meshes if multiple
bpy.ops.object.select_all(action='DESELECT')
for m in meshes:
    m.select_set(True)
bpy.context.view_layer.objects.active = meshes[0]
if len(meshes) > 1:
    bpy.ops.object.join()

obj = bpy.context.active_object
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

# Compute world bounding box
bbox = [obj.matrix_world @ Vector(corner) for corner in obj.bound_box]
min_x = min(v.x for v in bbox)
max_x = max(v.x for v in bbox)
min_y = min(v.y for v in bbox)
max_y = max(v.y for v in bbox)
min_z = min(v.z for v in bbox)
max_z = max(v.z for v in bbox)

height = max_z - min_z
target_height = 1.78
scale_factor = target_height / max(height, 0.001)

# Center X/Y and put bottom at Z=0
cx = (min_x + max_x) * 0.5
cy = (min_y + max_y) * 0.5
for v in obj.data.vertices:
    v.co.x = (v.co.x - cx) * scale_factor
    v.co.y = (v.co.y - cy) * scale_factor
    v.co.z = (v.co.z - min_z) * scale_factor

obj.data.update()

# Smooth shading + optional decimate if very high poly (>30k faces)
for p in obj.data.polygons:
    p.use_smooth = True

face_count = len(obj.data.polygons)
print(f"Imported mesh faces: {face_count}, scaled by {scale_factor:.3f}")
if face_count > 25000:
    mod = obj.modifiers.new(name="Decimate", type='DECIMATE')
    mod.ratio = 20000.0 / face_count
    bpy.ops.object.modifier_apply(modifier=mod.name)
    print(f"Decimated to {len(obj.data.polygons)} faces")

os.makedirs(os.path.dirname(out_path), exist_ok=True)
bpy.ops.export_scene.gltf(
    filepath=out_path,
    export_format='GLB',
    export_apply=True,
    export_yup=True,
)
print(f"Exported normalized AI GLB: {out_path}")
