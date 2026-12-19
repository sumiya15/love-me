import { createGestureDetector, nextEffect } from "./swipe.js";
import { softenPersonConfidence } from "./segmentation.js";
import { CHAT_MESSAGES, LOVE_SENTENCES } from "./content.js";
import { BUBBLE_LAYOUTS, SENTENCE_LAYOUTS } from "./layouts.js";

const stage = document.querySelector("#stage");
const context = stage.getContext("2d", { alpha: false });
const camera = document.querySelector("#camera");
const trackerCanvas = document.querySelector("#tracker");
const trackerContext = trackerCanvas.getContext("2d", { willReadFrequently: true });
const foregroundLayer = document.createElement("canvas");
const maskLayer = document.createElement("canvas");
const maskBlurLayer = document.createElement("canvas");
const foregroundContext = foregroundLayer.getContext("2d");
const maskContext = maskLayer.getContext("2d", { willReadFrequently: true });
const maskBlurContext = maskBlurLayer.getContext("2d");

const landing = document.querySelector("#landing");
const booth = document.querySelector("#booth");
const review = document.querySelector("#review");
const startButton = document.querySelector("#start-button");
const startError = document.querySelector("#start-error");
const effectIndicator = document.querySelector("#effect-indicator");
const recordButton = document.querySelector("#record-button");
const recordLabel = document.querySelector("#record-label");
const trackingStatus = document.querySelector("#tracking-status");
const boothMessage = document.querySelector("#booth-message");
const preview = document.querySelector("#recording-preview");
const downloadButton = document.querySelector("#download-button");
const shareButton = document.querySelector("#share-button");
const shareStatus = document.querySelector("#share-status");

const nextLayer = document.createElement("canvas");
const oldLayer = document.createElement("canvas");
const maskSource = document.createElement("canvas");
const nextContext = nextLayer.getContext("2d");
const oldContext = oldLayer.getContext("2d");
const maskSourceContext = maskSource.getContext("2d", { willReadFrequently: true });
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const HAND_INTERVAL_MS = 90;
const SEGMENTATION_INTERVAL_MS = 140;
const performanceDebugEnabled = new URLSearchParams(window.location.search).has("perf-debug");
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const lerp = (from, to, amount) => from + (to - from) * amount;
const easeOut = (value) => 1 - Math.pow(1 - clamp(value, 0, 1), 3);
const performanceSamples = { draw: [], frame: [], hand: [], segmentation: [], mask: [] };
let performanceMeasurementStartedAt = 0;
let performanceFrameCount = 0;
let performanceVideoFrameCount = 0;
let performanceHandFrameCount = 0;
let performanceSegmentationFrameCount = 0;
let performanceLastVideoTime = -1;

function recordPerformanceSample(name, duration) {
  if (!performanceDebugEnabled || !performanceMeasurementStartedAt) return;
  performanceSamples[name].push(duration);
}

function summarizePerformanceSamples(samples) {
  if (!samples.length) return { averageMs: null, p95Ms: null };
  const sorted = [...samples].sort((a, b) => a - b);
  return {
    averageMs: Number((samples.reduce((sum, value) => sum + value, 0) / samples.length).toFixed(2)),
    p95Ms: Number(sorted[Math.min(sorted.length - 1, Math.floor(samples.length * 0.95))].toFixed(2)),
  };
}

function beginPerformanceMeasurement() {
  performanceMeasurementStartedAt = performance.now();
  for (const samples of Object.values(performanceSamples)) samples.length = 0;
  performanceFrameCount = 0;
  performanceVideoFrameCount = 0;
  performanceHandFrameCount = 0;
  performanceSegmentationFrameCount = 0;
  performanceLastVideoTime = -1;
}

function readPerformanceMeasurement() {
  const elapsedMs = Math.max(1, performance.now() - performanceMeasurementStartedAt);
  performanceMeasurementStartedAt = 0;
  return {
    elapsedMs: Math.round(elapsedMs),
    renderFps: Number((performanceFrameCount * 1000 / elapsedMs).toFixed(1)),
    cameraPreviewFps: Number((performanceVideoFrameCount * 1000 / elapsedMs).toFixed(1)),
    renderedFrames: performanceFrameCount,
    handFrames: performanceHandFrameCount,
    segmentationFrames: performanceSegmentationFrameCount,
    draw: summarizePerformanceSamples(performanceSamples.draw),
    frame: summarizePerformanceSamples(performanceSamples.frame),
    hand: summarizePerformanceSamples(performanceSamples.hand),
    segmentation: summarizePerformanceSamples(performanceSamples.segmentation),
    mask: summarizePerformanceSamples(performanceSamples.mask),
  };
}
const loveTranslations = [
  ["Love me", "Latin"], ["Aime-moi", "Latin"], ["Ámame", "Latin"], ["Liebe mich", "Latin"],
  ["Amami", "Latin"], ["Ama-me", "Latin"], ["Quiéreme", "Latin"], ["愛して", "Japanese"],
  ["사랑해", "Korean"], ["爱我", "Chinese"], ["أحبّني", "Arabic"], ["मुझसे प्यार करो", "Devanagari"],
  ["আমাকে ভালোবাসো", "Bengali"], ["Люби меня", "Cyrillic"], ["Кохай мене", "Cyrillic"],
  ["Αγάπα με", "Greek"], ["Beni sev", "Latin"], ["Hou van mij", "Latin"], ["Älska mig", "Latin"],
  ["Elsk meg", "Latin"], ["Rakasta minua", "Latin"], ["Kochaj mnie", "Latin"], ["Miluj mě", "Latin"],
  ["Iubește-mă", "Latin"], ["Szeress", "Latin"], ["Cintai aku", "Latin"], ["Yêu tôi", "Latin"],
  ["รักฉัน", "Thai"], ["אהב/י אותי", "Hebrew"], ["Nipende", "Latin"],
];
const collagePositions = [
  [0.17, 0.21], [0.77, 0.19], [0.83, 0.34], [0.23, 0.56], [0.79, 0.52],
  [0.21, 0.81], [0.49, 0.16], [0.17, 0.38], [0.82, 0.72], [0.49, 0.87],
  [0.08, 0.69], [0.9, 0.87], [0.63, 0.64], [0.34, 0.3], [0.62, 0.78],
  [0.37, 0.72], [0.55, 0.28], [0.11, 0.48], [0.91, 0.44], [0.39, 0.12],
  [0.68, 0.12], [0.46, 0.4], [0.28, 0.91], [0.72, 0.9], [0.05, 0.31],
  [0.95, 0.59], [0.58, 0.72], [0.31, 0.72], [0.66, 0.39], [0.5, 0.55],
];
const loveWords = loveTranslations.map(([text, script], index) => {
  const [x, y] = collagePositions[index];
  return {
    text, script, x, y,
    size: [0.105, 0.063, 0.078, 0.056, 0.104, 0.077, 0.065, 0.082][index % 8],
    color: ["#542b2c", "#7f293b", "#eadac8", "#642c31", "#71303b", "#f0e2d0"][index % 6],
    delay: index * 0.075,
    tilt: Math.sin(index * 2.3) * 0.065,
  };
});

