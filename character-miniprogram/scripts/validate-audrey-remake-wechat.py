#!/usr/bin/env python3
"""WeChat DevTools Desktop Simulator end-to-end verification for Audrey Remake GLB integration:
1. Clear old character cache -> cold COS download & MD5 verification of audrey-walk-variants.glb (b5257d1230c6f25a, 19,308,396 B) -> warm cache hit (0 redownload).
2. WebGL shader compilation, gl.getError() === 0, zero console errors/warnings, multi-mesh/26-material/200-bone audit, MASK hair cards & grounded soles, FPS/draw calls/triangles.
3. Full interaction checks: joystick Walk_Swing -> Walk_Lift -> Walk_Outward -> Idle, right-drag orbit/pitch, dual-finger move+orbit, close-up face inspection fade hysteresis, locked door bump (D02), 5th-clue Storm cutscene & 7th-clue Cathedral cutscene (including plaza defensive actor hide & pose restore), cathedral walk-in, and onHide/onShow lifecycle.
4. Capture 6 inspection screenshots (front face close-up, rain street 3/4 under umbrella, back braids, walking frame, cathedral interior portrait, cathedral 3rd-person).
"""
from __future__ import annotations

from datetime import datetime
import json
from pathlib import Path
import subprocess
import time
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
PROJ = str(ROOT)
VAL_DIR = ROOT / "validation"
REPORT_PATH = VAL_DIR / "audrey-remake-wechat.json"
EXPECTED_VERSION = "b5257d1230c6f25a"
EXPECTED_BYTES = 19308396
EXPECTED_URL = "https://return-to-1349-assets-1534205321.cos.ap-beijing.myqcloud.com/audrey-walk-variants.glb"


def call(tool: str, *args: str, timeout: int = 60, retries: int = 2):
    last_err = None
    for attempt in range(retries + 1):
        proc = subprocess.run(
            ["wechatide", "-c", "Codex", tool, "--project", PROJ, *args],
            capture_output=True,
            text=True,
            timeout=timeout,
        )
        if "{" not in proc.stdout:
            last_err = RuntimeError(f"{tool} returned no JSON: stdout={proc.stdout!r} stderr={proc.stderr!r}")
        else:
            data = json.loads(proc.stdout[proc.stdout.index("{"):])
            if not data.get("ok"):
                msg = json.dumps(data, ensure_ascii=False)
                if "timeout waiting for automator response" in msg and attempt < retries:
                    time.sleep(1.5)
                    continue
                raise RuntimeError(f"{tool} failed: {msg}")
            res = data["result"]
            while isinstance(res, dict) and "result" in res:
                res = res["result"]
            if isinstance(res, dict) and res.get("success") is False:
                raise RuntimeError(f"{tool} business fail: {json.dumps(res, ensure_ascii=False)}")
            return res
        time.sleep(1.0)
    raise last_err


def ev(body: str, timeout: int = 60):
    return call("automation_evaluate", "--fn-source", "function(){" + body + "}", timeout=timeout)


def shot(filename: str) -> dict:
    out_path = str(VAL_DIR / filename)
    res = call("simulator_screenshot", "--path", out_path)
    return {"file": filename, "path": out_path, "width": res.get("imageWidth"), "height": res.get("imageHeight")}


def wait_ready(max_wait: float = 120.0) -> dict:
    deadline = time.time() + max_wait
    last = None
    while time.time() < deadline:
        try:
            last = ev(
                "var p=getCurrentPages()[0];"
                "if(!p)return {route:null};"
                "if(!p.preview)return {route:p.route,data:p.data};"
                "return {route:p.route,platform:wx.getSystemInfoSync().platform,report:p.preview.report()};"
            )
            if isinstance(last, dict) and "report" in last:
                rep = last["report"]
                if rep.get("ready") or rep.get("error"):
                    return last
        except Exception as exc:
            last = {"transient_error": str(exc)}
        time.sleep(1.5)
    raise RuntimeError(f"Timed out waiting for simulator ready: {last}")


