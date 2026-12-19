import test from "node:test";
import assert from "node:assert/strict";
import { alphaToImageData, softenPersonConfidence } from "../segmentation.js";

test("person confidence becomes a soft foreground alpha", () => {
  const alpha = softenPersonConfidence(new Float32Array([0, 0.18, 0.39, 0.6, 1]));
  assert.equal(alpha[0], 0);
  assert.equal(alpha[1], 0);
  assert.ok(alpha[2] > 0.45 && alpha[2] < 0.55);
  assert.equal(alpha[3], 1);
  assert.equal(alpha[4], 1);
});

test("mask smoothing calms frame-to-frame edge changes", () => {
  const previous = new Float32Array([1, 0.5]);
  const alpha = softenPersonConfidence(new Float32Array([0, 1]), previous);
  assert.ok(alpha[0] > 0 && alpha[0] < 0.3);
  assert.ok(alpha[1] > 0.7 && alpha[1] < 1);
});

test("person alpha can be updated in place without replacing its buffer", () => {
  const buffer = new Float32Array([0.25, 0.75]);
  const result = softenPersonConfidence(new Float32Array([1, 0]), buffer, buffer);
  assert.equal(result, buffer);
  assert.ok(result[0] > 0.7);
  assert.ok(result[1] < 0.3);
});

test("confidence alpha is encoded as an RGBA person mask", () => {
  assert.deepEqual(
    Array.from(alphaToImageData(new Float32Array([0, 0.5]))),
    [255, 255, 255, 0, 255, 255, 255, 128],
  );
});
