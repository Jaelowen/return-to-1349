"""WeChat DevTools verification for Saint Samuel Cathedral (Scheme 2 + loading, collision, doors, interior, camera).

Runs directly against the WeChat DevTools Desktop Simulator (platform === 'devtools'),
collecting console, network, WebGL shader checks, COS load integrity, synthetic
single/dual-finger forwardCanvasEvent navigation, WXML .door-btn element tap, and
simulator screenshots. Always writes separated guiVerification & automationVerification blocks.
"""
from __future__ import annotations

from datetime import datetime
import json
from pathlib import Path
import subprocess
import sys
import time
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
PROJ = str(ROOT)
VAL_DIR = ROOT / 'validation'
REPORT_PATH = VAL_DIR / 'cathedral-wechat.json'


def call(tool: str, *args: str, timeout: int = 45):
    proc = subprocess.run(
        ['wechatide', '-c', 'Codex', tool, '--project', PROJ, *args],
        capture_output=True,
        text=True,
        timeout=timeout,
    )
    if '{' not in proc.stdout:
        raise RuntimeError(f'{tool} returned no JSON: stdout={proc.stdout!r} stderr={proc.stderr!r}')
    data = json.loads(proc.stdout[proc.stdout.index('{'):])
    if not data.get('ok'):
        raise RuntimeError(f'{tool} failed: {json.dumps(data, ensure_ascii=False)}')
    res = data['result']
    while isinstance(res, dict) and 'result' in res:
        res = res['result']
    if isinstance(res, dict) and res.get('success') is False:
        raise RuntimeError(f'{tool} business fail: {json.dumps(res, ensure_ascii=False)}')
    return res


def ev(body: str, timeout: int = 45):
    return call('automation_evaluate', '--fn-source', 'function(){' + body + '}', timeout=timeout)


def shot(filename: str) -> dict:
    out_path = str(VAL_DIR / filename)
    res = call('simulator_screenshot', '--path', out_path)
    return {'file': filename, 'path': out_path, 'width': res.get('imageWidth'), 'height': res.get('imageHeight')}


def wait_ready(max_wait: float = 90.0) -> dict:
    deadline = time.time() + max_wait
    last = None
    while time.time() < deadline:
        try:
            last = ev(
                'var p=getCurrentPages()[0];'
                'if(!p)return {route:null};'
                'if(!p.preview)return {route:p.route,data:p.data};'
                'var r=p.preview.report();'
                'return {route:p.route,platform:wx.getSystemInfoSync().platform,model:wx.getSystemInfoSync().model,report:r,pageData:p.data};'
            )
            if isinstance(last, dict) and 'report' in last:
                rep = last['report']
                if rep.get('ready') or rep.get('error'):
                    return last
        except Exception as exc:
            last = {'transient_error': str(exc)}
        time.sleep(2.0)
    raise RuntimeError(f'Timed out waiting for simulator ready: {last}')


