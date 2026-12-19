"""Enable 'Used with Instanced Static Meshes' on every base material in /Game/AlpineWorld/Materials so HISM props render. Marker VENTO_USAGE_OK."""
import unreal as u
eal, mel = u.EditorAssetLibrary, u.MaterialEditingLibrary
n = bad = 0
for d in ('/Game/AlpineWorld/Materials/Vento', '/Game/AlpineWorld/Materials'):
    for p in eal.list_assets(d, recursive=False, include_folder=False):
        m = u.load_asset(p)
        if isinstance(m, u.Material):
            m.set_editor_property('used_with_instanced_static_meshes', True)
            ok = m.get_editor_property('used_with_instanced_static_meshes')
            eal.save_loaded_asset(m); n += 1; bad += (not ok)
            if not ok: u.log('USAGECHK failed on ' + m.get_name())
u.log('VENTO_USAGE_OK materials=%d failed=%d' % (n, bad))
