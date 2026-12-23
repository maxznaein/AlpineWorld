# Lays every low mesh out flat on one square: blender -b -P cut.py -- work-folder   reads low-*.npz (v, f, lab), writes atlas.npz with a uv for every corner
import sys,os,glob;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import bl,bpy,bmesh,numpy as np
from pathlib import Path
work=Path(bl.args()[0]);margin=float(bl.args()[1]) if len(bl.args())>1 else .0035;bl.clean();parts=sorted(work.glob('low-*.npz'));obs=[]
for p in parts:
    d=np.load(p);v,f,lab=d['v'],d['f'],d['lab'];o=bl.mesh(p.stem[4:],v,f);me=o.data;assert len(me.polygons)==len(f),(p.stem,len(me.polygons),len(f));obs.append(o)
    bm=bmesh.new();bm.from_mesh(me);bm.faces.ensure_lookup_table()
    for e in bm.edges:
        k={int(lab[x.index]) for x in e.link_faces};e.seam=len(k)>1
    bm.to_mesh(me);bm.free();me.uv_layers.new(name='UVMap')
for o in obs:o.select_set(True)
bpy.context.view_layer.objects.active=obs[0];bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT');bpy.ops.uv.select_all(action='SELECT')
bpy.ops.uv.unwrap(method='ANGLE_BASED',fill_holes=False,margin=0);bpy.ops.uv.average_islands_scale();bpy.ops.object.mode_set(mode='OBJECT')
# what is seen less gets a smaller piece of the square
for o,p in zip(obs,parts):
    d=np.load(p);k=float(d['scale']) if 'scale' in d else 1.
    if k!=1:
        l=o.data.uv_layers[0].data;a=np.empty(len(l)*2,np.float32);l.foreach_get('uv',a);l.foreach_set('uv',a*k)
bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT');bpy.ops.uv.select_all(action='SELECT')
bpy.ops.uv.pack_islands(udim_source='CLOSEST_UDIM',rotate=True,rotate_method='ANY',scale=True,margin_method='FRACTION',margin=margin,shape_method='CONCAVE');bpy.ops.object.mode_set(mode='OBJECT')
out={}
for o in obs:
    me=o.data;l=me.uv_layers[0].data;a=np.empty(len(l)*2,np.float32);l.foreach_get('uv',a);a=a.reshape(-1,2);n=len(me.polygons);s=np.empty(n,np.int32);t=np.empty(n,np.int32);me.polygons.foreach_get('loop_start',s);me.polygons.foreach_get('loop_total',t)
    k=np.stack([s,s+1,s+2,s+np.minimum(3,t-1)],1);out[o.name]=a[k];f=bl.faces(me);v=bl.verts(me)
    e1,e2=v[f[:,1]]-v[f[:,0]],v[f[:,2]]-v[f[:,0]];u1,u2=a[k[:,1]]-a[k[:,0]],a[k[:,2]]-a[k[:,0]];real=np.linalg.norm(np.cross(e1,e2),axis=1);flat=np.abs(u1[:,0]*u2[:,1]-u1[:,1]*u2[:,0]);r=np.sqrt(flat/np.maximum(real,1e-12))
    print(o.name,n,'faces, size on the square per metre',np.percentile(r,[2,50,98]).round(3),'-> mm a pixel at 2048:',round(1000/2048/np.median(r),2),'turned over:',int(((u1[:,0]*u2[:,1]-u1[:,1]*u2[:,0])<0).sum()))
np.savez(work/'atlas.npz',**out);print('area used',sum((np.abs((u[:,1,0]-u[:,0,0])*(u[:,2,1]-u[:,0,1])-(u[:,1,1]-u[:,0,1])*(u[:,2,0]-u[:,0,0]))/2+np.abs((u[:,2,0]-u[:,0,0])*(u[:,3,1]-u[:,0,1])-(u[:,2,1]-u[:,0,1])*(u[:,3,0]-u[:,0,0]))/2).sum() for u in out.values()).round(3))
