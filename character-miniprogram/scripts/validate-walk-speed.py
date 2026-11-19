from pathlib import Path
from datetime import datetime
from zoneinfo import ZoneInfo
import json, subprocess, time
ROOT = Path(__file__).resolve().parents[1]
PROJECT = str(ROOT) + '/'
report = {'observedAt': datetime.now(ZoneInfo('Asia/Shanghai')).isoformat(timespec='seconds'), 'checks': [], 'samples': {}}
def call(tool, *args):
    r = subprocess.run(['wechatide', '-c', 'Codex', tool, '--project', PROJECT, *args], capture_output=True, text=True, timeout=30)
    if not r.stdout.strip():
        raise RuntimeError(r.stderr or 'empty wechatide response')
    data = json.loads(r.stdout[r.stdout.index('{'):])
    print('TOOL', tool, 'OK', flush=True)
    assert data.get('ok'), data
    result = data['result']
    while isinstance(result, dict) and 'result' in result:
        result = result['result']
    if isinstance(result, dict):
        assert result.get('success', True), result
    return result
def ev(body):
    return call('automation_evaluate', '--fn-source', 'function(){' + body + '}')
def compact(r):
    return {k: r[k] for k in ['position', 'heading', 'yaw', 'actualSpeed', 'moving', 'blocked', 'cycle', 'footsteps', 'error', 'audioError', 'ready', 'running'] if k in r}