const sentenceColors = ["#8b304b", "#d06f8d", "#e7bd72", "#b8a0dc", "#8dbce3"];
const bubbleBlueColors = ["#318ef4", "#438fe4", "#5ba7f8"];
const sentenceRenderOrder = {
  landscape: SENTENCE_LAYOUTS.landscape.map((_, index) => index)
    .sort((a, b) => SENTENCE_LAYOUTS.landscape[a].depth - SENTENCE_LAYOUTS.landscape[b].depth),
  portrait: SENTENCE_LAYOUTS.portrait.map((_, index) => index)
    .sort((a, b) => SENTENCE_LAYOUTS.portrait[a].depth - SENTENCE_LAYOUTS.portrait[b].depth),
};
const bubbleRenderOrder = {
  landscape: BUBBLE_LAYOUTS.landscape.map((_, index) => index)
    .sort((a, b) => BUBBLE_LAYOUTS.landscape[a].depth - BUBBLE_LAYOUTS.landscape[b].depth),
  portrait: BUBBLE_LAYOUTS.portrait.map((_, index) => index)
    .sort((a, b) => BUBBLE_LAYOUTS.portrait[a].depth - BUBBLE_LAYOUTS.portrait[b].depth),
};
let sentenceLayerCache = null;

let stream = null;
let recorder = null;
let recordedChunks = [];
let recordingUrl = null;
let recordingStream = null;
let isRecording = false;
let returnHomeAfterRecording = false;
let activeEffect = 0;
let effectStartedAt = 0;
let transition = null;
let pendingWave = null;
let handLandmarker = null;
let personSegmenter = null;
let trackerAttempted = false;
let personMaskValid = false;
let previousPersonAlpha = null;
let personMaskImageData = null;
let lastVisionFrame = -1;
let handVisible = false;
let handOpen = false;
let cameraFrame = 0;
let lastDetection = 0;
let lastVideoTime = -1;
let visionTimer = 0;
let running = true;
let statusCopy = "";

const gestureDetector = createGestureDetector({
  onOpenPalm: ({ palm, time }) => revealFirstEffect(palm, time),
  onWave: advanceEffect,
});

function resizeStage() {
  const scale = Math.min(window.devicePixelRatio || 1, 1.5);
  const ratio = Math.min(1, 1920 / Math.max(window.innerWidth * scale, window.innerHeight * scale));
  const width = Math.max(1, Math.round(window.innerWidth * scale * ratio));
  const height = Math.max(1, Math.round(window.innerHeight * scale * ratio));
  for (const canvas of [stage, nextLayer, oldLayer, foregroundLayer, maskLayer]) {
    canvas.width = width;
    canvas.height = height;
  }
  personMaskValid = false;
  previousPersonAlpha = null;
  sentenceLayerCache = null;
  if (stream) {
    recordButton.disabled = true;
  }
}

function coverVideo(targetContext, video, width, height) {
  const sourceWidth = video.videoWidth || video.width;
  const sourceHeight = video.videoHeight || video.height;
  if (!sourceWidth || !sourceHeight) return;
  const scale = Math.max(width / sourceWidth, height / sourceHeight);
  const drawWidth = sourceWidth * scale;
  const drawHeight = sourceHeight * scale;
  targetContext.save();
  targetContext.translate(width, 0);
  targetContext.scale(-1, 1);
  targetContext.drawImage(video, (width - drawWidth) / 2, (height - drawHeight) / 2, drawWidth, drawHeight);
  targetContext.restore();
}

function roundRect(targetContext, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2);
  targetContext.beginPath();
  targetContext.moveTo(x + r, y);
  targetContext.lineTo(x + width - r, y);
  targetContext.arcTo(x + width, y, x + width, y + r, r);
  targetContext.lineTo(x + width, y + height - r);
  targetContext.arcTo(x + width, y + height, x + width - r, y + height, r);
  targetContext.lineTo(x + r, y + height);
  targetContext.arcTo(x, y + height, x, y + height - r, r);
  targetContext.lineTo(x, y + r);
  targetContext.arcTo(x, y, x + r, y, r);
  targetContext.closePath();
}

function drawLoveCollage(targetContext, width, height, age) {
  const unit = Math.min(width, height);
  for (const word of loveWords) {
    const progress = clamp((age - word.delay) / 0.34, 0, 1);
    if (!progress) continue;
    const entrance = easeOut(progress);
    targetContext.save();
    targetContext.translate(word.x * width, word.y * height + (1 - entrance) * unit * 0.035);
    targetContext.rotate(word.tilt);
    targetContext.scale(0.82 + entrance * 0.18, 0.82 + entrance * 0.18);
    targetContext.globalAlpha = entrance * (word.color === "#f0e2d0" ? 0.66 : 0.92);
    targetContext.fillStyle = word.color;
    targetContext.shadowColor = "rgba(36, 16, 20, .5)";
    targetContext.shadowBlur = unit * 0.011;
    const scriptFonts = {
      Arabic: '"Noto Naskh Arabic", serif',
      Bengali: '"Noto Serif Bengali", serif',
      Chinese: '"Noto Serif SC", serif',
      Cyrillic: '"Noto Serif", Georgia, serif',
      Devanagari: '"Noto Serif Devanagari", serif',
      Greek: '"Noto Serif", Georgia, serif',
      Hebrew: '"Noto Serif Hebrew", serif',
      Japanese: '"Noto Serif JP", serif',
      Korean: '"Noto Serif KR", serif',
      Thai: '"Noto Serif Thai", serif',
    };
    const family = scriptFonts[word.script] || '"Bodoni Moda", "GFS Didot", Georgia, serif';
    targetContext.font = `italic 400 ${Math.max(15, unit * word.size)}px ${family}`;
    targetContext.textAlign = "center";
    targetContext.textBaseline = "middle";
    targetContext.fillText(word.text, 0, 0, width * 0.72);
    targetContext.restore();
  }
}

function drawHugeLove(targetContext, width, height) {
  const unit = Math.min(width, height);
  targetContext.save();
  targetContext.fillStyle = "rgba(67, 43, 34, .94)";
  targetContext.shadowColor = "rgba(255, 242, 225, .2)";
  targetContext.shadowBlur = unit * 0.025;
  targetContext.textAlign = "center";
  targetContext.textBaseline = "middle";
  if (height > width * 1.08) {
    const size = Math.min(height * 0.36, width * 1.03);
    targetContext.font = `italic 400 ${size}px "Bodoni Moda", "GFS Didot", Georgia, serif`;
    targetContext.fillText("love", width * 0.5, height * 0.44, width * 1.48);
    targetContext.fillText("me", width * 0.49, height * 0.66, width * 1.2);
  } else {
    const fontSize = Math.min(height * 0.67, width * 0.53);
    targetContext.font = `italic 400 ${fontSize}px "Bodoni Moda", "GFS Didot", Georgia, serif`;
    targetContext.fillText("love me", width * 0.5, height * 0.55, width * 1.65);
  }
  targetContext.restore();
}

