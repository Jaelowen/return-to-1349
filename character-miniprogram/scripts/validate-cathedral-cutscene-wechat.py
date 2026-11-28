#!/usr/bin/env python3
"""WeChat DevTools Desktop Simulator end-to-end verification for Clue 7 Cathedral Cutscene & Locked/Open Door Flow:
1. Cold & warm COS cache verification for all 28 runtime audio assets (including new H02, H03, D02).
2. Pre-7 locked state: full exterior moonlight preserved (86 / 12.5), 7 stars dark (0.0), pushing locked door triggers D02 with 8.0s cooldown.
3. Full 5-clue Storm Cutscene -> 6th clue still locked -> 7th clue 5-beat Cathedral Cutscene (12.65s):
   - Beat 0 (player-breath), Beat 1 (plaza-approach), Beat 2 (door-opening + D01@0.88),
   - Beat 3 (nave-starlight + cross-threshold acoustics + left-to-right 7 stars + 2-slot H02),
   - Mid-cutscene onHide/onShow freeze & seamless resume without duplicate cues,
   - Beat 4 (sanctuary-hold + H03) -> t=12.65s exact pose restore & always-open + 7 stars steady lit.
4. Post-7 North Lane distant view of open doors + walking freely into the prayer hall & sanctuary.
5. glError === 0, all shader programs linked, and zero console errors/warnings.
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
REPORT_PATH = VAL_DIR / "cathedral-cutscene-wechat.json"
EXPECTED_COS_BASE = "https://return-to-1349-assets-1534205321.cos.ap-beijing.myqcloud.com/audio"


def call(tool: str, *args: str, timeout: int = 45):
    proc = subprocess.run(
        ["wechatide", "-c", "Codex", tool, "--project", PROJ, *args],
        capture_output=True,
        text=True,
        timeout=timeout,
    )
    if "{" not in proc.stdout:
        raise RuntimeError(f"{tool} returned no JSON: stdout={proc.stdout!r} stderr={proc.stderr!r}")
    data = json.loads(proc.stdout[proc.stdout.index("{"):])
    if not data.get("ok"):
        raise RuntimeError(f"{tool} failed: {json.dumps(data, ensure_ascii=False)}")
    res = data["result"]
    while isinstance(res, dict) and "result" in res:
        res = res["result"]
    if isinstance(res, dict) and res.get("success") is False:
        raise RuntimeError(f"{tool} business fail: {json.dumps(res, ensure_ascii=False)}")
    return res


def ev(body: str, timeout: int = 45):
    return call("automation_evaluate", "--fn-source", "function(){" + body + "}", timeout=timeout)


def shot(filename: str) -> dict:
    out_path = str(VAL_DIR / filename)
    res = call("simulator_screenshot", "--path", out_path)
    return {"file": filename, "path": out_path, "width": res.get("imageWidth"), "height": res.get("imageHeight")}


def wait_ready(max_wait: float = 90.0) -> dict:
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


def wait_audio_ready(expected_count: int = 28, max_wait: float = 60.0) -> dict:
    deadline = time.time() + max_wait
    sa = {}
    while time.time() < deadline:
        sa = ev("return getCurrentPages()[0].preview.report().sceneAudio;")
        c = sa.get("cache", {})
        if (
            c.get("ready", 0) >= expected_count
            and sa.get("loops", {}).get("A09", {}).get("loaded")
            and sa.get("loops", {}).get("H01", {}).get("loaded")
        ):
            return sa
        if c.get("failed", 0) > 0:
            raise RuntimeError(f"Audio download failed: {json.dumps(c, ensure_ascii=False)}")
        time.sleep(0.6)
    raise RuntimeError(f"Timed out waiting for {expected_count} COS audio assets: {json.dumps(sa, ensure_ascii=False)}")


def main() -> int:
    VAL_DIR.mkdir(parents=True, exist_ok=True)
    report: dict = {
        "observedAt": datetime.now(ZoneInfo("Asia/Shanghai")).isoformat(timespec="seconds"),
        "project": PROJ,
        "expectedAudioBaseUrl": EXPECTED_COS_BASE,
        "checks": [],
        "screenshots": {},
        "stages": {},
        "limitations": [
            "Verified on macOS WeChat DevTools Desktop Simulator (WebGL2); real-phone speaker loudness balance of D02/D01/H02/H03, physical-device 30/60 FPS visual smoothness of the 5-beat cathedral glide & volumetric star shafts, and real OS background/foreground audio resume still require user real-phone verification.",
        ],
    }

    # Ensure simulator page is attached before first automation_evaluate (especially right after `npm run build`)
    call("simulator_open_page", "--page", "pages/index/index")
    time.sleep(2.0)
    pre = ev("return {platform:wx.getSystemInfoSync().platform,model:wx.getSystemInfoSync().model};")
    if pre.get("platform") != "devtools":
        raise RuntimeError(f"Expected devtools simulator, got {pre!r}")

    # 1. Stop any active page preload, clear USER_DATA_PATH/audio/ for true 28-item COS cold download check, then reopen for warm cache check
    cleared = ev("""
      var pages = getCurrentPages();
      for (var k = 0; k < pages.length; k++) {
        if (pages[k] && pages[k].preview) { try { pages[k].preview.dispose(); } catch (e) {} }
      }
      var fs = wx.getFileSystemManager();
      var dir = wx.env.USER_DATA_PATH + '/audio';
      var removed = 0;
      try {
        var list = fs.readdirSync(dir);
        for (var i = 0; i < list.length; i++) {
          try { fs.unlinkSync(dir + '/' + list[i]); removed++; } catch (e) {}
        }
      } catch (e) {}
      return { removed: removed };
    """)
    time.sleep(0.5)

    call("simulator_open_page", "--page", "pages/index/index")
    time.sleep(2.0)
    init_cold = wait_ready(90.0)
    assert init_cold["route"] == "sub-pack-2/roam/index", init_cold["route"]
    assert init_cold["report"]["ready"] and not init_cold["report"]["error"], init_cold["report"]
    sa_cold = wait_audio_ready(28, 60.0)
    assert sa_cold["baseUrl"] == EXPECTED_COS_BASE, sa_cold["baseUrl"]
    assert sa_cold["cache"]["ready"] == 28 and sa_cold["cache"]["failed"] == 0, sa_cold["cache"]
    assert sa_cold["cache"]["downloads"] == 28 and sa_cold["cache"]["saved"] == 28 and sa_cold["cache"]["cacheHits"] == 0, sa_cold["cache"]

    # Reopen pages/index/index to verify warm cache hit (28/28 cacheHits, 0 downloads)
    call("simulator_open_page", "--page", "pages/index/index")
    time.sleep(2.0)
    init_warm = wait_ready(90.0)
    assert init_warm["route"] == "sub-pack-2/roam/index", init_warm["route"]
    sa_warm = wait_audio_ready(28, 40.0)
    assert sa_warm["cache"]["ready"] == 28 and sa_warm["cache"]["failed"] == 0, sa_warm["cache"]
    assert sa_warm["cache"]["cacheHits"] == 28 and sa_warm["cache"]["downloads"] == 0, sa_warm["cache"]

    report["stages"]["cos28ColdAndWarm"] = {
        "clearedBeforeCold": cleared["removed"],
        "coldCache": sa_cold["cache"],
        "warmCache": sa_warm["cache"],
    }
    report["checks"].append("PASS All 28 COS audio assets (incl. H02/H03/D02) passed cold MD5 download (28/28) and warm cache hit (28/28)")

    # 2. Pre-7 locked cathedral state: moonlight preserved (86 / 12.5), 7 stars dark, pushing locked door triggers D02 + 8s cooldown
    pre7_res = ev("""
      var p=getCurrentPages()[0], v=p.preview, r=v.runtime, sa=v.sceneAudio, gl=v.renderer.getContext();
      if(v.frame){v.frame.cancel();v.frame=undefined;}
      // Stand on plaza looking north at locked cathedral doors
      r.controller.position.set(0, 0.17, -38.5);
      r.controller.yaw = 0; r.controller.pitch = 0.08; r.controller.heading = Math.PI;
      r.controller.updateCamera(0, true);
      r.tick(0.05); v.renderOnce();
      var plazaView = {
        cathedral: r.report().cathedral,
        glError: gl.getError(),
        programs: v.renderer.info.programs ? v.renderer.info.programs.length : 0,
        allLinked: (v.renderer.info.programs || []).every(function(pr){ return !pr.diagnostics || pr.diagnostics.runnable !== false; }),
      };
      return plazaView;
    """)
    assert pre7_res["glError"] == 0 and pre7_res["allLinked"], pre7_res
    assert pre7_res["cathedral"]["doorMode"] == "locked"
    assert pre7_res["cathedral"]["doorState"] == "closed"
    assert pre7_res["cathedral"]["exteriorLightIntensities"]["Cathedral_Moon_Canopy"] == 86
    assert pre7_res["cathedral"]["exteriorLightIntensities"]["Cathedral_Portico_Moonwash"] == 12.5
    assert all(u["normalized"] == 0 and u["emissive"] == 0 and u["shaftOpacity"] == 0 for u in pre7_res["cathedral"]["starLights"])
    report["screenshots"]["pre7LockedPlaza"] = shot("cathedral-01-pre7-locked-plaza.jpg")

    locked_bump = ev("""
      var p=getCurrentPages()[0], v=p.preview, r=v.runtime, sa=v.sceneAudio;
      r.controller.position.set(0, 0.80, -46.2);
      r.controller.yaw = 0; r.controller.input.move.x = 0; r.controller.input.move.y = 1;
      for (var i = 0; i < 30; i++) r.tick(0.05);
      var afterFirstPush = {
        z: r.controller.position.z,
        blocked: r.controller.blocked,
        doorState: r.report().cathedral.doorState,
        doorLockedPlays: sa.report().doorLockedPlays,
        doorLockedCooldown: sa.report().doorLockedCooldown,
        doorOpenPlays: sa.report().doorOpenPlays,
      };
      for (var j = 0; j < 60; j++) r.tick(0.05); // +3.0s still inside 8.0s cooldown
      var midCooldownPlays = sa.report().doorLockedPlays;
      r.controller.input.clear();
      return { afterFirstPush: afterFirstPush, midCooldownPlays: midCooldownPlays };
    """)
    assert locked_bump["afterFirstPush"]["blocked"] is True
    assert locked_bump["afterFirstPush"]["z"] > -47.0
    assert locked_bump["afterFirstPush"]["doorState"] == "closed"
    assert locked_bump["afterFirstPush"]["doorLockedPlays"] == 1
    assert locked_bump["afterFirstPush"]["doorOpenPlays"] == 0
    assert locked_bump["midCooldownPlays"] == 1
    report["stages"]["pre7LockedAndD02"] = {
        "moonlight": pre7_res["cathedral"]["exteriorLightIntensities"],
        "starLightsAllDark": True,
        "lockedBump": locked_bump,
        "glError": pre7_res["glError"],
        "programs": pre7_res["programs"],
    }
    report["checks"].append("PASS Pre-7 cathedral stays locked with preserved moonlight (86/12.5), dark stars, and D02 bump with 8.0s cooldown")

    # 3. Complete 5 clues (Storm Cutscene) -> 6th clue still locked -> 7th clue triggers Cathedral 5-beat Cutscene
    to_beat0 = ev("""
      var p=getCurrentPages()[0], v=p.preview, r=v.runtime, sa=v.sceneAudio;
      function listenDone(x, y, z) {
        r.controller.position.set(x, y, z); r.tick(0.1);
        var id = sa.report().activeClue;
        for (var i = 0; i < 120 && sa.report().activeClue === id; i++) r.tick(0.1);
        return { id: id, count: sa.report().heardClueCount };
      }
      listenDone(2.8, 0.16, 20.5);   // 1: C05
      listenDone(12.5, 0.0, 2.8);    // 2: C02
      listenDone(27.5, 0.0, -2.8);   // 3: C03
      listenDone(-3.2, 0.0, 36.0);   // 4: C06
      listenDone(-13.0, 0.16, -4.6); // 5: C09 -> storm cutscene
      var stormStarted = r.storm.active;
      while (r.storm.active) r.tick(0.05);
      for (var k = 0; k < 20; k++) r.tick(0.05); // finish umbrella rain fade-in
      var afterStorm = { weatherMode: r.storm.mode, volumes: v.report().audio.volumes };

      listenDone(42.0, 0.0, 2.8);    // 6: C04 -> must still be locked
      var after6 = {
        heard: sa.report().heardClueCount,
        cathedralTriggerState: sa.report().cathedralTriggerState,
        doorMode: r.report().cathedral.doorMode,
      };

      // 7th clue: C10 at far South Alley (0, 0, 53.0) with custom saved pose
      r.controller.position.set(0.0, 0.0, 53.0);
      r.controller.yaw = -0.52; r.controller.pitch = 0.18; r.controller.heading = 2.40;
      r.controller.updateCamera(0, true);
      r.tick(0.1);
      for (var a = 0; a < 36; a++) r.tick(0.1); // >= 3.5s valid listen -> armed while C10 still playing
      var armed7 = {
        activeClue: sa.report().activeClue,
        heard: sa.report().heardClueCount,
        cathedralTriggerState: sa.report().cathedralTriggerState,
        cutsceneActive: r.cathedralCutscene.active,
      };
      for (var w = 0; w < 45 && !r.cathedralCutscene.active; w++) r.tick(0.1);
      // Advance into Beat 0 (t ~ 0.35s)
      for (var b0 = 0; b0 < 7; b0++) r.tick(0.05);
      v.renderOnce();
      return { stormStarted: stormStarted, afterStorm: afterStorm, after6: after6, armed7: armed7, beat0: v.report() };
    """)
    assert to_beat0["stormStarted"] is True
    assert to_beat0["afterStorm"]["weatherMode"] == "rain-only"
    assert to_beat0["after6"]["heard"] == 6 and to_beat0["after6"]["doorMode"] == "locked" and to_beat0["after6"]["cathedralTriggerState"] == "idle"
    assert to_beat0["armed7"]["heard"] == 7 and to_beat0["armed7"]["cathedralTriggerState"] == "armed" and to_beat0["armed7"]["cutsceneActive"] is False
    assert to_beat0["beat0"]["cathedralCutscene"]["active"] is True
    assert to_beat0["beat0"]["cathedralCutscene"]["phase"] == "player-breath"
    assert to_beat0["beat0"]["cameraCutsceneActive"] is False
    assert to_beat0["beat0"]["audio"]["volumes"] == {"street": 0.55, "umbrella": 0.23}
    report["screenshots"]["beat0PlayerBreath"] = shot("cathedral-02-beat0-player-breath.jpg")

    # Beat 1 (t ~ 1.40s): plaza cold moon establishing shot
    beat1 = ev("""
      var p=getCurrentPages()[0], v=p.preview, r=v.runtime;
      while (r.cathedralCutscene.report().elapsed < 1.40) r.tick(0.05);
      v.renderOnce();
      return v.report();
    """)
    assert beat1["cathedralCutscene"]["phase"] == "plaza-approach"
    assert beat1["cameraCutsceneActive"] is True
    assert beat1["audio"]["volumes"]["street"] == 0.55 and beat1["audio"]["volumes"]["umbrella"] == 0
    assert beat1["cathedral"]["doorState"] == "closed"
    report["screenshots"]["beat1PlazaApproach"] = shot("cathedral-03-beat1-plaza-approach.jpg")

    # Beat 2 (t ~ 3.85s): double doors opening + D01 fixed gain 0.88 + candlelight ~0.28
    beat2 = ev("""
      var p=getCurrentPages()[0], v=p.preview, r=v.runtime;
      while (r.cathedralCutscene.report().elapsed < 3.85) r.tick(0.05);
      v.renderOnce();
      return v.report();
    """)
    assert beat2["cathedralCutscene"]["phase"] == "door-opening"
    assert beat2["sceneAudio"]["doorOpenPlays"] == 1
    assert abs(beat2["sceneAudio"]["doorVolume"] - 0.88) < 0.005
    assert beat2["cathedral"]["openProgress"] > 0.5
    assert beat2["cathedral"]["interiorFactor"] > 0.18
    report["screenshots"]["beat2DoorOpening"] = shot("cathedral-04-beat2-door-opening.jpg")

    # Beat 3a (t ~ 6.20s): inside nave, cross-threshold acoustics done (street 0.154, H01 0.58), StarLight_01..02 lit + mid-cutscene onHide/onShow test!
    beat3a = ev("""
      var p=getCurrentPages()[0], v=p.preview, r=v.runtime, sa=v.sceneAudio;
      while (r.cathedralCutscene.report().elapsed < 6.20) r.tick(0.05);
      v.renderOnce();
      var beforeHide = v.report();
      p.onHide();
      var hiddenState = {
        active: sa.report().active,
        loopBackend: sa.report().loopBackend,
        elapsed: r.cathedralCutscene.report().elapsed,
        h02Plays: sa.report().starChimePlays,
      };
      p.onShow();
      p.onShow();
      if(v.frame){v.frame.cancel();v.frame=undefined;}
      return { beforeHide: beforeHide, hiddenState: hiddenState };
    """)
    time.sleep(0.35)
    after_show = ev("""
      var p=getCurrentPages()[0], v=p.preview, r=v.runtime, sa=v.sceneAudio;
      if(v.frame){v.frame.cancel();v.frame=undefined;}
      return {
        active: sa.report().active,
        loopBackend: sa.report().loopBackend,
        elapsed: r.cathedralCutscene.report().elapsed,
        h02Plays: sa.report().starChimePlays,
      };
    """)
    beat3a["afterShow"] = after_show
    b3a = beat3a["beforeHide"]
    assert b3a["cathedralCutscene"]["phase"] == "nave-starlight", b3a["cathedralCutscene"]
    assert abs(b3a["audio"]["volumes"]["street"] - 0.154) < 0.003, b3a["audio"]["volumes"]
    assert b3a["audio"]["volumes"]["umbrella"] == 0, b3a["audio"]["volumes"]
    assert abs(b3a["sceneAudio"]["loops"]["H01"]["gain"] - 0.58) < 0.02, b3a["sceneAudio"]["loops"]
    assert b3a["sceneAudio"]["starChimePlays"] == 2, b3a["sceneAudio"]
    assert b3a["cathedral"]["starLights"][0]["normalized"] > 0.9 and b3a["cathedral"]["starLights"][1]["normalized"] > 0
    assert b3a["cathedral"]["starLights"][6]["normalized"] == 0
    assert beat3a["hiddenState"]["active"] is False and beat3a["hiddenState"]["loopBackend"] == "suspended", beat3a["hiddenState"]
    assert beat3a["afterShow"]["active"] is True and beat3a["afterShow"]["loopBackend"] == "running", beat3a["afterShow"]
    assert beat3a["afterShow"]["h02Plays"] == beat3a["hiddenState"]["h02Plays"], beat3a["afterShow"]
    assert beat3a["afterShow"]["elapsed"] == beat3a["hiddenState"]["elapsed"], beat3a["afterShow"]
    report["screenshots"]["beat3aEarlyStars"] = shot("cathedral-05-beat3-early-stars.jpg")

    # Beat 3b (t ~ 8.15s): 5 stars lit left-to-right (StarLight_01..05)
    beat3b = ev("""
      var p=getCurrentPages()[0], v=p.preview, r=v.runtime;
      while (r.cathedralCutscene.report().elapsed < 8.15) r.tick(0.05);
      v.renderOnce();
      return v.report();
    """)
    assert beat3b["sceneAudio"]["starChimePlays"] == 5
    assert all(beat3b["cathedral"]["starLights"][i]["normalized"] > 0 for i in range(5))
    assert beat3b["cathedral"]["starLights"][6]["normalized"] == 0
    report["screenshots"]["beat3bMidStars"] = shot("cathedral-06-beat3-mid-stars.jpg")

    # Beat 4 (t ~ 10.60s): sanctuary hold with all 7 stars steady lit (1.75) + H03 played once
    beat4 = ev("""
      var p=getCurrentPages()[0], v=p.preview, r=v.runtime;
      while (r.cathedralCutscene.report().elapsed < 10.60) r.tick(0.05);
      v.renderOnce();
      return v.report();
    """)
    assert beat4["cathedralCutscene"]["phase"] == "sanctuary-hold"
    assert beat4["sceneAudio"]["starChimePlays"] == 7
    assert beat4["sceneAudio"]["altarResonancePlays"] == 1
    assert all(u["normalized"] == 1 and abs(u["emissive"] - 1.75) < 0.01 for u in beat4["cathedral"]["starLights"])
    assert beat4["cathedral"]["interiorLightIntensities"]["Sanctuary_StarBounce"] >= 23.9
    report["screenshots"]["beat4SanctuaryHold"] = shot("cathedral-07-beat4-sanctuary-hold.jpg")

    # 4. Complete cutscene (t >= 12.65s) + 1.2s settle -> pose restored, always-open, rain restored, H01 faded out
    after_cutback = ev("""
      var p=getCurrentPages()[0], v=p.preview, r=v.runtime, gl=v.renderer.getContext();
      while (r.cathedralCutscene.active) r.tick(0.05);
      for (var i = 0; i < 24; i++) r.tick(0.05);
      v.renderOnce();
      return { report: v.report(), glError: gl.getError() };
    """)
    rb = after_cutback["report"]
    assert after_cutback["glError"] == 0
    assert rb["cathedralCutscene"]["completed"] is True
    assert rb["cathedral"]["doorMode"] == "always-open" and rb["cathedral"]["doorState"] == "open"
    assert all(u["normalized"] == 1 and abs(u["emissive"] - 1.75) < 0.01 for u in rb["cathedral"]["starLights"])
    assert abs(rb["position"][0] - 0.0) < 0.02 and abs(rb["position"][2] - 53.0) < 0.02
    assert abs(rb["yaw"] - (-0.52)) < 0.002 and abs(rb["pitch"] - 0.18) < 0.002
    assert rb["audio"]["volumes"] == {"street": 0.55, "umbrella": 0.23}
    assert rb["sceneAudio"]["loops"]["H01"]["gain"] < 0.08
    report["screenshots"]["cutbackAudrey"] = shot("cathedral-08-cutback-audrey.jpg")

    # 5. View open cathedral doors from North Lane (z = -24.0), then walk freely into prayer hall & sanctuary
    north_view = ev("""
      var p=getCurrentPages()[0], v=p.preview, r=v.runtime;
      r.controller.position.set(0.0, 0.0, -24.0);
      r.controller.yaw = 0.0; r.controller.pitch = 0.08; r.controller.heading = Math.PI;
      r.controller.updateCamera(0, true);
      r.tick(0.05); v.renderOnce();
      return v.report();
    """)
    assert north_view["cathedral"]["doorOpen"] is True
    report["screenshots"]["northLaneOpenView"] = shot("cathedral-09-north-lane-open-view.jpg")

    inside_walk = ev("""
      var p=getCurrentPages()[0], v=p.preview, r=v.runtime, gl=v.renderer.getContext();
      r.controller.position.set(0.0, 0.80, -45.5);
      r.controller.yaw = 0.0; r.controller.pitch = 0.12; r.controller.heading = Math.PI;
      for (var step = 0; step < 260; step++) {
        if (r.controller.position.z <= -62.0) break;
        r.controller.world.move(r.controller.position, 0, -0.1, 0.27);
      }
      r.controller.updateCamera(0, true);
      for (var t = 0; t < 40; t++) r.tick(0.05); // let H01 ramp up & interior lights settle
      v.renderOnce();
      return { report: v.report(), glError: gl.getError() };
    """)
    ri = inside_walk["report"]
    assert inside_walk["glError"] == 0
    assert ri["position"][2] <= -61.5
    assert ri["cathedral"]["insideCathedral"] is True
    assert abs(ri["audio"]["volumes"]["street"] - 0.154) < 0.002 and ri["audio"]["volumes"]["umbrella"] == 0, ri["audio"]["volumes"]
    assert ri["sceneAudio"]["loops"]["H01"]["gain"] > 0.50
    report["screenshots"]["insidePrayerHall"] = shot("cathedral-10-inside-prayer-hall.jpg")

    console = call("get_simulator_console", "--command", "grep -iE 'error|fail|warn'")
    console_out = (console.get("output") or "").strip() if isinstance(console, dict) else str(console).strip()
    assert console_out == "", f"Unexpected simulator console output: {console_out!r}"

    report["stages"]["fiveBeatCutsceneAndPostOpen"] = {
        "after6": to_beat0["after6"],
        "armed7": to_beat0["armed7"],
        "beat0Volumes": to_beat0["beat0"]["audio"]["volumes"],
        "beat1Volumes": beat1["audio"]["volumes"],
        "beat2Door": {"doorOpenPlays": beat2["sceneAudio"]["doorOpenPlays"], "doorVolume": beat2["sceneAudio"]["doorVolume"], "interiorFactor": beat2["cathedral"]["interiorFactor"]},
        "beat3aCrossAndHide": {
            "volumes": b3a["audio"]["volumes"],
            "h01Gain": b3a["sceneAudio"]["loops"]["H01"]["gain"],
            "hiddenState": beat3a["hiddenState"],
            "afterShow": beat3a["afterShow"],
        },
        "beat4Summary": {
            "starChimePlays": beat4["sceneAudio"]["starChimePlays"],
            "altarResonancePlays": beat4["sceneAudio"]["altarResonancePlays"],
            "sanctuaryStarBounce": beat4["cathedral"]["interiorLightIntensities"]["Sanctuary_StarBounce"],
        },
        "cutback": {
            "position": rb["position"],
            "yaw": rb["yaw"],
            "pitch": rb["pitch"],
            "doorMode": rb["cathedral"]["doorMode"],
            "volumes": rb["audio"]["volumes"],
            "glError": after_cutback["glError"],
        },
        "insideWalk": {
            "position": ri["position"],
            "insideCathedral": ri["cathedral"]["insideCathedral"],
            "volumes": ri["audio"]["volumes"],
            "h01Gain": ri["sceneAudio"]["loops"]["H01"]["gain"],
            "glError": inside_walk["glError"],
        },
        "consoleErrorsOrWarnings": console_out,
    }
    report["checks"].append("PASS 5-clue Storm -> 7-clue Cathedral 5-beat cutscene, mid-cutscene onHide/onShow, exact cutback, North Lane open view, prayer hall walk-in, glError=0 & clean console verified")

    REPORT_PATH.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"ALL {len(report['checks'])} CATHEDRAL CUTSCENE WECHAT SIMULATOR STAGES PASSED -> {REPORT_PATH}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
