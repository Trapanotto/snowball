// Who is who: every character type is a list of baked parts plus their colours. Colours follow the clip (probed, linearised by THREE.Color).
import { FAB, neon } from './parts.js';
import { face, flat, zones, top, cloth, tress, SKIN } from './looks.js';
import './seated.js'; // adds the clips of the guests
const BLK = 0x0d0e11, both = (name, paint) => [{ name, paint }, { name, mirror: true, paint }];
/** the bare wrist gets thinner inside the sleeve (along the right forearm, rest pose), else its skin pokes through the cloth when the hand bends back */
const WR = [0.556, 1.013, 0], FA = [0.6959, -0.7112, -0.0994], wrist = (x, y, z) => { const p = [x - WR[0], y - WR[1], z - WR[2]], a = p[0] * FA[0] + p[1] * FA[1] + p[2] * FA[2], t = Math.min(1, Math.max(0, (0.008 - a) / 0.036)), k = 1 - 0.40 * t * t * (3 - 2 * t); return p.map((q, i) => WR[i] + a * FA[i] + (q - a * FA[i]) * k); };
const gloves = (c = 0x0c0d10, f = FAB.leather) => both('glove', flat(c, f)), hands = skin => both('hand', face({ skin })).map(p => ({ ...p, warp: wrist }));
const boots = (name, c = 0x14151a, sole = 0x08080a) => both(name, zones({ 0: [c, FAB.leather], 1: [sole, FAB.rubber], 2: [0x8d9196, [0.35, 0, 5, 0]], 3: [0x0c0c0e, FAB.fleece] }));
const skates = both('skate', zones({ 0: [0x0e0f12, FAB.leather], 1: [0x08080a, FAB.rubber], 2: [0x1a1c20, FAB.plastic], 10: [[0.62, 0.64, 0.67], [0.18, 0, 0, 1]] }));
const HEL = (c = 0x0f1013) => ({ name: 'helmet', paint: zones({ 20: [c, FAB.plastic], 21: [0x0a0a0c, [0.95, 0.6, 0, 0]] }) }), GOG = (lens = [0.55, 0.20, 0.035], strap = 0x14161c) => ({ name: 'goggles', paint: zones({ 22: [0x0c0d10, FAB.matte], 23: [lens, FAB.lens], 24: [strap, FAB.twill] }) }), GOGUP = (lens, strap) => [{ ...GOG(lens, strap), drop: 24, turn: [0.60, 1.05, 0.027] }, { name: 'strapUp', paint: flat(strap, FAB.twill) }]; // worn on the eyes / pushed up on the helmet
/** below the collar the neck gets thinner, so that it stays inside when the head turns */
const nape = (x, y, z) => { const t = Math.min(1, Math.max(0, (1.498 - y) / 0.035)), k = 1 - 0.24 * t * t * (3 - 2 * t); return [x * k, y, 0.012 + (z - 0.012) * k]; };
const head = (name, o, eyes = true) => [{ name, paint: face(o), warp: nape, keep: eyes ? null : mask }, ...(eyes ? [{ name: 'eyes', paint: face(o) }] : [])], mask = (x, y, z) => z < -0.018 && y > 1.545 && y < 1.715; // behind goggles and stretch hood only the middle of the face exists
const faceOnly = (x, y, z) => z < 0.004 && y > 1.545 && y < 1.77; const bala = (c = BLK) => ({ name: 'balaclava', paint: flat(c, FAB.twill) });
const hair = (name, c, skin, hat) => ({ name, ...(hat && (name === 'hairLong' ? { keep: overRim, warp: tuck } : { keep: underHat })), paint: tress(c, skin) }), HAIR = { black: [0.012, 0.009, 0.007], dark: [0.034, 0.020, 0.012], brown: [0.095, 0.050, 0.024], blond: [0.30, 0.19, 0.085], grey: [0.30, 0.29, 0.28], white: [0.48, 0.47, 0.45] };
// what a hat leaves visible: the nape of short hair; long hair is pressed flat under the rim
const rimY = (x, z) => 1.700 - 3.4 * x * x - (z > 0 ? z * 0.24 : z * 0.03), underHat = (x, y, z) => z > 0.004 && y < rimY(x, z) + 0.004, overRim = (x, y, z) => y < rimY(x, z) + 0.022, tuck = (x, y, z) => { const t = Math.min(1, Math.max(0, (y - rimY(x, z) + 0.024) / 0.022)), k = 1 - 0.155 * t * t * (3 - 2 * t); return [x * k, y, 0.012 + (z - 0.012) * k]; };
const hat = (c, rim = c) => ({ name: 'beanie', paint: zones({ 0: [c, FAB.knit], 1: [rim, FAB.knit] }) }), cap = (c, peak = c) => ({ name: 'cap5', paint: zones({ 0: [c, FAB.twill], 1: [peak, FAB.twill] }) }), glasses = (c = 0x15161a) => ({ name: 'glasses', paint: flat(c, FAB.metal) }), scarf = c => ({ name: 'scarf', paint: zones({ 0: [c, FAB.knit], 1: [c, FAB.fleece] }) });
/** shirt that fills the neck opening; below the collarbones it shrinks away, so it never shows through the (coarser) far mesh of a pullover */
const bib = (c, f = FAB.twill) => ({ name: 'bib', warp: (x, y, z) => { const t = Math.min(1, Math.max(0, (1.455 - y) / 0.05)), k = 1 - 0.24 * t * t * (3 - 2 * t); return [x * k, y, 0.015 + (z - 0.015) * k]; }, paint: flat(c, f) });
const sport = (o, pants, hood = o.main, legs = 'sportPants') => [{ name: 'sportJacket', over: ['sportPants', 'RIDE', 0.30], paint: top(o) }, { name: 'hood', paint: cloth(hood, o.f || FAB.shell) }, bib(0x101115), under({ name: legs, paint: cloth(pants, FAB.dull) }, 0.76)];
/** with a pack on: straps on the jacket, hood squeezed between neck and pack */
const packed = (parts, straps, posture) => [...parts.map(p => (p.name === 'hood' ? { ...p, warp: (x, y, z) => (z > 0.10 ? [x, y + (z - 0.10) * 0.12, 0.10 + (z - 0.10) * 0.42] : [x, y, z]) } : /Jacket/.test(p.name) ? { ...p, under: [straps, posture] } : p)), { name: straps, paint: zones({ 2: [0x101210, FAB.twill], 3: [0x0a0a0b, FAB.plastic] }) }];
/** takes a jacket in at the waist and shoulders for women */
const fem = p => ({ ...p, warp: (x, y, z) => { if (p.warp) [x, y, z] = p.warp(x, y, z); const b = Math.exp(-(((y - 1.09) / 0.13) ** 2)), t = Math.max(0, 1 - Math.max(0, Math.abs(x) - 0.19) / 0.05), k = 1 - t * (0.05 + 0.12 * b) * (y > 1.36 ? Math.max(0, (1.46 - y) / 0.10) : 1); return [x * k, y, 0.01 + (z - 0.01) * (1 - t * 0.10 * b)]; } });
/** trousers worn under a loose top: narrower above the thighs, so nothing pokes through the hem */
const walk = (c, f = FAB.twill) => under({ name: 'walkPants', paint: cloth(c, f) }), OVER = { over: ['walkPants', 'HANG'] }, SHELL = { over: ['walkPants', 'STROLL'] }, /* front: how far the hidden front is tucked in. A long jacket cannot follow both thighs at once, in long strides they would show through it */ under = (p, y0 = 0.795, front = 0.13) => ({ ...p, warp: (x, y, z) => { const t = Math.min(1, Math.max(0, (y - y0) / 0.07)), s = t * t * (3 - 2 * t), k = 1 - 0.09 * s; return [x * k, y, 0.012 + (z - 0.012) * k * (z < 0 ? 1 - front * s : 1)]; } }), tucked = p => under(p, 0.765, 0.55);
/** slimmer legs (skaters): narrower round the leg axis, least at the hem, which has to stay outside the skate */
const slim = p => ({ ...p, warp: (x, y, z) => { const q = p.warp(x, y, z), S = t => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); }, k = 1 - S((0.82 - y) / 0.16) * (0.06 + 0.11 * S((y - 0.10) / 0.16)), c = Math.sign(x) * (0.106 + 0.017 * S((0.82 - y) / 0.75)); return [c + (q[0] - c) * k, q[1], 0.006 + (q[2] - 0.006) * k]; } });

