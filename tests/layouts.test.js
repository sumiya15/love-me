import test from "node:test";
import assert from "node:assert/strict";
import { BUBBLE_LAYOUTS, createOrganicLayout, SENTENCE_LAYOUTS } from "../layouts.js";

test("organic layouts are stable, irregular, and normalized for both aspects", () => {
  const expected = [
    { layout: SENTENCE_LAYOUTS.landscape, count: 50, seed: 0x51a7e3, spacing: 0.112 },
    { layout: SENTENCE_LAYOUTS.portrait, count: 50, seed: 0x71c84b, spacing: 0.112 },
    { layout: BUBBLE_LAYOUTS.landscape, count: 60, seed: 0x25d4b8, spacing: 0.115 },
    { layout: BUBBLE_LAYOUTS.portrait, count: 60, seed: 0xe9a46d, spacing: 0.115 },
  ];

  for (const { layout, count, seed, spacing } of expected) {
    assert.equal(layout.length, count);
    assert.deepEqual(layout, createOrganicLayout(count, seed, spacing));
    assert.ok(layout.every(({ x, y }) => x >= -0.025 && x <= 1.025 && y >= -0.025 && y <= 1.025));
    assert.ok(layout.some(({ x }) => x < 0) || layout.some(({ y }) => y < 0));
    assert.ok(layout.some(({ x }) => x > 1) || layout.some(({ y }) => y > 1));
    assert.ok(new Set(layout.map(({ x }) => x.toFixed(5))).size > count * 0.95);
    const uniqueY = new Set(layout.map(({ y }) => y.toFixed(5)));
    assert.ok(uniqueY.size > count * 0.95, "positions should not align in repeated rows");
    for (let first = 0; first < layout.length; first += 1) {
      for (let second = first + 1; second < layout.length; second += 1) {
        const distance = Math.hypot(layout[first].x - layout[second].x, layout[first].y - layout[second].y);
        assert.ok(distance >= spacing, "scatter points keep breathing room");
      }
    }
  }
});
