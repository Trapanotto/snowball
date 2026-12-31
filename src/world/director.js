// Decides which scenes follow each other. Lap one tells the story of the film, after that everything is shuffled, faster and denser.
import { rng, clamp } from '../core/math.js';
import { Opening } from './sections/start.js'; import { Piste, BluePiste, GroomerRun, Park } from './sections/slopes.js'; import { BigJump } from './sections/jump.js';
import { Forest } from './sections/forest.js';
import { HutLake } from './sections/hut.js';
import { BarnJump, Finale } from './sections/village.js';
export const SCENES = { start: o => new Opening(o), piste: o => new Piste(o), blau: o => new BluePiste(o), groomer: o => new GroomerRun(o), park: o => new Park(o), wald: o => new Forest(o), schanze: o => new BigJump(o), huette: o => new HutLake(o), scheune: o => new BarnJump(o), finale: o => new Finale(o) };
/** the scenes of one lap in order. Each one knows its neighbours by name (prev, next), e.g. for a way out that fits */
export function planLap(lap, seed, only = null) { const seq = plan(lap, seed, only); seq.forEach((s, i) => { s.prev = seq[i - 1]?.name ?? (lap ? 'finale' : null); s.next = seq[i + 1]?.name ?? 'start'; }); return seq; }
function plan(lap, seed, only) {
  const R = rng(seed * 17 + lap * 101 + 3), diff = 1 - 0.88 * Math.exp(-lap * 0.36); /* .12 .39 .57 .70 .79 .85 .90 ...: every lap a little harder, for good */ const mk = (k, o = {}) => SCENES[k]({ diff, ...o });
  if (only) return only.split(',').map(k => mk(k, { film: lap === 0 })); // ?scenes=wald,huette for testing
  if (lap === 0) return [['start', { calm: 62, first: true, diff: 0.05 }], ['groomer'], ['park'], ['blau', { length: 90 }], ['wald'], ['schanze'], ['huette'], ['scheune'], ['finale']].map(([k, o]) => mk(k, { film: true, ...o })); // film: the scene keeps to the order and timing of the film
  const pool = ['groomer', 'park', 'wald', 'huette', 'scheune', 'blau', 'piste']; const seq = [mk('start', { calm: 52, first: true })]; const n = 7 + Math.min(lap, 3); let prev = 'piste', prev2 = '', prev3 = '', bag = []; let hut = 0, barn = 0; // the two great set pieces come once per lap at most
  for (let i = 0; i < n; i++) { if (!bag.length) bag = pool.filter(k => !(k === 'huette' && hut) && !(k === 'scheune' && barn)).sort(() => R() - 0.5); let j = bag.findIndex(k => k !== prev && k !== prev2 && k !== prev3 && !(prev === 'huette' && k === 'groomer')); if (j < 0) j = Math.max(0, bag.findIndex(k => k !== prev)); prev3 = prev2; prev2 = prev; /* there is one bear and one groomer, so their scenes keep apart */ const k = bag.splice(j, 1)[0]; if (k === 'huette') { hut = 1; if (R() < 0.65) seq.push(mk('schanze')); } if (k === 'scheune') barn = 1; seq.push(mk(k)); if (k === 'huette' && !barn && R() < 0.7) { barn = 1; seq.push(mk('scheune')); prev = 'scheune'; const q = bag.indexOf('scheune'); if (q >= 0) bag.splice(q, 1); continue; } prev = k; }
  seq.push(mk('finale')); return seq;
}
