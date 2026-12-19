const PALM_LANDMARKS = [0, 5, 9, 13, 17];
const FINGERS = [[5, 6, 8], [9, 10, 12], [13, 14, 16], [17, 18, 20]];

export function nextEffect(current) {
  return current < 1 || current >= 4 ? 1 : current + 1;
}

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function palmPosition(landmarks) {
  const points = PALM_LANDMARKS.map((index) => landmarks?.[index]);
  if (points.some((point) => !Number.isFinite(point?.x) || !Number.isFinite(point?.y))) return null;
  return points.reduce((center, point) => ({
    x: center.x + point.x / points.length,
    y: center.y + point.y / points.length,
  }), { x: 0, y: 0 });
}

export function isOpenPalm(landmarks) {
  const wrist = landmarks?.[0];
  if (!wrist || !Number.isFinite(wrist.x) || !Number.isFinite(wrist.y)) return false;

  let extendedFingers = 0;
  for (const [, pipIndex, tipIndex] of FINGERS) {
    const pip = landmarks[pipIndex];
    const tip = landmarks[tipIndex];
    if (!pip || !tip) return false;
    const pipDistance = distance(wrist, pip);
    const tipDistance = distance(wrist, tip);
    if (tipDistance > pipDistance * 1.12 && tipDistance > 0.1) extendedFingers += 1;
  }
  return extendedFingers >= 3;
}

export function createGestureDetector({
  onOpenPalm = () => {},
  onWave = () => {},
  minDistance = 0.14,
  maxDuration = 1800,
  minDuration = 100,
  minSpeed = 0.12,
  maxSpeed = 8,
  lostHandGrace = 350,
  leaveDuration = 180,
  cooldown = 400,
  resetHold = 120,
  resetDrift = 0.055,
} = {}) {
  let started = false;
  let mode = "waiting";
  let openSince = null;
  let openFrames = 0;
  let samples = [];
  let filteredPalm = null;
  let lastSeen = -Infinity;
  let handMissingSince = null;
  let lastWave = -Infinity;
  let resetPosition = null;
  let resetSince = null;
  let resetFrames = 0;

  function clearMotion() {
    samples = [];
    filteredPalm = null;
  }

  function reset() {
    started = false;
    mode = "waiting";
    openSince = null;
    openFrames = 0;
    lastSeen = -Infinity;
    handMissingSince = null;
    lastWave = -Infinity;
    resetPosition = null;
    resetSince = null;
    resetFrames = 0;
    clearMotion();
  }

  function updateResetPosition(position, now) {
    if (resetPosition === null) {
      resetPosition = position;
      resetSince = now;
      resetFrames = 1;
      return;
    }

    if (distance(position, resetPosition) > resetDrift) {
      resetPosition = position;
      resetSince = now;
      resetFrames = 1;
      return;
    }

    resetFrames += 1;
    if (now - lastWave >= cooldown && now - resetSince >= resetHold && resetFrames >= 3) {
      mode = "armed";
      samples = [{ ...position, time: now }];
      resetPosition = null;
      resetSince = null;
      resetFrames = 0;
    }
  }

  function result(handPresent, openPalm, palm, extra = {}) {
    return {
      handPresent,
      openPalm,
      palm,
      started,
      armed: mode === "armed",
      waitingReset: mode === "waiting-reset",
      ...extra,
    };
  }

  function update(landmarks, now) {
    const position = palmPosition(landmarks);
    if (!position) {
      if (handMissingSince === null) handMissingSince = now;
      openSince = null;
      openFrames = 0;
      if (now - handMissingSince >= leaveDuration && now - lastWave >= cooldown) {
        if (mode === "waiting-reset") mode = "armed";
        clearMotion();
      }
      if (now - lastSeen > lostHandGrace) clearMotion();
      return result(false, false, null);
    }

    const wasMissing = handMissingSince !== null;
    handMissingSince = null;
    const gap = now - lastSeen;
    lastSeen = now;
    const openPalm = isOpenPalm(landmarks);

    if (!started) {
      if (!openPalm) {
        openSince = null;
        openFrames = 0;
        return result(true, false, position);
      }
      if (openSince === null || wasMissing) openSince = now;
      openFrames += 1;
      if (openFrames >= 3 && now - openSince >= 200) {
        started = true;
        mode = "armed";
        filteredPalm = position;
        samples = [{ ...position, time: now }];
        onOpenPalm({ palm: position, time: now });
      }
      return result(true, true, position);
    }

    if (gap > lostHandGrace) clearMotion();
    filteredPalm = filteredPalm
      ? {
          x: filteredPalm.x + (position.x - filteredPalm.x) * 0.72,
          y: filteredPalm.y + (position.y - filteredPalm.y) * 0.72,
        }
      : position;

    if (mode === "waiting-reset") {
      updateResetPosition(filteredPalm, now);
      return result(true, openPalm, filteredPalm);
    }

    samples.push({ ...filteredPalm, time: now });
    samples = samples.filter((sample) => now - sample.time <= maxDuration);
    const start = samples.find((sample) => {
      const dx = filteredPalm.x - sample.x;
      const dy = filteredPalm.y - sample.y;
      const duration = now - sample.time;
      const speed = Math.abs(dx) / (duration / 1000);
      return duration >= minDuration
        && Math.abs(dx) >= minDistance
        && speed >= minSpeed
        && speed <= maxSpeed
        && Math.abs(dy) <= Math.max(0.16, Math.abs(dx) * 1.5);
    });

    if (start) {
      const end = filteredPalm;
      mode = "waiting-reset";
      lastWave = now;
      resetPosition = end;
      resetSince = now;
      resetFrames = 0;
      clearMotion();
      onWave({
        startX: start.x,
        startY: start.y,
        endX: end.x,
        endY: end.y,
        direction: Math.sign(end.x - start.x),
        time: now,
      });
      return result(true, openPalm, end, { waved: true });
    }

    return result(true, openPalm, filteredPalm);
  }

  return { update, reset };
}
