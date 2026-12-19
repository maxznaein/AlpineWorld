"""Run with cmd start "" /affinity FFFF /wait /b python Tools/make_vento_snow_v3.py"""
from pathlib import Path
import sys
import numpy as np
from PIL import Image, ImageOps, ImageDraw

root = Path(__file__).resolve().parents[1]/"SourceArt/Vento"
out = root/"SnowV3"
prev = out/"Previews"
prev.mkdir(parents=True, exist_ok=True)
refs = [root/"Reference"/("target_"+s+".webp") for s in
        ("first_person","suncrest_piste","skier_third_person")]
photos = sorted((root/"RealSnow/bormio").glob("photo*jpg"))
def board(images, names, cols, w, h, name):
    sheet = Image.new("RGB",(cols*w,((len(images)+cols-1)//cols)*(h+22)), "#172235")
    for i,(im,title) in enumerate(zip(images,names)):
        if isinstance(im,Path):
            im = Image.open(im)
        im = ImageOps.contain(ImageOps.exif_transpose(im),(w,h))
        x,y = i%cols*w,i//cols*(h+22)
        sheet.paste(im,(x+(w-im.width)//2,y))
        ImageDraw.Draw(sheet).text((x+8,y+h+3),title)
    sheet.save(prev/(name+".jpg"),quality=94)
if "refs" in sys.argv:
    files = refs+[root/"Renders/r7_rocks_station.png"]+photos+sorted((root/"Scanned/Textures").glob("*_03/*_diff*"))
    board(files,[f.stem for f in files],4,307,225,"References")
    sys.exit()

stage = 4
N = 2048
rng = np.random.default_rng(37)
tau = 2*np.pi
x = (np.arange(N,dtype='f')+.5)[None,:]/N
y = x.T
def noise(w,h=None):
    h = h or w
    a = np.pad(rng.standard_normal((h,w),dtype='f'),2,mode='wrap')
    return np.asarray(Image.fromarray(a).resize((N,N),Image.Resampling.BICUBIC,
                      box=(2,2,w+2,h+2)),dtype='f')

def sat(a):
    return np.clip(a,0,1)

def byte(a):
    return np.clip(a+.5,0,255).astype('uint8')

def normal(h,meters):
    d = N/(2*meters)
    u = (np.roll(h,1,1)-np.roll(h,-1,1))*d
    v = (np.roll(h,-1,0)-np.roll(h,1,0))*d
    return unit(u,v,np.ones_like(h))

def unit(u,v,w):
    inv = 1/np.sqrt(u*u+v*v+w*w)
    return np.stack([u*inv,v*inv,w*inv],2)

def snow(h,meters,dip,crust,grain):
    n = normal(h,meters)
    rgb = np.stack([237+grain*3-22*dip,242+grain*3-15*dip,247+grain*2-6*dip],2)
    rough = 203-62*crust+grain*14
    spark = sat((rng.random(h.shape,dtype='f')-.988)*85)*(.65+.35*crust)
    return rgb,n,rough,spark

def maps(name,data,**extra):
    c,n,r,s = data
    assets = dict(BaseColor=c, NormalGL=127.5*(1+n), Roughness=r,Sparkle=255*s,**extra)
    for k,a in assets.items():
        Image.fromarray(byte(a)).save(out/(name+"_"+k+".png"),compress_level=2)
    return shade(data)

def shade(data):
    c,n,r,s = data
    light = sat(.55-.76*n[:,:,0]+.34*n[:,:,1]+.55*(n[:,:,2]-1))
    sky = np.array([.38,.49,.71],'f')
    return Image.fromarray(byte(c*(sky+light[:,:,None]*(1.02-sky)/.59)+
                            (s*light*190)[:,:,None]))

grain = noise(N//2)+.55*noise(N)
crust = sat(.46+.32*noise(9)+.2*noise(31)+.15*grain)
drift = noise(5,8)+.33*noise(9,16)
warp = noise(6,5)+.27*noise(14,10)
phase = tau*(y*22+x*4+.43*warp)
ripple = np.sin(phase)+.24*np.sin(2*phase)
h = .055*drift+.016*np.tanh(2*noise(8,13))+.0033*ripple*sat(.37+.55*noise(6))+.004*noise(24,76)+.00028*grain
powder = maps("PowderOffPiste",snow(h,8.0,sat(.27-.22*drift-.11*ripple),crust,grain))
edge = (x-.31+.5)%1-.5
arc = np.exp(-((edge/.042)**2))
bend = np.sin(tau*(6*y+33*edge**2))
p = tau*(64*x+.016*noise(9,6)+.075*bend*arc+.009*grain)
rib = np.cos(p)-.18*np.cos(2*p)
hp = .008*noise(6)+.0013*noise(60,33)+.0036* rib*sat(.83+.18*noise(24,12)-.48*sat(noise(8,4)-.5))+.0031*arc*np.exp(4*(bend-1))+.00025*grain
piste_data = snow(hp,5.12,sat(.25-.23*rib*sat(.84+.27*noise(14,8))),crust,grain)
piste = maps("GroomedPiste",piste_data)
board([Image.open(photos[1]).crop((0, int(Image.open(photos[1]).height*.71),int(Image.open(photos[1]).width*.81),Image.open(photos[1]).height)),powder,refs[1],piste],["Bormio","Powder","Suncrest","Piste"],2,335,235,"Check"+str(stage))
board([photos[1],powder,refs[1],piste,refs[0],refs[2]],
      ["Bormio","Powder 8 m","Suncrest","Piste 5.12 m","First person","Third person"],
      2,430,310,"Pass"+str(stage))






# Track decal uses the same pixel scale as the piste. Fade the ends for placement.
def tracks():
    t = (np.arange(4096,dtype='f')[:,None]+.5)/4096
    across = (x[:,:1024]-.25)*5.12
    center = .74*np.sin(tau*(t-.2))
    scale = np.sqrt(1+(.74*tau/10.24*np.cos(tau*(t-.2)))**2)
    def strip(a):
        return np.tile(a[:,:1024],(2,1))
    grit = strip(noise(300)+.35*grain)
    dist = abs(abs((across-center)/scale)-.205)+.002*grit
    cut = sat((.051-dist)/.018)
    bank = np.exp(-((dist-.061)/.017)**2)*sat(.74+.26*grit)
    alpha = sat((.107-dist)/.038)*sat((np.minimum(t,1-t)-.001)*25)
    bed = strip(hp)*(1-.88*cut)-.014*cut+.009*bank+.00024*grit
    n = normal(bed,5.12)
    rgb = strip(piste_data[0][:,:,0])
    c = np.stack([rgb,rgb+5,rgb+10],2)
    c += cut[:,:,None]*(np.array([211,225,241],'f')-c)+bank[:,:,None]*10
    for label,a in [("BaseColor",c),("NormalGL",127.5*(1+n))]:
        Image.fromarray(byte(np.dstack((a,255*alpha)))).save(out/("SkiTracks_"+label+".png"),compress_level=2)
    lit = shade((c,n,0,strip(piste_data[3])*(1-cut)))
    bg = Image.fromarray(np.tile(np.asarray(piste)[:,:1024],(2,1,1)))
    bg.paste(lit,mask=Image.fromarray(byte(alpha*255)))
    bg.resize((384,1536),Image.Resampling.LANCZOS).save(prev/"Tracks.jpg",quality=95)
    return bg.crop((0,2300,1024,3324))
detail = tracks()

def scan(k,mode="L"):
    src = "marble_cliff_03"
    im = Image.open(root/"Scanned/Textures"/src/(src+"_"+k+"_4k.jpg"))
    return np.asarray(im.convert(mode).resize((N,N),Image.Resampling.LANCZOS),dtype='f')

ao = scan("ao")/255
low = sat((174-scan("disp"))/63)
cavity = sat(1.18*(1-ao)**1.5+.46*low)
dx = scan("nor_dx","RGB")/127.5-1
rn = unit(dx[:,:,0],-dx[:,:,1],dx[:,:,2])
value = 181+.67*(scan("diff")-124)-57*cavity
rc = np.stack([value+10,value+3,value-8],2)
rockdata = (rc,rn,scan("rough"),sat((grain-2.7)*.6)*(1-cavity))
rock = maps("LimestoneRock",rockdata,Cavity=255*cavity)
# Vertical face with texture top pointing up.
dust = sat(2.3*rn[:,:,1]+1.35*cavity+.22*noise(16)+.12*noise(90)+.06*grain-.46)
sd = snow(.0013*noise(48)+.00035*grain,5.12,cavity,crust,grain)
ledge = unit(*(rn[:,:,i]*.7+sd[1][:,:,i]*.3 for i in range(3)))
layer = (sd[0],ledge,sd[2],sd[3])
maps("SnowOnRock",layer,Dusting=255*dust)
mixed = Image.composite(shade(layer),rock,Image.fromarray(byte(dust*255)))
board([rock,mixed,Image.fromarray(byte(dust*255)),detail,powder.crop((200,400,968,1168)),piste.crop((240,300,1008,1068))],
      ["Limestone","Ledge blend","Dusting","Decal on piste","Powder detail","Piste detail"],3,350,350,"Materials")


def verify():
    for path in sorted(out.glob("*.png")):
        im = Image.open(path)
        decal = path.name.startswith("SkiTracks")
        assert im.size == ((1024,4096) if decal else (2048,2048))
        a = np.asarray(im,dtype='f')
        if decal:
            assert im.mode=="RGBA" and a[:,:,3].max()==255
            assert not (a[[0,-1],:,3].any() or a[:,[0,-1],3].any())
        else:
            ratios = []
            for b in (a,a.swapaxes(0,1)):
                ratios.append(round(float(abs(b[0]-b[-1]).mean()/abs(np.diff(b,axis=0)).mean()),2))
            print(path.stem, ratios)
        if "Normal" in path.name:
            n = a[:,:,:3]/127.5-1
            assert abs(np.linalg.norm(n,axis=2)-1).max()<.007
            if path.name.startswith("Groomed"):
                assert np.argmax(abs(np.fft.rfft(n[:,:,0].mean(axis=0))))==64
verify()



print("Verified")
