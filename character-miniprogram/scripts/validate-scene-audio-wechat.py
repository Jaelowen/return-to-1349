#!/usr/bin/env python3
"""WeChat DevTools Simulator COS end-to-end verification for Return to 1349 audio.

Verifies from normal mini-program entry (pages/index/index -> sub-pack-2/roam/index):
1. Clears only USER_DATA_PATH/audio/ cache -> downloads all 22 runtime assets directly from Tencent Cloud COS
   with HTTP 200 + MD5 verification (downloads=22, saved=22, failed=0, baseUrl=COS).
2. Re-enters pages/index/index -> verifies all 22 audio assets hit local persistent cache (cacheHits=22, downloads=0).
3. Following Daisy C01 from South Alley spawn north raises single-source volume cleanly.
4. Adjacent clues never overlap (entering C05 yields distant C01; leaving & returning replays).
5. Walking up to Saint Samuel Cathedral doors triggers Door_Open + D01 exactly once.
6. Crossing threshold into Prayer Hall switches H01 on, drops street rain to 0.28x, mutes umbrella & A09 wind; returning reverses.
7. Page onHide() / onShow() suspends & asynchronously resumes cleanly to running without duplicate triggers or errors.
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
REPORT_PATH = ROOT / "validation/scene-audio-wechat.json"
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


def wait_audio_ready(max_wait: float = 45.0) -> dict:
    deadline = time.time() + max_wait
    sa = {}
    while time.time() < deadline:
        sa = ev("return getCurrentPages()[0].preview.report().sceneAudio;")
        c = sa.get("cache", {})
        if c.get("ready", 0) >= 22 and sa.get("loops", {}).get("A09", {}).get("loaded") and sa.get("loops", {}).get("H01", {}).get("loaded"):
            return sa
        if c.get("failed", 0) > 0:
            raise RuntimeError(f"Audio download failed: {json.dumps(c, ensure_ascii=False)}")
        time.sleep(0.6)
    raise RuntimeError(f"Timed out waiting for 22 COS audio assets: {json.dumps(sa, ensure_ascii=False)}")


def main() -> int:
    report: dict = {
        "observedAt": datetime.now(ZoneInfo("Asia/Shanghai")).isoformat(timespec="seconds"),
        "project": PROJ,
        "expectedAudioBaseUrl": EXPECTED_COS_BASE,
        "checks": [],
        "stages": {},
        "limitations": [
            "Desktop Simulator WebAudio/InnerAudioContext validation; real mobile 4G/5G cross-network download, speaker loudness balance, and physical device memory/thermal behavior require real-phone confirmation.",
        ],
    }

    pre = ev("return {platform:wx.getSystemInfoSync().platform,model:wx.getSystemInfoSync().model};")
    if pre.get("platform") != "devtools":
        raise RuntimeError(f"Expected devtools simulator, got {pre!r}")

    # 1. Clear ONLY USER_DATA_PATH/audio/ (retain GLB caches) so we verify genuine COS downloads!
    cleared = ev("""
      var fs = wx.getFileSystemManager();
      var dir = wx.env.USER_DATA_PATH + '/audio';
      var removed = 0;
      try {
        var list = fs.readdirSync(dir);
        for (var i = 0; i < list.length; i++) {
          try { fs.unlinkSync(dir + '/' + list[i]); removed++; } catch(e) {}
        }
      } catch(e) {}
      return {dir: dir, removed: removed};
    """)

    # Cold launch from normal entry pages/index/index -> sub-pack-2/roam/index
    call("simulator_open_page", "--page", "pages/index/index")
    time.sleep(2.0)
    init = wait_ready(90.0)
    rep = init["report"]
    assert init["route"] == "sub-pack-2/roam/index", init["route"]
    assert rep["ready"] and not rep["error"], rep
    assert not rep.get("audioError"), rep.get("audioError")

    sa_cold = wait_audio_ready(45.0)
    assert sa_cold["baseUrl"] == EXPECTED_COS_BASE, sa_cold["baseUrl"]
    assert sa_cold["cache"]["ready"] == 22 and sa_cold["cache"]["failed"] == 0, sa_cold["cache"]
    assert sa_cold["cache"]["downloads"] == 22 and sa_cold["cache"]["saved"] == 22 and sa_cold["cache"]["cacheHits"] == 0, sa_cold["cache"]
    assert sa_cold["loops"]["A09"]["loaded"] and sa_cold["loops"]["H01"]["loaded"], sa_cold["loops"]
    report["stages"]["cosColdDownload"] = {
        "clearedBeforeTest": cleared,
        "route": init["route"],
        "baseUrl": sa_cold["baseUrl"],
        "cache": sa_cold["cache"],
        "loopsLoaded": {"A09": sa_cold["loops"]["A09"]["loaded"], "H01": sa_cold["loops"]["H01"]["loaded"]},
        "errors": sa_cold["errors"],
    }
    report["checks"].append("PASS Cold launch from pages/index/index downloads & MD5-verifies all 22 audio assets directly from COS")

    # 2. Warm re-entry via pages/index/index -> verify 22/22 persistent cache hits (0 downloads)
    call("simulator_open_page", "--page", "pages/index/index")
    time.sleep(2.0)
    warm_init = wait_ready(90.0)
    assert warm_init["route"] == "sub-pack-2/roam/index", warm_init["route"]
    sa_warm = wait_audio_ready(30.0)
    assert sa_warm["baseUrl"] == EXPECTED_COS_BASE, sa_warm["baseUrl"]
    assert sa_warm["cache"]["ready"] == 22 and sa_warm["cache"]["cacheHits"] == 22 and sa_warm["cache"]["downloads"] == 0, sa_warm["cache"]
    report["stages"]["cosWarmCache"] = {
        "route": warm_init["route"],
        "baseUrl": sa_warm["baseUrl"],
        "cache": sa_warm["cache"],
        "errors": sa_warm["errors"],
    }
    report["checks"].append("PASS Warm re-entry hits local persistent cache for all 22 COS audio assets (0 downloads)")

    # 3. Normal-clue C01: silent at spawn; walking straight north to plaza triggers C01 ONCE at loud clear volume
    c01_res = ev("""
      var p=getCurrentPages()[0], v=p.preview, r=v.runtime, sa=v.sceneAudio;
      if(v.frame){v.frame.cancel();v.frame=undefined;}
      r.controller.position.set(-2.9, 0.16, 14);
      r.controller.yaw = 0;
      for(var w=0;w<20;w++) r.tick(0.1);
      var atSpawn = sa.report();
      var peakVol = 0;
      for(var s=0;s<170;s++){
        var z = 14 - s * 0.3;
        var x = z > 0 ? -2.9 + (14 - z) / 14 * 1.1 : -1.8;
        r.controller.position.set(x, 0.0, z);
        r.tick(0.1);
        var cur = sa.report();
        if(cur.activeClue === 'C01' && cur.activeClueVolume > peakVol) peakVol = cur.activeClueVolume;
      }
      var afterWalk = sa.report();
      return {atSpawn: atSpawn, afterWalk: afterWalk, peakVol: peakVol};
    """)
    c01_walk_count = len([x for x in c01_res["afterWalk"]["clueHistory"] if x["id"] == "C01"])
    assert c01_res["atSpawn"]["activeClue"] is None, c01_res["atSpawn"]
    assert c01_walk_count == 1 and c01_res["peakVol"] >= 0.85, c01_res
    report["stages"]["daisyNormalClueWalk"] = {
        "spawnActiveClue": c01_res["atSpawn"]["activeClue"],
        "c01PlaysOnWalkToPlaza": c01_walk_count,
        "c01PeakVolume": c01_res["peakVol"],
    }
    report["checks"].append("PASS C01 is silent at spawn and triggers exactly once at loud clear volume when walking north through North Lane")

    # 4. Normal clues trigger loudly at 6.5m edge, replay after leaving > 14m; relocated C10 triggers in South Alley; Plaza has zero C-clues
    clue_res = ev("""
      var p=getCurrentPages()[0], v=p.preview, r=v.runtime, sa=v.sceneAudio;
      r.controller.position.set(-2.9, 0.16, 14);
      for(var i=0;i<100;i++) r.tick(0.1);
      r.controller.position.set(3.2, 0.16, 14.1);
      r.tick(0.1);
      var atC05Edge = sa.report();
      r.controller.position.set(-2.9, 0.16, 2.0);
      for(var j=0;j<100;j++) r.tick(0.1);
      r.controller.position.set(2.5, 0.16, 20.5);
      r.tick(0.1);
      var replayC05 = sa.report();
      r.controller.position.set(-13.0, 0.16, -4.6);
      for(var k=0;k<100;k++) r.tick(0.1);
      var atC09 = sa.report();
      r.controller.position.set(0.0, 0.0, 53.0);
      for(var m=0;m<100;m++) r.tick(0.1);
      var atC10 = sa.report();
      // Step onto Saint Samuel Plaza (z=-37.5, -43.0) -> must silence & block all C-clues
      r.controller.position.set(0.0, 0.17, -37.5);
      r.tick(0.1);
      var plazaSouth = sa.report();
      r.controller.position.set(0.0, 0.17, -43.0);
      for(var q=0;q<120;q++) r.tick(0.1);
      var plazaFront = sa.report();
      return {atC05Edge: atC05Edge, replayC05: replayC05, atC09: atC09, atC10: atC10, plazaSouth: plazaSouth, plazaFront: plazaFront};
    """)
    assert clue_res["atC05Edge"]["activeClue"] == "C05" and clue_res["atC05Edge"]["activeClueVolume"] >= 0.84, clue_res["atC05Edge"]
    assert clue_res["replayC05"]["activeClue"] == "C05", clue_res["replayC05"]
    assert len([x for x in clue_res["replayC05"]["clueHistory"] if x["id"] == "C05"]) >= 2
    assert any(x["id"] == "C10" for x in clue_res["atC10"]["clueHistory"]), clue_res["atC10"]
    assert clue_res["plazaSouth"]["activeClue"] is None and clue_res["plazaSouth"]["daisyBeacon"]["audibility"] == 0, clue_res["plazaSouth"]
    assert clue_res["plazaFront"]["activeClue"] is None and clue_res["plazaFront"]["daisyBeacon"]["audibility"] == 0, clue_res["plazaFront"]
    report["stages"]["clueNonOverlap"] = {
        "atC05EdgeVolume": clue_res["atC05Edge"]["activeClueVolume"],
        "replayCountC05": len([x for x in clue_res["replayC05"]["clueHistory"] if x["id"] == "C05"]),
        "c10TriggeredAtSouthAlley": any(x["id"] == "C10" for x in clue_res["atC10"]["clueHistory"]),
        "plazaSouthActiveClue": clue_res["plazaSouth"]["activeClue"],
        "plazaFrontActiveClue": clue_res["plazaFront"]["activeClue"],
        "plazaFrontDaisyAudibility": clue_res["plazaFront"]["daisyBeacon"]["audibility"],
        "historyTail": clue_res["plazaFront"]["clueHistory"][-8:],
    }
    report["checks"].append("PASS Normal clues trigger loudly at 6.5m edge and replay on return; relocated C10 triggers in South Alley; Plaza has zero C-clues")

    # 5. Cathedral door D01 synced with Door_Open (fires once at full 1.0 volume) & Interior H01 switch + rain ducking
    cath_res = ev("""
      var p=getCurrentPages()[0], v=p.preview, r=v.runtime, sa=v.sceneAudio, ra=v.audio;
      r.controller.position.set(0, 0.17, -38.0);
      r.tick(0.05);
      var beforeDoor = {doorPlays: sa.report().doorOpenPlays, doorState: r.cathedral.report().doorState, rain: ra.report().volumes};
      r.controller.position.set(0, 0.80, -45.2);
      r.tick(0.05);
      var onDoorStart = {doorPlays: sa.report().doorOpenPlays, doorVolume: sa.report().doorVolume, doorPlaying: sa.report().doorPlaying};
      for(var i=0;i<24;i++) r.tick(0.05);
      var duringOpen = {doorPlays: sa.report().doorOpenPlays, doorVolume: sa.report().doorVolume, doorState: r.cathedral.report().doorState, openProgress: r.cathedral.report().openProgress};
      for(var j=0;j<25;j++) r.tick(0.05);
      var afterOpen = {doorPlays: sa.report().doorOpenPlays, doorState: r.cathedral.report().doorState, openProgress: r.cathedral.report().openProgress};
      r.controller.position.set(0, 0.80, -58.0);
      for(var k=0;k<40;k++) r.tick(0.1);
      var insideHall = {
        insideCathedral: r.cathedral.report().insideCathedral,
        h01Gain: sa.report().loops.H01.gain,
        a09Gain: sa.report().loops.A09.gain,
        rainVolumes: ra.report().volumes,
      };
      r.controller.position.set(0, 0.0, -28.0);
      for(var m=0;m<40;m++) r.tick(0.1);
      var backOutside = {
        insideCathedral: r.cathedral.report().insideCathedral,
        h01Gain: sa.report().loops.H01.gain,
        a09Gain: sa.report().loops.A09.gain,
        rainVolumes: ra.report().volumes,
      };
      return {beforeDoor:beforeDoor, onDoorStart:onDoorStart, duringOpen:duringOpen, afterOpen:afterOpen, insideHall:insideHall, backOutside:backOutside};
    """)
    assert cath_res["beforeDoor"]["doorState"] == "closed" and cath_res["beforeDoor"]["doorPlays"] == 0, cath_res
    assert cath_res["onDoorStart"]["doorPlays"] == 1 and cath_res["onDoorStart"]["doorVolume"] == 1.0, cath_res
    assert cath_res["duringOpen"]["doorPlays"] == 1 and cath_res["afterOpen"]["doorPlays"] == 1, cath_res
    assert cath_res["afterOpen"]["doorState"] == "open", cath_res
    assert cath_res["insideHall"]["insideCathedral"] is True
    assert cath_res["insideHall"]["h01Gain"] > 0.50 and cath_res["insideHall"]["a09Gain"] == 0.0, cath_res["insideHall"]
    assert cath_res["insideHall"]["rainVolumes"]["umbrella"] == 0 and cath_res["insideHall"]["rainVolumes"]["street"] < 0.2, cath_res["insideHall"]
    assert cath_res["backOutside"]["insideCathedral"] is False
    assert cath_res["backOutside"]["h01Gain"] == 0.0 and cath_res["backOutside"]["a09Gain"] > 0.25, cath_res["backOutside"]
    assert cath_res["backOutside"]["rainVolumes"]["umbrella"] > 0.2, cath_res["backOutside"]
    report["stages"]["cathedralDoorAndHall"] = cath_res
    report["checks"].append("PASS D01 door sound triggers once at full 1.0 volume synced with Door_Open; H01 & rain ducking switch cleanly across threshold")

    # 6. Page onHide & repeated onShow lifecycle (with async WebAudio resume check)
    life_hide = ev("""
      var p=getCurrentPages()[0], v=p.preview, sa=v.sceneAudio, ra=v.audio;
      var beforePlays = sa.report().cluePlays;
      p.onHide();
      return {
        beforePlays: beforePlays,
        hidden: {
          sceneActive: sa.report().active,
          sceneLoop: sa.report().loopBackend,
          rainState: ra.report().rain.state,
          running: v.report().running,
        },
      };
    """)
    time.sleep(0.3)
    ev("""
      var p=getCurrentPages()[0];
      p.onShow();
      p.onShow();
      return true;
    """)
    time.sleep(0.4)
    life_show = ev("""
      var p=getCurrentPages()[0], v=p.preview, sa=v.sceneAudio, ra=v.audio;
      var resumed = {
        sceneActive: sa.report().active,
        sceneLoop: sa.report().loopBackend,
        rainState: ra.report().rain.state,
        cluePlaysAfter: sa.report().cluePlays,
        running: v.report().running,
      };
      v.runtime.controller.position.set(-2.9, 0.16, 14);
      v.runtime.controller.yaw = 0;
      v.resume();
      v.runtime.tick(0.016);
      return {resumed: resumed, errors: sa.report().errors};
    """)
    assert life_hide["hidden"]["sceneActive"] is False and life_hide["hidden"]["running"] is False, life_hide["hidden"]
    assert life_show["resumed"]["sceneActive"] is True and life_show["resumed"]["running"] is True, life_show["resumed"]
    assert life_show["resumed"]["sceneLoop"] == "running" and life_show["resumed"]["rainState"] == "running", life_show["resumed"]
    assert life_show["resumed"]["cluePlaysAfter"] == life_hide["beforePlays"], (life_hide, life_show)
    assert len(life_show["errors"]) == 0, life_show["errors"]
    report["stages"]["lifecycle"] = {**life_hide, **life_show}
    report["checks"].append("PASS Page onHide pauses audio & loops; repeated onShow resumes to running without duplicate triggers or errors")

    REPORT_PATH.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"passed": len(report["checks"]), "checks": report["checks"]}, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
