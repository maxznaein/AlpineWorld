import unreal as u
eal = u.EditorAssetLibrary
for p in eal.list_assets('/Game/AlpineWorld/Characters/Crowd', recursive=True, include_folder=False):
    if 'Materials' in p or 'MI_' in p: continue
    o = u.load_asset(p); n = o.get_name()
    if isinstance(o, u.SkeletalMesh): u.log('PEOPLECHK mesh %s skel=%s' % (n, o.get_editor_property('skeleton')))
    elif isinstance(o, u.AnimSequence): u.log('PEOPLECHK anim %s skel=%s' % (n, o.get_editor_property('skeleton')))
    elif isinstance(o, u.Skeleton): u.log('PEOPLECHK skeleton %s' % p)
u.log('PEOPLECHK done')
