import test from "node:test";
import assert from "node:assert/strict";
import { createGestureDetector, isOpenPalm, nextEffect } from "../swipe.js";

function handAt(centerX, open = true) {
  const landmarks = Array.from({ length: 21 }, () => ({ x: centerX, y: 0.5 }));
  landmarks[0] = { x: centerX, y: 0.84 };
  const fingers = [
    { mcp: 5, pip: 6, dip: 7, tip: 8, x: -0.13 },
    { mcp: 9, pip: 10, dip: 11, tip: 12, x: -0.04 },
    { mcp: 13, pip: 14, dip: 15, tip: 16, x: 0.05 },
    { mcp: 17, pip: 18, dip: 19, tip: 20, x: 0.14 },
  ];
  for (const finger of fingers) {
    landmarks[finger.mcp] = { x: centerX + finger.x, y: 0.61 };
    landmarks[finger.pip] = { x: centerX + finger.x, y: 0.44 };
    landmarks[finger.dip] = { x: centerX + finger.x, y: open ? 0.28 : 0.57 };
    landmarks[finger.tip] = { x: centerX + finger.x, y: open ? 0.13 : 0.58 };
  }
  return landmarks;
}

function showPalm(detector, x = 0.25, startTime = 0) {
  for (let frame = 0; frame < 4; frame += 1) {
    detector.update(handAt(x), startTime + frame * 100);
  }
  return startTime + 300;
}

function sweep(detector, from, to, startTime, duration = 800) {
  const frames = Math.round(duration / 100);
  for (let frame = 1; frame <= frames; frame += 1) {
    detector.update(handAt(from + ((to - from) * frame) / frames), startTime + frame * 100);
  }
}

test("requires a held open palm to reveal effect one, and ignores a closed fist", () => {
  assert.equal(isOpenPalm(handAt(0.5)), true);
  assert.equal(isOpenPalm(handAt(0.5, false)), false);

  let starts = 0;
  let waves = 0;
  const detector = createGestureDetector({
    onOpenPalm: () => starts++,
    onWave: () => waves++,
  });
  for (let frame = 0; frame < 8; frame += 1) detector.update(handAt(0.5, false), frame * 100);
  assert.equal(starts, 0);

  showPalm(detector, 0.5, 800);
  assert.equal(starts, 1);
  assert.equal(waves, 0);
  const time = showPalm(detector, 0.5, 1400);
  assert.equal(starts, 1);
  assert.equal(waves, 0);

  sweep(detector, 0.5, 0.8, time);
  assert.equal(waves, 1);
});

test("one open-hand wave advances once in either direction", () => {
  const waves = [];
  const detector = createGestureDetector({ onWave: (wave) => waves.push(wave) });
  let time = showPalm(detector);

  sweep(detector, 0.25, 0.72, time);
  assert.equal(waves.length, 1);
  assert.equal(waves[0].direction, 1);

  sweep(detector, 0.72, 0.25, time + 900);
  assert.equal(waves.length, 1, "the same wave must not immediately trigger a second scene");
});

test("holding a hand or drifting slowly does not count as a wave", () => {
  const waves = [];
  const detector = createGestureDetector({ onWave: (wave) => waves.push(wave) });
  const shownAt = showPalm(detector, 0.5);
  for (let time = shownAt + 100; time <= shownAt + 800; time += 100) detector.update(handAt(0.5), time);
  for (let frame = 1; frame <= 10; frame += 1) {
    detector.update(handAt(0.5 + frame * 0.01), shownAt + 800 + frame * 100);
  }
  assert.equal(waves.length, 0);
});

test("detects a deliberate slow sweep despite one missed open-palm frame", () => {
  const waves = [];
  const detector = createGestureDetector({ onWave: (wave) => waves.push(wave) });
  const startTime = showPalm(detector, 0.25);

  for (let frame = 1; frame <= 14; frame += 1) {
    const x = 0.25 + (0.28 * frame) / 14;
    detector.update(handAt(x, frame !== 7), startTime + frame * 100);
  }

  assert.equal(waves.length, 1);
});

test("requires a stationary reset and cooldown before another wave", () => {
  const waves = [];
  const detector = createGestureDetector({ onWave: (wave) => waves.push(wave) });
  const shownAt = showPalm(detector);
  sweep(detector, 0.25, 0.72, shownAt);
  assert.equal(waves.length, 1);
  const firstWaveAt = waves[0].time;

  for (let time = firstWaveAt + 100; time <= firstWaveAt + 1200; time += 100) {
    detector.update(handAt(0.72), time);
  }
  sweep(detector, 0.72, 0.25, firstWaveAt + 1300);
  assert.equal(waves.length, 2);
  assert.equal(waves[1].direction, -1);
});

test("a held open palm reveals effect one; a long vertical lift is not a wave", () => {
  let starts = 0;
  let waves = 0;
  const detector = createGestureDetector({
    onOpenPalm: () => starts++,
    onWave: () => waves++,
  });
  let time = showPalm(detector, 0.4);
  for (let frame = 1; frame <= 8; frame += 1) {
    const landmarks = handAt(0.4);
    for (const point of landmarks) point.y -= frame * 0.035;
    detector.update(landmarks, time + frame * 100);
  }
  assert.equal(starts, 1);
  assert.equal(waves, 0);
});

test("the scene order loops from effect four back to one", () => {
  let effect = 0;
  const sequence = [];
  const detector = createGestureDetector({
    onOpenPalm: () => {
      effect = nextEffect(effect);
      sequence.push(effect);
    },
    onWave: () => {
      effect = nextEffect(effect);
      sequence.push(effect);
    },
  });
  let time = showPalm(detector, 0.25);
  assert.equal(effect, 1);

  for (const [from, to] of [
    [0.25, 0.72], [0.72, 0.25], [0.25, 0.72], [0.72, 0.25],
    [0.25, 0.72], [0.72, 0.25], [0.25, 0.72], [0.72, 0.25],
  ]) {
    const previousLength = sequence.length;
    sweep(detector, from, to, time);
    assert.equal(sequence.length, previousLength + 1);
    const waveEnd = time + 800;
    for (let resetTime = waveEnd + 100; resetTime <= waveEnd + 1100; resetTime += 100) {
      detector.update(handAt(to), resetTime);
    }
    time = waveEnd + 1200;
  }
  assert.deepEqual(sequence, [1, 2, 3, 4, 1, 2, 3, 4, 1]);
});
