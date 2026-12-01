#!/usr/bin/env python3
"""WeChat DevTools Desktop Simulator end-to-end verification for:
- Stage 0: Portrait Jaelowen portfolio homepage (zero auto-download/prewarm, About sheet, clipboard copy, tap card -> CG)
- Stage 1: Cold start OP CG on sub-pack-2/cg/index + serial prewarm + skip -> roam (cathedral cache hit, 0 .part)
- Stage 2: Pre-7 locked door & Post-7 altar proximity trigger
- Stage 3: Ending CG playback -> ending-still -> 「留在梦中」 returns to exact altar position
- Stage 4: Warm cache Ending hit -> 「再入旧梦」 reLaunch OP warm hit -> 「返回作品集」 reLaunch back to homepage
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
REPORT_PATH = VAL_DIR / "video-cg-wechat.json"


def call(tool: str, *args: str, timeout: int = 60):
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


def ev(body: str, timeout: int = 60):
    return call("automation_evaluate", "--fn-source", "function(){" + body + "}", timeout=timeout)


def shot(filename: str) -> dict:
    out_path = str(VAL_DIR / filename)
    res = call("simulator_screenshot", "--path", out_path)
    return {"file": filename, "path": out_path, "width": res.get("imageWidth"), "height": res.get("imageHeight")}


def wait_page_state(predicate_js: str, max_wait: float = 90.0, poll: float = 0.6):
    deadline = time.time() + max_wait
    last = None
    while time.time() < deadline:
        try:
            last = ev(predicate_js)
            if isinstance(last, dict) and last.get("__ok"):
                return last
        except Exception as exc:
            last = {"transient_error": str(exc)}
        time.sleep(poll)
    raise RuntimeError(f"Timed out waiting for state: {json.dumps(last, ensure_ascii=False)}")


def main() -> int:
    VAL_DIR.mkdir(parents=True, exist_ok=True)
    report: dict = {
        "observedAt": datetime.now(ZoneInfo("Asia/Shanghai")).isoformat(timespec="seconds"),
        "project": PROJ,
        "stages": {},
        "screenshots": {},
    }

    # Wait for DevTools runtime to be ready
    pre = wait_page_state(
        "var info = wx.getSystemInfoSync();"
        "return {__ok: info && info.platform === 'devtools', platform: info && info.platform, model: info && info.model};",
        max_wait=45.0,
        poll=1.5,
    )
    report["platform"] = pre

    # ------------------------------------------------------------------
    # Stage 0: Clear USER_DATA_PATH/video and assets -> cold start Portfolio homepage
    #          Verify ZERO auto-downloads, open About sheet, copy GitHub & Email, tap card -> CG
    # ------------------------------------------------------------------
    cleared = ev("""
      var pages = getCurrentPages();
      for (var k = 0; k < pages.length; k++) {
        if (pages[k] && pages[k].preview) { try { pages[k].preview.dispose(); } catch (e) {} }
        if (pages[k] && pages[k].cache) { try { pages[k].cache.dispose(); } catch (e) {} }
      }
      var fs = wx.getFileSystemManager();
      var removed = {};
      ['video', 'assets'].forEach(function(dirName) {
        var dir = wx.env.USER_DATA_PATH + '/' + dirName;
        var count = 0;
        try {
          var list = fs.readdirSync(dir);
          for (var i = 0; i < list.length; i++) {
            try { fs.unlinkSync(dir + '/' + list[i]); count++; } catch (e) {}
          }
        } catch (e) {}
        removed[dirName] = count;
      });
      return removed;
    """)

    call("simulator_open_page", "--page", "pages/index/index")

    portfolio_ready = wait_page_state("""
      var pages = getCurrentPages();
      var p = pages[pages.length - 1];
      if (!p || p.route !== 'pages/index/index' || !p.report) return {route: p && p.route};
      var r = p.report();
      return { __ok: r.page === 'portfolio' && r.aboutOpen === false, report: r, stackLen: pages.length };
    """, max_wait=30.0, poll=0.5)

    # Stay idle on homepage for 2.5s and verify 0 files downloaded into video/ or assets/
    time.sleep(2.5)
    idle_files = ev("""
      var fs = wx.getFileSystemManager();
      var found = {};
      ['video', 'assets'].forEach(function(dirName) {
        var dir = wx.env.USER_DATA_PATH + '/' + dirName;
        try { found[dirName] = fs.readdirSync(dir); } catch (e) { found[dirName] = []; }
      });
      return found;
    """)
    assert idle_files["video"] == [] and idle_files["assets"] == [], (
        f"Expected 0 auto-downloaded files on portfolio homepage, got: {idle_files}"
    )

    report["screenshots"]["portfolioHome"] = shot("portfolio-01-home.jpg")

    # Open About sheet, wait for smooth slide-up transition, screenshot, verify copy
    ev("""
      var pages = getCurrentPages();
      var p = pages[pages.length - 1];
      p.onOpenAbout();
      return { aboutOpen: p.data.aboutOpen };
    """)
    time.sleep(0.55)
    report["screenshots"]["portfolioAbout"] = shot("portfolio-02-about.jpg")

    ev("""
      var pages = getCurrentPages();
      var p = pages[pages.length - 1];
      p.onCopyGithub();
      return { ok: true };
    """)
    copied_github = wait_page_state("""
      var pages = getCurrentPages();
      var p = pages[pages.length - 1];
      var r = p && p.report ? p.report() : {};
      return { __ok: r.lastCopied === 'https://github.com/Jaelowen/return-to-1349', lastCopied: r.lastCopied };
    """, max_wait=10.0, poll=0.2)

    ev("""
      var pages = getCurrentPages();
      var p = pages[pages.length - 1];
      p.onCopyEmail();
      return { ok: true };
    """)
    copied_email = wait_page_state("""
      var pages = getCurrentPages();
      var p = pages[pages.length - 1];
      var r = p && p.report ? p.report() : {};
      return { __ok: r.lastCopied === 'jaelowenliu@gmail.com', lastCopied: r.lastCopied };
    """, max_wait=10.0, poll=0.2)

    ev("""
      var pages = getCurrentPages();
      var p = pages[pages.length - 1];
      p.onCloseAbout();
      return { aboutOpen: p.data.aboutOpen };
    """)
    time.sleep(0.45)

    # Confirm still 0 downloaded files right before clicking work card
    idle_files_after_about = ev("""
      var fs = wx.getFileSystemManager();
      var found = {};
      ['video', 'assets'].forEach(function(dirName) {
        var dir = wx.env.USER_DATA_PATH + '/' + dirName;
        try { found[dirName] = fs.readdirSync(dir); } catch (e) { found[dirName] = []; }
      });
      return found;
    """)
    assert idle_files_after_about["video"] == [] and idle_files_after_about["assets"] == [], (
        f"Expected 0 downloaded files after About interaction, got: {idle_files_after_about}"
    )

    report["stages"]["stage0_portfolioHomepage"] = {
        "cleared": cleared,
        "ready": portfolio_ready["report"],
        "idleFiles": idle_files,
        "copiedGithub": copied_github["lastCopied"],
        "copiedEmail": copied_email["lastCopied"],
    }

    # Click Return to 1349 card -> enters sub-pack-2/cg/index
    ev("""
      var pages = getCurrentPages();
      var p = pages[pages.length - 1];
      p.onOpenWork();
      return { navigating: p.data.navigating };
    """)

    # ------------------------------------------------------------------
    # Stage 1: Cold start OP on sub-pack-2/cg/index + prewarm + skip -> roam
    # ------------------------------------------------------------------
    op_playing = wait_page_state("""
      var pages = getCurrentPages();
      var p = pages[pages.length - 1];
      if (!p || p.route !== 'sub-pack-2/cg/index' || !p.report) return {route: p && p.route};
      var r = p.report();
      if (r.phase === 'error') throw new Error('OP load error: ' + r.errorText);
      return {
        __ok: r.mode === 'opening' && r.phase === 'playing' && r.showSkip === true && r.prewarmStarted === true,
        stackLen: pages.length,
        report: r
      };
    """, max_wait=90.0, poll=0.8)

    # Give serial prewarm time so at least cathedral (6.5 MB) finishes before we skip
    prewarm_state = wait_page_state("""
      var pages = getCurrentPages();
      var p = pages[pages.length - 1];
      if (!p || p.route !== 'sub-pack-2/cg/index' || !p.report) return {route: p && p.route};
      var r = p.report();
      var items = (r.cache && r.cache.items) || [];
      var cathedralReady = items.some(function(it) { return it.id === 'saint-samuel-cathedral' && it.state === 'ready'; });
      return { __ok: cathedralReady, report: r };
    """, max_wait=60.0, poll=0.8)

    report["screenshots"]["openingPlaying"] = shot("cg-01-opening-playing.jpg")

    # Skip OP while remaining prewarm may still be running
    ev("""
      var pages = getCurrentPages();
      var p = pages[pages.length - 1];
      p.onSkipTap();
      return { skipped: true };
    """)

    # Wait for roam page to finish loading
    roam_ready = wait_page_state("""
      var pages = getCurrentPages();
      var p = pages[pages.length - 1];
      if (!p || p.route !== 'sub-pack-2/roam/index' || !p.preview) return {route: p && p.route};
      var rep = p.preview.report();
      if (rep.error) throw new Error('Roam load error: ' + rep.error);
      return { __ok: rep.ready === true, route: p.route, stackLen: pages.length, report: rep };
    """, max_wait=120.0, poll=1.0)

    # Verify no .part files left in video/ or assets/
    leftover_parts = ev("""
      var fs = wx.getFileSystemManager();
      var parts = [];
      ['video', 'assets'].forEach(function(dirName) {
        var dir = wx.env.USER_DATA_PATH + '/' + dirName;
        try {
          var list = fs.readdirSync(dir);
          for (var i = 0; i < list.length; i++) {
            if (list[i].indexOf('.part') !== -1) parts.push(dirName + '/' + list[i]);
          }
        } catch (e) {}
      });
      return parts;
    """)

    op_items = prewarm_state["report"]["cache"]["items"]
    op_record = next(it for it in op_items if it["id"] == "opening-cg-1349")
    assert op_record["source"] == "download" and op_record["cacheStatus"] == "saved", f"Expected OP cold download/saved: {op_record}"
    assert leftover_parts == [], f"Leftover .part files found: {leftover_parts}"

    model_reqs = roam_ready["report"]["modelRequests"]
    cath_req = next(r for r in model_reqs if r["id"] == "saint-samuel-cathedral")
    assert cath_req["source"] == "cache" and cath_req["cacheStatus"] == "hit", f"Expected prewarmed cathedral cache hit in roam: {cath_req}"

    report["stages"]["stage1_coldStartAndPrewarm"] = {
        "opStackLen": op_playing["stackLen"],
        "opRecord": op_record,
        "prewarmItemsAtSkip": op_items,
        "leftoverParts": leftover_parts,
        "roamStackLen": roam_ready["stackLen"],
        "roamModelRequests": [
            {"id": r["id"], "source": r.get("source"), "cacheStatus": r.get("cacheStatus"), "elapsedMs": r.get("elapsedMs")}
            for r in model_reqs
        ],
    }

    # ------------------------------------------------------------------
    # Stage 2: Pre-7 locked door & Post-7 altar proximity trigger
    # ------------------------------------------------------------------
    altar_checks = ev("""
      var pages = getCurrentPages();
      var p = pages[pages.length - 1];
      var rt = p.preview.runtime;
      var ctrl = rt.controller;

      // Pre-7 check: locked door, nearAltar must be false
      var pre7 = rt.cathedral.report();
      ctrl.position.set(0, 0.8, -46.5);
      rt.tick(0.016);
      var pre7After = rt.cathedral.report();

      // Unlock cathedral (post-7 state)
      rt.cathedral.setDoorMode('always-open');
      rt.cathedral.setAllStarLightsNormalized(1.0);
      ctrl.position.set(0, 1.12, -70.0);
      ctrl.yaw = 0;
      ctrl.heading = Math.PI;
      ctrl.pitch = 0.08;
      rt.tick(0.016);
      rt.render(p.preview.renderer);
      var atAltar = {
        cathedral: rt.cathedral.report(),
        pageData: { insideCathedral: p.data.insideCathedral, nearAltar: p.data.nearAltar, endingTransitioning: p.data.endingTransitioning },
        pos: ctrl.position.toArray()
      };
      return { pre7: pre7, pre7After: pre7After, atAltar: atAltar };
    """)
    assert altar_checks["pre7"]["doorMode"] == "locked"
    assert altar_checks["pre7"]["nearAltar"] is False
    assert altar_checks["atAltar"]["cathedral"]["insideCathedral"] is True
    assert altar_checks["atAltar"]["cathedral"]["nearAltar"] is True
    assert altar_checks["atAltar"]["pageData"]["nearAltar"] is True

    time.sleep(0.5)
    report["screenshots"]["altarPrompt"] = shot("cg-02-altar-prompt.jpg")

    # Walk away (> 3.8m from z=-72.2 -> z=-67.5) and verify nearAltar hides
    away_check = ev("""
      var pages = getCurrentPages();
      var p = pages[pages.length - 1];
      var rt = p.preview.runtime;
      rt.controller.position.set(0, 0.8, -67.5);
      rt.tick(0.016);
      return {
        cathedralNearAltar: rt.cathedral.report().nearAltar,
        pageNearAltar: p.data.nearAltar
      };
    """)
    assert away_check["cathedralNearAltar"] is False
    assert away_check["pageNearAltar"] is False

    # Return to altar and trigger Ending CG via onAltarTap()
    ev("""
      var pages = getCurrentPages();
      var p = pages[pages.length - 1];
      var rt = p.preview.runtime;
      rt.controller.position.set(0, 1.12, -70.0);
      rt.tick(0.016);
      p.onAltarTap();
      return { endingTransitioning: p.data.endingTransitioning };
    """)

    # ------------------------------------------------------------------
    # Stage 3: Ending CG playback -> ending-still -> 「留在梦中」 returns to altar
    # ------------------------------------------------------------------
    ending_playing = wait_page_state("""
      var pages = getCurrentPages();
      var p = pages[pages.length - 1];
      if (!p || p.route !== 'sub-pack-2/cg/index' || !p.report) return {route: p && p.route};
      var r = p.report();
      if (r.phase === 'error') throw new Error('Ending load error: ' + r.errorText);
      return {
        __ok: r.mode === 'ending' && r.phase === 'playing' && r.showSkip === true,
        stackLen: pages.length,
        report: r
      };
    """, max_wait=90.0, poll=0.8)

    report["screenshots"]["endingPlaying"] = shot("cg-03-ending-playing.jpg")

    # Skip Ending -> ending-still
    ev("""
      var pages = getCurrentPages();
      var p = pages[pages.length - 1];
      p.onSkipTap();
      return { phase: p.data.phase };
    """)
    ending_still = wait_page_state("""
      var pages = getCurrentPages();
      var p = pages[pages.length - 1];
      if (!p || !p.report) return {route: p && p.route};
      var r = p.report();
      return { __ok: r.mode === 'ending' && r.phase === 'ending-still', report: r };
    """, max_wait=15.0, poll=0.3)
    time.sleep(0.7)
    report["screenshots"]["endingStill"] = shot("cg-04-ending-still.jpg")

    # Click 「留在梦中」 -> navigateBack to roam at exact altar position
    ev("""
      var pages = getCurrentPages();
      var p = pages[pages.length - 1];
      p.onStayInDream();
      return { ok: true };
    """)
    returned_roam = wait_page_state("""
      var pages = getCurrentPages();
      var p = pages[pages.length - 1];
      if (!p || p.route !== 'sub-pack-2/roam/index' || !p.preview) return {route: p && p.route};
      var rep = p.preview.report();
      return {
        __ok: rep.ready === true && rep.visible === true && p.data.endingTransitioning === false,
        stackLen: pages.length,
        pageData: { nearAltar: p.data.nearAltar, endingTransitioning: p.data.endingTransitioning },
        pos: rep.position,
        cathedral: rep.cathedral
      };
    """, max_wait=20.0, poll=0.4)
    assert abs(returned_roam["pos"][2] - (-70.0)) < 0.25, f"Expected preserved altar pos, got {returned_roam['pos']}"
    assert returned_roam["pageData"]["nearAltar"] is True
    time.sleep(0.5)
    report["screenshots"]["returnedToAltar"] = shot("cg-05-returned-to-altar.jpg")

    # ------------------------------------------------------------------
    # Stage 4: Warm cache Ending hit -> 「再入旧梦」 reLaunch OP -> 「返回作品集」 reLaunch homepage
    # ------------------------------------------------------------------
    ev("""
      var pages = getCurrentPages();
      var p = pages[pages.length - 1];
      p.onAltarTap();
      return { ok: true };
    """)
    ending_warm = wait_page_state("""
      var pages = getCurrentPages();
      var p = pages[pages.length - 1];
      if (!p || p.route !== 'sub-pack-2/cg/index' || !p.report) return {route: p && p.route};
      var r = p.report();
      return { __ok: r.mode === 'ending' && r.phase === 'playing', report: r };
    """, max_wait=30.0, poll=0.4)
    ending_warm_rec = next(it for it in ending_warm["report"]["cache"]["items"] if it["id"] == "ending-cg-1349")
    assert ending_warm_rec["source"] == "cache" and ending_warm_rec["cacheStatus"] == "hit", f"Expected Ending warm hit: {ending_warm_rec}"

    # Skip to ending-still then tap 「再入旧梦」 -> reLaunch sub-pack-2/cg/index (OP warm hit)
    ev("""
      var pages = getCurrentPages();
      var p = pages[pages.length - 1];
      p.onSkipTap();
      return { phase: p.data.phase };
    """)
    time.sleep(0.4)
    ev("""
      var pages = getCurrentPages();
      var p = pages[pages.length - 1];
      p.onReenterDream();
      return { ok: true };
    """)
    op_warm = wait_page_state("""
      var pages = getCurrentPages();
      var p = pages[pages.length - 1];
      if (!p || p.route !== 'sub-pack-2/cg/index' || !p.report) return {route: p && p.route};
      var r = p.report();
      return { __ok: r.mode === 'opening' && r.phase === 'playing', stackLen: pages.length, report: r };
    """, max_wait=30.0, poll=0.4)
    op_warm_rec = next(it for it in op_warm["report"]["cache"]["items"] if it["id"] == "opening-cg-1349")
    assert op_warm_rec["source"] == "cache" and op_warm_rec["cacheStatus"] == "hit", f"Expected OP warm hit: {op_warm_rec}"

    # Open standalone ending-still (no underlying WebGL canvas layer in DevTools) to visually verify
    # pure-black still + top-left 「返回作品集」, then tap 「返回作品集」 -> reLaunch back to pages/index/index
    ev("""
      wx.reLaunch({ url: '/sub-pack-2/cg/index?mode=ending' });
      return { ok: true };
    """)
    ending_standalone = wait_page_state("""
      var pages = getCurrentPages();
      var p = pages[pages.length - 1];
      if (!p || p.route !== 'sub-pack-2/cg/index' || !p.report) return {route: p && p.route};
      var r = p.report();
      return { __ok: r.mode === 'ending' && r.phase === 'playing', stackLen: pages.length, report: r };
    """, max_wait=30.0, poll=0.4)
    ev("""
      var pages = getCurrentPages();
      var p = pages[pages.length - 1];
      p.onSkipTap();
      return { phase: p.data.phase };
    """)
    wait_page_state("""
      var pages = getCurrentPages();
      var p = pages[pages.length - 1];
      if (!p || !p.report) return {route: p && p.route};
      var r = p.report();
      return { __ok: r.mode === 'ending' && r.phase === 'ending-still', report: r };
    """, max_wait=15.0, poll=0.3)
    time.sleep(0.7)
    report["screenshots"]["endingStillStandalone"] = shot("cg-04-ending-still-standalone.jpg")

    # Tap 「返回作品集」 -> reLaunch back to pages/index/index
    ev("""
      var pages = getCurrentPages();
      var p = pages[pages.length - 1];
      p.onReturnPortfolio();
      return { ok: true };
    """)
    returned_portfolio = wait_page_state("""
      var pages = getCurrentPages();
      var p = pages[pages.length - 1];
      if (!p || p.route !== 'pages/index/index' || !p.report) return {route: p && p.route};
      var r = p.report();
      return { __ok: r.page === 'portfolio' && pages.length === 1, stackLen: pages.length, report: r };
    """, max_wait=20.0, poll=0.4)

    report["stages"]["stage2_altarTrigger"] = {
        "pre7DoorMode": altar_checks["pre7"]["doorMode"],
        "pre7NearAltar": altar_checks["pre7"]["nearAltar"],
        "atAltarNearAltar": altar_checks["atAltar"]["cathedral"]["nearAltar"],
        "awayNearAltar": away_check["cathedralNearAltar"],
    }
    report["stages"]["stage3_endingAndStayInDream"] = {
        "endingFirstRecord": next(it for it in ending_playing["report"]["cache"]["items"] if it["id"] == "ending-cg-1349"),
        "endingStillPhase": ending_still["report"]["phase"],
        "returnedPos": returned_roam["pos"],
        "returnedNearAltar": returned_roam["pageData"]["nearAltar"],
    }
    report["stages"]["stage4_warmCacheReenterAndPortfolioReturn"] = {
        "endingWarmRecord": ending_warm_rec,
        "opWarmRecord": op_warm_rec,
        "relaunchOpStackLen": op_warm["stackLen"],
        "endingStandaloneStackLen": ending_standalone["stackLen"],
        "returnedPortfolioStackLen": returned_portfolio["stackLen"],
        "returnedPortfolioReport": returned_portfolio["report"],
    }

    REPORT_PATH.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"ALL 5 WECHAT SIMULATOR STAGES PASSED -> {REPORT_PATH}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
