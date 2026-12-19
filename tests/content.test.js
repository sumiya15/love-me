import test from "node:test";
import assert from "node:assert/strict";
import { CHAT_MESSAGES, LOVE_SENTENCES } from "../content.js";

test("effect three provides fifty distinct sentences", () => {
  assert.equal(LOVE_SENTENCES.length, 50);
  assert.equal(new Set(LOVE_SENTENCES).size, 50);
});

test("effect four provides sixty distinct messages", () => {
  assert.equal(CHAT_MESSAGES.length, 60);
  assert.equal(new Set(CHAT_MESSAGES).size, 60);
});