// ---- guests ------------------------------------------------------------------------------------------------------------------------------------
// Nobody sits here twice: proportions, skull, clothes and colours of each one are put together from the same few sculpts. Colours follow frames 18.75 to 20.50: mostly thick dark winter jackets and knitted caps, one or two in red.
const S1 = x => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
/** width, height and depth of the skull, width of the jaw, metres of nose. Hats, hair and glasses go with it */
const skull = ([w = 1, h = 1, d = 1, j = 1, nose = 0] = []) => (x, y, z) => { const k = S1((y - 1.50) / 0.05), b = 1 + (j - 1) * S1((1.64 - y) / 0.05) * k, n = nose * Math.exp(-((x / 0.013) ** 2) - ((y - 1.645) / 0.020) ** 2) * S1((-z - 0.085) / 0.02); return [x * (1 + (w - 1) * k) * b, 1.665 + (y - 1.665) * (1 + (h - 1) * k), (z + 0.005) * (1 + (d - 1) * k) - 0.005 - n]; };
/** girth of the trunk and a belly in front of it (metres); sleeves keep their width */
const trunk = (g = 1, belly = 0) => (x, y, z) => { const t = Math.max(0, 1 - Math.max(0, Math.abs(x) - 0.19) / 0.05), k = 1 + t * (g - 1) * S1((1.47 - y) / 0.10); return [x * k, y, 0.01 + (z - 0.01) * k - belly * t * Math.exp(-(((y - 1.03) / 0.13) ** 2)) * Math.max(0, 1 - (x / 0.2) ** 2) * S1(-z / 0.08)]; };
/** a collar that stands up to the chin, k = 1.5: half as high again */
const high = (p, k = 1.5) => ({ ...p, warp: (x, y, z) => { const t = Math.max(0, y - 1.452); return [x * (1 + 1.1 * t), 1.452 + (y < 1.452 ? y - 1.452 : t * k), 0.012 + (z - 0.012) * (1 + 1.1 * t)]; } });
/** thick winter jacket: the cut of the fleece, blown up, with a high collar */
const winter = (c, o = {}) => high({ name: 'fleece', puff: o.puff ?? 0.013, paint: top({ main: c, zip: 0x060608, print: c, f: FAB.dull, ...o }) }, o.collar);
/** zip open down to the hem | just the collar */
const wide = (p, hem = 0.12, neck = 0.085) => ({ ...p, open: [hem, neck, 0.78, [1, 8]] }), collar = (p, neck = 0.075) => ({ ...p, open: [0, neck, 1.24, [1]] });
/** what shows in the opening: the front of a sweater, a finger's breadth further in */
const inner = (c, f = FAB.knit, name = 'sweaterM') => ({ name, keep: (x, y, z) => z < 0.01 && Math.abs(x) < 0.15 && y > 0.80, warp: (x, y, z) => { const k = 1 - 0.105 * S1((1.475 - y) / 0.05); return [x * k, y - 0.016 * S1((Math.abs(x) - 0.05) / 0.05) * S1((y - 1.28) / 0.10), 0.012 + (z - 0.012) * k]; }, paint: cloth(c, f) });
/** waistcoat: the sleeves end at the seam of the armhole. The sweater under it keeps its sleeves and gives way at the trunk */
const vest = p => ({ ...p, cut: (x, y) => (Math.abs(x) - 0.176) * 0.906 - (y - 1.402) * 0.423 - 0.028 < 0.003 }), slimmer = p => ({ ...p, warp: (x, y, z) => { const k = 1 - 0.08 * S1((1.475 - y) / 0.05) * S1((0.215 - Math.abs(x)) / 0.05); return [x * k, y, 0.012 + (z - 0.012) * k]; } });
const jeans = (c = 0x12141b) => ({ name: 'sitPants', paint: cloth(c, FAB.twill) }), sweater = (c, pattern = 0, name = 'sweaterM') => ({ name, paint: cloth(c, [...FAB.knit.slice(0, 3), pattern]) }), shirt = (c, pattern = 1) => ({ name: 'sweaterM', paint: cloth(c, [...FAB.twill.slice(0, 3), pattern]) }), hoodOf = (c, f = FAB.dull) => ({ name: 'hood', paint: cloth(c, f) }), shell = (o, hem, neck) => ({ name: 'sportJacket', over: ['sitPants', 'SIT', 0.30], paint: top({ zip: 0x08080a, ...o }), ...(neck ? { open: [hem || 0, neck, hem ? 0.78 : 1.24, hem ? [1, 8] : [1]] } : {}) });
const ONHEAD = /^(head|eyes|hair|beard|beanie|cap5|glasses|goggles|helmet|strapUp|balaclava)/, TRUNK = /^(fleece|sweater|sportJacket|parka|walkJacket|hood|bib)/;
const guest = (o, ...parts) => { const k = skull(o.skull), b = trunk(o.girth, o.belly); return { seated: true, scale: o.scale, parts: [...parts.flat(), ...hands(o.skin), ...boots('hikeBoot', o.boots)].map(p => { const f = ONHEAD.test(p.name) ? k : TRUNK.test(p.name) ? b : null; return !f ? p : { ...p, warp: p.warp ? (x, y, z) => f(...p.warp(x, y, z)) : f }; }) }; };
const pate = (name, skin, o = {}) => head(name, { skin, ...o });
/** skin in the light of oil lamps: a tone brighter than outdoors, where the blue shade must not turn it to plaster */
const TONE = { fair: [0.62, 0.385, 0.275], pink: [0.64, 0.36, 0.26], tan: [0.52, 0.31, 0.205], olive: [0.45, 0.275, 0.18], brown: [0.21, 0.108, 0.064] };
const GUESTS = [
  // 0 the older man at the head of the first table (19.25): light knitted cap, black jacket, forearms on the wood
  guest({ skin: TONE.pink, skull: [1.02, 1, 1.02, 1.05, 0.003], girth: 1.06, belly: 0.02 }, collar(winter(0x0c0d11), 0.07), inner(0x2b2d33), jeans(), pate('headO', TONE.pink, { stubble: 0.35, rosy: 1.20 }), hair('hairRing', HAIR.white, TONE.pink, true), hat(0xa39d90, 0x8f897d)),
  // 1 black hooded jacket, black cap, glasses (19.50)
  guest({ skin: TONE.fair, skull: [0.97, 1.03, 1, 0.96, 0.002] }, { ...bib(0x0b0c0f), near: true }, winter(0x090a0d, { f: FAB.shell }), hoodOf(0x090a0d, FAB.shell), jeans(0x1b2333), pate('headM', TONE.fair, { stubble: 0.7 }), hair('hairShort', HAIR.dark, TONE.fair, true), hat(0x0b0c0f), glasses()),
  // 2 bald, broad and content (19.75)
  guest({ skin: TONE.pink, skull: [1.05, 0.98, 1.03, 1.08, 0.004], girth: 1.12, belly: 0.05 }, collar(winter(0x101114, { puff: 0.018 }), 0.09), inner(0x6b7078, FAB.twill), jeans(0x101116), pate('headO', TONE.pink, { rosy: 1.3 })),
  // 3 grey sweater, beige cap (19.00)
  guest({ skin: TONE.tan, skull: [1, 1.01, 1, 1.03, 0], girth: 1.05 }, bib(0x23252a), sweater(0x4d4e52), jeans(0x1a1d26), pate('headM', TONE.tan, { stubble: 0.4 }), hair('hairShort', HAIR.brown, TONE.tan, true), hat(0xa58f70, 0x94805f)),
  // 4 red jacket, white and grey cap, bent over her plate (20.25)
  guest({ skin: TONE.fair, scale: 0.94, skull: [0.97, 0.99, 0.98, 0.96, 0] }, bib(0x1a1b1f), fem(shell({ main: 0xa3130b, yoke: 0x8c0f09, print: 0xd8cfc2, f: FAB.dull })), hoodOf(0x8c0f09), jeans(0x0f1014), pate('headF', TONE.fair, { rosy: 1.16 }), hair('hairLong', HAIR.grey, TONE.fair, true), hat(0xb9b5ad, 0x6f7074)),
  // 5 brown jacket, cap and full beard (20.00)
  guest({ skin: TONE.tan, skull: [1.03, 1, 1.02, 1.05, 0.003], girth: 1.04 }, collar(winter(0x46321f, { yoke: 0x2a1e14, puff: 0.018 }), 0.06), inner(0x1c1d21), jeans(0x23262b), pate('headM', TONE.tan, { rosy: 1.12 }), { name: 'beard', paint: tress(HAIR.brown, TONE.tan) }, hair('hairShort', HAIR.brown, TONE.tan, true), hat(0x5b4c38)),
  // 6 short dark hair, dark green jacket (20.25, from behind)
  guest({ skin: TONE.olive, skull: [0.98, 1.02, 1.01, 0.98, 0.004] }, collar(winter(0x18211a, { yoke: 0x0c0e0d, print: 0x8d9a88 }), 0.05), inner(0x0f1013), jeans(0x15161b), pate('headM', TONE.olive, { stubble: 0.9, iris: [0.04, 0.022, 0.012] }), hair('hairShort', HAIR.black, TONE.olive)),
  // 7 and 8 the two in the last row, dark jackets and knitted caps (20.50)
  guest({ skin: TONE.fair, skull: [1.01, 1.02, 1, 1.02, 0.002], girth: 1.03 }, { ...bib(0x15161a), near: true }, winter(0x0b0c10, { puff: 0.018 }), hoodOf(0x0b0c10), jeans(0x101116), pate('headM', TONE.fair, { stubble: 0.6, rosy: 1.12 }), hair('hairShort', HAIR.dark, TONE.fair, true), hat(0x3b3a3e, 0x2a2a2e)),
  guest({ skin: TONE.tan, skull: [0.96, 1.02, 0.99, 0.94, 0], scale: 0.97 }, winter(0x13151c), jeans(0x12141b), pate('headM', TONE.tan, { stubble: 0.3 }), hair('hairShort', HAIR.black, TONE.tan, true), hat(0x14161b), glasses(), scarf(0x30343c)),
  // 9 the big one on the chair (20.50, from behind)
  guest({ skin: TONE.pink, scale: 1.04, skull: [1.05, 1, 1.04, 1.08, 0.003], girth: 1.18, belly: 0.05 }, { ...bib(0x202226), near: true }, winter(0x121419, { puff: 0.020 }), jeans(0x0f1014), pate('headO', TONE.pink, { stubble: 0.3, rosy: 1.16 }), hair('hairShort', HAIR.dark, TONE.pink)),
  // 10 Norwegian sweater, blond beard
  guest({ skin: TONE.fair, skull: [1, 1.03, 1, 1.03, 0.002], girth: 1.03 }, bib(0xb9b4aa), sweater(0x1a2233, 1), jeans(0x23262c), pate('headM', TONE.fair, { iris: [0.09, 0.12, 0.14], rosy: 1.08 }), { name: 'beard', paint: tress(HAIR.blond, TONE.fair) }, hair('hairShort', HAIR.blond, TONE.fair)),
  // 11 long brown hair, open jacket over a cream sweater, rust scarf
  guest({ skin: TONE.fair, scale: 0.94, skull: [0.97, 1, 0.98, 0.95, 0] }, fem(wide(winter(0x23262e, { f: FAB.shell }), 0.13, 0.10)), inner(0xa89c86, FAB.knit, 'sweaterF'), jeans(0x1b2232), pate('headF', TONE.fair), hair('hairLong', HAIR.brown, TONE.fair), scarf(0x7a2c18)),
  // 12 lumberjack shirt under a quilted waistcoat
  guest({ skin: TONE.olive, skull: [1.02, 0.99, 1.02, 1.04, 0.004], girth: 1.06, belly: 0.02 }, bib(0xc8c2b6), slimmer(shirt(0x7c1a12)), wide(vest(winter(0x14161c, { puff: 0.020 })), 0.10, 0.09), jeans(0x1a2132), pate('headM', TONE.olive, { iris: [0.04, 0.022, 0.012] }), { name: 'beard', paint: tress(HAIR.black, TONE.olive) }, hair('hairShort', HAIR.black, TONE.olive)),
  // 13 straight from the race piste: ski jacket open to the hem, goggles pushed up on the cap
  guest({ skin: TONE.tan, skull: [0.98, 1.02, 1, 1, 0] }, shell({ main: 0x11294a, yoke: 0xa8a9a6, print: 0xc9501a, f: FAB.shell }, 0.13, 0.10), hoodOf(0x11294a, FAB.shell), inner(0x17181c, FAB.twill), jeans(0x15171c), pate('headS', TONE.tan, { stubble: 0.5, rosy: 1.24 }), hair('hairShort', HAIR.blond, TONE.tan)),
  // 14 white bun, glasses, burgundy roll neck
  guest({ skin: TONE.fair, scale: 0.92, skull: [1.01, 0.98, 1, 1, 0.002] }, sweater(0x3f1218, 0, 'sweaterF'), jeans(0x191b21), pate('headF', TONE.fair, { rosy: 1.12 }), hair('hairBun', HAIR.white, TONE.fair), glasses(0x5a3a1c)),
  // 15 the boy with the peaked cap and the grey hoodie
  guest({ skin: TONE.fair, scale: 0.90, skull: [0.98, 0.96, 1, 0.95, -0.002] }, bib(0xb5b1a8), { name: 'fleece', paint: top({ main: 0x5b5e63, zip: 0x9a9a98, print: 0x5b5e63, f: FAB.fleece }) }, hoodOf(0x5b5e63, FAB.fleece), jeans(0x1c2740), pate('headM', TONE.fair, { rosy: 1.20 }), hair('hairShort', HAIR.brown, TONE.fair, true), cap(0x1d2f4a, 0x16181d)),
  // 16 navy down jacket, rust cap
  guest({ skin: TONE.tan, skull: [1.01, 1.02, 1, 1.03, 0.002], girth: 1.02 }, { ...bib(0x191b20), near: true }, { name: 'parka', over: ['sitPants', 'SIT', 0.5], paint: top({ main: 0x131c30, zip: 0x07080b, print: 0x9aa2ae, f: FAB.dull }) }, jeans(0x101218), pate('headM', TONE.tan, { stubble: 0.8 }), hair('hairShort', HAIR.dark, TONE.tan, true), hat(0x74290f)),
  // 17 black down jacket, blond, cream cap
  guest({ skin: TONE.fair, scale: 0.95, skull: [0.96, 1.01, 0.98, 0.95, 0] }, bib(0x6b2016), fem({ name: 'parka', over: ['sitPants', 'SIT', 0.5], paint: top({ main: 0x0c0d11, zip: 0x07080b, print: 0x0c0d11, f: FAB.shell }) }), jeans(0x0f1014), pate('headF', TONE.fair, { iris: [0.07, 0.10, 0.12] }), hair('hairLong', HAIR.blond, TONE.fair, true), hat(0xb7ab95)),
  // 18 grey beard and glasses, loden green
  guest({ skin: TONE.fair, skull: [1.03, 1, 1.03, 1.04, 0.005], girth: 1.08, belly: 0.04 }, bib(0xc8c2b6), inner(0xb8b2a6, FAB.twill), wide(winter(0x28301f, { puff: 0.015, f: FAB.fleece, collar: 1.1 }), 0.14, 0.09), jeans(0x2b241c), pate('headO', TONE.fair, { rosy: 1.24 }), { name: 'beard', paint: tress(HAIR.grey, TONE.fair) }, hair('hairRing', HAIR.grey, TONE.fair), glasses()),
  // 19 dark bun, light fleece
  guest({ skin: TONE.tan, scale: 0.93, skull: [0.97, 1, 0.98, 0.96, 0] }, bib(0x15161a), fem(collar({ name: 'fleece', paint: top({ main: 0x8a857a, zip: 0x2a2c31, print: 0x8a857a, f: FAB.fleece }) }, 0.06)), jeans(0x1a2233), pate('headF', TONE.tan, { iris: [0.05, 0.03, 0.02] }), hair('hairBun', HAIR.black, TONE.tan)),
  // 20 red fleece, black hair
  guest({ skin: TONE.olive, skull: [1, 1, 1, 1, 0.003] }, collar({ name: 'fleece', paint: top({ main: 0x7f150e, zip: 0x1a0606, print: 0xc9c4bc, f: FAB.fleece }) }, 0.07), inner(0xb5b0a4, FAB.twill), jeans(0x0f1015), pate('headS', TONE.olive, { stubble: 0.8, iris: [0.04, 0.022, 0.012] }), hair('hairShort', HAIR.black, TONE.olive)),
  // 21 charcoal ski jacket with orange shoulders, grey cap
  guest({ skin: TONE.fair, skull: [0.99, 1.02, 1, 1.02, 0.002], girth: 1.02 }, { ...bib(0x101115), near: true }, shell({ main: 0x17191e, yoke: 0x9a3410, print: 0x9a3410, f: FAB.dull }), hoodOf(0x17191e), jeans(0x121318), pate('headM', TONE.fair, { stubble: 0.5, rosy: 1.16 }), { name: 'beard', paint: tress([0.20, 0.070, 0.024], TONE.fair) }, hair('hairShort', [0.20, 0.070, 0.024], TONE.fair, true), hat(0x55575c, 0x46484d)),
  // 22 dark skin, slate jacket, dark cap
  guest({ skin: TONE.brown, skull: [1, 1.01, 1.02, 1.02, -0.001], girth: 1.02 }, collar(winter(0x2b2f37, { puff: 0.016 }), 0.07), inner(0x6e2f14), jeans(0x15171c), pate('headM', TONE.brown, { iris: [0.02, 0.012, 0.008] }), hair('hairShort', HAIR.black, TONE.brown, true), hat(0x1a1c21, 0x6e2f14)),
  // 23 out on the terrace: everything on
  guest({ skin: TONE.pink, skull: [1.02, 1, 1, 1.03, 0.002], girth: 1.05 }, winter(0x1c2026, { puff: 0.020 }), hoodOf(0x1c2026), jeans(0x12141b), pate('headO', TONE.pink, { stubble: 0.3, rosy: 1.32 }), hair('hairRing', HAIR.grey, TONE.pink, true), hat(0x2a2e36), scarf(0x5b1c14)),
  // 24 and 25 are on their feet: one leans on the back of a bench, one has taken her mug to the view
  guest({ skin: TONE.fair, skull: [1.02, 1.01, 1.02, 1.03, 0.004], girth: 1.05, belly: 0.03 }, bib(0xb9b4aa), { ...shirt(0x1f3c58), over: ['walkPants', 'CARRY'] }, walk(0x171c2a), pate('headO', TONE.fair, { stubble: 0.4, rosy: 1.14 }), hair('hairShort', HAIR.grey, TONE.fair)),
  guest({ skin: TONE.tan, scale: 0.95, skull: [0.97, 1, 0.98, 0.95, 0] }, { ...fem(winter(0x191b22, { puff: 0.010 })), over: ['walkPants', 'CARRY'] }, walk(0x0f1014), pate('headF', TONE.tan), hair('hairLong', HAIR.dark, TONE.tan, true), hat(0x8a8377), scarf(0x43201a)),
];
/** body scale: people are not clones */
export const TYPES = {
  boarderOrange: { gear: ['board', 'pack'], parts: [...packed(sport({ main: 0xe04a0c, print: 0xe04a0c, zip: 0x1a1410, lining: 0x1b1d22, f: neon(0.70) }, 0x0e0f12), 'strapsA', 'RIDE'), ...gloves(), ...boots('snowBoot'), ...head('headM', { skin: SKIN.fair }, false), HEL(), GOG(), bala()] },
  boarderNavy: { gear: ['boardDark'], parts: [...sport({ main: 0x141c30, yoke: 0x10182a, zip: 0x07080b, print: 0x8d97a8 }, 0x11151f), ...gloves(0x101116), ...boots('snowBoot', 0x1b1c20), ...head('headM', { skin: SKIN.tan }), hair('hairShort', HAIR.dark, SKIN.tan, true), hat(0x0d0e12)] },
  boarderYellow: { gear: ['boardGraphic'], parts: [{ name: 'suit', puff: 0.014, paint: top({ main: 0xd6da10, lining: 0x5c6010, f: neon(0.42) }) }, bib(0x0d0e11), { ...gloves()[1] }, { name: 'fistUp', paint: flat(0x0c0d10, FAB.leather) }, ...boots('snowBoot'), ...head('headS', { skin: SKIN.pink }).map(p => (p.name === 'eyes' ? p : { ...p, keep: faceOnly })), HEL(), ...GOGUP([0.10, 0.13, 0.16], 0x14161c), bala()] },
  boarderRed: { gear: ['boardPale'], parts: [...sport({ main: 0xd2300f, zip: 0x140808, zipLow: 0xd2300f, print: 0xd2300f, pocket: 0x9a200c, f: neon(0.60) }, 0x0b0b0e), ...gloves(), ...boots('snowBoot'), ...head('headM', { skin: SKIN.fair }, false), HEL(0x101218), GOG([0.09, 0.16, 0.26], 0x20242c), bala()] },
  skierOrange: { scale: 0.955, gear: ['skis', 'poles'], parts: [...sport({ main: 0xee5210, yoke: 0x22252c, zip: 0x15161a, print: 0x15161a, f: neon(0.70) }, 0x14161c, 0x22252c, 'skiPants'), ...gloves(), ...boots('skiBoot', 0x1c1f26, 0x0c0c0e), ...head('headF', { skin: SKIN.fair }, false), HEL(0x25282e), GOG([0.30, 0.12, 0.34], 0x101116), bala()] },
  hiker: { gear: ['pack'], parts: [bib(0x1a1b1f), ...packed([{ name: 'walkJacket', ...SHELL, paint: top({ main: 0xc8380c, yoke: 0xb8300a, zip: 0x121214, print: 0x121214, f: neon(0.65) }) }, { name: 'hood', paint: cloth(0xb8300a, neon(0.65)) }], 'strapsB', 'STROLL'), tucked({ name: 'walkPants', paint: cloth(0x13151a, FAB.twill) }), ...gloves(0x111214, FAB.fleece), ...boots('hikeBoot', 0x2a1f17), ...head('headM', { skin: SKIN.pink }), { name: 'beard', paint: tress(HAIR.brown, SKIN.pink) }, hair('hairShort', HAIR.brown, SKIN.pink, true), hat(0x3a3d42), scarf(0x16181c)] },
  skaterA: { skates: true, parts: [bib(0x17181c), { name: 'parka', ...OVER, paint: top({ main: 0x0d0f14, zip: 0x07070a, print: 0x6d7580, f: FAB.dull }) }, slim(walk(0x101219)), ...skates, ...gloves(), ...head('headM', { skin: SKIN.tan }), hair('hairShort', HAIR.black, SKIN.tan, true), hat(0x0b0c0f), scarf(0x1b1d24)] },
  skaterB: { skates: true, scale: 0.95, parts: [bib(0x2a2024), fem({ name: 'walkJacket', ...SHELL, paint: top({ main: 0x131722, zip: 0x090a0d, print: 0x131722, f: FAB.dull }) }), { name: 'hood', paint: cloth(0x131722, FAB.dull) }, slim(tucked({ name: 'walkPants', paint: cloth(0x0c0d12, FAB.twill) })), ...skates, ...gloves(0x1a1b20, FAB.fleece), ...head('headF', { skin: SKIN.fair }), hair('hairLong', HAIR.dark, SKIN.fair, true), hat(0x2b2024), scarf(0x3c2226)] },
  skaterC: { skates: true, parts: [bib(0x22252b), { name: 'parka', ...OVER, paint: top({ main: 0x141921, zip: 0x07070a, f: FAB.dull }) }, slim(walk(0x15161b)), ...skates, ...gloves(0x0e0e11), ...head('headO', { skin: SKIN.fair }), hair('hairRing', HAIR.grey, SKIN.fair), cap(0x0f1115)] },
  waiter: { gear: ['tray'], parts: [bib(0x7d0f08), { name: 'jersey', over: ['walkPants', 'CARRY'], paint: top({ main: 0xa5160c, zip: 0x3a0804, cuff: 0xa5160c, print: 0xd8cfc2, f: FAB.twill }) }, walk(0x0f1013), ...hands(SKIN.fair), ...boots('hikeBoot'), ...head('headM', { skin: SKIN.fair, iris: [0.05, 0.035, 0.02] }), hair('hairShort', HAIR.dark, SKIN.fair, true), hat(0x101116)] },
  ...Object.fromEntries(GUESTS.map((g, i) => ['guest' + i, g])),
};
