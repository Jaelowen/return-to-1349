import assert from 'node:assert/strict';
import { writeFileSync, unlinkSync } from 'node:fs';
import { build } from 'esbuild';

const output = new URL('../.touch-router-test.mjs', import.meta.url);

await build({
  stdin: {
    contents: `
      export * from './src/hud/hud-layout';
      export * from './src/game/touch-router';
    `,
    resolveDir: new URL('..', import.meta.url).pathname,
  },
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile: output.pathname,
});

const checks = [];
async function test(name, fn) {
  await fn();
  checks.push({ name, passed: true });
  console.log('PASS', name);
}

try {
  const { TouchRouter } = await import(`${output.href}?${Date.now()}`);

  const altarButton = {
    id: 'gaze-altar',
    label: '凝视圣坛',
    rect: { x: 382, y: 342, width: 156, height: 40 },
    style: 'ceremonial',
    hitPad: 10,
  };

  await test('HUD button tap consumes entire fingerId gesture lifecycle and never leaks to ROAM', async () => {
    const roamEvents = [];
    const taps = [];
    const pressHistory = [];

    const router = new TouchRouter({
      getButtons: () => [altarButton],
      isInputBlocked: () => false,
      canForwardToRoam: () => true,
      onButtonPressChange: id => pressHistory.push(id),
      onButtonTap: id => taps.push(id),
      onRoamTouch: (type, payload) => roamEvents.push({ type, payload }),
    });

    const down = { identifier: 10, clientX: 460, clientY: 360 };
    const moveInside = { identifier: 10, clientX: 465, clientY: 362 };
    const upInside = { identifier: 10, clientX: 462, clientY: 360 };

    router.handle('touchstart', { touches: [down], changedTouches: [down] });
    assert.equal(router.capturedCount, 1);
    assert.equal(router.pressedButtonId, 'gaze-altar');

    router.handle('touchmove', { touches: [moveInside], changedTouches: [moveInside] });
    router.handle('touchend', { touches: [], changedTouches: [upInside] });

    assert.equal(roamEvents.length, 0, 'Captured HUD finger must NEVER leak to ROAM');
    assert.deepEqual(taps, ['gaze-altar']);
    assert.deepEqual(pressHistory, ['gaze-altar', null]);
    assert.equal(router.capturedCount, 0);
  });

  await test('Sliding finger off captured HUD button cancels tap and still never leaks drag to ROAM camera', async () => {
    const roamEvents = [];
    const taps = [];

    const router = new TouchRouter({
      getButtons: () => [altarButton],
      isInputBlocked: () => false,
      canForwardToRoam: () => true,
      onButtonPressChange: () => {},
      onButtonTap: id => taps.push(id),
      onRoamTouch: (type, payload) => roamEvents.push({ type, payload }),
    });

    const down = { identifier: 21, clientX: 460, clientY: 360 };
    const dragFar = { identifier: 21, clientX: 700, clientY: 180 };

    router.handle('touchstart', { touches: [down], changedTouches: [down] });
    router.handle('touchmove', { touches: [dragFar], changedTouches: [dragFar] });
    assert.equal(router.pressedButtonId, null);
    router.handle('touchend', { touches: [], changedTouches: [dragFar] });

    assert.equal(roamEvents.length, 0, 'Dragging off a captured HUD button must never rotate 3D camera');
    assert.equal(taps.length, 0, 'Releasing outside button must cancel tap');
    assert.equal(router.capturedCount, 0);
  });

  await test('Multi-touch isolates HUD finger while keeping active ROAM joystick finger uninterrupted', async () => {
    const roamEvents = [];
    const taps = [];

    const router = new TouchRouter({
      getButtons: () => [altarButton],
      isInputBlocked: () => false,
      canForwardToRoam: () => true,
      onButtonPressChange: () => {},
      onButtonTap: id => taps.push(id),
      onRoamTouch: (type, payload) => roamEvents.push({ type, payload }),
    });

    const joyStart = { identifier: 1, clientX: 110, clientY: 300 };
    const btnStart = { identifier: 2, clientX: 460, clientY: 360 };
    const joyMove = { identifier: 1, clientX: 150, clientY: 280 };

    router.handle('touchstart', { touches: [joyStart], changedTouches: [joyStart] });
    router.handle('touchstart', { touches: [joyStart, btnStart], changedTouches: [btnStart] });
    router.handle('touchmove', { touches: [joyMove, btnStart], changedTouches: [joyMove] });
    router.handle('touchend', { touches: [joyMove], changedTouches: [btnStart] });

    // ROAM must see only finger 1, never finger 2
    assert.equal(roamEvents.length, 2);
    assert.equal(roamEvents[0].type, 'touchstart');
    assert.deepEqual(roamEvents[0].payload.changedTouches.map(t => t.identifier), [1]);
    assert.equal(roamEvents[1].type, 'touchmove');
    assert.deepEqual(roamEvents[1].payload.touches.map(t => t.identifier), [1]);
    assert.deepEqual(taps, ['gaze-altar']);
  });

  await test('Input blocking during fade/loading ignores all touches and resets pressed state', async () => {
    let blocked = false;
    const roamEvents = [];
    const taps = [];

    const router = new TouchRouter({
      getButtons: () => [altarButton],
      isInputBlocked: () => blocked,
      canForwardToRoam: () => true,
      onButtonPressChange: () => {},
      onButtonTap: id => taps.push(id),
      onRoamTouch: (type, payload) => roamEvents.push({ type, payload }),
    });

    const down = { identifier: 3, clientX: 460, clientY: 360 };
    router.handle('touchstart', { touches: [down], changedTouches: [down] });
    assert.equal(router.capturedCount, 1);

    blocked = true;
    router.handle('touchend', { touches: [], changedTouches: [down] });
    assert.equal(router.capturedCount, 0);
    assert.equal(router.pressedButtonId, null);
    assert.equal(taps.length, 0);
    assert.equal(roamEvents.length, 0);
  });

  await test('Non-button tap in non-ROAM state triggers onBackgroundTap without forwarding to ROAM', async () => {
    const bgTaps = [];
    const roamEvents = [];
    const skipBtn = {
      id: 'skip',
      label: '跳过',
      rect: { x: 24, y: 20, width: 86, height: 32 },
      style: 'subtle',
      hitPad: 10,
    };

    const router = new TouchRouter({
      getButtons: () => [skipBtn],
      isInputBlocked: () => false,
      canForwardToRoam: () => false,
      onButtonPressChange: () => {},
      onButtonTap: () => {},
      onBackgroundTap: (x, y) => bgTaps.push({ x, y }),
      onRoamTouch: (type, payload) => roamEvents.push({ type, payload }),
    });

    const mid = { identifier: 7, clientX: 450, clientY: 200 };
    router.handle('touchstart', { touches: [mid], changedTouches: [mid] });
    assert.deepEqual(bgTaps, [{ x: 450, y: 200 }]);
    assert.equal(roamEvents.length, 0);
  });

  writeFileSync(
    new URL('../validation/touch-router-logic.json', import.meta.url),
    `${JSON.stringify({ testedAt: new Date().toISOString(), total: checks.length, checks }, null, 2)}\n`,
  );
  console.log(`ALL ${checks.length}/${checks.length} PASS`);
} finally {
  unlinkSync(output);
}
