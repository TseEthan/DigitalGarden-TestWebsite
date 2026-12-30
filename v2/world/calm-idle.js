// The captured idle steps sideways and back. Keep only its settled part and breathe back and forth through it, easing at both ends, so he stays put.
export function calmIdle(clips, range, seconds = 10) {
  const c = range && clips.find((a) => a.name === 'idle'); if (!c) return;
  const [from, to] = range, n = Math.round(seconds * 30), times = Float32Array.from({ length: n + 1 }, (_, i) => i / 30);
  for (const t of c.tracks) { const size = t.getValueSize(), out = new Float32Array((n + 1) * size), at = t.createInterpolant(new Float32Array(size));
    for (let i = 0; i <= n; i++) out.set(at.evaluate(from + (to - from) * (.5 - .5 * Math.cos(2 * Math.PI * i / n))), i * size);
    t.times = times; t.values = out; }
  c.duration = seconds;
}
