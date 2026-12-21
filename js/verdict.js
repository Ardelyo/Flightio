// What happened, in one or two short sentences: the cause, then what to do next time.
// Reads the black box for the moments before first contact.
import {KT, FPM} from './util.js';

const THINGS = { tree: 'a tree', pine: 'a tree', pole: 'a light pole', bldg: 'a building', hangar: 'a hangar', tower: 'the control tower',
  tank: 'a fuel tank', mast: 'a radio mast', light: 'the lighthouse', wreck: 'an old wreck' };
const n0 = v => Math.round(v), tens = v => Math.round(v / 10) * 10;

export function verdict(a, box) {
  const S = a.spec, died = box.events.find(e => e.type === 'impact')?.t ?? a.t;
  const at = Math.min(died, a.strike?.time ?? died, a.waterEntry?.time ?? died);
  const rows = box.rows.filter(r => r.t <= at + .001), last = rows.at(-1) ?? { ias: a.stats.impactIas * KT, vs: 0, agl: 0, pitch: 0, gear: 1, air: true };
  const recent = s => rows.filter(r => r.t > at - s);
  const fpm = tens(Math.max(0, -Math.min(last.vs, (a.strike?.vs ?? 0) * FPM))), kt = n0(last.ias), slow = n0(S.vapp * KT);
  const fail = box.events.filter(e => e.type === 'fail' && e.t <= at).at(-1);
  const low = last.agl < 60 + S.R * 6, hit = a.hitKind && a.hitAt > at - 2 && a.hitAt <= died + .3 ? THINGS[a.hitKind] : null;
  const g = recent(2).reduce((m, r) => Math.abs(r.g) > Math.abs(m) ? r.g : m, 1), top = Math.max(...recent(3).map(r => r.ias), 0);
  const stalled = recent(6).some(r => r.stall && r.air);
  const runway = a.world.runways.some(r => a.cx > r.x0 - 60 && a.cx < r.x1 + 60);
  let s;
  if (!low && !a.ditched && !hit) {
    if (a.exploded) s = 'It was blown apart in the air.';
    else if (top > S.vne * KT) s = `It broke up at ${n0(top)} kt. Stay under ${n0(S.vne * KT)} kt: less throttle, nose up gently.`;
    else if (Math.abs(g) > S.gLimit) s = `It broke up under ${Math.abs(g).toFixed(1)} g. Move the grip more gently at high speed.`;
    else s = 'The airframe failed in the air.';
  }
  else if (hit) s = `It hit ${hit} at ${kt} kt. ${a.hitKind === 'wreck' ? 'Repair the world in the Menu to clear old wrecks.' : 'Climb sooner.'}`;
  else if (stalled) s = `It stalled: too slow for the wing to hold it up. Keep above ${slow} kt and lower the nose at the warning.`;
  else if (a.ditched) s = fpm > 1200 ? `It hit the water at ${fpm} fpm. Level off just above the surface first.` : `It came down on the water at ${kt} kt.`;
  else if (last.pitch < -8 && fpm > 1500) s = `It dived into the ground at ${fpm} fpm. Pull the nose up sooner.`;
  else if (last.gear < .5 && !S.gear.fixed && fpm < 1500) s = 'It landed with the gear up. Lower the gear before 500 ft.';
  else if (fpm > 550) s = `It came down at ${fpm} fpm; a good landing is under 300. Raise the nose just before the ground.`;
  else if (last.pitch < -1.5 && last.air) s = 'The nose wheel hit first. Raise the nose a little before touchdown.';
  else if (!runway) s = `It broke up on rough ground at ${kt} kt. Line up with the runway before you descend.`;
  else s = `It broke up on the runway at ${kt} kt.`;
  if (!fail) return s;
  const what = 'the ' + ({ 'Engine out': 'engine failure', 'Empty tanks': 'fuel ran out' }[fail.label] ?? (fail.label || 'failure').toLowerCase());
  return `After ${what}, ${s[0].toLowerCase()}${s.slice(1)}`;
}
