/* Local line snapping on original-image pixels; independent of rendered overlays. */
(function (root) {
  'use strict';
  function find(image, point, radius, accept = () => true) {
    const { width, height, data } = image;
    if (!width || !height || !Number.isFinite(radius) || radius <= 0) return null;
    const pixels = new Float32Array(width * height * 3), bins = new Map();
    // Estimate the local background using the most frequent quantized color.
    // Alpha is composited against the white image surface used by the application.
    for (let i = 0; i < width * height; i++) {
      const alpha = data[i * 4 + 3] / 255;
      const color = [0, 1, 2].map(c => data[i * 4 + c] * alpha + 255 * (1 - alpha));
      pixels.set(color, i * 3);
      const key = color.map(v => Math.min(7, Math.floor(v / 32))).join(',');
      const bin = bins.get(key) || { count: 0, sum: [0, 0, 0] };
      bin.count++; color.forEach((v, c) => { bin.sum[c] += v; }); bins.set(key, bin);
    }
    let background = null;
    for (const bin of bins.values()) if (!background || bin.count > background.count) background = bin;
    const bg = background.sum.map(v => v / background.count);
    const contrast = new Float32Array(width * height);
    let peak = 0;
    for (let i = 0; i < contrast.length; i++) {
      const d = Math.hypot(pixels[i * 3] - bg[0], pixels[i * 3 + 1] - bg[1], pixels[i * 3 + 2] - bg[2]);
      contrast[i] = d; peak = Math.max(peak, d);
    }
    if (peak < 40) return null;
    const threshold = Math.max(35, Math.min(100, peak * .22));
    const isInk = (x, y) => x >= 0 && y >= 0 && x < width && y < height && contrast[y * width + x] >= threshold;
    let seed = null, best = Infinity;
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const distance = Math.hypot(x + .5 - point.x, y + .5 - point.y);
      if (distance > radius || !isInk(x, y) || !accept({ x: x + .5, y: y + .5 })) continue;
      // Require a connected trace, so isolated dust and single-pixel speckles are ignored.
      const queue = [[x, y]], seen = new Set([y * width + x]);
      for (let head = 0; head < queue.length && queue.length < 4; head++) {
        const [cx, cy] = queue[head];
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const xx = cx + dx, yy = cy + dy, id = yy * width + xx;
          if (Math.abs(xx - x) > 2 || Math.abs(yy - y) > 2 || seen.has(id) || !isInk(xx, yy)) continue;
          seen.add(id); queue.push([xx, yy]);
        }
      }
      if (queue.length < 3) continue;
      const score = distance + .35 * (1 - contrast[y * width + x] / peak);
      if (score < best) { best = score; seed = { x, y }; }
    }
    if (!seed) return null;
    const seedIndex = (seed.y * width + seed.x) * 3;
    const similar = (x, y) => isInk(x, y) && Math.hypot(...[0, 1, 2].map(c => pixels[(y * width + x) * 3 + c] - pixels[seedIndex + c])) < 110;
    // Estimate the local tangent, then center across the line's thickness only.
    const samples = [], span = Math.min(6, Math.max(3, Math.ceil(radius / 2)));
    for (let y = Math.max(0, seed.y - span); y <= Math.min(height - 1, seed.y + span); y++) {
      for (let x = Math.max(0, seed.x - span); x <= Math.min(width - 1, seed.x + span); x++) if (similar(x, y)) samples.push({ x: x + .5, y: y + .5 });
    }
    const center = { x: seed.x + .5, y: seed.y + .5 };
    if (samples.length >= 3) {
      const mx = samples.reduce((sum, p) => sum + p.x, 0) / samples.length, my = samples.reduce((sum, p) => sum + p.y, 0) / samples.length;
      let xx = 0, xy = 0, yy = 0;
      for (const p of samples) { xx += (p.x - mx) ** 2; xy += (p.x - mx) * (p.y - my); yy += (p.y - my) ** 2; }
      const angle = .5 * Math.atan2(2 * xy, xx - yy), nx = -Math.sin(angle), ny = Math.cos(angle);
      let low = 0, high = 0;
      for (const direction of [-1, 1]) {
        let edge = 0;
        for (let t = .25; t <= Math.min(radius, 10); t += .25) {
          const x = Math.floor(center.x + nx * t * direction), y = Math.floor(center.y + ny * t * direction);
          if (!similar(x, y)) break;
          edge = t;
        }
        if (direction < 0) low = -edge; else high = edge;
      }
      const candidate = { x: center.x + nx * (low + high) / 2, y: center.y + ny * (low + high) / 2 };
      if (Math.hypot(candidate.x - point.x, candidate.y - point.y) <= radius && accept(candidate)) return candidate;
    }
    return center;
  }
  root.ROCSnap = { find };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.ROCSnap;
})(typeof globalThis !== 'undefined' ? globalThis : this);
