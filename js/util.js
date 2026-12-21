// Small helpers shared by every module.
export const clamp = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v;
export const mix = (a, b, u) => a + (b - a) * u;
export const smooth = x => { const v = clamp(x, 0, 1); return v * v * (3 - 2 * v); };
// deterministic pseudo-random in [0, 1) from any number: same input, same output (replays stay identical)
export const hash = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
// non-deterministic: rnd(b) in [0, b), rnd(a, b) in [a, b)
export const rnd = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
// unit conversions used by the instruments and messages
export const KT = 1.943844, FT = 3.28084, FPM = 196.8504;
// The one height the player sees: feet from the lowest wheel (or the belly) to the ground.
export const heightFt = a => Math.max(0, a.agl - a.spec.gear.len * a.gearPos) * FT;