report['samples']['initial'] = compact(ev('return getCurrentPages()[0].preview.report();'))
assert report['samples']['initial']['ready'] and not report['samples']['initial']['error']
report['checks'].append('Latest native build loads both models and reaches ready state')
report['samples']['movement'] = ev('''var p=getCurrentPages()[0],v=p.preview,r=v.runtime,c=r.controller,h=v.report().viewport.height;
if(v.frame){v.frame.cancel();v.frame=undefined;}var id=134901,a={identifier:id,x:100,y:h-80},b={identifier:id,x:100,y:h-132};
p.forwardCanvasEvent({type:'touchstart',touches:[a],changedTouches:[a]});p.forwardCanvasEvent({type:'touchmove',touches:[b],changedTouches:[b]});
c.position.set(-2.9,.16,14);c.yaw=0;var start=c.position.clone(),events=[],sound=r.onFootstep;r.onFootstep=function(f){events.push({foot:f,phase:r.cycle.gaitTime%2,speed:c.actualSpeed})};
for(var n=0;n<120;n++)r.tick(1/60);var end=c.position.clone();
p.forwardCanvasEvent({type:'touchend',touches:[],changedTouches:[b]});r.tick(1/60);for(var n=0;n<30;n++)r.tick(1/60);
var stopped=v.report();r.onFootstep=sound;v.resume();
return {distance:start.distanceTo(end),speed:start.distanceTo(end)/2,position:c.position.toArray(),events:events,stopped:compact(stopped)};'''.replace('compact(stopped)', 'stopped'))
move = report['samples']['movement']
assert abs(move['distance'] - 6) < 1e-5 and abs(move['speed'] - 3) < 1e-5
assert [x['foot'] for x in move['events']] == ['left', 'right', 'left', 'right']
assert move['stopped']['cycle']['active'] == 'Idle' and not move['stopped']['moving']
report['checks'].append('Synthetic left-stick input: 6 m in 2 seconds, 3 m/s; four alternating gait contacts and clean stop')
report['samples']['fps'] = ev('''var p=getCurrentPages()[0],v=p.preview,r=v.runtime,c=r.controller;
if(v.frame){v.frame.cancel();v.frame=undefined;}c.position.set(-2.9,.16,14);c.yaw=0;
function run(dt,count){c.input.move.x=Math.SQRT1_2;c.input.move.y=Math.SQRT1_2;var s=c.position.clone();for(var n=0;n<count;n++)r.tick(dt);c.input.clear();r.tick(0);return {fps:Math.round(1/dt),distance:s.distanceTo(c.position),position:c.position.toArray()};}
var sixty=run(1/60,120);c.position.set(-2.9,.16,14);c.yaw=0;var thirty=run(1/30,60);v.resume();return {sixty:sixty,thirty:thirty};''')
fps = report['samples']['fps']
assert abs(fps['sixty']['distance'] - fps['thirty']['distance']) < 1e-5
assert abs(fps['sixty']['distance'] - 6.002132954208854) < 1e-5 and abs(fps['thirty']['distance'] - 6.002132954208854) < 1e-5
report['checks'].append('Diagonal displacement is equal at 60 and 30 fixed FPS, with normalized joystick speed')
report['samples']['wall'] = ev('''var p=getCurrentPages()[0],v=p.preview,r=v.runtime,c=r.controller;if(v.frame){v.frame.cancel();v.frame=undefined;}
c.position.set(-2.9,.16,10);c.yaw=Math.PI/2;c.input.move.y=1;var contacts=0,sound=r.onFootstep;r.onFootstep=function(){contacts++};
for(var n=0;n<120;n++)r.tick(1/60);var wall=v.report();var before=contacts;
c.yaw=0;c.input.move.x=-Math.SQRT1_2;c.input.move.y=Math.SQRT1_2;for(var n=0;n<60;n++)r.tick(1/60);var slide=v.report();
c.input.clear();r.tick(0);r.onFootstep=sound;v.resume();return {wall:wall,slide:slide,wallContacts:before,slideContacts:contacts-before};''')
wall = report['samples']['wall']
assert wall['wall']['blocked'] and not wall['wall']['moving'] and abs(wall['wall']['position'][0] + 3) < .003
assert wall['wallContacts'] == 0
assert wall['slide']['moving'] and wall['slide']['position'][2] < 8.9 and wall['slideContacts'] > 0
report['checks'].append('Head-on wall stops at x=-3 with no footsteps; diagonal wall slide keeps moving and stepping')
report['samples']['turn'] = ev('''var p=getCurrentPages()[0],v=p.preview,r=v.runtime,c=r.controller;if(v.frame){v.frame.cancel();v.frame=undefined;}
c.position.set(-2.9,.16,10);c.heading=Math.PI;c.yaw=0;c.input.move.x=1;var history=[];for(var n=0;n<30;n++){r.tick(1/60);history.push({heading:c.heading,active:r.cycle.active,walking:r.cycle.walking})}c.input.clear();r.tick(1/60);v.resume();return {history:history,stopped:r.cycle.active};''')
assert report['samples']['turn']['history'][-1]['heading'] > 1.4
assert report['samples']['turn']['history'][-1]['active'] == 'Walk_Swing'
report['checks'].append('Turn smoothly rotates heading toward the displacement direction while gait continues')
time.sleep(.3)
report['samples']['nativeAudioBefore'] = ev('return getCurrentPages()[0].preview.report().audio;')
ev('''var p=getCurrentPages()[0],v=p.preview,c=v.runtime.controller;c.position.set(-2.9,.16,10);c.yaw=0;var h=v.report().viewport.height,a={identifier:134902,x:100,y:h-80},b={identifier:134902,x:100,y:h-132};p.forwardCanvasEvent({type:'touchstart',touches:[a],changedTouches:[a]});p.forwardCanvasEvent({type:'touchmove',touches:[b],changedTouches:[b]});return true;''')
time.sleep(1.4)
report['samples']['nativeAudioDuring'] = ev('return getCurrentPages()[0].preview.report();')
report['samples']['releaseSteps'] = ev("getCurrentPages()[0].forwardCanvasEvent({type:'touchend',touches:[],changedTouches:[{identifier:134902,x:100,y:100}]});return getCurrentPages()[0].preview.report().audio.stepPlays;")
time.sleep(.6)
report['samples']['nativeAudioAfter'] = ev('return getCurrentPages()[0].preview.report();')
during = report['samples']['nativeAudioDuring']
after = report['samples']['nativeAudioAfter']
assert during['audio']['stepPlays'] > report['samples']['nativeAudioBefore']['stepPlays']
assert after['audio']['stepPlays'] == report['samples']['releaseSteps']
assert not after['audio']['errors'] and not after['error'] and not after['audioError']
report['checks'].append('Real-time native audio triggers while moving and produces no further steps or errors after release')
report['samples']['final'] = compact(after)
report['limitations'] = ['Fixed-step checks use production touch entry, real GLB/collision/Mixer, but are not wall-clock FPS proof.', 'Physical touch, human auditory/gait judgement and phone performance are not covered by automation.', 'Screenshot pending separate native tool capture.']
(ROOT / 'validation' / 'walk-speed-wechat.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
print(json.dumps({'checks': report['checks'], 'movement': move, 'fps': fps, 'wall': {'position': wall['wall']['position'], 'slidePosition': wall['slide']['position'], 'wallContacts': wall['wallContacts'], 'slideContacts': wall['slideContacts']}, 'audioSteps': during['audio']['stepPlays']}, ensure_ascii=False, indent=2))