function wrapText(targetContext, text, maxWidth) {
  const lines = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    const candidate = line ? `${line} ${word}` : word;
    if (line && targetContext.measureText(candidate).width > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function buildSentenceLayerCache(width, height, layoutName) {
  const unit = Math.min(width, height);
  const layout = SENTENCE_LAYOUTS[layoutName];
  const items = new Array(LOVE_SENTENCES.length);
  const measureContext = document.createElement("canvas").getContext("2d");

  for (const index of sentenceRenderOrder[layoutName]) {
    const placement = layout[index];
    const fontSize = clamp(
      unit * (0.021 + placement.scale * 0.014),
      11,
      Math.min(unit * 0.042, height * 0.1),
    );
    const maxWidth = Math.min(width * 0.34, unit * (0.2 + placement.scale * 0.05));
    const color = sentenceColors[index % sentenceColors.length];
    const font = index % 4 === 1
      ? '"Pinyon Script", "Brush Script MT", cursive'
      : '"Bodoni Moda", "GFS Didot", Georgia, serif';
    measureContext.font = `italic 500 ${fontSize}px ${font}`;
    const lines = wrapText(measureContext, LOVE_SENTENCES[index], maxWidth);
    const lineHeight = fontSize * 1.1;
    const glowPadding = Math.ceil(unit * (0.018 + placement.scale * 0.012) * 2.5);
    const lineWidth = Math.max(...lines.map((line) => measureContext.measureText(line).width));
    const layerWidth = Math.max(1, Math.ceil(lineWidth + glowPadding * 2));
    const layerHeight = Math.max(1, Math.ceil(lines.length * lineHeight + glowPadding * 2));
    const canvas = document.createElement("canvas");
    const sweepCanvas = document.createElement("canvas");
    canvas.width = sweepCanvas.width = layerWidth;
    canvas.height = sweepCanvas.height = layerHeight;
    const textContext = canvas.getContext("2d");
    const sweepContext = sweepCanvas.getContext("2d");
    const firstLineY = layerHeight / 2 - ((lines.length - 1) * lineHeight) / 2;

    for (const [layerContext, textColor, outline, blur, shadowColor] of [
      [textContext, color, "rgba(36, 22, 35, .58)", unit * (0.018 + placement.scale * 0.012), color],
      [sweepContext, "#fff4e8", "rgba(36, 22, 35, .32)", unit * 0.042, "#fff4e8"],
    ]) {
      layerContext.font = `italic 500 ${fontSize}px ${font}`;
      layerContext.textAlign = "center";
      layerContext.textBaseline = "middle";
      layerContext.shadowColor = shadowColor;
      layerContext.shadowBlur = blur;
      layerContext.lineWidth = Math.max(1, fontSize * 0.075);
      layerContext.strokeStyle = outline;
      layerContext.fillStyle = textColor;
      for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
        const y = firstLineY + lineIndex * lineHeight;
        layerContext.strokeText(lines[lineIndex], layerWidth / 2, y);
        layerContext.fillText(lines[lineIndex], layerWidth / 2, y);
      }
    }

    items[index] = {
      placement,
      canvas,
      sweepCanvas,
      width: layerWidth,
      height: layerHeight,
      entranceDelay: index * 0.012 + placement.phase * 0.025,
      sweep: index % 7 === 3,
    };
  }

  return { width, height, layoutName, items };
}

function drawScriptWorld(targetContext, width, height, age) {
  const unit = Math.min(width, height);
  const portrait = height > width * 1.08;
  const layoutName = portrait ? "portrait" : "landscape";
  if (
    !sentenceLayerCache
    || sentenceLayerCache.width !== width
    || sentenceLayerCache.height !== height
    || sentenceLayerCache.layoutName !== layoutName
  ) {
    sentenceLayerCache = buildSentenceLayerCache(width, height, layoutName);
  }

  for (const index of sentenceRenderOrder[layoutName]) {
    const item = sentenceLayerCache.items[index];
    const placement = item.placement;
    const entrance = easeOut(clamp((age - item.entranceDelay) / 0.46, 0, 1));
    if (!entrance) continue;

    const floatX = reducedMotion ? 0 : Math.sin(age * 0.21 + placement.phase) * unit * 0.008;
    const floatY = reducedMotion ? 0 : Math.cos(age * 0.24 + placement.phase * 1.3) * unit * 0.011;
    const centerX = placement.x * width + floatX;
    const centerY = placement.y * height + floatY + (1 - entrance) * unit * 0.025;
    const sway = reducedMotion ? 0 : Math.sin(age * 0.18 + placement.phase) * 0.045;
    const pulse = reducedMotion ? 1 : 0.88 + Math.sin(age * 0.9 + placement.phase) * 0.12;

    targetContext.save();
    targetContext.translate(centerX, centerY);
    targetContext.rotate(placement.rotation + sway);
    targetContext.globalAlpha = entrance * placement.opacity * pulse;
    targetContext.drawImage(item.canvas, -item.width / 2, -item.height / 2);

    if (item.sweep && !reducedMotion) {
      const sweep = (age * 0.12 + placement.phase / (Math.PI * 2)) % 1;
      targetContext.globalAlpha *= 0.38;
      targetContext.drawImage(
        item.sweepCanvas,
        (sweep - 0.5) * item.width * 0.18 - item.width / 2,
        -item.height / 2,
      );
    }
    targetContext.restore();
  }
}

function drawChatBubble(targetContext, text, placement, options) {
  const { age, index, unit, width, height } = options;
  const entranceDelay = index * 0.008 + placement.phase * 0.026;
  const entrance = easeOut(clamp((age - entranceDelay) / 0.42, 0, 1));
  if (!entrance) return;
  const blue = index % 2 === 0;
  const typing = index % 17 === 6;
  const fontSize = clamp(unit * (0.015 + placement.scale * 0.007), 10, unit * 0.024);
  const paddingX = Math.max(7, fontSize * 0.58);
  const paddingY = Math.max(6, fontSize * 0.42);
  targetContext.save();
  targetContext.font = `500 ${fontSize}px "DM Sans", sans-serif`;
  const maxBubbleWidth = Math.min(width * 0.23, unit * (0.22 + placement.scale * 0.02));
  const maxTextWidth = maxBubbleWidth * 0.78 - (typing ? fontSize * 1.35 : 0);
  const lines = wrapText(targetContext, text, maxTextWidth);
  const textWidth = Math.max(...lines.map((line) => targetContext.measureText(line).width));
  const bubbleWidth = Math.min(maxBubbleWidth, Math.max(fontSize * 4.1, textWidth + paddingX * 2 + (typing ? fontSize * 1.25 : 0)));
  const lineHeight = fontSize * 1.13;
  const bubbleHeight = Math.max(fontSize * 1.65, lines.length * lineHeight + paddingY * 2);
  const floatX = reducedMotion ? 0 : Math.sin(age * 0.2 + placement.phase) * unit * 0.008;
  const floatY = reducedMotion ? 0 : Math.cos(age * 0.25 + placement.phase * 1.2) * unit * 0.01;
  const centerX = placement.x * width + floatX;
  const centerY = placement.y * height + floatY + (1 - entrance) * unit * 0.018;
  const left = centerX - bubbleWidth / 2;
  const top = centerY - bubbleHeight / 2;
  const depthOpacity = placement.opacity;
  const radius = Math.min(bubbleHeight * 0.38, fontSize * 1.2);
  const tail = Math.min(fontSize * 0.48, unit * 0.022);

  targetContext.globalAlpha = entrance * depthOpacity;
  targetContext.translate(centerX, centerY);
  targetContext.rotate(placement.rotation + (reducedMotion ? 0 : Math.sin(age * 0.13 + placement.phase) * 0.025));
  targetContext.translate(-centerX, -centerY);
  targetContext.shadowColor = blue ? "rgba(8, 24, 55, .33)" : "rgba(33, 18, 30, .3)";
  targetContext.shadowBlur = unit * (0.009 + placement.scale * 0.005);
  targetContext.shadowOffsetY = unit * 0.004 * placement.scale;
  targetContext.fillStyle = blue ? bubbleBlueColors[index % bubbleBlueColors.length] : "rgba(255, 251, 247, .97)";
  roundRect(targetContext, left, top, bubbleWidth, bubbleHeight, radius);
  targetContext.fill();
  targetContext.beginPath();
  if (blue) {
    targetContext.moveTo(left + radius * 0.55, top + bubbleHeight - 1);
    targetContext.lineTo(left + radius * 0.2, top + bubbleHeight + tail);
    targetContext.lineTo(left + radius * 1.55, top + bubbleHeight - 2);
  } else {
    targetContext.moveTo(left + bubbleWidth - radius * 0.55, top + bubbleHeight - 1);
    targetContext.lineTo(left + bubbleWidth - radius * 0.2, top + bubbleHeight + tail);
    targetContext.lineTo(left + bubbleWidth - radius * 1.55, top + bubbleHeight - 2);
  }
  targetContext.closePath();
  targetContext.fill();

  targetContext.shadowColor = "transparent";
  targetContext.font = `500 ${fontSize}px "DM Sans", sans-serif`;
  targetContext.textAlign = "left";
  targetContext.textBaseline = "middle";
  const textColor = blue ? "#fff" : "#4d4050";
  const textX = left + paddingX;
  const textY = top + bubbleHeight / 2;
  targetContext.fillStyle = textColor;
  const firstLineY = textY - ((lines.length - 1) * lineHeight) / 2;
  lines.forEach((line, lineIndex) => {
    targetContext.fillText(line, textX, firstLineY + lineIndex * lineHeight, bubbleWidth - paddingX * 2);
  });

  if (typing) {
    const dotRadius = Math.max(1.5, fontSize * 0.095);
    const dotGap = dotRadius * 2.7;
    const dotsX = left + bubbleWidth - paddingX - dotGap * 2;
    const pulse = reducedMotion ? 0.75 : 0.45 + (Math.sin(age * 4 + index) + 1) * 0.25;
    targetContext.fillStyle = textColor;
    targetContext.globalAlpha = entrance * depthOpacity * pulse;
    for (let dot = 0; dot < 3; dot += 1) {
      targetContext.beginPath();
      targetContext.arc(dotsX + dot * dotGap, textY + lineHeight * 0.36, dotRadius, 0, Math.PI * 2);
      targetContext.fill();
    }
  }
  targetContext.restore();
}

function drawChatWorld(targetContext, width, height, age) {
  const unit = Math.min(width, height);
  const portrait = height > width * 1.08;
  const layoutName = portrait ? "portrait" : "landscape";
  const layout = BUBBLE_LAYOUTS[layoutName];

  for (const index of bubbleRenderOrder[layoutName]) {
    drawChatBubble(targetContext, CHAT_MESSAGES[index], layout[index], {
      age,
      index,
      unit,
      width,
      height,
    });
  }
}

function drawEffect(targetContext, effect, width, height, age) {
  const startedAt = performanceDebugEnabled ? performance.now() : 0;
  targetContext.clearRect(0, 0, width, height);
  if (effect === 1) drawLoveCollage(targetContext, width, height, age);
  else if (effect === 2) drawHugeLove(targetContext, width, height);
  else if (effect === 3) drawScriptWorld(targetContext, width, height, age);
  else if (effect === 4) drawChatWorld(targetContext, width, height, age);
  if (performanceDebugEnabled) recordPerformanceSample("draw", performance.now() - startedAt);
}

function applyWipeMask(targetContext, direction, boundary, keepOld) {
  const width = stage.width;
  const height = stage.height;
  const softness = Math.max(18, Math.min(width, height) * 0.055);
  const x = boundary * width;
  const gradient = targetContext.createLinearGradient(x - softness, 0, x + softness, 0);
  const revealLeft = direction >= 0;
  const opaqueAtLeft = keepOld ? !revealLeft : revealLeft;
  gradient.addColorStop(0, `rgba(255,255,255,${opaqueAtLeft ? 1 : 0})`);
  gradient.addColorStop(1, `rgba(255,255,255,${opaqueAtLeft ? 0 : 1})`);
  targetContext.globalCompositeOperation = "destination-in";
  targetContext.fillStyle = gradient;
  targetContext.fillRect(0, 0, width, height);
  targetContext.globalCompositeOperation = "source-over";
}

function applyPalmReveal(targetContext, originX, originY, progress) {
  const width = stage.width;
  const height = stage.height;
  const maxRadius = Math.hypot(width, height);
  const radius = Math.max(1, maxRadius * easeOut(progress));
  const feather = Math.min(width, height) * 0.085;
  const x = originX * width;
  const y = originY * height;
  const gradient = targetContext.createRadialGradient(x, y, Math.max(0, radius - feather), x, y, radius + feather);
  gradient.addColorStop(0, "rgba(255,255,255,1)");
  gradient.addColorStop(1, "rgba(255,255,255,0)");
  targetContext.globalCompositeOperation = "destination-in";
  targetContext.fillStyle = gradient;
  targetContext.fillRect(0, 0, width, height);
  targetContext.globalCompositeOperation = "source-over";
}

function drawWipeEdge(boundary, direction) {
  const x = boundary * stage.width;
  const softness = Math.max(18, Math.min(stage.width, stage.height) * 0.055);
  const glow = context.createLinearGradient(x - softness * 1.8, 0, x + softness * 1.8, 0);
  glow.addColorStop(0, "rgba(255,255,255,0)");
  glow.addColorStop(0.5, "rgba(255,246,236,.36)");
  glow.addColorStop(1, "rgba(255,255,255,0)");
  context.save();
  context.globalCompositeOperation = "screen";
  context.fillStyle = glow;
  context.fillRect(x - softness * 1.8, 0, softness * 3.6, stage.height);
  context.fillStyle = direction > 0 ? "#fff7ef" : "#fff";
  context.globalAlpha = 0.45;
  context.fillRect(x - 1, 0, 2, stage.height);
  context.restore();
}

function setTrackingStatus(message, state = "ready") {
  trackingStatus.dataset.state = state;
  if (statusCopy !== message) {
    trackingStatus.lastElementChild.textContent = message;
    statusCopy = message;
  }
}

function setEffectIndicator(effect) {
  effectIndicator.textContent = `${effect} / 4`;
}

function updateBoothMessage() {
  if (activeEffect === 0 && !transition) {
    boothMessage.textContent = "Show an open palm to reveal effect one";
  } else if (transition) {
    boothMessage.textContent = transition.type === "reveal"
      ? "A little love is coming into view"
      : "Your hand is revealing the next scene";
  } else if (activeEffect === 4) {
    boothMessage.textContent = "Wave once more to begin again";
  } else {
    boothMessage.textContent = "Let your hand settle, then wave for the next scene";
  }
}

function finishTransition(now) {
  if (!transition) return;
  const queuedWave = pendingWave;
  activeEffect = transition.to;
  effectStartedAt = now;
  transition = null;
  pendingWave = null;
  setEffectIndicator(activeEffect);
  updateBoothMessage();
  if (queuedWave) advanceEffect(queuedWave);
}

function beginTransition(from, to, options = {}) {
  const now = options.time ?? performance.now();
  const direction = options.direction || 1;
  transition = {
    from,
    to,
    type: options.type || "wipe",
    startedAt: now,
    fromStartedAt: effectStartedAt,
    toStartedAt: now,
    direction,
    originX: options.originX ?? 0.5,
    originY: options.originY ?? 0.5,
    startBoundary: options.startBoundary ?? (direction > 0 ? 0 : 1),
    boundary: options.boundary ?? (direction > 0 ? 0 : 1),
    initialSweepEnd: options.initialSweepEnd ?? null,
    lastHandX: options.lastHandX ?? null,
    lastMotionAt: now,
    trackHand: Boolean(options.trackHand),
    releaseAt: null,
    releaseFrom: null,
  };
  setEffectIndicator(to);
  updateBoothMessage();
}

function revealFirstEffect(palm, time) {
  if (activeEffect !== 0 || transition) return;
  booth.classList.add("is-engaged");
  beginTransition(0, 1, {
    type: "reveal",
    time,
    originX: 1 - palm.x,
    originY: palm.y,
  });
  setTrackingStatus("Hand detected");
}

function advanceEffect(wave) {
  if (!wave) return;
  if (transition) {
    if (!pendingWave) pendingWave = wave;
    return;
  }
  if (activeEffect === 0) {
    revealFirstEffect({ x: wave.endX, y: wave.endY }, wave.time);
    return;
  }
  const from = activeEffect;
  const to = nextEffect(from);
  const now = performance.now();
  const startX = 1 - wave.startX;
  const endX = 1 - wave.endX;
  const direction = Math.sign(endX - startX) || 1;
  beginTransition(from, to, {
    type: "wipe",
    time: now,
    direction,
    startBoundary: startX,
    boundary: startX,
    initialSweepEnd: endX,
    lastHandX: endX,
    trackHand: true,
  });
  setTrackingStatus("Wave detected");
}

function updateTransitionHand(palmX, now) {
  if (!transition?.trackHand || transition.releaseAt !== null) return;
  const screenX = 1 - palmX;
  const movement = (screenX - transition.lastHandX) * transition.direction;
  if (movement > 0.006) {
    transition.boundary = clamp(screenX, 0, 1);
    transition.lastHandX = screenX;
    transition.lastMotionAt = now;
  }
}

function releaseWipe(now) {
  if (transition.releaseAt !== null) return;
  transition.releaseAt = now;
  transition.releaseFrom = transition.boundary;
}

function renderTransition(now) {
  if (!transition) return;
  const width = stage.width;
  const height = stage.height;
  const active = transition;
  const targetAge = Math.max(0, (now - active.toStartedAt) / 1000);
  drawEffect(nextContext, active.to, width, height, targetAge);

  if (active.type === "reveal") {
    const progress = clamp((now - active.startedAt) / 1050, 0, 1);
    applyPalmReveal(nextContext, active.originX, active.originY, progress);
    context.drawImage(nextLayer, 0, 0);
    if (progress >= 1) finishTransition(now);
    return;
  }

  if (active.trackHand) {
    if (active.initialSweepEnd !== null && now - active.startedAt < 190) {
      const progress = clamp((now - active.startedAt) / 190, 0, 1);
      active.boundary = lerp(active.startBoundary, active.initialSweepEnd, easeOut(progress));
    }
    if (active.releaseAt === null && (now - active.lastMotionAt > 260 || now - active.startedAt > 1400)) {
      releaseWipe(now);
    }
    if (active.releaseAt !== null) {
      const progress = clamp((now - active.releaseAt) / 520, 0, 1);
      const edge = active.direction > 0 ? 1 : 0;
      active.boundary = lerp(active.releaseFrom, edge, easeOut(progress));
      if (progress >= 1) finishTransition(now);
    }
  } else {
    const progress = clamp((now - active.startedAt) / 850, 0, 1);
    const edge = active.direction > 0 ? 1 : 0;
    active.boundary = lerp(active.startBoundary, edge, easeOut(progress));
    if (progress >= 1) finishTransition(now);
  }

  if (active.from === 0) {
    applyWipeMask(nextContext, active.direction, active.boundary, false);
    context.drawImage(nextLayer, 0, 0);
  } else {
    drawEffect(oldContext, active.from, width, height, Math.max(0, (now - active.fromStartedAt) / 1000));
    applyWipeMask(oldContext, active.direction, active.boundary, true);
    context.drawImage(nextLayer, 0, 0);
    context.drawImage(oldLayer, 0, 0);
  }
  drawWipeEdge(active.boundary, active.direction);
}

function renderFrame(timestamp) {
  if (!running) return;
  const frameStartedAt = performanceDebugEnabled ? performance.now() : 0;
  const width = stage.width;
  const height = stage.height;
  const now = timestamp || performance.now();
  if (stream && camera.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
    coverVideo(context, camera, width, height);
    if (personMaskValid) {
      if (transition) {
        renderTransition(now);
      } else if (activeEffect > 0) {
        drawEffect(nextContext, activeEffect, width, height, Math.max(0, (now - effectStartedAt) / 1000));
        context.drawImage(nextLayer, 0, 0);
      }
    }
    if (personMaskValid) context.drawImage(foregroundLayer, 0, 0, width, height);
  } else {
    context.fillStyle = "#efe4d5";
    context.fillRect(0, 0, width, height);
  }
  if (performanceDebugEnabled && performanceMeasurementStartedAt) {
    performanceFrameCount += 1;
    if (camera.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && camera.currentTime !== performanceLastVideoTime) {
      performanceVideoFrameCount += 1;
      performanceLastVideoTime = camera.currentTime;
    }
    recordPerformanceSample("frame", performance.now() - frameStartedAt);
  }
  cameraFrame = window.requestAnimationFrame(renderFrame);
}

async function loadHandTracker() {
  if (trackerAttempted || !stream) return;
  trackerAttempted = true;
  setTrackingStatus("Looking for hand", "loading");
  boothMessage.textContent = "Loading person segmentation on this device…";
  try {
    const { FilesetResolver, HandLandmarker, ImageSegmenter } = await import(
      "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs",
    );
    const files = await FilesetResolver.forVisionTasks(
      "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm",
    );
    const segmentationModel =
      "https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite";
    const segmenterOptions = {
      baseOptions: {
        modelAssetPath: segmentationModel,
        delegate: "GPU",
      },
      runningMode: "VIDEO",
      outputCategoryMask: false,
      outputConfidenceMasks: true,
    };
    try {
      personSegmenter = await ImageSegmenter.createFromOptions(files, segmenterOptions);
    } catch (gpuError) {
      console.warn("GPU person segmentation was unavailable; retrying on CPU.", gpuError);
      personSegmenter = await ImageSegmenter.createFromOptions(files, {
        ...segmenterOptions,
        baseOptions: { ...segmenterOptions.baseOptions, delegate: "CPU" },
      });
    }
    const handOptions = {
      baseOptions: {
        modelAssetPath: "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",
        delegate: "GPU",
      },
      runningMode: "VIDEO",
      numHands: 1,
      minHandDetectionConfidence: 0.55,
      minHandPresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    };
    try {
      handLandmarker = await HandLandmarker.createFromOptions(files, handOptions);
    } catch (gpuError) {
      console.warn("GPU hand tracking was unavailable; retrying on CPU.", gpuError);
      handLandmarker = await HandLandmarker.createFromOptions(files, {
        ...handOptions,
        baseOptions: { ...handOptions.baseOptions, delegate: "CPU" },
      });
    }
    lastVideoTime = -1;
    lastVisionFrame = -1;
    boothMessage.textContent = "Show an open palm to reveal effect one; then wave for the next scene";
    startVisionProcessing();
  } catch (error) {
    console.error("Vision models could not start:", error);
    if (!personSegmenter) {
      setTrackingStatus("Person segmentation unavailable", "error");
      boothMessage.textContent = "The foreground cutout could not load. Reload the page and check your connection.";
      recordButton.disabled = true;
      return;
    }
    setTrackingStatus("Gesture tracking unavailable", "error");
    boothMessage.textContent = "Hand tracking could not start. Check your connection and reload to try again.";
    startVisionProcessing();
  }
}

function handleHandResult(landmarks, now) {
  const result = gestureDetector.update(landmarks, now);
  if (!result.handPresent) {
    if (handVisible) {
      handVisible = false;
      handOpen = false;
      setTrackingStatus(result.waitingReset ? "Rearm" : "Looking for hand");
    }
    return;
  }

  handVisible = true;
  setTrackingStatus(result.waitingReset ? "Rearm" : "Hand detected");
  if (result.openPalm !== handOpen) {
    handOpen = result.openPalm;
    if (!handOpen && !result.started && !result.waitingReset) setTrackingStatus("Looking for hand");
  }
  if (result.palm) updateTransitionHand(result.palm.x, now);
  if (result.waved) setTrackingStatus("Wave detected");
  else if (result.waitingReset) setTrackingStatus("Rearm");
}

function updateForegroundMask(mask) {
  const startedAt = performanceDebugEnabled ? performance.now() : 0;
  const maskWidth = mask.width;
  const maskHeight = mask.height;
  const confidence = mask.getAsFloat32Array();
  if (!maskWidth || !maskHeight || confidence.length !== maskWidth * maskHeight) {
    throw new Error("The person segmentation mask had an unexpected size.");
  }
  if (maskSource.width !== maskWidth || maskSource.height !== maskHeight) {
    maskSource.width = maskWidth;
    maskSource.height = maskHeight;
    previousPersonAlpha = null;
  }
  const alpha = softenPersonConfidence(confidence, previousPersonAlpha, previousPersonAlpha);
  previousPersonAlpha = alpha;
  if (!personMaskImageData || personMaskImageData.width !== maskWidth || personMaskImageData.height !== maskHeight) {
    personMaskImageData = maskSourceContext.createImageData(maskWidth, maskHeight);
    maskBlurLayer.width = maskWidth;
    maskBlurLayer.height = maskHeight;
  }
  const pixels = personMaskImageData.data;
  for (let index = 0; index < alpha.length; index += 1) {
    const offset = index * 4;
    pixels[offset] = 255;
    pixels[offset + 1] = 255;
    pixels[offset + 2] = 255;
    pixels[offset + 3] = Math.round(alpha[index] * 255);
  }
  maskSourceContext.putImageData(personMaskImageData, 0, 0);

  const width = stage.width;
  const height = stage.height;
  const foregroundScale = Math.min(
    1,
    (camera.videoWidth || width) / width,
    (camera.videoHeight || height) / height,
  );
  const foregroundWidth = Math.max(1, Math.round(width * foregroundScale));
  const foregroundHeight = Math.max(1, Math.round(height * foregroundScale));
  for (const canvas of [foregroundLayer, maskLayer]) {
    if (canvas.width !== foregroundWidth || canvas.height !== foregroundHeight) {
      canvas.width = foregroundWidth;
      canvas.height = foregroundHeight;
    }
  }
  maskBlurContext.clearRect(0, 0, maskWidth, maskHeight);
  maskBlurContext.save();
  maskBlurContext.filter = `blur(${Math.max(0.75, Math.min(maskWidth, maskHeight) * 0.004)}px)`;
  maskBlurContext.drawImage(maskSource, 0, 0);
  maskBlurContext.restore();
  maskContext.clearRect(0, 0, foregroundWidth, foregroundHeight);
  coverVideo(maskContext, maskBlurLayer, foregroundWidth, foregroundHeight);

  foregroundContext.clearRect(0, 0, foregroundWidth, foregroundHeight);
  coverVideo(foregroundContext, camera, foregroundWidth, foregroundHeight);
  foregroundContext.globalCompositeOperation = "destination-in";
  foregroundContext.drawImage(maskLayer, 0, 0);
  foregroundContext.globalCompositeOperation = "source-over";
  personMaskValid = true;
  recordButton.disabled = false;
  if (boothMessage.textContent === "Loading person segmentation on this device…") {
    boothMessage.textContent = "Show an open palm to reveal effect one; then wave for the next scene";
  }
  if (performanceDebugEnabled) recordPerformanceSample("mask", performance.now() - startedAt);
}

function failSegmentation(error) {
  console.error("Person segmentation stopped:", error);
  personSegmenter?.close();
  personSegmenter = null;
  personMaskValid = false;
  recordButton.disabled = true;
  setTrackingStatus("Person segmentation unavailable", "error");
  boothMessage.textContent = "The foreground cutout stopped. Reload to try again; effects and recording are paused.";
}

function startVisionProcessing() {
  if (visionTimer || !stream || (!handLandmarker && !personSegmenter)) return;
  visionTimer = window.setTimeout(processVisionFrame, 0);
}

function processVisionFrame() {
  visionTimer = 0;
  if (!stream) return;
  if (camera.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
    visionTimer = window.setTimeout(processVisionFrame, 40);
    return;
  }
  const timestamp = performance.now();
  if (camera.currentTime === lastVideoTime) {
    visionTimer = window.setTimeout(processVisionFrame, 16);
    return;
  }
  lastVideoTime = camera.currentTime;
  const width = 480;
  const height = Math.max(180, Math.round(width * camera.videoHeight / camera.videoWidth));
  if (trackerCanvas.width !== width || trackerCanvas.height !== height) {
    trackerCanvas.width = width;
    trackerCanvas.height = height;
  }
  trackerContext.drawImage(camera, 0, 0, width, height);
  if (handLandmarker && timestamp - lastDetection >= HAND_INTERVAL_MS) {
    lastDetection = timestamp;
    try {
      const startedAt = performanceDebugEnabled ? performance.now() : 0;
      const result = handLandmarker.detectForVideo(trackerCanvas, timestamp);
      if (performanceDebugEnabled && performanceMeasurementStartedAt) {
        performanceHandFrameCount += 1;
        recordPerformanceSample("hand", performance.now() - startedAt);
      }
      handleHandResult(result.landmarks?.[0] ?? null, performance.now());
    } catch (error) {
      console.warn("Hand tracking stopped:", error);
      handLandmarker.close();
      handLandmarker = null;
      setTrackingStatus("Gesture tracking unavailable", "error");
      boothMessage.textContent = "Hand tracking stopped. Reload the booth to try again.";
    }
  }
  const afterHand = performance.now();
  const timeUntilHand = HAND_INTERVAL_MS - (afterHand - lastDetection);
  if (
    personSegmenter
    && afterHand - lastVisionFrame >= SEGMENTATION_INTERVAL_MS
    && (!handLandmarker || timeUntilHand > -25)
  ) {
    try {
      const segmentTimestamp = performance.now();
      const startedAt = performanceDebugEnabled ? segmentTimestamp : 0;
      const result = personSegmenter.segmentForVideo(trackerCanvas, segmentTimestamp);
      if (performanceDebugEnabled && performanceMeasurementStartedAt) {
        performanceSegmentationFrameCount += 1;
        recordPerformanceSample("segmentation", performance.now() - startedAt);
      }
      try {
        const mask = result.confidenceMasks?.[0];
        if (!mask) throw new Error("No person confidence mask was returned.");
        updateForegroundMask(mask);
      } finally {
        result.close();
      }
      lastVisionFrame = performance.now();
    } catch (error) {
      failSegmentation(error);
    }
  }
  visionTimer = window.setTimeout(processVisionFrame, 16);
}

function cameraErrorMessage(error) {
  if (!window.isSecureContext) return "Camera access requires HTTPS or localhost.";
  if (error?.name === "NotAllowedError" || error?.name === "SecurityError") {
    return "Camera permission was denied. Allow camera access in your browser’s site settings, then try again.";
  }
  if (error?.name === "NotFoundError" || error?.name === "DevicesNotFoundError") {
    return "No camera was found. Connect a camera, then try again.";
  }
  if (error?.name === "NotReadableError" || error?.name === "TrackStartError") {
    return "The camera is busy or unavailable. Close other camera apps and try again.";
  }
  return "The camera could not start. Check your camera settings and try again.";
}

async function startBooth() {
  startError.hidden = true;
  startButton.disabled = true;
  startButton.querySelector("span").textContent = "Opening the booth…";
  if (!navigator.mediaDevices?.getUserMedia) {
    startError.textContent = "This browser does not support camera access. Try a current version of Chrome, Edge, Firefox or Safari.";
    startError.hidden = false;
    startButton.disabled = false;
    startButton.querySelector("span").textContent = "Start the booth";
    return;
  }
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: { ideal: "user" },
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
    });
    camera.srcObject = stream;
    await camera.play();
    activeEffect = 0;
    transition = null;
    pendingWave = null;
    booth.classList.remove("is-engaged");
    personMaskValid = false;
    previousPersonAlpha = null;
    landing.hidden = true;
    review.hidden = true;
    booth.hidden = false;
    setEffectIndicator(0);
    updateBoothMessage();
    recordButton.disabled = true;
    setTrackingStatus("Loading hand tracking…", "loading");
    await loadHandTracker();
  } catch (error) {
    console.error("Camera startup failed:", error);
    if (stream) stopCamera();
    startError.textContent = cameraErrorMessage(error);
    startError.hidden = false;
  } finally {
    startButton.disabled = false;
    startButton.querySelector("span").textContent = "Start the booth";
  }
}

