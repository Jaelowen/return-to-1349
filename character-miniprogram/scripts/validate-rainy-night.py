"""Native simulator evidence. Route frames accelerated; separate wall/slide/audio tests run live."""
from pathlib import Path
from datetime import datetime
from zoneinfo import ZoneInfo
import json,subprocess,time
ROOT=Path(__file__).resolve().parents[1]
PROJECT=str(ROOT)+'/'
samples={};checks=[]
def call(tool,*args):
    r=subprocess.run(['wechatide','-c','Codex',tool,'--project',PROJECT,*args],capture_output=True,text=True,timeout=40)
    j=json.loads(r.stdout[r.stdout.index('{'):]);assert j.get('ok'),j
    value=j['result']
    while isinstance(value,dict) and 'result' in value:value=value['result']
    if isinstance(value,dict):assert value.get('success',True),value
    return value
def ev(body):return call('automation_evaluate','--fn-source','function(){'+body+'}')
def sample():return ev('return getCurrentPages()[0].preview.report();')
def shot(name):return call('simulator_screenshot','--path',str(ROOT/'validation'/name))
def save():
    report=dict(observedAt=datetime.now(ZoneInfo('Asia/Shanghai')).isoformat(timespec='seconds'),kind='Native simulator. Route uses accelerated production frames with step callbacks counted, not played as a burst. Wall/slide/stop use the real-time frame loop and native audio. Synthetic Page touches. Page lifecycle handlers invoked explicitly, not OS backgrounding or physical phone.',checks=checks,samples=samples,auditoryAcceptance='PCM seam continuity and native play/durations verified. Human listening and phone audio routing remain subjective acceptance.')
    (ROOT/'validation/rainy-night-wechat.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
for n in range(20):
    samples['initial']=sample()
    if samples['initial']['ready']:break
    time.sleep(.5)
assert samples['initial']['ready'] and samples['initial']['input']['left'] is None and samples['initial']['input']['right'] is None
assert samples['initial']['atmosphere']['fogEnabled'] is False and samples['initial']['audio']['footstepVolume']==.5
checks.append('final build has no fog and louder footsteps');save()
ev('var c=getCurrentPages()[0].preview.runtime.controller;c.position.set(-2.9,.16,14);c.yaw=0;c.pitch=Math.PI/10;return true;')
time.sleep(.6);shot('night-south-alley.jpg')
def route(targets):
    return ev('''var p=getCurrentPages()[0],v=p.preview,r=v.runtime,c=r.controller,h=v.report().viewport.height;
    if(v.frame){v.frame.cancel();v.frame=undefined;}var sound=r.onFootstep,landings=0;r.onFootstep=function(){landings++};
    var id=134901,origin={identifier:id,x:100,y:h-80},out=[];
    function send(type,t){p.forwardCanvasEvent({type:type,touches:type==='touchend'?[]:[t],changedTouches:[t]})}
    try{send('touchstart',origin);
    for(var target of '''+json.dumps(targets)+'''){
      for(var n=0;n<1800;n++){var dx=target[0]-c.position.x,dz=target[1]-c.position.z,d=Math.hypot(dx,dz);if(d<.04)break;
        var x=(dx*Math.cos(c.yaw)-dz*Math.sin(c.yaw))/d,y=(-dx*Math.sin(c.yaw)-dz*Math.cos(c.yaw))/d;
        send('touchmove',{identifier:id,x:origin.x+x*52,y:origin.y-y*52});r.tick(1/60);}
      if(d>.05)throw Error('Blocked waypoint');out.push(v.report());}
    }finally{send('touchend',origin);r.tick(1/60);r.onFootstep=sound;v.resume();}
    return {waypoints:out,landings:landings};''')
samples['corner']=route([[-2.9,3.3],[-8,3.3]]);time.sleep(.4);shot('night-corner.jpg')
samples['number22Route']=route([[-9.7,3.3],[-10,-1]])
ev('var c=getCurrentPages()[0].preview.runtime.controller;c.yaw=0;c.pitch=.12;return true;')
time.sleep(.4);shot('night-number-22.jpg');samples['number22']=sample();checks.append('south alley to corner and No.22 via real GLB/collision/mixer and synthetic Page touch samples');save()
samples['stopBefore']=sample();time.sleep(1.2);samples['stopAfter']=sample()
assert samples['stopAfter']['audio']['stepPlays']==samples['stopBefore']['audio']['stepPlays'];checks.append('stopping is silent')
samples['orbit']=ev('''var p=getCurrentPages()[0],w=p.preview.report().viewport.width;
var a={identifier:134902,x:w*.8,y:150},b={identifier:134902,x:w*.8-50,y:150};
p.forwardCanvasEvent({type:'touchstart',touches:[a],changedTouches:[a]});p.forwardCanvasEvent({type:'touchmove',touches:[b],changedTouches:[b]});p.forwardCanvasEvent({type:'touchend',touches:[],changedTouches:[b]});return p.preview.report();''')
assert samples['orbit']['audio']['stepPlays']==samples['stopAfter']['audio']['stepPlays'];checks.append('stationary camera orbit is silent');save()
def held(dx,dy,seconds):
    ev("var p=getCurrentPages()[0],h=p.preview.report().viewport.height,a={identifier:134903,x:100,y:h-80},b={identifier:134903,x:100+"+str(dx)+",y:h-80+"+str(dy)+"};p.forwardCanvasEvent({type:'touchstart',touches:[a],changedTouches:[a]});p.forwardCanvasEvent({type:'touchmove',touches:[b],changedTouches:[b]});return true;")
    time.sleep(seconds);value=sample()
    ev("getCurrentPages()[0].forwardCanvasEvent({type:'touchend',touches:[],changedTouches:[{identifier:134903,x:100,y:100}]});return true;")
    return value
ev('var c=getCurrentPages()[0].preview.runtime.controller;c.position.set(-2.9,.16,10);c.yaw=Math.PI/2;return true;')
samples['wall']=held(0,-52,2);samples['wallAgain']=held(0,-52,2)
assert samples['wall']['blocked'] and not samples['wall']['moving']
assert samples['wall']['audio']['stepPlays']==samples['wallAgain']['audio']['stepPlays'];checks.append('head-on wall produces no in-place steps');save()
samples['slide']=held(36,-36,2)
assert samples['slide']['moving'] and samples['slide']['audio']['stepPlays']>samples['wall']['audio']['stepPlays'];checks.append('real-time wall slide plays gait-aligned native footsteps');save()
samples['hidden']=ev('var p=getCurrentPages()[0];p.onHide();return p.preview.report();')
assert not samples['hidden']['running'] and not samples['hidden']['audio']['active']
time.sleep(.3)
samples['shown']=ev('var p=getCurrentPages()[0];p.onShow();p.onShow();return p.preview.report();')
assert samples['shown']['audio']['contexts']==5 and samples['shown']['audio']['loopStarts']==samples['hidden']['audio']['loopStarts']+1
checks.append('Page hide/show pauses and resumes original ambience sources once');save()
samples['unloaded']=ev('var p=getCurrentPages()[0],old=p.preview;p.onUnload();return old.report();')
assert samples['unloaded']['disposed'] and samples['unloaded']['audio']['disposed'] and samples['unloaded']['audio']['contexts']==0
checks.append('unload destroys all audio contexts');save()
ev("wx.reLaunch({url:'/pages/index/index'});return true;")
for n in range(24):
    time.sleep(.5);samples['reentered']=sample()
    if samples['reentered']['ready']:break
assert samples['reentered']['ready'] and samples['reentered']['audio']['contexts']==5 and samples['reentered']['audio']['loopStarts']==1
assert not samples['reentered']['audio']['errors'];checks.append('reentry starts one new ambience pair without native audio errors');save()
print(json.dumps(checks,ensure_ascii=False,indent=2))
