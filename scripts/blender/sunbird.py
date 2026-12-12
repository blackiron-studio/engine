"""Create Lumen's clockwork sunbird. Run with bpy in an empty background session."""
import sys
import math
from pathlib import Path
import bpy
sys.path.insert(0, str(Path(__file__).parent))
from export import export

if not bpy.app.background:
    raise RuntimeError('Run in a separate background process')
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.frame_start, scene.frame_end = 1, 33
scene.render.fps = 30


def finish(name, rgb, metal):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*rgb, 1)
    mat.roughness = .33
    mat.metallic = metal
    return mat


gold = finish('Sun brushed brass', (.96, .48, .084), .72)
shell = finish('Porcelain', (.96, .89, .67), .09)
teal = finish('Deep lagoon', (.008, .22, .28), .38)
blue = finish('Blue enamel', (.035, .68, .69), .21)


def form(pos, scale, material, angle=0):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=10, location=pos)
    obj = bpy.context.object
    obj.scale = scale
    obj.rotation_euler.z = angle
    obj.data.materials.append(material)
    for face in obj.data.polygons:
        face.use_smooth = True
    return obj


def combine(shapes, name, pivot):
    bpy.ops.object.select_all(action='DESELECT')
    for s in shapes:
        s.select_set(True)
    bpy.context.view_layer.objects.active = shapes[0]
    bpy.ops.object.join()
    obj = bpy.context.object
    obj.name = name
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    scene.cursor.location = pivot
    bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
    return obj


body = [form((0, 0, 0), (.24, .61, .19), shell),
        form((0, .41, .15), (.17, .24, .17), teal),
        form((0, .67, .12), (.067, .24, .056), gold),
        form((0, 0, .18), (.14, .39, .037), gold),
        form((0, 0, .21), (.08, .17, .035), blue)]
for k in range(-2, 3):
    body.append(form((k*.106, -.72+.06*abs(k), .033), (.084, .61-.08*abs(k), .046), [teal, blue, gold][abs(k)], .16*k))
for sign in [-1, 1]:
    body.append(form((sign*.144, .48, .21), (.041, .05, .037), gold))
    wings = []
    for i in range(10):
        loc = (sign*(.31+i*.113), .08-.009*i*i, .044)
        wings.append(form(loc, (.119, .56-.021*i, .033), shell if i<8 else gold, -sign*(.25+i*.065)))
        wings.append(form((loc[0], loc[1]+.112, .085), (.108, .32-i*.009, .04), teal if i%2 else blue, -sign*(.25+i*.065)))
    wings.append(form((sign*.74, .11, .13), (.65, .098, .075), gold, -sign*.36))
    wing = combine(wings, 'Wing '+str(sign), (sign*.16, .038, .09))
    for frame, angle in [(1, -.59), (8, .14), (15, .55), (24, -.1), (33, -.59)]:
        wing.rotation_euler.y = angle*sign
        wing.keyframe_insert(data_path='rotation_euler', frame=frame)
combine(body, 'Sunbird', (0, 0, 0))
scene.frame_set(1)
project = Path(__file__).resolve().parents[2]
if '--source' in sys.argv:
    bpy.ops.wm.save_as_mainfile(filepath=str(Path(sys.argv[sys.argv.index('--source')+1]).resolve()), compress=True)
export(project / 'examples/lumen/assets/sunbird.glb')