function mediaRecorderType() {
  if (typeof MediaRecorder === "undefined") return null;
  const types = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm", "video/mp4"];
  return types.find((type) => MediaRecorder.isTypeSupported(type)) || null;
}

function stopRecording() {
  if (recorder && recorder.state !== "inactive") recorder.stop();
}

function finishRecording(blob) {
  if (!blob?.size) {
    shareStatus.textContent = "The recording was empty. Try a short recording and save it again.";
    return;
  }
  if (recordingUrl) URL.revokeObjectURL(recordingUrl);
  recordingUrl = URL.createObjectURL(blob);
  preview.src = recordingUrl;
  const extension = blob.type.includes("mp4") ? "mp4" : "webm";
  downloadButton.href = recordingUrl;
  downloadButton.download = `a-little-elsewhere.${extension}`;
  shareButton.hidden = !(navigator.share && navigator.canShare);
  shareStatus.textContent = "";
  booth.hidden = true;
  review.hidden = false;
  preview.play().catch(() => {});
}

function startRecording() {
  const mimeType = mediaRecorderType();
  if (!mimeType || typeof stage.captureStream !== "function") {
    setTrackingStatus("Recording is not supported by this browser", "error");
    return;
  }
  try {
    recordingStream = stage.captureStream(30);
    recordedChunks = [];
    recorder = new MediaRecorder(recordingStream, { mimeType });
    recorder.addEventListener("dataavailable", (event) => {
      if (event.data.size) recordedChunks.push(event.data);
    });
    recorder.addEventListener("error", (event) => {
      console.error("Recording failed:", event.error);
      isRecording = false;
      recordButton.classList.remove("is-recording");
      recordLabel.textContent = "Record";
      recordingStream?.getTracks().forEach((track) => track.stop());
      recordingStream = null;
      setTrackingStatus("Recording failed — try again", "error");
    }, { once: true });
    recorder.addEventListener("stop", () => {
      isRecording = false;
      recordButton.classList.remove("is-recording");
      recordLabel.textContent = "Record";
      recordingStream?.getTracks().forEach((track) => track.stop());
      recordingStream = null;
      if (returnHomeAfterRecording) {
        returnHomeAfterRecording = false;
        stopCamera();
        booth.hidden = true;
        review.hidden = true;
        landing.hidden = false;
        return;
      }
      finishRecording(new Blob(recordedChunks, { type: mimeType }));
    }, { once: true });
    recorder.start(250);
    isRecording = true;
    recordButton.classList.add("is-recording");
    recordButton.setAttribute("aria-label", "Stop recording");
    recordLabel.textContent = "Stop";
  } catch (error) {
    console.error("Could not start recording:", error);
    setTrackingStatus("Could not start recording — try again", "error");
  }
}

