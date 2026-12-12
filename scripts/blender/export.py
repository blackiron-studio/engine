"""Run via Blender background mode or a Python environment with bpy.
Export the current file as a portable GLB including animation and morph tracks.
"""
import bpy
import sys
import os
from pathlib import Path
import tempfile


def export(output):
    output = Path(output).resolve()
    if output.suffix.lower() != '.glb':
        raise ValueError('Output must be a .glb')
    output.parent.mkdir(exist_ok=True, parents=True)
    with tempfile.TemporaryDirectory(dir=output.parent) as tmp:
        target = Path(tmp) / 'model.glb'
        result = bpy.ops.export_scene.gltf(
            filepath=str(target), export_format='GLB', export_yup=True,
            export_animations=True, export_morph=True, export_skins=True,
            export_animation_mode='SCENE', export_cameras=False, export_lights=False,
            export_draco_mesh_compression_enable=False, export_extras=False)
        if 'FINISHED' not in result or target.read_bytes()[:4] != b'glTF':
            raise ValueError('Blender could not export the scene')
        os.replace(target, output)


if __name__ == '__main__':
    args = sys.argv[sys.argv.index('--')+1:]
    if len(args) == 2:
        bpy.ops.wm.open_mainfile(filepath=str(Path(args[0]).resolve()), use_scripts=False)
    if len(args) not in [1, 2]:
        raise ValueError('Expected [input.blend] output.glb')
    export(args[-1])