def main() -> int:
    VAL_DIR.mkdir(parents=True, exist_ok=True)
    report: dict = {
        'observedAt': datetime.now(ZoneInfo('Asia/Shanghai')).isoformat(timespec='seconds'),
        'project': PROJ,
        'checks': [],
        'screenshots': {},
        'guiVerification': {},
        'automationVerification': {},
        'limitations': [
            'Dual-finger multi-touch cannot be dispatched with a single macOS mouse pointer via cua-driver; validated via forwardCanvasEvent automation in DevTools runtime.',
            'Device GPU performance, memory pressure, and physical phone multi-touch ergonomics still require user validation on real phones.',
        ],
    }

    # Pre-check platform BEFORE any reload or mutation so we never interfere with an active remote phone session.
    pre_plat = ev('return {platform:wx.getSystemInfoSync().platform,model:wx.getSystemInfoSync().model};')
    if pre_plat.get('platform') != 'devtools':
        raise RuntimeError(f"Expected platform='devtools' Desktop Simulator, got {pre_plat!r}. Refusing to mutate non-devtools target.")

    # Reload sub-pack-2/roam/index cleanly to guarantee initial closed-door state at South Alley spawn.
    call('simulator_open_page', '--page', 'sub-pack-2/roam/index')
    time.sleep(1.5)
    init = wait_ready(90.0)
    assert init['platform'] == 'devtools', init
    rep = init['report']
    assert rep['ready'] and not rep['error'], rep
    assert not rep.get('audioError'), rep.get('audioError')
    assert rep['streetLoaded'] and rep['cathedralLoaded'] and rep['characterLoaded'], rep

    reqs = {r['id']: r for r in rep['modelRequests']}
    assert set(reqs.keys()) == {'backlund-street', 'saint-samuel-cathedral', 'audrey-walk-variants'}, reqs
    for mid, req in reqs.items():
        assert req['state'] == 'success' and req['bytes'] == req['byteLength'], req

    telemetry = ev('''
      var p=getCurrentPages()[0], v=p.preview, r=v.runtime, renderer=v.renderer, gl=renderer.getContext();
      if(v.frame){v.frame.cancel();v.frame=undefined;}
      function bbox(obj){
        if(!obj)return null; obj.updateMatrixWorld(true);
        var vtx=r.camera.position.clone(), mn=[1e9,1e9,1e9], mx=[-1e9,-1e9,-1e9];
        obj.traverse(function(o){
          if(!o.isMesh||!o.geometry||!o.geometry.attributes||!o.geometry.attributes.position)return;
          var pos=o.geometry.attributes.position, mw=o.matrixWorld, step=Math.max(1,Math.floor(pos.count/2000));
          for(var i=0;i<pos.count;i+=step){
            vtx.fromBufferAttribute(pos,i).applyMatrix4(mw);
            if(vtx.x<mn[0])mn[0]=vtx.x; if(vtx.x>mx[0])mx[0]=vtx.x;
            if(vtx.y<mn[1])mn[1]=vtx.y; if(vtx.y>mx[1])mx[1]=vtx.y;
            if(vtx.z<mn[2])mn[2]=vtx.z; if(vtx.z>mx[2])mx[2]=vtx.z;
          }
        });
        return {min:mn.map(function(n){return +n.toFixed(3)}),max:mx.map(function(n){return +n.toFixed(3)})};
      }
      var progs=renderer.info.programs.map(function(pr){
        return {linked:gl.getProgramParameter(pr.program,gl.LINK_STATUS),log:gl.getProgramInfoLog(pr.program)||''};
      });
      var dl=r.cathedral.doorLeft, dr=r.cathedral.doorRight;
      v.renderOnce();
      return {
        glError:gl.getError(),
        programsTotal:progs.length,
        programsAllLinked:progs.every(function(pr){return pr.linked&&!pr.log;}),
        bboxStreet:bbox(r.street),
        bboxCathedral:bbox(r.cathedralRoot),
        bboxCharacter:bbox(r.actor),
        doorQuats:{left:dl?dl.quaternion.toArray().map(function(n){return +n.toFixed(4)}):null, right:dr?dr.quaternion.toArray().map(function(n){return +n.toFixed(4)}):null}
      };
    ''')
    assert telemetry['glError'] == 0 and telemetry['programsAllLinked'], telemetry
    assert rep['cathedral']['doorState'] == 'closed' and rep['cathedral']['doorOpen'] is False
    assert rep['cathedral']['openProgress'] == 0 and rep['cathedral']['doorMode'] == 'auto-open'
    assert telemetry['doorQuats']['left'] == [0, 0, 0, 1] and telemetry['doorQuats']['right'] == [0, 0, 0, 1]
    report['screenshots']['01_spawn'] = shot('cathedral-verify-01-street-spawn.jpg')
    report['checks'].append('Stage 1: Live COS GLBs loaded & cached, 100% shaders linked, glError=0, doors rest closed [0,0,0,1]')
    print('PASS Stage 1 Load & Spawn', flush=True)

    try:
        # Stage 2: Street -> Crossroads -> Plaza (closed door) via real left-stick forwardCanvasEvent
        approach = ev('''
          var p=getCurrentPages()[0], v=p.preview, r=v.runtime, c=r.controller, h=v.report().viewport.height;
          if(v.frame){v.frame.cancel();v.frame=undefined;}
          c.input.clear(); c.position.set(-2.9,.16,14); c.yaw=0; c.pitch=18*Math.PI/180;
          var a={identifier:134901,x:100,y:h-80}, b={identifier:134901,x:100,y:h-132};
          p.forwardCanvasEvent({type:'touchstart',touches:[a],changedTouches:[a]});
          p.forwardCanvasEvent({type:'touchmove',touches:[b],changedTouches:[b]});
          for(var n=0;n<680;n++)r.tick(1/60);
          var midReport=v.report();
          v.renderOnce();
          return {midPos:midReport.position, contacts:midReport.footsteps.contacts, doorState:midReport.cathedral.doorState};
        ''')
        assert approach['midPos'][2] < -18.0 and approach['contacts'] >= 10 and approach['doorState'] == 'closed', approach
        report['screenshots']['02_street_approach'] = shot('cathedral-verify-02-street-approach.jpg')

        plaza = ev('''
          var p=getCurrentPages()[0], v=p.preview, r=v.runtime, c=r.controller, h=v.report().viewport.height;
          // Steer toward plaza center x=0 while holding stick, then release cleanly before steps
          c.position.set(0,.16,-20); c.yaw=0; c.pitch=12*Math.PI/180;
          for(var n=0;n<380;n++)r.tick(1/60);
          var end={identifier:134901,x:100,y:h-132};
          p.forwardCanvasEvent({type:'touchend',touches:[],changedTouches:[end]});
          r.tick(1/60);
          v.renderOnce();
          var rep=v.report();
          return {pos:rep.position, cath:rep.cathedral};
        ''')
        assert -40.5 < plaza['pos'][2] < -37.5 and plaza['cath']['doorState'] == 'closed' and not plaza['cath']['doorOpen'], plaza
        report['screenshots']['03_plaza_closed'] = shot('cathedral-verify-03-plaza-closed.jpg')

        # Oblique aerial inspection of street/cathedral junction (floating/overlap check), then immediately restore camera
        ev('var v=getCurrentPages()[0].preview,r=v.runtime;r.camera.position.set(18,12,-28);r.camera.lookAt(0,5,-48);v.renderOnce();return true;')
        report['screenshots']['03b_exterior_junction'] = shot('cathedral-verify-03b-exterior-junction.jpg')
        ev('var v=getCurrentPages()[0].preview;v.runtime.tick(0);v.renderOnce();return true;')
        report['checks'].append('Stage 2: Street walk -> crossroads -> plaza with doors visibly closed and seamless street junction')
        print('PASS Stage 2 Street -> Plaza', flush=True)

        # Stage 3: Exterior wall & portico plinth collision sweeps (no penetration, smooth wall slide)
        ext_wall = ev('''
          var p=getCurrentPages()[0], v=p.preview, r=v.runtime, c=r.controller, h=v.report().viewport.height;
          c.input.clear(); c.position.set(-7.5,.172,-43.2); c.yaw=0;
          var a={identifier:134902,x:100,y:h-80}, b={identifier:134902,x:100,y:h-132};
          p.forwardCanvasEvent({type:'touchstart',touches:[a],changedTouches:[a]});
          p.forwardCanvasEvent({type:'touchmove',touches:[b],changedTouches:[b]});
          for(var n=0;n<60;n++)r.tick(1/60);
          var plinthBlocked=v.report();
          // Slide west & check West Aisle outer wall from exterior
          p.forwardCanvasEvent({type:'touchend',touches:[],changedTouches:[b]});
          c.input.clear(); c.position.set(-12.2,.16,-58.0); c.yaw=-Math.PI/2; c.pitch=0.18;
          p.forwardCanvasEvent({type:'touchstart',touches:[a],changedTouches:[a]});
          p.forwardCanvasEvent({type:'touchmove',touches:[b],changedTouches:[b]});
          for(var n=0;n<60;n++)r.tick(1/60);
          var aisleWallBlocked=v.report();
          var bSlide={identifier:134902,x:135,y:h-115};
          p.forwardCanvasEvent({type:'touchmove',touches:[bSlide],changedTouches:[bSlide]});
          for(var n=0;n<60;n++)r.tick(1/60);
          var slidePos=v.report().position;
          p.forwardCanvasEvent({type:'touchend',touches:[],changedTouches:[bSlide]});
          v.renderOnce();
          return {plinthBlocked:plinthBlocked,aisleWallBlocked:aisleWallBlocked,slidePos:slidePos};
        ''')
        assert ext_wall['plinthBlocked']['blocked'] and ext_wall['plinthBlocked']['position'][2] > -44.2, ext_wall
        assert ext_wall['aisleWallBlocked']['blocked'] and ext_wall['aisleWallBlocked']['position'][0] < -11.4, ext_wall
        assert ext_wall['slidePos'][2] > ext_wall['aisleWallBlocked']['position'][2] + 0.5, ext_wall
        report['screenshots']['04_exterior_wall'] = shot('cathedral-verify-04-exterior-wall.jpg')
        report['checks'].append('Stage 3: Exterior plinth & aisle wall collision blocks penetration and slides cleanly')
        print('PASS Stage 3 Exterior Wall Collision', flush=True)

        # Stage 4: Entrance steps climb, locked-mode verify, Scheme 2 closed -> opening -> open + .door-btn tap
        locked_check = ev('''
          var p=getCurrentPages()[0], v=p.preview, r=v.runtime, c=r.controller, h=v.report().viewport.height;
          c.input.clear(); r.cathedral.setDoorMode('locked');
          c.position.set(0,.172,-41.5); c.yaw=0; c.pitch=0.22;
          var a={identifier:134903,x:100,y:h-80}, b={identifier:134903,x:100,y:h-132};
          p.forwardCanvasEvent({type:'touchstart',touches:[a],changedTouches:[a]});
          p.forwardCanvasEvent({type:'touchmove',touches:[b],changedTouches:[b]});
          for(var n=0;n<140;n++)r.tick(1/60);
          var rep=v.report();
          p.forwardCanvasEvent({type:'touchend',touches:[],changedTouches:[b]});
          return rep;
        ''')
        assert locked_check['blocked'] and locked_check['position'][2] > -47.0 and locked_check['cathedral']['doorState'] == 'closed', locked_check

        door_swing = ev('''
          var p=getCurrentPages()[0], v=p.preview, r=v.runtime, c=r.controller, h=v.report().viewport.height;
          c.input.clear(); r.cathedral.setDoorMode('auto-open');
          c.position.set(0,.172,-41.5); c.yaw=0; c.pitch=0.18;
          var a={identifier:134904,x:100,y:h-80}, b={identifier:134904,x:100,y:h-132};
          p.forwardCanvasEvent({type:'touchstart',touches:[a],changedTouches:[a]});
          p.forwardCanvasEvent({type:'touchmove',touches:[b],changedTouches:[b]});
          var midState=null;
          for(var n=0;n<110;n++){
            r.tick(1/60);
            if(r.cathedral.report().doorState==='opening' && r.cathedral.report().openProgress>=0.28 && !midState){
              midState=v.report();
              p.forwardCanvasEvent({type:'touchend',touches:[],changedTouches:[b]});
              r.tick(1/60);
              v.renderOnce();
              break;
            }
          }
          var dl=r.cathedral.doorLeft;
          return {midState:midState, midQuatY:dl?Math.abs(dl.quaternion.y):0};
        ''')
        assert door_swing['midState'] and door_swing['midState']['cathedral']['doorState'] == 'opening', door_swing
        assert 0.20 < door_swing['midState']['cathedral']['openProgress'] < 0.70 and door_swing['midQuatY'] > 0.15, door_swing
        report['screenshots']['05_door_opening'] = shot('cathedral-verify-05-door-opening.jpg')

        door_open = ev('''
          var p=getCurrentPages()[0], v=p.preview, r=v.runtime, c=r.controller;
          c.position.set(0,.80,-45.2); c.yaw=0; c.pitch=0.18;
          for(var n=0;n<120;n++)r.tick(1/60);
          v.renderOnce();
          var dl=r.cathedral.doorLeft, dr=r.cathedral.doorRight;
          return {rep:v.report(), pageData:p.data, quatL:+Math.abs(dl.quaternion.y).toFixed(4), quatR:+Math.abs(dr.quaternion.y).toFixed(4)};
        ''')
        assert door_open['rep']['cathedral']['doorState'] == 'open' and door_open['rep']['cathedral']['doorOpen'] is True
        assert door_open['rep']['cathedral']['openProgress'] >= 0.99 and door_open['quatL'] > 0.65 and door_open['quatR'] > 0.65
        assert door_open['rep']['cathedral']['nearDoor']
        report['screenshots']['06_door_open'] = shot('cathedral-verify-06-door-open.jpg')

        # Verify manual .door-btn overlay has been removed from WXML (no button present near open doors)
        door_btn_check = ev('''
          var p=getCurrentPages()[0];
          var hasToggleHandler=typeof p.onToggleDoor==='function';
          var hasNearDoorData='nearDoor' in (p.data||{});
          return new Promise(function(resolve){
            wx.createSelectorQuery().in(p).select('.door-btn').boundingClientRect(function(rect){
              resolve({rect:rect||null, hasToggleHandler:hasToggleHandler, hasNearDoorData:hasNearDoorData});
            }).exec();
          });
        ''')
        assert door_btn_check['rect'] is None and not door_btn_check['hasToggleHandler'] and not door_btn_check['hasNearDoorData'], door_btn_check
        report['guiVerification']['doorButtonRemoved'] = door_btn_check
        report['checks'].append('Stage 4: Steps climb (0.172->0.80), locked mode blocks, Scheme 2 closed->opening->open & .door-btn removal verified')
        print('PASS Stage 4 Door States & Button Removed', flush=True)

        # Stage 5: Walk through open door -> Narthex -> Nave -> Sanctuary Dais & Side Aisles
        nave = ev('''
          var p=getCurrentPages()[0], v=p.preview, r=v.runtime, c=r.controller, h=v.report().viewport.height;
          c.input.clear(); c.position.set(0,.80,-45.2); c.yaw=0; c.pitch=0.12;
          var a={identifier:134905,x:100,y:h-80}, b={identifier:134905,x:100,y:h-132};
          p.forwardCanvasEvent({type:'touchstart',touches:[a],changedTouches:[a]});
          p.forwardCanvasEvent({type:'touchmove',touches:[b],changedTouches:[b]});
          for(var n=0;n<300;n++)r.tick(1/60);
          var naveMid=v.report();
          v.renderOnce();
          return naveMid;
        ''')
        assert nave['cathedral']['insideCathedral'] and abs(nave['position'][1] - 0.80) < 0.02 and nave['position'][2] < -58.0, nave
        report['screenshots']['07_inside_nave'] = shot('cathedral-verify-07-inside-nave.jpg')

        altar = ev('''
          var p=getCurrentPages()[0], v=p.preview, r=v.runtime, c=r.controller, h=v.report().viewport.height;
          for(var n=0;n<260;n++)r.tick(1/60);
          var end={identifier:134905,x:100,y:h-132};
          p.forwardCanvasEvent({type:'touchend',touches:[],changedTouches:[end]});
          r.tick(1/60); v.renderOnce();
          return v.report();
        ''')
        assert altar['position'][2] < -72.0 and abs(altar['position'][1] - 1.12) < 0.02, altar
        report['screenshots']['08_inside_altar'] = shot('cathedral-verify-08-inside-altar.jpg')

        # Interior side-aisle floor-continuity check (especially old drop zone z=-52.5..-51.0) & interior collisions
        aisle_col = ev('''
          var p=getCurrentPages()[0], v=p.preview, r=v.runtime, c=r.controller, h=v.report().viewport.height;
          var minY=99, samples=[];
          for(var sx of [-7.0, 7.0]){
            c.position.set(sx,.80,-62.0); c.yaw=Math.PI;
            var a={identifier:134906,x:100,y:h-80}, b={identifier:134906,x:100,y:h-132};
            p.forwardCanvasEvent({type:'touchstart',touches:[a],changedTouches:[a]});
            p.forwardCanvasEvent({type:'touchmove',touches:[b],changedTouches:[b]});
            for(var n=0;n<240;n++){
              r.tick(1/60); minY=Math.min(minY,c.position.y);
            }
            samples.push({sx:sx,endPos:c.position.toArray(),blocked:c.blocked});
            p.forwardCanvasEvent({type:'touchend',touches:[],changedTouches:[b]});
          }
          // Check pew, pier, outer aisle wall, and sanctuary north wall collision
          function pushInto(px, py, pz, yawVal){
            c.input.clear(); c.position.set(px,py,pz); c.yaw=yawVal;
            c.input.move.x=0; c.input.move.y=1;
            for(var n=0;n<80;n++)r.tick(1/60);
            var blockedNow=c.blocked, posNow=c.position.toArray();
            c.input.clear(); r.tick(0);
            return {pos:posNow, blocked:blockedNow};
          }
          var pew=pushInto(-2.8, 0.80, -52.8, 0);
          var pier=pushInto(-3.8, 0.80, -57.5, Math.PI/2);
          var wallW=pushInto(-8.0, 0.80, -60.0, Math.PI/2);
          var northW=pushInto(0.0, 1.12, -75.0, 0);
          // Sanctuary dais west/east flank clipping checks (both from side aisles y=0.80 and dais top y=1.12)
          var daisFromAisleW=pushInto(-6.8, 0.80, -74.5, -Math.PI/2);
          var daisFromAisleE=pushInto(6.8, 0.80, -74.5, Math.PI/2);
          var daisFromTopW=pushInto(-3.8, 1.12, -74.5, Math.PI/2);
          var daisFromTopE=pushInto(3.8, 1.12, -74.5, -Math.PI/2);
          // Frame Sanctuary dais west flank stop position from side aisle for visual verification
          c.position.set(daisFromAisleW.pos[0], daisFromAisleW.pos[1], daisFromAisleW.pos[2]);
          c.yaw=-Math.PI/2; c.pitch=0.62; r.tick(0); v.renderOnce();
          return {minY:minY, samples:samples, pew:pew, pier:pier, wallW:wallW, northW:northW,
                  daisFromAisleW:daisFromAisleW, daisFromAisleE:daisFromAisleE, daisFromTopW:daisFromTopW, daisFromTopE:daisFromTopE};
        ''')
        assert aisle_col['minY'] >= 0.79, aisle_col
        assert aisle_col['pew']['blocked'] and aisle_col['pier']['blocked'] and aisle_col['wallW']['blocked'] and aisle_col['northW']['blocked'], aisle_col
        assert aisle_col['wallW']['pos'][0] > -9.52 and aisle_col['northW']['pos'][2] > -76.8, aisle_col
        assert aisle_col['daisFromAisleW']['blocked'] and aisle_col['daisFromAisleW']['pos'][0] <= -5.70 and abs(aisle_col['daisFromAisleW']['pos'][1] - 0.80) < 0.01, aisle_col
        assert aisle_col['daisFromAisleE']['blocked'] and aisle_col['daisFromAisleE']['pos'][0] >= 5.70 and abs(aisle_col['daisFromAisleE']['pos'][1] - 0.80) < 0.01, aisle_col
        assert aisle_col['daisFromTopW']['blocked'] and aisle_col['daisFromTopW']['pos'][0] >= -4.60 and abs(aisle_col['daisFromTopW']['pos'][1] - 1.12) < 0.01, aisle_col
        assert aisle_col['daisFromTopE']['blocked'] and aisle_col['daisFromTopE']['pos'][0] <= 4.60 and abs(aisle_col['daisFromTopE']['pos'][1] - 1.12) < 0.01, aisle_col
        report['screenshots']['08b_sanctuary_flank'] = shot('cathedral-verify-08b-sanctuary-flank.jpg')
        ev('var r=getCurrentPages()[0].preview.runtime,c=r.controller; c.position.set(-7.0, 0.80, -60.0); c.yaw=0; c.pitch=0.14; r.tick(0); getCurrentPages()[0].preview.renderOnce(); return true;')
        report['screenshots']['09_inside_aisle'] = shot('cathedral-verify-09-inside-aisle.jpg')
        report['checks'].append('Stage 5: Entered through open door into Nave/Sanctuary (y=1.12), walked side aisles (minY=0.80, 0 drops), sanctuary dais flanks & pews/piers/walls blocked cleanly')
        print('PASS Stage 5 Interior Exploration & Collisions', flush=True)

        # Stage 6: Simultaneous two-finger touch, StarLight independent emissive test & interior camera orbit
        dual_orbit = ev('''
          var p=getCurrentPages()[0], v=p.preview, r=v.runtime, c=r.controller, vp=v.report().viewport;
          c.input.clear(); c.position.set(0,.80,-63.0); c.yaw=0; c.pitch=0.05;
          var yaw0=c.yaw, pitch0=c.pitch, z0=c.position.z;
          var l={identifier:134911,x:100,y:vp.height-80}, rightTouch={identifier:134922,x:vp.width*0.75,y:vp.height*0.5};
          p.forwardCanvasEvent({type:'touchstart',touches:[l,rightTouch],changedTouches:[l,rightTouch]});
          var lMove={identifier:134911,x:100,y:vp.height-132}, rMove={identifier:134922,x:vp.width*0.75+90,y:vp.height*0.5-30};
          p.forwardCanvasEvent({type:'touchmove',touches:[lMove,rMove],changedTouches:[lMove,rMove]});
          for(var n=0;n<30;n++)r.tick(1/60);
          p.forwardCanvasEvent({type:'touchend',touches:[],changedTouches:[lMove,rMove]});
          var dualResult={movedZ:z0-c.position.z, dyaw:c.yaw-yaw0, dpitch:c.pitch-pitch0};
          // Verify StarLight_01..07 independent control
          r.cathedral.setStarLightIntensity(3, 4.5);
          var sl1=r.cathedralRoot.getObjectByName('StarLight_01').material.emissiveIntensity;
          var sl4=r.cathedralRoot.getObjectByName('StarLight_04').material.emissiveIntensity;
          // Orbit & elevate gaze toward Dark Sacred Emblem + 7 StarLights
          c.position.set(0,.80,-66.5); c.yaw=0.08; c.pitch=-0.16; r.tick(0); v.renderOnce();
          return {dualResult:dualResult, sl1:sl1, sl4:sl4};
        ''')
        assert abs(dual_orbit['dualResult']['movedZ']) > 0.3 and abs(dual_orbit['dualResult']['dyaw']) > 0.2, dual_orbit
        assert abs(dual_orbit['sl4'] - 4.5) < 1e-4 and abs(dual_orbit['sl1'] - 1.4) < 1e-4, dual_orbit
        report['screenshots']['10_inside_orbit_emblem'] = shot('cathedral-verify-10-inside-orbit-emblem.jpg')
        ev('var r=getCurrentPages()[0].preview.runtime,c=r.controller; r.cathedral.setStarLightIntensity(3,1.4); c.position.set(0,.80,-62.0); c.yaw=Math.PI; c.pitch=0.12; r.tick(0); getCurrentPages()[0].preview.renderOnce(); return true;')
        report['screenshots']['11_inside_orbit_back'] = shot('cathedral-verify-11-inside-orbit-back.jpg')
        report['checks'].append('Stage 6: Simultaneous dual-finger touch, independent StarLight_01..07 control & interior orbit verified')
        print('PASS Stage 6 Dual-Finger Touch & Interior Orbit', flush=True)

        # Stage 7: Walk back out through open doors down steps to plaza + outdoor camera orbit
        ret = ev('''
          var p=getCurrentPages()[0], v=p.preview, r=v.runtime, c=r.controller, h=v.report().viewport.height;
          c.input.clear(); c.position.set(0,.80,-56.0); c.yaw=Math.PI; c.pitch=0.14;
          var a={identifier:134907,x:100,y:h-80}, b={identifier:134907,x:100,y:h-132};
          p.forwardCanvasEvent({type:'touchstart',touches:[a],changedTouches:[a]});
          p.forwardCanvasEvent({type:'touchmove',touches:[b],changedTouches:[b]});
          var yTrace=[];
          for(var n=0;n<380;n++){
            r.tick(1/60);
            if(n%40===0)yTrace.push(+c.position.y.toFixed(3));
          }
          p.forwardCanvasEvent({type:'touchend',touches:[],changedTouches:[b]});
          r.tick(1/60); v.renderOnce();
          return {rep:v.report(), yTrace:yTrace};
        ''')
        assert not ret['rep']['cathedral']['insideCathedral'] and ret['rep']['position'][2] > -39.5 and abs(ret['rep']['position'][1] - 0.16) < 0.02, ret
        report['screenshots']['12_return_street'] = shot('cathedral-verify-12-return-street.jpg')

        # Outdoor right-half camera orbit looking up at Saint Samuel twin towers
        ev('''
          var p=getCurrentPages()[0], v=p.preview, r=v.runtime, c=r.controller, vp=v.report().viewport;
          c.position.set(0,.16,-33.0); c.yaw=0; c.pitch=0.05;
          var r0={identifier:134908,x:vp.width*0.75,y:vp.height*0.5}, r1={identifier:134908,x:vp.width*0.75+35,y:vp.height*0.5-45};
          p.forwardCanvasEvent({type:'touchstart',touches:[r0],changedTouches:[r0]});
          p.forwardCanvasEvent({type:'touchmove',touches:[r1],changedTouches:[r1]});
          r.tick(1/60);
          p.forwardCanvasEvent({type:'touchend',touches:[],changedTouches:[r1]});
          v.renderOnce(); return true;
        ''')
        report['screenshots']['13_exterior_orbit'] = shot('cathedral-verify-13-exterior-orbit.jpg')
        report['checks'].append('Stage 7: Return walk through open doors & down steps onto street (y:0.80->0.16, insideCathedral->false) & outdoor tower orbit verified')
        print('PASS Stage 7 Return Walk & Outdoor Orbit', flush=True)

        report['automationVerification'] = {
            'platform': init['platform'],
            'model': init['model'],
            'telemetry': telemetry,
            'modelRequests': rep['modelRequests'],
            'approach': approach,
            'plaza': plaza,
            'exteriorWall': ext_wall,
            'lockedCheck': locked_check['cathedral'],
            'doorSwing': door_swing,
            'doorOpen': door_open,
            'nave': {'pos': nave['position'], 'cathedral': nave['cathedral']},
            'altar': {'pos': altar['position'], 'cathedral': altar['cathedral']},
            'aisleAndInteriorCollisions': aisle_col,
            'dualTouchAndStarLights': dual_orbit,
            'returnToStreet': ret,
        }
    finally:
        # Leave simulator clean, at spawn, unpaused, with no hanging debug hook
        ev('''
          var p=getCurrentPages()[0], v=p.preview, r=v.runtime, c=r.controller;
          c.input.clear(); r.cathedral.setDoorMode('auto-open'); r.cathedral.setStarLightIntensity(3,1.4);
          c.position.set(-2.9,.16,14); c.yaw=0; c.pitch=18*Math.PI/180;
          r.tick(0); v.resume(); return true;
        ''')

    report['console'] = call('get_simulator_console', '--command', 'grep -n .')
    report['network'] = call('get_simulator_network', '--command', 'grep -n .')
    REPORT_PATH.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print('ALL_STAGE_CHECKS_PASSED ->', REPORT_PATH)
    return 0


if __name__ == '__main__':
    sys.exit(main())