async function shareRecording() {
  if (!recordingUrl || !navigator.share) return;
  try {
    const response = await fetch(recordingUrl);
    const blob = await response.blob();
    const extension = blob.type.includes("mp4") ? "mp4" : "webm";
    const file = new File([blob], `a-little-elsewhere.${extension}`, { type: blob.type });
    if (!navigator.canShare({ files: [file] })) {
      shareStatus.textContent = "File sharing isn’t supported here. Use Save video instead.";
      return;
    }
    await navigator.share({ files: [file], title: "A little elsewhere" });
    shareStatus.textContent = "Shared — your little moment is on its way.";
  } catch (error) {
    if (error.name === "AbortError") return;
    console.error("Could not share recording:", error);
    shareStatus.textContent = "Sharing isn’t available right now. Use Save video instead.";
  }
}

function stopCamera() {
  if (visionTimer) window.clearTimeout(visionTimer);
  visionTimer = 0;
  stream?.getTracks().forEach((track) => track.stop());
  stream = null;
  camera.srcObject = null;
  handLandmarker?.close();
  personSegmenter?.close();
  handLandmarker = null;
  personSegmenter = null;
  trackerAttempted = false;
  personMaskValid = false;
  previousPersonAlpha = null;
  handVisible = false;
  handOpen = false;
  transition = null;
  pendingWave = null;
  booth.classList.remove("is-engaged");
  activeEffect = 0;
  gestureDetector.reset();
  setEffectIndicator(0);
  recordButton.disabled = false;
}

