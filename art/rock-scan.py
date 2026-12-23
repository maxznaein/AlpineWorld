# Blender: turns the CC0 Poly Haven scan marble_cliff_03 into one 1024 tile for the game's rock.
# R: brightness with occlusion, over its own wide average (.5 = no change), so no blotch repeats. G,B: normal (OpenGL).
import bpy,numpy as np,sys
D='SourceArt/Vento/Scanned/Textures/marble_cliff_03/marble_cliff_03_%s_4k.jpg'
N=1024
def load(k):
    i=bpy.data.images.load(D%k);i.colorspace_settings.name='Non-Color';w,h=i.size
    a=np.empty(w*h*4,np.float32);i.pixels.foreach_get(a);a=a.reshape(h,w,4)[...,:3];f=w//N
    return a.reshape(N,f,N,f,3).mean((1,3))
def blur(a,s):
    f=np.fft.fftfreq(N);g=np.exp(-2*(np.pi*s)**2*(f[:,None]**2+f[None]**2));return np.fft.ifft2(np.fft.fft2(a)*g).real
lin=load('diff')**2.2;lum=(lin@np.array([.2126,.7152,.0722]))*load('ao')[...,0]**1.3
r=lum/np.maximum(blur(lum,90),1e-3);r=r/r.mean()
n=load('nor_dx');out=np.ones((N,N,4),np.float32)
out[...,0]=np.clip(r*.5,0,1);out[...,1]=n[...,0];out[...,2]=1-n[...,1]
print('MEAN',out[...,:3].mean((0,1)),'CLIP',(r>2).mean(),'SPREAD',r.std())
i=bpy.data.images.new('t',N,N);i.colorspace_settings.name='Non-Color';i.pixels.foreach_set(out.ravel())
s=bpy.context.scene;s.render.image_settings.file_format='WEBP';s.render.image_settings.color_mode='RGB';s.render.image_settings.quality=88
s.view_settings.view_transform='Raw'
i.save_render(sys.argv[-1],scene=s)
