"""pip install Pillow numpy; then run from any directory. Does not alter the source."""
from pathlib import Path
import hashlib,json
import numpy as np
from PIL import Image
ROOT=Path(__file__).resolve().parents[2]
source=ROOT/'art-source/Backlund/sky/overcast_soil_puresky.jpg'
target=ROOT/'character-miniprogram/src/sub-pack-2/roam/static/sky/backlund-overcast-night.jpg'
im=Image.open(source).convert('RGB').resize((2048,1024),Image.Resampling.LANCZOS)
a=np.asarray(im,dtype=np.float32)
# Remove warm daylight; compress bright openings to avoid reading as a hidden moon.
luma=a@np.array([.2126,.7152,.0722],dtype=np.float32)
grey=24+np.minimum(luma,215)*.145
a=grey[...,None]*np.array([.84,.96,1.14],dtype=np.float32)
# The lower hemisphere is unused, but retain a clean horizon on steep downward views.
elevation=np.linspace(1,-1,1024)[:,None,None]
t=np.clip(elevation/.14,0,1);t=t*t*(3-2*t)
a=a*t+np.array([40,52,64],dtype=np.float32)*(1-t)
# Spherical pole convergence (not a planar cloud texture stretched onto a sphere).
for y in range(18):
    weight=(1-y/18)**2
    a[y]=a[y]*(1-weight)+a[y].mean(axis=0)*weight
# Preserve the photographed wrap, blending only a narrow guard band on both edges.
for x in range(16):
    weight=(1-x/16)**2
    shared=(a[:,x]+a[:,-1-x])/2
    a[:,x]=a[:,x]*(1-weight)+shared*weight
    a[:,-1-x]=a[:,-1-x]*(1-weight)+shared*weight
target.parent.mkdir(parents=True,exist_ok=True)
Image.fromarray(np.clip(a,0,255).astype('uint8')).save(target,quality=89,subsampling=0,optimize=True)
decoded=np.asarray(Image.open(target),dtype=float)
report={'source':str(source.relative_to(ROOT)),'sourceSize':Image.open(source).size,
        'sourceSHA256':hashlib.sha256(source.read_bytes()).hexdigest(),
        'runtime':str(target.relative_to(ROOT)),'runtimeSize':[2048,1024],
        'runtimeBytes':target.stat().st_size,'runtimeSHA256':hashlib.sha256(target.read_bytes()).hexdigest(),
        'wrapMeanAbsoluteRGBError':float(np.abs(decoded[:,0]-decoded[:,-1]).mean()),
        'zenithRGBRange':(decoded[0].max(axis=0)-decoded[0].min(axis=0)).tolist()}
(ROOT/'art-source/Backlund/sky/processing.json').write_text(json.dumps(report,indent=2)+'\n')
print(json.dumps(report,indent=2))
