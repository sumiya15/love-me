import { CHAT_MESSAGES, LOVE_SENTENCES } from "./content.js";

export function createOrganicLayout(count, seed, spacing = 0.095) {
  let state = seed >>> 0;
  const random = () => {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
  const points = [];
  const edgeBleed = 0.025;
  const maxAttempts = count * 1800;

  for (let attempt = 0; points.length < count && attempt < maxAttempts; attempt += 1) {
    const point = {
      x: random() * (1 + edgeBleed * 2) - edgeBleed,
      y: random() * (1 + edgeBleed * 2) - edgeBleed,
    };
    if (points.some((other) => Math.hypot(point.x - other.x, point.y - other.y) < spacing)) continue;
    point.rotation = (random() - 0.5) * 0.26;
    point.scale = 0.76 + random() * 0.52;
    point.opacity = 0.62 + random() * 0.34;
    point.phase = random() * Math.PI * 2;
    point.depth = random();
    points.push(point);
  }

  for (let attempt = 0; points.length < count; attempt += 1) {
    points.push({
      x: random() * (1 + edgeBleed * 2) - edgeBleed,
      y: random() * (1 + edgeBleed * 2) - edgeBleed,
      rotation: (random() - 0.5) * 0.26,
      scale: 0.76 + random() * 0.52,
      opacity: 0.62 + random() * 0.34,
      phase: random() * Math.PI * 2,
      depth: random(),
      crowded: true,
    });
  }

  return points;
}

export const SENTENCE_LAYOUTS = {
  landscape: createOrganicLayout(LOVE_SENTENCES.length, 0x51a7e3, 0.112),
  portrait: createOrganicLayout(LOVE_SENTENCES.length, 0x71c84b, 0.112),
};

export const BUBBLE_LAYOUTS = {
  landscape: createOrganicLayout(CHAT_MESSAGES.length, 0x25d4b8, 0.115),
  portrait: createOrganicLayout(CHAT_MESSAGES.length, 0xe9a46d, 0.115),
};