function returnToLanding() {
  if (isRecording) {
    returnHomeAfterRecording = true;
    stopRecording();
    return;
  }
  stopCamera();
  booth.hidden = true;
  review.hidden = true;
  landing.hidden = false;
  startError.hidden = true;
}

function backToBooth() {
  review.hidden = true;
  booth.hidden = false;
  shareStatus.textContent = "";
}

startButton.addEventListener("click", startBooth);
recordButton.addEventListener("click", () => {
  if (isRecording) stopRecording();
  else startRecording();
});
shareButton.addEventListener("click", shareRecording);
document.querySelector("#back-button").addEventListener("click", backToBooth);
document.querySelector("#home-button").addEventListener("click", (event) => {
  event.preventDefault();
  returnToLanding();
});
window.addEventListener("resize", resizeStage);
window.addEventListener("beforeunload", () => {
  running = false;
  window.cancelAnimationFrame(cameraFrame);
  if (recorder?.state === "recording") recorder.stop();
  recordingStream?.getTracks().forEach((track) => track.stop());
  stopCamera();
  if (recordingUrl) URL.revokeObjectURL(recordingUrl);
});

function setInitialCopy() {
  setEffectIndicator(0);
  updateBoothMessage();
}

resizeStage();
setInitialCopy();
document.fonts?.ready?.then(() => {
  sentenceLayerCache = null;
});
if (performanceDebugEnabled) {
  let sourceCanvas = null;
  let sourceFrame = 0;
  window.__boothPerformance = {
    async startSyntheticCamera() {
      sourceCanvas = document.createElement("canvas");
      sourceCanvas.width = 640;
      sourceCanvas.height = 480;
      const sourceContext = sourceCanvas.getContext("2d");
      const paint = (time) => {
        if (!sourceCanvas) return;
        sourceContext.fillStyle = "#80636f";
        sourceContext.fillRect(0, 0, 640, 480);
        sourceContext.fillStyle = "rgba(255,255,255,.55)";
        sourceContext.beginPath();
        sourceContext.arc(320 + Math.sin(time / 900) * 90, 240 + Math.cos(time / 1200) * 70, 90, 0, Math.PI * 2);
        sourceContext.fill();
        sourceFrame = requestAnimationFrame(paint);
      };
      paint(performance.now());
      stream = sourceCanvas.captureStream(30);
      camera.srcObject = stream;
      await camera.play();
      activeEffect = 2;
      effectStartedAt = performance.now();
      transition = null;
      personMaskValid = true;
      landing.hidden = true;
      booth.hidden = false;
      trackerAttempted = false;
      lastDetection = 0;
      lastVisionFrame = -1;
      await loadHandTracker();
    },
    setEffect(effect) {
      if (![2, 3, 4].includes(effect)) throw new RangeError("Benchmark effect must be 2, 3, or 4.");
      activeEffect = effect;
      effectStartedAt = performance.now();
      transition = null;
    },
    begin: beginPerformanceMeasurement,
    read: readPerformanceMeasurement,
    stop() {
      if (sourceFrame) cancelAnimationFrame(sourceFrame);
      sourceCanvas = null;
      stopCamera();
      handLandmarker?.close();
      personSegmenter?.close();
      handLandmarker = null;
      personSegmenter = null;
      trackerAttempted = false;
    },
  };
}
cameraFrame = window.requestAnimationFrame(renderFrame);
