// Cockpit warning sounds. Each danger has its own voice, so it can be told apart without
// looking: pitch and rhythm carry the meaning. Pure functions of time, shared with the tests.
//   stall  steady reed horn          pull   two rising whoops
//   over   fast clacker              fire   ringing bell
//   gear   slow low horn             chime  one soft two-note chime, never repeated
const OFF = { f: 0, g: 0 };
const VOICES = {
  stall: t => ({ type: 'square', f: 520 + 14 * Math.sin(t * 38), g: .045 }),
  pull: t => { const p = t % 1.1, w = p < .84 ? (p % .42) / .42 : 1; return { type: 'square', f: 380 + 520 * w * w, g: p < .84 && w < .86 ? .055 : 0 }; },
  over: t => ({ type: 'square', f: 1150, g: t * 7 % 1 < .35 ? .045 : 0 }),
  fire: t => { const s = t * 6 % 1; return { type: 'triangle', f: Math.floor(t * 6) % 2 ? 1480 : 1320, g: .12 * Math.exp(-s * 3.2) }; },
  gear: t => ({ type: 'square', f: 270, g: t % 1 < .55 ? .045 : 0 }),
  chime: t => t < .9 ? { type: 'sine', f: t < .32 ? 880 : 660, g: .13 * Math.exp(-(t < .32 ? t : t - .32) * 4.5) } : { ...OFF, soft: true },
};
// After a few seconds you have heard it: hold the danger at a lower level instead of nagging.
const settle = t => t < 5 ? 1 : Math.max(.4, 1 - (t - 5) * .2);
export function alarmTone(kind, t) {
  const v = VOICES[kind];
  if (!v) return OFF;
  const o = v(Math.max(0, t));
  return { ...o, g: o.g * settle(t) };
}
export const ALARMS = Object.keys(VOICES);
