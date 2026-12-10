// Day cycle (pure): device hour -> light weights. Rendering only tints/overlays the painting (no repaint).
// Golden hour and the after-rain daylight are "one family": warm, clear, see-through. Night is gentle, never black.
export const DAYCYCLE = {
  dawn: [4.8, 6.3, 8.4],       // rise, peak, gone (hours)
  golden: [15.6, 17.9, 19.7],
  night: [19.2, 20.6, 4.6, 6.0], // fade-in start, full, fade-out start, gone
  nightMax: 0.58,              // multiply strength at full night (keeps the field readable)
  glowWindows: [[0.645, 0.055], [0.43, 0.082], [0.335, 0.07], [0.56, 0.093], [0.735, 0.04]],  // bg fractions
  glowLanterns: [[0.86, 0.135, 1], [0.105, 0.15, 0.8]],                                         // shed lamp, well
};
const io = x => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const bump = (h, [a, b, c]) => (h <= a || h >= c ? 0 : h < b ? io((h - a) / (b - a)) : 1 - io((h - b) / (c - b)));
export const wrapHour = h => ((h % 24) + 24) % 24;
export function nightK(h) {
  const [a, b, c, d] = DAYCYCLE.night; h = wrapHour(h);
  if (h >= b || h < c) return 1;
  if (h >= a) return io((h - a) / (b - a));
  if (h < d) return 1 - io((h - c) / (d - c));
  return 0;
}
// weights sum to <= 1 for the coloured phases; day = what is left
export function dayLight(hour) {
  const h = wrapHour(hour), night = nightK(h);
  const dawn = bump(h, DAYCYCLE.dawn) * (1 - night * 0.6), golden = bump(h, DAYCYCLE.golden) * (1 - night * 0.7);
  const day = Math.max(0, 1 - night - dawn - golden);
  const name = night > 0.5 ? 'night' : golden > 0.35 ? 'golden' : dawn > 0.35 ? 'dawn' : 'day';
  return { hour: h, night, dawn, golden, day, name };
}
export const hourOf = date => date.getHours() + date.getMinutes() / 60;