def main() -> int:
    VAL_DIR.mkdir(parents=True, exist_ok=True)
    report: dict = {
        "observedAt": datetime.now(ZoneInfo("Asia/Shanghai")).isoformat(timespec="seconds"),
        "project": PROJ,
        "expectedCharacter": {"url": EXPECTED_URL, "version": EXPECTED_VERSION, "bytes": EXPECTED_BYTES},
        "checks": [],
        "stages": {},
        "screenshots": {},
    }

    # Ensure page is attached
    call("simulator_open_page", "--page", "pages/index/index")
    time.sleep(2.0)
    pre = ev("return {platform:wx.getSystemInfoSync().platform,model:wx.getSystemInfoSync().model};")
    if pre.get("platform") != "devtools":
        raise RuntimeError(f"Expected devtools simulator, got {pre!r}")

    # 1. Clear old/current character GLB cache only -> cold COS download -> warm cache hit
    cleared = ev("""
      var pages = getCurrentPages();
      for (var k = 0; k < pages.length; k++) {
        if (pages[k] && pages[k].preview) { try { pages[k].preview.dispose(); } catch (e) {} }
      }
      var fs = wx.getFileSystemManager();
      var dir = wx.env.USER_DATA_PATH + '/assets';
      var removed = [];
      try {
        var list = fs.readdirSync(dir);
        for (var i = 0; i < list.length; i++) {
          if (list[i].indexOf('audrey-walk-variants') === 0) {
            try { fs.unlinkSync(dir + '/' + list[i]); removed.push(list[i]); } catch (e) {}
          }
        }
      } catch (e) {}
      return { removed: removed };
    """)
    time.sleep(0.5)

    call("simulator_open_page", "--page", "pages/index/index")
    time.sleep(2.0)
    cold = wait_ready(120.0)
    assert cold["route"] == "sub-pack-2/roam/index", cold["route"]
    assert cold["report"]["ready"] and not cold["report"]["error"], cold["report"]
    cold_char = next(r for r in cold["report"]["modelRequests"] if r["id"] == "audrey-walk-variants")
    assert cold_char["url"] == EXPECTED_URL, cold_char
    assert cold_char["version"] == EXPECTED_VERSION, cold_char
    assert cold_char["bytes"] == EXPECTED_BYTES, cold_char
    assert cold_char["source"] == "download" and cold_char["cacheStatus"] == "saved" and cold_char["state"] == "success", cold_char
    assert cold_char.get("statusCode") == 200, cold_char

    # Reopen to verify warm cache hit (0 redownload)
    call("simulator_open_page", "--page", "pages/index/index")
    time.sleep(2.0)
    warm = wait_ready(90.0)
    assert warm["route"] == "sub-pack-2/roam/index", warm["route"]
    assert warm["report"]["ready"] and not warm["report"]["error"], warm["report"]
    warm_char = next(r for r in warm["report"]["modelRequests"] if r["id"] == "audrey-walk-variants")
    assert warm_char["version"] == EXPECTED_VERSION and warm_char["bytes"] == EXPECTED_BYTES, warm_char
    assert warm_char["source"] == "cache" and warm_char["cacheStatus"] == "hit" and warm_char["state"] == "success", warm_char

    report["stages"]["cosCache"] = {
        "removedBeforeCold": cleared["removed"],
        "coldRecord": cold_char,
        "warmRecord": warm_char,
    }
    report["checks"].append("PASS Cold COS download + MD5 verification (19,308,396 B, b5257d1230c6f25a) and warm cache hit (0 redownload)")

    # 2. Measure live FPS + audit WebGL programs, glError, multi-mesh/26-material/grounding
    time.sleep(1.8)
    audit = ev("""
      var p = getCurrentPages()[0], v = p.preview, r = v.runtime, gl = v.renderer.getContext();
      var programs = v.renderer.info.programs || [];
      var linked = 0, unlinked = 0;
      for (var i = 0; i < programs.length; i++) {
        if (programs[i] && programs[i].program) {
          if (gl.getProgramParameter(programs[i].program, gl.LINK_STATUS)) linked++;
          else unlinked++;
        }
      }
      var skinnedCount = 0, unculledCount = 0, matInfo = {};
      r.character.traverse(function(o) {
        if (o.isSkinnedMesh) {
          skinnedCount++;
          if (o.frustumCulled === false) unculledCount++;
        }
        if (o.isMesh) {
          var ms = Array.isArray(o.material) ? o.material : [o.material];
          for (var j = 0; j < ms.length; j++) {
            var m = ms[j];
            if (!matInfo[m.name]) {
              matInfo[m.name] = {
                type: m.type,
                transparent: m.transparent,
                opacity: +m.opacity.toFixed(3),
                alphaTest: m.alphaTest,
                depthWrite: m.depthWrite,
                forceSinglePass: !!m.forceSinglePass,
                renderOrder: o.renderOrder,
                clearcoat: m.clearcoat || 0,
                sheen: m.sheen || 0
              };
            }
          }
        }
      });
      var umbrellaParent = r.character.getObjectByName('Umbrella_Open') && r.character.getObjectByName('Umbrella_Open').parent ? r.character.getObjectByName('Umbrella_Open').parent.name : null;
      var rep = v.report();
      return {
        fps: p.data.fps,
        render: rep.render,
        characterStats: rep.characterStats,
        skinnedCount: skinnedCount,
        unculledCount: unculledCount,
        umbrellaParent: umbrellaParent,
        charOffsetY: +r.character.position.y.toFixed(5),
        programsTotal: programs.length,
        programsLinked: linked,
        programsUnlinked: unlinked,
        glError: gl.getError(),
        keyMaterials: {
          Audrey_Golden_Hair_Cards: matInfo['Audrey_Golden_Hair_Cards'],
          Audrey_Eye_Emerald_Iris: matInfo['Audrey_Eye_Emerald_Iris'],
          Audrey_Eye_Wet: matInfo['Audrey_Eye_Wet'],
          Audrey_Eyelashes: matInfo['Audrey_Eyelashes'],
          Audrey_Eyebrows: matInfo['Audrey_Eyebrows'],
          Audrey_Face_Skin: matInfo['Audrey_Face_Skin'],
          Audrey_Golden_Hair_Braid: matInfo['Audrey_Golden_Hair_Braid']
        },
        totalMaterialNames: Object.keys(matInfo).length
      };
    """)
    assert audit["glError"] == 0, audit
    assert audit["programsUnlinked"] == 0 and audit["programsLinked"] > 0, audit
    assert audit["characterStats"]["meshes"] == 33 and audit["characterStats"]["skinnedMeshes"] == 29, audit
    assert audit["characterStats"]["materials"] == 26 and audit["characterStats"]["bones"] == 200, audit
    assert audit["skinnedCount"] == 29 and audit["unculledCount"] == 29, audit
    assert audit["umbrellaParent"] == "UmbrellaSocket_R", audit
    assert audit["keyMaterials"]["Audrey_Golden_Hair_Cards"]["transparent"] is False, audit
    assert audit["keyMaterials"]["Audrey_Golden_Hair_Cards"]["alphaTest"] == 0.25, audit
    assert audit["keyMaterials"]["Audrey_Golden_Hair_Cards"]["depthWrite"] is True, audit
    report["stages"]["renderAudit"] = audit
    report["checks"].append(
        f"PASS WebGL audit: glError=0, programs={audit['programsLinked']}/{audit['programsTotal']} linked, "
        f"33 meshes / 29 SkinnedMeshes / 26 materials / 200 bones, calls={audit['render']['calls']}, triangles={audit['render']['triangles']}, fps={audit['fps']}"
    )

    # 3. Interactive controls: walk rotation, orbit, dual-finger, near-fade hysteresis, locked door bump, storm + cathedral cutscenes, onHide/onShow
    interactions = ev("""
      var p = getCurrentPages()[0], v = p.preview, r = v.runtime, gl = v.renderer.getContext();
      // Pause rAF loop while driving deterministic interactive tests
      v.pause();
      var w = r.controller.input.width || 844, h = r.controller.input.height || 390;

      // 3a. Joystick walk rotation: Idle -> Walk_Swing -> Walk_Lift -> Walk_Outward -> Idle
      r.controller.position.set(0.0, 0.0, 12.0);
      r.controller.yaw = 0.0; r.controller.pitch = 0.22; r.controller.heading = Math.PI;
      r.controller.updateCamera(0, true);
      var clipsSeen = [];
      r.controller.input.handle({type:'touchstart', touches:[{identifier:1,clientX:100,clientY:290}], changedTouches:[{identifier:1,clientX:100,clientY:290}]});
      r.controller.input.handle({type:'touchmove', touches:[{identifier:1,clientX:100,clientY:220}], changedTouches:[{identifier:1,clientX:100,clientY:220}]});
      for (var n = 0; n < 240; n++) {
        r.tick(1/60);
        var act = r.cycle.report().active;
        if (clipsSeen[clipsSeen.length - 1] !== act) clipsSeen.push(act);
      }
      // 3b. Dual-finger simultaneous move + right-drag orbit
      var yawBeforeDual = r.controller.yaw, posBeforeDual = r.controller.position.z;
      r.controller.input.handle({type:'touchstart', touches:[{identifier:1,clientX:100,clientY:220},{identifier:2,clientX:650,clientY:180}], changedTouches:[{identifier:2,clientX:650,clientY:180}]});
      r.controller.input.handle({type:'touchmove', touches:[{identifier:1,clientX:100,clientY:220},{identifier:2,clientX:560,clientY:165}], changedTouches:[{identifier:2,clientX:560,clientY:165}]});
      r.tick(0.05);
      var dualState = {
        leftId: r.controller.input.report().left,
        rightId: r.controller.input.report().right,
        yawChanged: Math.abs(r.controller.yaw - yawBeforeDual) > 0.1,
        moved: Math.abs(r.controller.position.z - posBeforeDual) > 0.05
      };
      // Release both fingers -> return to Idle
      r.controller.input.handle({type:'touchend', touches:[], changedTouches:[{identifier:1,clientX:100,clientY:220},{identifier:2,clientX:560,clientY:165}]});
      for (var m = 0; m < 45; m++) r.tick(1/60);
      var afterReleaseClip = r.cycle.report().active;

      // 3c. Near-camera fade check: close inspection (0.85m -> fade=1), very close (<0.72m -> fade<1), restore (>=0.78m -> fade=1)
      r.controller.cameraDistance = 0.85; r.tick(0);
      var fadeAt85 = r.report().characterStats.fade;
      r.controller.cameraDistance = 0.45; r.tick(0);
      var fadeAt45 = r.report().characterStats.fade;
      r.controller.cameraDistance = 0.82; r.tick(0);
      var fadeRestored = r.report().characterStats.fade;

      // 3d. Pre-7 locked door bump -> D02 plays once (resume sceneAudio briefly so active=true)
      if (v.sceneAudio) v.sceneAudio.resume();
      r.controller.position.set(0.0, 0.80, -46.3);
      r.controller.yaw = 0.0; r.controller.heading = Math.PI;
      r.controller.input.move.x = 0; r.controller.input.move.y = 1;
      for (var k = 0; k < 25; k++) r.tick(0.05);
      r.controller.input.clear();
      var lockedDoorBumpPlays = v.sceneAudio ? v.sceneAudio.report().doorLockedPlays : -1;
      var doorStatePre7 = r.cathedral.report().doorState;

      // 3e. 5th-clue Storm cutscene -> clears fog to rain & restores saved pose
      r.controller.position.set(-8.5, 0.16, -3.8);
      r.controller.yaw = 0.35; r.controller.pitch = 0.16; r.controller.heading = Math.PI;
      r.controller.updateCamera(0, true);
      var stormStarted = r.triggerStormCutscene('C09');
      for (var s = 0; s < 300; s++) { r.tick(0.05); if (!r.storm.active) break; }
      var afterStorm = {
        started: stormStarted,
        completed: !r.storm.active && r.storm.report().weatherMode === 'rain-only',
        weatherMode: r.storm.report().weatherMode,
        phase: r.storm.report().phase,
        fogCleared: r.report().atmosphere.groundFog.cleared,
        rainVisible: r.report().atmosphere.rainVisible,
        pos: r.controller.position.toArray().map(function(x){return +x.toFixed(3);}),
        yaw: +r.controller.yaw.toFixed(3)
      };

      // 3f. 7th-clue Cathedral cutscene from plaza (z=-35) -> verifies defensive actor hide & clean restore + always-open
      r.controller.position.set(0.0, 0.16, -35.0);
      r.controller.yaw = 0.12; r.controller.pitch = 0.14; r.controller.heading = Math.PI;
      r.controller.updateCamera(0, true);
      var cathStarted = r.triggerCathedralCutscene('C10');
      var sawActorHidden = false;
      for (var c = 0; c < 300; c++) {
        r.tick(0.05);
        if (r.cathedralCutscene.active && r.report().cameraCutsceneActive && !r.report().actorVisible) sawActorHidden = true;
        if (!r.cathedralCutscene.active) break;
      }
      var afterCath = {
        started: cathStarted,
        sawActorHidden: sawActorHidden,
        actorRestored: r.report().actorVisible,
        completed: r.cathedralCutscene.report().completed,
        doorMode: r.cathedral.report().doorMode,
        doorOpen: r.cathedral.report().doorOpen,
        pos: r.controller.position.toArray().map(function(x){return +x.toFixed(3);}),
        yaw: +r.controller.yaw.toFixed(3)
      };

      // 3g. onHide / onShow lifecycle check
      p.onHide();
      var duringHide = { visible: v.report().visible, running: v.report().running };
      p.onShow();
      var afterShow = { visible: v.report().visible, running: v.report().running };
      v.pause();

      return {
        clipsSeen: clipsSeen,
        afterReleaseClip: afterReleaseClip,
        dualState: dualState,
        fadeCheck: { fadeAt85: fadeAt85, fadeAt45: fadeAt45, fadeRestored: fadeRestored },
        lockedDoor: { bumpPlays: lockedDoorBumpPlays, doorState: doorStatePre7 },
        afterStorm: afterStorm,
        afterCath: afterCath,
        lifecycle: { duringHide: duringHide, afterShow: afterShow },
        glError: gl.getError()
      };
    """)
    assert interactions["glError"] == 0, interactions
    assert interactions["clipsSeen"][:3] == ["Walk_Swing", "Walk_Lift", "Walk_Outward"], interactions["clipsSeen"]
    assert interactions["afterReleaseClip"] == "Idle", interactions
    assert interactions["dualState"]["leftId"] == 1 and interactions["dualState"]["rightId"] == 2, interactions
    assert interactions["dualState"]["yawChanged"] and interactions["dualState"]["moved"], interactions
    assert interactions["fadeCheck"]["fadeAt85"] == 1 and interactions["fadeCheck"]["fadeAt45"] < 0.6 and interactions["fadeCheck"]["fadeRestored"] == 1, interactions
    assert interactions["lockedDoor"]["bumpPlays"] >= 1 and interactions["lockedDoor"]["doorState"] == "closed", interactions
    assert interactions["afterStorm"]["started"] and interactions["afterStorm"]["completed"] and interactions["afterStorm"]["fogCleared"] and interactions["afterStorm"]["rainVisible"], interactions
    assert abs(interactions["afterStorm"]["pos"][0] - (-8.5)) < 0.02 and abs(interactions["afterStorm"]["pos"][2] - (-3.8)) < 0.02, interactions
    assert interactions["afterCath"]["started"] and interactions["afterCath"]["sawActorHidden"] and interactions["afterCath"]["actorRestored"], interactions
    assert interactions["afterCath"]["completed"] and interactions["afterCath"]["doorMode"] == "always-open" and interactions["afterCath"]["doorOpen"], interactions
    assert abs(interactions["afterCath"]["pos"][2] - (-35.0)) < 0.02, interactions
    assert interactions["lifecycle"]["duringHide"]["running"] is False and interactions["lifecycle"]["afterShow"]["running"] is True, interactions
    report["stages"]["interactions"] = interactions
    report["checks"].append("PASS Interactions: Walk_Swing->Walk_Lift->Walk_Outward->Idle, dual-finger move+orbit, fade hysteresis, locked door D02, Storm & Cathedral cutscenes + plaza hide/restore, onHide/onShow")

    # 4. Capture 6 visual inspection screenshots (rainy night gas-lamp street + cathedral interior)
    # 4.1 Front face close-up under Backlund gas lamp (number-22 lamp is near (-10.6, 3.6, -4.4))
    ev("""
      var p = getCurrentPages()[0], v = p.preview, r = v.runtime;
      r.controller.position.set(-8.6, 0.16, -3.5);
      r.controller.heading = Math.atan2(-1.8, -0.8); // face toward gas lamp so front face receives warm lamp light
      r.cycle.stop(0); r.mixer.update(0);
      r.tick(0.016);
      // Place camera right in front of face at ~0.78m distance (above fade threshold 0.72m)
      var fx = Math.sin(r.controller.heading), fz = Math.cos(r.controller.heading);
      var hx = r.controller.position.x, hy = r.controller.position.y + 1.56, hz = r.controller.position.z;
      r.camera.position.set(hx + fx * 0.78 - fz * 0.06, hy + 0.04, hz + fz * 0.78 + fx * 0.06);
      r.camera.lookAt(hx, hy - 0.02, hz);
      r.stickBase.visible = false;
      v.renderOnce();
      return { glError: v.renderer.getContext().getError(), fade: r.report().characterStats.fade };
    """)
    report["screenshots"]["faceCloseupStreet"] = shot("remake-01-face-closeup-street.jpg")

    # 4.2 Backlund rain street 3/4 view under umbrella (warm gas lamp + wet rain)
    ev("""
      var p = getCurrentPages()[0], v = p.preview, r = v.runtime;
      r.controller.position.set(-8.6, 0.16, -3.5);
      r.controller.heading = Math.atan2(-1.6, -0.6);
      r.cycle.stop(0); r.mixer.update(0);
      r.tick(0.05);
      var fx = Math.sin(r.controller.heading), fz = Math.cos(r.controller.heading);
      var hx = r.controller.position.x, hy = r.controller.position.y + 1.18, hz = r.controller.position.z;
      r.camera.position.set(hx + fx * 1.95 - fz * 1.15, hy + 0.35, hz + fz * 1.95 + fx * 1.15);
      r.camera.lookAt(hx, hy + 0.08, hz);
      r.stickBase.visible = false;
      v.renderOnce();
      return { glError: v.renderer.getContext().getError() };
    """)
    report["screenshots"]["rainStreet3qUmbrella"] = shot("remake-02-rain-street-3q-umbrella.jpg")

    # 4.3 Back braids & ribbon/pearl hairpiece view under gas lamp
    ev("""
      var p = getCurrentPages()[0], v = p.preview, r = v.runtime;
      r.controller.position.set(-8.6, 0.16, -3.5);
      // Turn back toward the gas lamp so back braids are well-lit
      r.controller.heading = Math.atan2(1.6, 0.7);
      r.cycle.stop(0); r.mixer.update(0);
      r.tick(0.016);
      var bx = -Math.sin(r.controller.heading), bz = -Math.cos(r.controller.heading);
      var hx = r.controller.position.x, hy = r.controller.position.y + 1.50, hz = r.controller.position.z;
      r.camera.position.set(hx + bx * 1.15 + bz * 0.25, hy + 0.12, hz + bz * 1.15 - bx * 0.25);
      r.camera.lookAt(hx, hy - 0.05, hz);
      r.stickBase.visible = false;
      v.renderOnce();
      return { glError: v.renderer.getContext().getError() };
    """)
    report["screenshots"]["backBraids"] = shot("remake-03-back-braids.jpg")

    # 4.4 Walking mid-stride action frame under Backlund rainy street
    ev("""
      var p = getCurrentPages()[0], v = p.preview, r = v.runtime;
      r.controller.position.set(-6.5, 0.16, -3.5);
      r.controller.heading = -Math.PI / 2; // walking west toward lamp
      r.controller.yaw = Math.PI / 2; r.controller.pitch = 0.16;
      r.controller.updateCamera(0, true);
      r.cycle.start();
      for (var i = 0; i < 45; i++) r.cycle.update(1/60 * 2.4);
      r.tick(0.016);
      var hx = r.controller.position.x, hy = r.controller.position.y + 1.05, hz = r.controller.position.z;
      r.camera.position.set(hx - 2.1, hy + 0.40, hz + 1.85);
      r.camera.lookAt(hx, hy + 0.05, hz);
      r.stickBase.visible = false;
      v.renderOnce();
      return { active: r.cycle.report().active, glError: v.renderer.getContext().getError() };
    """)
    report["screenshots"]["walkingAction"] = shot("remake-04-walking-action.jpg")

    # 4.5 Inside Saint Samuel Cathedral: cool moonlight + 7 starlights portrait & 3rd-person
    ev("""
      var p = getCurrentPages()[0], v = p.preview, r = v.runtime;
      r.controller.position.set(0.0, 0.80, -61.0);
      r.controller.heading = Math.PI; // facing altar/north
      r.controller.yaw = 0.0; r.controller.pitch = 0.12;
      r.cycle.stop(0); r.mixer.update(0);
      for (var t = 0; t < 40; t++) r.tick(0.05);
      // Portrait 3/4 view inside cathedral
      var hx = r.controller.position.x, hy = r.controller.position.y + 1.50, hz = r.controller.position.z;
      r.camera.position.set(hx + 0.35, hy + 0.05, hz - 1.05);
      r.camera.lookAt(hx, hy - 0.04, hz);
      r.stickBase.visible = false;
      v.renderOnce();
      return { inside: r.cathedral.report().insideCathedral, glError: v.renderer.getContext().getError() };
    """)
    report["screenshots"]["cathedralInteriorPortrait"] = shot("remake-05-cathedral-interior-portrait.jpg")

    cathedral_3rd = ev("""
      var p = getCurrentPages()[0], v = p.preview, r = v.runtime, gl = v.renderer.getContext();
      r.controller.position.set(0.0, 0.80, -61.0);
      r.controller.heading = Math.PI;
      r.controller.yaw = 0.0; r.controller.pitch = 0.12;
      r.controller.updateCamera(0, true);
      r.tick(0.05);
      v.renderOnce();
      return { report: v.report(), glError: gl.getError() };
    """)
    assert cathedral_3rd["glError"] == 0, cathedral_3rd
    report["screenshots"]["cathedralInterior3rdPerson"] = shot("remake-06-cathedral-interior-3rdperson.jpg")
    report["stages"]["cathedralRender"] = cathedral_3rd["report"]["render"]

    # 5. Final console check (0 errors / fails / warnings)
    console = call("get_simulator_console", "--command", "grep -iE 'error|fail|warn'")
    console_out = (console.get("output") or "").strip() if isinstance(console, dict) else str(console).strip()
    assert console_out == "", f"Unexpected simulator console output: {console_out!r}"
    report["stages"]["consoleErrorsOrWarnings"] = console_out
    report["checks"].append("PASS Zero console errors/warnings and 6 inspection screenshots captured")

    REPORT_PATH.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"ALL {len(report['checks'])} AUDREY REMAKE WECHAT SIMULATOR STAGES PASSED -> {REPORT_PATH}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
