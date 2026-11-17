"""Native GPU checks: full city corners and frozen-scene fog-only frame differences."""
from pathlib import Path
from datetime import datetime
from zoneinfo import ZoneInfo
import json,subprocess
ROOT=Path(__file__).resolve().parents[1]
def call(tool,*args):
    r=subprocess.run(['wechatide','-c','Codex',tool,'--project',str(ROOT)+'/',*args],capture_output=True,text=True,timeout=45)
    j=json.loads(r.stdout[r.stdout.index('{'):]);assert j.get('ok'),j
    v=j['result']
    while isinstance(v,dict) and 'result' in v:v=v['result']
    if isinstance(v,dict):assert v.get('success',True),v
    return v
def ev(code):return call('automation_evaluate','--fn-source','function(){'+code+'}')
def shot(name):return call('simulator_screenshot','--path',str(ROOT/'validation'/('city-fog-'+name+'.jpg')))
data={'observedAt':datetime.now(ZoneInfo('Asia/Shanghai')).isoformat(timespec='seconds'),
      'method':'Native WechatIDE real GLBs, production shaders. Paused scene freezes rain/animation/camera; only fog time changes for GPU image differences. Corner cameras are inspection views, not walkable player locations.'}
data['initial']=ev('return getCurrentPages()[0].preview.report();')
assert data['initial']['ready'] and not data['initial']['error']
assert data['initial']['input']['left'] is None and data['initial']['input']['right'] is None
ev('''var p=getCurrentPages()[0],v=p.preview;v.pause();
p.cityFogCheck={time:v.runtime.fog.uniforms.sfTime.value};
p.cityFogCheck.pixels=function(){var gl=v.renderer.getContext(),w=gl.drawingBufferWidth,h=gl.drawingBufferHeight,
 a=new Uint8Array(w*h*4);gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,a);return {a:a,w:w,h:h,error:gl.getError()};};
return true;''')
try:
    # All four authored city corners, well beyond the previous 98x56m footprint.
    data['corners']=[]
    for sx,sz in [(-1,-1),(-1,1),(1,-1),(1,1)]:
        value=ev('''var p=getCurrentPages()[0],v=p.preview,r=v.runtime,u=r.fog.uniforms;
r.camera.position.set('''+str(62*sx)+''',12,'''+str(62*sz)+''');r.camera.lookAt('''+str(64*sx)+''',0,'''+str(64*sz)+''');
v.renderOnce();var fog=p.cityFogCheck.pixels();
var density=u.sfDensity.value,haze=u.sfHazeDensity.value;
u.sfDensity.value=0;u.sfHazeDensity.value=0;v.renderOnce();var clear=p.cityFogCheck.pixels();
u.sfDensity.value=density;u.sfHazeDensity.value=haze;v.renderOnce();
var sum=0,changed=0,count=0;
for(var y=Math.floor(fog.h*.3);y<Math.floor(fog.h*.7);y+=2)for(var x=Math.floor(fog.w*.4);x<Math.floor(fog.w*.6);x+=2){
 var i=(y*fog.w+x)*4,d=(Math.abs(fog.a[i]-clear.a[i])+Math.abs(fog.a[i+1]-clear.a[i+1])+Math.abs(fog.a[i+2]-clear.a[i+2]))/3;
 sum+=d;if(d>1)changed++;count++;}
return {meanFogDifference:sum/count,changedFraction:changed/count,glError:fog.error};''')
        value.update(x=64*sx,z=64*sz);assert value['glError']==0 and value['meanFogDifference']>.5,value
        data['corners'].append(value)
    ev('var v=getCurrentPages()[0].preview;v.runtime.camera.position.set(0,150,.01);v.runtime.camera.lookAt(0,0,0);v.renderOnce();return true;')
    shot('whole-city')
    # Use actual follow camera at the existing player location.
    ev('var v=getCurrentPages()[0].preview;v.runtime.tick(0);v.renderOnce();return true;')
    data['motion']=[]
    for offset in [0,3,6]:
        value=ev('''var p=getCurrentPages()[0],v=p.preview;
v.runtime.fog.uniforms.sfTime.value=p.cityFogCheck.time+'''+str(offset)+''';v.renderOnce();var frame=p.cityFogCheck.pixels();
if(!p.cityFogCheck.base)p.cityFogCheck.base=frame.a;
var sum=0,changed=0,count=0,nearSum=0,nearChanged=0,nearCount=0,base=p.cityFogCheck.base;
for(var y=Math.floor(frame.h*.12);y<Math.floor(frame.h*.55);y+=2)for(var x=Math.floor(frame.w*.2);x<Math.floor(frame.w*.9);x+=2){
 var i=(y*frame.w+x)*4,d=(Math.abs(frame.a[i]-base[i])+Math.abs(frame.a[i+1]-base[i+1])+Math.abs(frame.a[i+2]-base[i+2]))/3;
 sum+=d;if(d>2)changed++;count++;}
// Lower-right road foreground, excluding the character and HUD.
for(var y=Math.floor(frame.h*.06);y<Math.floor(frame.h*.28);y+=2)for(var x=Math.floor(frame.w*.62);x<Math.floor(frame.w*.9);x+=2){
 var i=(y*frame.w+x)*4,d=(Math.abs(frame.a[i]-base[i])+Math.abs(frame.a[i+1]-base[i+1])+Math.abs(frame.a[i+2]-base[i+2]))/3;
 nearSum+=d;if(d>2)nearChanged++;nearCount++;}
return {seconds:'''+str(offset)+''',meanFogOnlyDifference:sum/count,changedFraction:changed/count,
 foregroundMeanDifference:nearSum/nearCount,foregroundChangedFraction:nearChanged/nearCount,glError:frame.error};''')
        data['motion'].append(value);shot('drift-'+str(offset)+'s')
    assert data['motion'][-1]['meanFogOnlyDifference']>.5,data['motion']
    data['gpuPrograms']=ev('var r=getCurrentPages()[0].preview.renderer,g=r.getContext();return r.info.programs.map(function(p){return {linked:g.getProgramParameter(p.program,g.LINK_STATUS),log:g.getProgramInfoLog(p.program)};});')
    assert all(p['linked'] and not p['log'] for p in data['gpuPrograms'])
finally:
    ev('var p=getCurrentPages()[0],v=p.preview;v.runtime.fog.update(0);v.runtime.tick(0);v.renderOnce();delete p.cityFogCheck;v.resume();return true;')
data['final']=ev('return getCurrentPages()[0].preview.report();')
data['console']=call('get_simulator_console','--command','grep -n .')
(ROOT/'validation/city-fog-wechat.json').write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n')
print(json.dumps({'corners':data['corners'],'motion':data['motion'],'gpuPrograms':len(data['gpuPrograms'])},ensure_ascii=False,indent=2))
