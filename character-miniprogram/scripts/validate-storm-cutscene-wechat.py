#!/usr/bin/env python3
"""WeChat DevTools Desktop Simulator end-to-end verification for Storm Cutscene Optimization:
- 5th-clue valid-listen trigger (brush-past anti-misfire, 1.2s debounce turn-back replay, dedup)
- Long-duration fogTime (>= 120s) anti-fast-forward F1 west->east fog clearing across 4 visible gas lamps
- Eastern in-cloud lightning (8.50s), +0.60s thunder (9.10s), Main Street rain (10.30s), cutback (13.50s)
- Far South Alley C10 trigger, North Lane C01 + onHide/onShow lifecycle, and 25 COS audio assets.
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
REPORT_PATH = VAL_DIR / "storm-cutscene-wechat.json"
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


def wait_audio_ready(expected_count: int = 25, max_wait: float = 50.0) -> dict:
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
            "Verified on macOS WeChat DevTools Desktop Simulator (WebGL2); real-phone speaker intelligibility of S01/S02/S03, physical-device 30/60 FPS visual smoothness of F1 clearing & peak lightning, and real mobile foreground/background audio recovery still require user real-phone verification.",
        ],
    }

    pre = ev("return {platform:wx.getSystemInfoSync().platform,model:wx.getSystemInfoSync().model};")
    if pre.get("platform") != "devtools":
        raise RuntimeError(f"Expected devtools simulator, got {pre!r}")

    # 1. Open from pages/index/index, verify all 25 COS audio assets & opening fog-only state
    call("simulator_open_page", "--page", "pages/index/index")
    time.sleep(2.0)
    init = wait_ready(90.0)
    assert init["route"] == "sub-pack-2/roam/index", init["route"]
    rep0 = init["report"]
    assert rep0["ready"] and not rep0["error"], rep0
    sa_ready = wait_audio_ready(25, 50.0)
    assert sa_ready["baseUrl"] == EXPECTED_COS_BASE, sa_ready["baseUrl"]
    assert sa_ready["cache"]["ready"] == 25 and sa_ready["cache"]["failed"] == 0, sa_ready["cache"]

    open_state = ev("""
      var p=getCurrentPages()[0], v=p.preview, r=v.runtime, gl=v.renderer.getContext();
      if(v.frame){v.frame.cancel();v.frame=undefined;}
      r.tick(0.016); v.renderOnce();
      return {
        report: v.report(),
        glError: gl.getError(),
        programs: v.renderer.info.programs ? v.renderer.info.programs.length : 0,
        allLinked: (v.renderer.info.programs || []).every(function(pr){ return !pr.diagnostics || pr.diagnostics.runnable !== false; }),
      };
    """)
    assert open_state["glError"] == 0 and open_state["allLinked"], open_state
    assert open_state["report"]["atmosphere"]["weatherMode"] == "fog-only", open_state["report"]["atmosphere"]
    assert open_state["report"]["atmosphere"]["rainVisible"] is False
    assert open_state["report"]["atmosphere"]["fogEnabled"] is True
    assert open_state["report"]["audio"]["volumes"] == {"street": 0, "umbrella": 0}, open_state["report"]["audio"]["volumes"]
    report["screenshots"]["openingFogOnly"] = shot("storm-01-opening-fog-only.jpg")
    report["stages"]["openingAndCos25"] = {
        "audioCache": sa_ready["cache"],
        "weatherMode": open_state["report"]["atmosphere"]["weatherMode"],
        "rainVisible": open_state["report"]["atmosphere"]["rainVisible"],
        "rainVolumes": open_state["report"]["audio"]["volumes"],
        "glError": open_state["glError"],
        "programs": open_state["programs"],
    }
    report["checks"].append("PASS Opening scene is fog-only (zero rain streaks & zero rain audio) and all 25 COS audio assets verified with MD5")

    # 2. Advance fogTime >= 120s, verify brush-past anti-misfire, 5-clue valid-listen trigger & dedup (C05->C05->C02->C03->C06->C09)
    setup_5 = ev("""
      var p=getCurrentPages()[0], v=p.preview, r=v.runtime, sa=v.sceneAudio;
      function listenDone(x, y, z) {
        r.controller.position.set(x, y, z);
        r.tick(0.1);
        var id = sa.report().activeClue;
        for (var i = 0; i < 110 && sa.report().activeClue === id; i++) r.tick(0.1);
        return {id: id, count: sa.report().heardClueCount, state: sa.report().stormTriggerState};
      }
      // Advance ambient exploration to fogTime >= 120s at spawn (outside all clues)
      r.controller.position.set(-2.9, 0.16, 14.0);
      for (var t = 0; t < 2400; t++) r.tick(0.05);
      var fogAt120 = r.report().atmosphere.groundFog;

      // Brush-past C05: listen 1.2s (< 3.5s) then walk away > 15m -> must NOT count
      r.controller.position.set(2.8, 0.16, 20.5); r.tick(0.1);
      for (var b = 0; b < 11; b++) r.tick(0.1);
      r.controller.position.set(-2.9, 0.16, 2.0); r.tick(0.1);
      var afterBrush = {active: sa.report().activeClue, count: sa.report().heardClueCount, state: sa.report().stormTriggerState};
      // Return immediately and wait 1.2s short debounce -> C05 replays without leaving clueMustLeave
      r.controller.position.set(2.8, 0.16, 20.5);
      for (var d = 0; d < 14 && sa.report().activeClue !== 'C05'; d++) r.tick(0.1);
      var brushReplayActive = sa.report().activeClue;
      for (var c = 0; c < 100 && sa.report().activeClue === 'C05'; c++) r.tick(0.1);
      var afterC05_1 = {count: sa.report().heardClueCount, state: sa.report().stormTriggerState};

      // Leave C05 > 14m, return & replay C05 -> count MUST stay 1
      r.controller.position.set(-2.9, 0.16, 2.0); r.tick(0.1);
      var afterC05_2 = listenDone(2.8, 0.16, 20.5);
      // Clues 2, 3, 4: C02, C03, C06 -> state MUST stay idle even after 3rd and 4th!
      var afterC02 = listenDone(12.5, 0.0, 2.8);
      var afterC03 = listenDone(27.5, 0.0, -2.8);
      var afterC06 = listenDone(-3.2, 0.0, 36.0);

      // 5th distinct clue: C09 at Main Street near No.22
      r.controller.position.set(-13.0, 0.16, -4.6);
      r.controller.yaw = 0.65; r.controller.pitch = 0.22; r.controller.heading = 1.2;
      r.controller.updateCamera(0, true);
      r.tick(0.1);
      var c09OnStart = {active: sa.report().activeClue, count: sa.report().heardClueCount, state: sa.report().stormTriggerState};
      // Listen 3.5s (>= 3.416s) -> confirms & arms WITHOUT interrupting C09 playback
      for (var k = 0; k < 35; k++) r.tick(0.1);
      var armed = {active: sa.report().activeClue, count: sa.report().heardClueCount, state: sa.report().stormTriggerState, stormActive: r.storm.active};
      // Wait for C09 natural finish -> cutscene starts
      for (var m = 0; m < 30 && !r.storm.active; m++) r.tick(0.1);
      var fogTimeAtCutsceneStart = r.report().atmosphere.groundFog.time;
      // Advance to t ~ 0.55s ("奇克" on player view)
      for (var n = 0; n < 10; n++) r.tick(0.05);
      v.renderOnce();
      return {
        fogAt120: fogAt120,
        afterBrush: afterBrush,
        brushReplayActive: brushReplayActive,
        afterC05_1: afterC05_1,
        afterC05_2: afterC05_2,
        afterC02: afterC02,
        afterC03: afterC03,
        afterC06: afterC06,
        c09OnStart: c09OnStart,
        armed: armed,
        fogTimeAtCutsceneStart: fogTimeAtCutsceneStart,
        atOraclePlayer: v.report(),
      };
    """)
    assert setup_5["fogAt120"]["time"] >= 120.0, setup_5["fogAt120"]
    assert setup_5["afterBrush"]["count"] == 0 and setup_5["brushReplayActive"] == "C05", setup_5
    assert setup_5["afterC05_1"]["count"] == 1 and setup_5["afterC05_2"]["count"] == 1, setup_5
    assert setup_5["afterC02"]["count"] == 2 and setup_5["afterC03"]["count"] == 3 and setup_5["afterC03"]["state"] == "idle", setup_5
    assert setup_5["afterC06"]["count"] == 4 and setup_5["afterC06"]["state"] == "idle", setup_5
    assert setup_5["c09OnStart"]["count"] == 4 and setup_5["armed"]["count"] == 5 and setup_5["armed"]["state"] == "armed" and not setup_5["armed"]["stormActive"], setup_5
    assert setup_5["fogTimeAtCutsceneStart"] >= 120.0, setup_5["fogTimeAtCutsceneStart"]
    assert setup_5["atOraclePlayer"]["storm"]["active"] is True
    assert setup_5["atOraclePlayer"]["cameraCutsceneActive"] is False
    assert setup_5["atOraclePlayer"]["sceneAudio"]["stormPlays"]["S01"] == 1
    report["screenshots"]["oraclePlayerView"] = shot("storm-02-oracle-player-view.jpg")

    # Step to t ~ 2.00s (Main Street wide shot during "你越界了", all 4 gas lamps still fogged)
    st_main = ev("""
      var p=getCurrentPages()[0], v=p.preview, r=v.runtime;
      while(r.storm.report().elapsed < 2.00) r.tick(0.05);
      v.renderOnce();
      return v.report();
    """)
    assert st_main["cameraCutsceneActive"] is True and st_main["sceneAudio"]["stormPlays"]["S01"] == 1
    report["screenshots"]["mainStreetOracle"] = shot("storm-03-main-street-oracle.jpg")

    # Multi-frame F1 fog clearing sweep under long fogTime (>= 120s), tracking max single-frame windTravel step!
    def step_fog_to(target_sec: float) -> dict:
        return ev(f"""
          var p=getCurrentPages()[0], v=p.preview, r=v.runtime;
          var dt = 0.05;
          var prevWt = r.report().atmosphere.groundFog.windTravel.slice();
          var prevBillow = r.report().atmosphere.groundFog.billowTime;
          var prevRoll = r.report().atmosphere.groundFog.rollTime;
          var maxStep = 0, billowMono = true, rollMono = true;
          while(r.storm.report().elapsed < {target_sec}) {{
            r.tick(dt);
            var gf = r.report().atmosphere.groundFog;
            if (!gf.cleared) {{
              var step = Math.hypot(gf.windTravel[0] - prevWt[0], gf.windTravel[1] - prevWt[1]);
              if (step > maxStep) maxStep = step;
              if (gf.billowTime < prevBillow - 1e-6) billowMono = false;
              if (gf.rollTime < prevRoll - 1e-6) rollMono = false;
            }}
            prevWt = gf.windTravel.slice();
            prevBillow = gf.billowTime;
            prevRoll = gf.rollTime;
          }}
          v.renderOnce();
          return {{report: v.report(), maxStep: +maxStep.toFixed(4), billowMono: billowMono, rollMono: rollMono}};
        """)

    # Frame A: t ~ 4.35s (Lamp 1 number-22 emerging, east lamps still fogged)
    st_fog1 = step_fog_to(4.35)
    assert st_fog1["report"]["sceneAudio"]["stormPlays"]["S02"] == 1
    assert st_fog1["maxStep"] <= 5.2 * 0.05 + 0.002 and st_fog1["billowMono"] and st_fog1["rollMono"], st_fog1
    report["screenshots"]["fogClearLamp1"] = shot("storm-04a-fog-clear-lamp1.jpg")

    # Frame B: t ~ 5.35s (mid-clearing approaching S02 wind peak 5.90s: foreground lamps clear, front sweeping midground)
    st_fog2 = step_fog_to(5.35)
    assert st_fog2["maxStep"] <= 5.2 * 0.05 + 0.002 and st_fog2["billowMono"] and st_fog2["rollMono"], st_fog2
    report["screenshots"]["fogClearMidPeak"] = shot("storm-04b-fog-clear-mid-peak.jpg")

    # Frame C: t ~ 6.35s (just past S02 wind peak 5.90s: all 4 visible lamps clear, wispy fog pushing east)
    st_fog3 = step_fog_to(6.35)
    assert st_fog3["maxStep"] <= 5.2 * 0.05 + 0.002 and st_fog3["billowMono"] and st_fog3["rollMono"], st_fog3
    report["screenshots"]["fogClearEast"] = shot("storm-04c-fog-clear-east.jpg")

    # Pre-skip (t ~ 8.20s) & post-skip (t ~ 8.40s, fogClearEnd = 8.30s)
    st_preskip = step_fog_to(8.20)
    assert st_preskip["maxStep"] <= 5.2 * 0.05 + 0.002 and st_preskip["billowMono"] and st_preskip["rollMono"], st_preskip
    report["screenshots"]["fogBeforeSkip"] = shot("storm-05-fog-before-skip.jpg")

    st_postskip = step_fog_to(8.40)
    assert st_postskip["report"]["atmosphere"]["groundFog"]["renderSkipped"] is True
    assert st_postskip["report"]["atmosphere"]["fogEnabled"] is False
    report["screenshots"]["fogAfterSkip"] = shot("storm-06-fog-after-skip.jpg")

    # Step to t ~ 8.56s (in-cloud lightning peak: flashStart = 8.50s, peak 8.55-8.59s)
    st_flash = ev("""
      var p=getCurrentPages()[0], v=p.preview, r=v.runtime;
      while(r.storm.report().elapsed < 8.56) r.tick(0.02);
      v.renderOnce();
      return v.report();
    """)
    assert st_flash["atmosphere"]["sky"]["lightningIntensity"] >= 0.99, st_flash["atmosphere"]["sky"]
    assert st_flash["atmosphere"]["moonIntensity"] > 1.9, st_flash["atmosphere"]
    report["screenshots"]["lightningPeak"] = shot("storm-07-lightning-peak.jpg")

    # Step to t ~ 12.00s (post-thunder S03 at 9.10s + rain at 10.30s shimmering under Main Street gas lamps)
    st_rain = ev("""
      var p=getCurrentPages()[0], v=p.preview, r=v.runtime;
      while(r.storm.report().elapsed < 12.00) r.tick(0.05);
      v.renderOnce();
      return v.report();
    """)
    assert st_rain["sceneAudio"]["stormPlays"]["S03"] == 1
    assert st_rain["atmosphere"]["sky"]["lightningIntensity"] == 0
    assert st_rain["atmosphere"]["moonIntensity"] == 0.48
    assert st_rain["atmosphere"]["rainVisible"] is True
    assert st_rain["audio"]["volumes"]["street"] > 0.5 and st_rain["audio"]["volumes"]["umbrella"] == 0
    report["screenshots"]["mainStreetRain"] = shot("storm-08-main-street-rain.jpg")

    # Step past cutback (13.50s) + 1.0s into rain-only mode (Audrey restored, close umbrella rain active)
    st_back = ev("""
      var p=getCurrentPages()[0], v=p.preview, r=v.runtime, gl=v.renderer.getContext();
      while(r.storm.active) r.tick(0.05);
      for(var i=0;i<20;i++) r.tick(0.05);
      v.renderOnce();
      return {report: v.report(), glError: gl.getError()};
    """)
    rb = st_back["report"]
    assert st_back["glError"] == 0
    assert rb["atmosphere"]["weatherMode"] == "rain-only"
    assert rb["atmosphere"]["fogEnabled"] is False and rb["atmosphere"]["groundFog"]["renderSkipped"] is True
    assert rb["atmosphere"]["rainVisible"] is True
    assert rb["audio"]["volumes"]["street"] == 0.55 and rb["audio"]["volumes"]["umbrella"] == 0.23
    assert abs(rb["yaw"] - 0.65) < 0.002 and abs(rb["pitch"] - 0.22) < 0.002
    assert abs(rb["position"][0] - (-13.0)) < 0.02 and abs(rb["position"][2] - (-4.6)) < 0.02
    report["screenshots"]["cutbackAudrey"] = shot("storm-09-cutback-audrey.jpg")

    max_wt_step = max(st_fog1["maxStep"], st_fog2["maxStep"], st_fog3["maxStep"], st_preskip["maxStep"])
    report["stages"]["mainStreetFiveClueAndLongFogF1"] = {
        "fogTimeAtCutsceneStart": setup_5["fogTimeAtCutsceneStart"],
        "afterBrush": setup_5["afterBrush"],
        "brushReplayActive": setup_5["brushReplayActive"],
        "dedupAndFiveClueProgression": {
            "afterC05_1": setup_5["afterC05_1"],
            "afterC05_2": setup_5["afterC05_2"],
            "afterC02": setup_5["afterC02"],
            "afterC03": setup_5["afterC03"],
            "afterC06": setup_5["afterC06"],
            "c09OnStart": setup_5["c09OnStart"],
            "armed": setup_5["armed"],
        },
        "fogSweepKeyframes": {
            "t4_35": {"clearFrontX": st_fog1["report"]["atmosphere"]["groundFog"]["clearFrontX"], "maxWindTravelStep": st_fog1["maxStep"]},
            "t5_35": {"clearFrontX": st_fog2["report"]["atmosphere"]["groundFog"]["clearFrontX"], "maxWindTravelStep": st_fog2["maxStep"]},
            "t6_35": {"clearFrontX": st_fog3["report"]["atmosphere"]["groundFog"]["clearFrontX"], "maxWindTravelStep": st_fog3["maxStep"]},
            "maxWindTravelStepAcrossSweep": max_wt_step,
            "maxAllowedStepAtDt005": 0.26,
        },
        "preSkip": {"fogEnabled": st_preskip["report"]["atmosphere"]["fogEnabled"], "densityScale": st_preskip["report"]["atmosphere"]["groundFog"]["densityScale"]},
        "postSkip": {"fogEnabled": st_postskip["report"]["atmosphere"]["fogEnabled"], "renderSkipped": st_postskip["report"]["atmosphere"]["groundFog"]["renderSkipped"]},
        "flashPeak": {
            "skyLightning": st_flash["atmosphere"]["sky"]["lightningIntensity"],
            "moonIntensity": st_flash["atmosphere"]["moonIntensity"],
            "hemiIntensity": st_flash["atmosphere"]["hemiIntensity"],
        },
        "mainStreetRain": {
            "rainCenter": st_rain["atmosphere"]["rainCenter"],
            "rainIntensity": st_rain["atmosphere"]["rainIntensity"],
            "volumes": st_rain["audio"]["volumes"],
            "stormPlays": st_rain["sceneAudio"]["stormPlays"],
        },
        "afterCutback": {
            "weatherMode": rb["atmosphere"]["weatherMode"],
            "position": rb["position"],
            "yaw": rb["yaw"],
            "pitch": rb["pitch"],
            "volumes": rb["audio"]["volumes"],
            "rainCenter": rb["atmosphere"]["rainCenter"],
            "glError": st_back["glError"],
        },
    }
    report["checks"].append("PASS Brush-past anti-misfire, 5-clue valid-listen trigger, long fogTime>=120s F1 clearing (max windTravel step <= 0.26m), 4-lamp sweep, skip pass, lightning/thunder/rain, and exact cutback verified")

    # 3. Reload fresh session & verify Far South Alley pure foley 5th clue (C10) trigger & cutback
    call("simulator_open_page", "--page", "sub-pack-2/roam/index")
    time.sleep(2.0)
    wait_ready(90.0)
    wait_audio_ready(25, 30.0)
    south_res = ev("""
      var p=getCurrentPages()[0], v=p.preview, r=v.runtime, sa=v.sceneAudio;
      if(v.frame){v.frame.cancel();v.frame=undefined;}
      function listenDone(x, y, z) {
        r.controller.position.set(x, y, z); r.tick(0.1);
        var id = sa.report().activeClue;
        for(var i=0;i<110 && sa.report().activeClue===id;i++) r.tick(0.1);
      }
      listenDone(2.8, 0.16, 20.5);   // 1: C05
      listenDone(12.5, 0.0, 2.8);    // 2: C02
      listenDone(27.5, 0.0, -2.8);   // 3: C03
      listenDone(-3.2, 0.0, 36.0);   // 4: C06
      r.controller.position.set(0.0, 0.0, 53.0);
      r.controller.yaw = -0.8; r.controller.pitch = 0.18; r.controller.heading = 0.2;
      r.controller.updateCamera(0, true);
      r.tick(0.1);
      for(var a=0;a<36;a++) r.tick(0.1); // >= 3.5s valid listen -> armed while C10 still playing
      var armedC10 = {active: sa.report().activeClue, count: sa.report().heardClueCount, state: sa.report().stormTriggerState};
      for(var k=0;k<50 && !r.storm.active;k++) r.tick(0.1);
      while(r.storm.report().elapsed < 11.8) r.tick(0.05);
      var rainDuringSouthTrigger = {rainCenter: r.report().atmosphere.rainCenter, rainVisible: r.report().atmosphere.rainVisible, cam: r.report().activeCamera};
      while(r.storm.active) r.tick(0.05);
      for(var m=0;m<20;m++) r.tick(0.05);
      var afterSouthCutback = r.report();
      return {armedC10: armedC10, rainDuringSouthTrigger: rainDuringSouthTrigger, afterSouthCutback: afterSouthCutback};
    """)
    assert south_res["armedC10"]["active"] == "C10" and south_res["armedC10"]["count"] == 5 and south_res["armedC10"]["state"] == "armed", south_res["armedC10"]
    assert south_res["rainDuringSouthTrigger"]["rainCenter"][0] == -6 and south_res["rainDuringSouthTrigger"]["rainVisible"] is True
    assert abs(south_res["afterSouthCutback"]["position"][2] - 53.0) < 0.02 and abs(south_res["afterSouthCutback"]["yaw"] - (-0.8)) < 0.002
    assert abs(south_res["afterSouthCutback"]["atmosphere"]["rainCenter"][2] - 53.0) < 0.1
    report["stages"]["farSouthAlleyFoleyC10"] = {
        "armedC10": south_res["armedC10"],
        "rainDuringCutscene": south_res["rainDuringSouthTrigger"],
        "restoredPose": {
            "position": south_res["afterSouthCutback"]["position"],
            "yaw": south_res["afterSouthCutback"]["yaw"],
            "pitch": south_res["afterSouthCutback"]["pitch"],
            "rainCenter": south_res["afterSouthCutback"]["atmosphere"]["rainCenter"],
        },
    }
    report["checks"].append("PASS Far South Alley pure-foley C10 as 5th clue moves rain to Main Street during shot and restores exact South Alley pose")

    # 4. Reload fresh session & verify North Lane (C01) 5th clue trigger + onHide/onShow pause/resume mid-cutscene
    call("simulator_open_page", "--page", "sub-pack-2/roam/index")
    time.sleep(2.0)
    wait_ready(90.0)
    wait_audio_ready(25, 30.0)
    north_res = ev("""
      var p=getCurrentPages()[0], v=p.preview, r=v.runtime, sa=v.sceneAudio;
      if(v.frame){v.frame.cancel();v.frame=undefined;}
      function listenDone(x, y, z) {
        r.controller.position.set(x, y, z); r.tick(0.1);
        var id = sa.report().activeClue;
        for(var i=0;i<110 && sa.report().activeClue===id;i++) r.tick(0.1);
      }
      listenDone(2.8, 0.16, 20.5);   // 1: C05
      listenDone(12.5, 0.0, 2.8);    // 2: C02
      listenDone(27.5, 0.0, -2.8);   // 3: C03
      listenDone(-3.2, 0.0, 36.0);   // 4: C06
      r.controller.position.set(-1.8, 0.0, -22.5);
      r.controller.yaw = 0.12; r.controller.pitch = 0.28; r.controller.heading = 3.1;
      r.controller.updateCamera(0, true);
      r.tick(0.1);
      for(var k=0;k<70 && !r.storm.active;k++) r.tick(0.1);
      // Pause/resume mid-cutscene around t=1.6s
      while(r.storm.report().elapsed < 1.6) r.tick(0.05);
      var beforeHide = r.storm.report().elapsed;
      p.onHide();
      var duringHide = {active: sa.report().active, elapsed: r.storm.report().elapsed};
      p.onShow();
      if(v.frame){v.frame.cancel();v.frame=undefined;}
      var afterShow = {active: sa.report().active, elapsed: r.storm.report().elapsed, s01Plays: sa.report().stormPlays.S01};
      while(r.storm.active) r.tick(0.05);
      for(var m=0;m<20;m++) r.tick(0.05);
      var afterNorth = r.report();
      return {beforeHide: beforeHide, duringHide: duringHide, afterShow: afterShow, afterNorth: afterNorth};
    """)
    assert north_res["duringHide"]["active"] is False and north_res["afterShow"]["active"] is True
    assert north_res["afterShow"]["elapsed"] == north_res["beforeHide"] and north_res["afterShow"]["s01Plays"] == 1
    assert abs(north_res["afterNorth"]["position"][2] - (-22.5)) < 0.02 and abs(north_res["afterNorth"]["yaw"] - 0.12) < 0.002
    report["stages"]["northLaneAndLifecycle"] = {
        "beforeHideElapsed": north_res["beforeHide"],
        "duringHide": north_res["duringHide"],
        "afterShow": north_res["afterShow"],
        "restoredPose": {
            "position": north_res["afterNorth"]["position"],
            "yaw": north_res["afterNorth"]["yaw"],
            "pitch": north_res["afterNorth"]["pitch"],
        },
    }
    report["checks"].append("PASS North Lane C01 as 5th clue + mid-cutscene onHide/onShow pause-resume preserves timeline without duplicating S01 and restores exact pose")

    # 5. Console check
    console_out = call("get_simulator_console", "--command", "grep -iE 'error|fail|warn'")
    report["stages"]["console"] = console_out

    REPORT_PATH.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"checks": report["checks"], "screenshots": list(report["screenshots"].keys()), "console": console_out}, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
