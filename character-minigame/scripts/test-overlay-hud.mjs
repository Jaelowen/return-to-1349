import assert from 'node:assert/strict';
import { writeFileSync, unlinkSync } from 'node:fs';
import { build } from 'esbuild';

const output = new URL('../.overlay-hud-test.mjs', import.meta.url);

await build({
  stdin: {
    contents: `
      export * from './src/hud/hud-layout';
      export * from './src/hud/overlay-hud';
    `,
    resolveDir: new URL('..', import.meta.url).pathname,
  },
  bundle: true,
  platform: 'node',
  format: 'esm',
  external: ['three'],
  outfile: output.pathname,
});

const checks = [];
async function test(name, fn) {
  await fn();
  checks.push({ name, passed: true });
  console.log('PASS', name);
}

function makeMockCanvas(w, h) {
  const ops = [];
  const ctx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    save: () => ops.push(['save']),
    restore: () => ops.push(['restore']),
    setTransform: () => ops.push(['setTransform']),
    scale: () => ops.push(['scale']),
    clearRect: (...a) => ops.push(['clearRect', ...a]),
    fillRect: (...a) => ops.push(['fillRect', ...a]),
    beginPath: () => ops.push(['beginPath']),
    moveTo: () => {},
    lineTo: () => {},
    quadraticCurveTo: () => {},
    closePath: () => {},
    fill: () => ops.push(['fill']),
    stroke: () => ops.push(['stroke']),
    fillText: (text, x, y) => ops.push(['fillText', text, x, y]),
    measureText: text => ({ width: String(text).length * 10 }),
    drawImage: (...a) => ops.push(['drawImage', ...a]),
  };
  return {
    width: w,
    height: h,
    ops,
    getContext(type) {
      assert.equal(type, '2d');
      return ctx;
    },
  };
}

function makeMockRenderer() {
  const rendered = [];
  return {
    autoClear: true,
    rendered,
    setRenderTarget() {},
    clearDepth() {},
    render(scene, camera) {
      rendered.push({ scene, camera });
    },
  };
}

