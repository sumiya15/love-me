export function softenPersonConfidence(confidence, previous = null, output = null) {
  const alpha = output?.length === confidence.length ? output : new Float32Array(confidence.length);
  const canSmooth = previous?.length === confidence.length;

  for (let index = 0; index < confidence.length; index += 1) {
    const value = Number.isFinite(confidence[index]) ? confidence[index] : 0;
    const amount = value <= 0.180001 ? 0 : value >= 0.599999 ? 1 : (value - 0.18) / 0.42;
    const softened = amount * amount * (3 - 2 * amount);
    alpha[index] = canSmooth ? previous[index] * 0.28 + softened * 0.72 : softened;
  }
  return alpha;
}

export function alphaToImageData(alpha) {
  const pixels = new Uint8ClampedArray(alpha.length * 4);
  for (let index = 0; index < alpha.length; index += 1) {
    const offset = index * 4;
    pixels[offset] = 255;
    pixels[offset + 1] = 255;
    pixels[offset + 2] = 255;
    pixels[offset + 3] = Math.round(alpha[index] * 255);
  }
  return pixels;
}