try {
  const { OverlayHud, HUD_COPY, hitTestHudButtons } = await import(`${output.href}?${Date.now()}`);

  await test('OverlayHud draws strictly on demand and updates fadeAlpha with zero 2D canvas redraws', async () => {
    let createdCanvas = null;
    let createdLogo = null;
    const hud = new OverlayHud({
      width: 920,
      height: 412,
      pixelRatio: 1.5,
      createOffscreen2DCanvas: (w, h) => {
        createdCanvas = makeMockCanvas(w, h);
        return createdCanvas;
      },
      createLogoImage: () => {
        createdLogo = { src: '', width: 480, height: 81, onload: null, onerror: null };
        return createdLogo;
      },
    });
    const renderer = makeMockRenderer();

    hud.setState({
      mode: 'LOADING',
      loadingTitle: HUD_COPY.loadingOpeningTitle,
      loadingDetail: HUD_COPY.loadingOpeningDetail,
      loadingPercent: 42,
    });
    hud.render(renderer);
    assert.equal(hud.totalRedraws, 1);

    // Repeating render with identical state must not redraw
    for (let i = 0; i < 10; i++) hud.render(renderer);
    assert.equal(hud.totalRedraws, 1);

    // Updating fade veil alpha must NOT redraw the 2D canvas
    hud.setFadeAlpha(0.5);
    hud.render(renderer);
    hud.setFadeAlpha(1.0);
    hud.render(renderer);
    assert.equal(hud.totalRedraws, 1);
    assert.equal(hud.currentFadeAlpha, 1);

    // Changing loading percentage triggers exactly one redraw
    hud.setState({ loadingPercent: 68 });
    hud.render(renderer);
    assert.equal(hud.totalRedraws, 2);

    // Resize updates backing dimensions and triggers redraw
    hud.resize(844, 390, 1.5);
    hud.render(renderer);
    assert.equal(hud.totalRedraws, 3);
    assert.equal(createdCanvas.width, Math.round(844 * 1.5));
    assert.equal(createdCanvas.height, Math.round(390 * 1.5));

    hud.dispose();
  });

  await test('CG_PLAYING & CG_ERROR layouts expose exact top-left skip, tap-continue, and retry/skip buttons', async () => {
    const hud = new OverlayHud({
      width: 920,
      height: 412,
      createOffscreen2DCanvas: makeMockCanvas,
      createLogoImage: () => ({ src: '', width: 0, height: 0 }),
    });

    hud.setState({ mode: 'CG_PLAYING', showSkip: true, showTapContinue: false });
    assert.deepEqual(hud.buttons.map(b => b.id), ['skip']);
    const skip = hud.buttons[0];
    assert.equal(skip.rect.x, 24);
    assert.equal(skip.rect.y, 20);
    assert.ok(hitTestHudButtons(hud.buttons, skip.rect.x + 10, skip.rect.y + 10)?.id === 'skip');

    hud.setState({ showTapContinue: true });
    assert.deepEqual(hud.buttons.map(b => b.id), ['skip', 'tap-continue']);
    const tap = hud.buttons[1];
    assert.equal(Math.round(tap.rect.x + tap.rect.width * 0.5), 460);

    hud.setState({ mode: 'CG_ERROR', cgErrorMessage: HUD_COPY.cgErrorFallback });
    assert.deepEqual(hud.buttons.map(b => b.id), ['retry-video', 'skip-video-error']);
    const [retry, skipErr] = hud.buttons;
    assert.equal(retry.rect.y, skipErr.rect.y);
    assert.equal(retry.rect.width, skipErr.rect.width);

    hud.dispose();
  });

  await test('ROAM HUD has zero top-left logo, shows bottom-right FPS, and toggles altar button cleanly', async () => {
    const canvas = makeMockCanvas(920, 412);
    const hud = new OverlayHud({
      width: 920,
      height: 412,
      pixelRatio: 1,
      createOffscreen2DCanvas: () => canvas,
      createLogoImage: () => ({ src: '', width: 480, height: 81 }),
    });
    const renderer = makeMockRenderer();

    hud.setState({ mode: 'ROAM', fps: 60, showAltarPrompt: false });
    hud.render(renderer);
    assert.equal(hud.report().hasTopLeftLogoInRoam, false);
    assert.equal(hud.buttons.length, 0);
    assert.ok(!canvas.ops.some(op => op[0] === 'drawImage'), 'ROAM HUD must never draw the Logo image');
    assert.ok(canvas.ops.some(op => op[0] === 'fillText' && op[1] === '60 FPS'));

    hud.setState({ showAltarPrompt: true });
    assert.deepEqual(hud.buttons.map(b => b.id), ['gaze-altar']);
    const altar = hud.buttons[0];
    assert.equal(altar.label, '凝视圣坛');
    assert.equal(Math.round(altar.rect.x + altar.rect.width * 0.5), 460);

    hud.dispose();
  });

  await test('ENDING_STILL draws centered logo, symmetric stay/reenter buttons, and optional return-title only when enabled', async () => {
    const canvas = makeMockCanvas(920, 412);
    let logoImg = null;
    const hud = new OverlayHud({
      width: 920,
      height: 412,
      pixelRatio: 1,
      createOffscreen2DCanvas: () => canvas,
      createLogoImage: () => {
        logoImg = { src: '', width: 480, height: 81, onload: null, onerror: null };
        return logoImg;
      },
    });
    const renderer = makeMockRenderer();

    assert.equal(logoImg.src, 'static/return-to-1349-logo.png');
    logoImg.onload?.();

    hud.setState({ mode: 'ENDING_STILL', showReturnTitle: false });
    hud.render(renderer);

    assert.deepEqual(hud.buttons.map(b => b.id), ['stay-dream', 'reenter-dream']);
    const [stay, reenter] = hud.buttons;
    assert.equal(stay.rect.y, reenter.rect.y);
    assert.equal(stay.rect.width, reenter.rect.width);
    const midpoint = (stay.rect.x + reenter.rect.x + reenter.rect.width) * 0.5;
    assert.equal(Math.round(midpoint), 460);
    assert.ok(canvas.ops.some(op => op[0] === 'drawImage'), 'ENDING_STILL must draw the loaded Logo PNG');

    hud.setState({ showReturnTitle: true });
    assert.deepEqual(hud.buttons.map(b => b.id), ['stay-dream', 'reenter-dream', 'return-title']);

    hud.dispose();
  });

  await test('OverlayHud material enforces transparent orthographic HUD flags (depthTest=false, depthWrite=false, toneMapped=false)', async () => {
    const hud = new OverlayHud({
      width: 844,
      height: 390,
      createOffscreen2DCanvas: makeMockCanvas,
      createLogoImage: () => ({ src: '', width: 480, height: 81 }),
    });
    const renderer = makeMockRenderer();
    hud.setState({ mode: 'ROAM', fps: 58, showAltarPrompt: true });
    hud.render(renderer);
    assert.equal(renderer.rendered.length, 1);
    const scene = renderer.rendered[0].scene;
    for (const child of scene.children) {
      assert.equal(child.material.transparent, true);
      assert.equal(child.material.depthTest, false);
      assert.equal(child.material.depthWrite, false);
      assert.equal(child.material.toneMapped, false);
    }
    hud.dispose();
  });

  writeFileSync(
    new URL('../validation/overlay-hud-logic.json', import.meta.url),
    `${JSON.stringify({ testedAt: new Date().toISOString(), total: checks.length, checks }, null, 2)}\n`,
  );
  console.log(`ALL ${checks.length}/${checks.length} PASS`);
} finally {
  unlinkSync(output);
}
