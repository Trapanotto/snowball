// Postures the clothes are draped in (bake time). A bone pointing down swings forward for +x, one pointing up (spine, neck) leans forward for -x.
const G = [['R', 1], ['L', -1]];
/** riding stance: knees and hips bent, arms carried in front */
export const RIDE = P => { P.root(0, 0, 0, -0.06, 0, 0); P.r('spine', -0.07, 0.04, 0).r('chest', -0.08, 0.06, 0.01).r('neck', 0.06, 0, 0).r('head', 0.10, 0, 0);
  P.r('upperLegR', 0.44, -0.08, 0.20).r('lowerLegR', -0.64, 0, 0).r('footR', 0.26, 0, -0.16); P.r('upperLegL', 0.52, 0.08, -0.22).r('lowerLegL', -0.76, 0, 0).r('footL', 0.30, 0, 0.16);
  P.r('upperArmR', 0.30, 0.1, -0.22).r('lowerArmR', 0.62, 0.25, -0.1); P.r('upperArmL', 0.20, -0.1, 0.18).r('lowerArmL', 0.80, -0.25, 0.1); };
/** standing at ease, arms hanging, elbows a little bent: walkers, skaters, people looking on */
export const HANG = P => { P.root(0, 0, 0, 0, 0, 0.01); P.r('spine', -0.04, 0.02, 0).r('chest', -0.04, 0.02, -0.01).r('neck', 0.02, 0, 0).r('head', 0.05, 0, 0);
  for (const [s, g] of G) P.r('upperLeg' + s, 0.12 + (g > 0 ? 0.06 : -0.02), 0, 0.05 * g).r('lowerLeg' + s, g > 0 ? -0.24 : -0.12, 0, 0).r('foot' + s, 0.06, 0, -0.05 * g);
  P.r('upperArmR', 0.14, 0, -0.52).r('lowerArmR', 0.42, 0.10, 0.02); P.r('upperArmL', 0.06, 0, 0.55).r('lowerArmL', 0.34, -0.08, -0.02); };
/** HANG with the arms a hand's breadth off the body. A loose shell jacket has to be draped like this: with hanging arms its sleeves start inside its own flanks and the cloth knots */
export const STROLL = P => { HANG(P); P.r('upperArmR', 0.20, 0, -0.34).r('upperArmL', 0.12, 0, 0.36); };
/** sitting on a 45 cm bench, forearms towards the table */
export const SIT = P => { P.root(0, -0.38, 0, -0.02, 0, 0); P.r('spine', -0.12, 0.03, 0).r('chest', -0.10, 0.03, 0.01).r('neck', 0.04, 0, 0).r('head', 0.10, 0, 0);
  for (const [s, g] of G) P.r('upperLeg' + s, 1.50, -0.12 * g, 0.10 * g).r('lowerLeg' + s, g > 0 ? -1.40 : -1.56, 0, 0).r('foot' + s, 0, 0, 0);
  P.r('upperArmR', 0.55, 0.0, -0.36).r('lowerArmR', 0.95, 0.45, 0.10); P.r('upperArmL', 0.46, 0.0, 0.38).r('lowerArmL', 1.05, -0.50, -0.10); };
/** both hands in front of the belly holding a tray */
export const CARRY = P => { P.root(0, 0, 0, 0.02, 0, 0); P.r('spine', -0.01, 0, 0).r('chest', 0.01, 0, 0);
  for (const [s, g] of G) P.r('upperLeg' + s, 0.10, 0, 0.03 * g).r('lowerLeg' + s, -0.16, 0, 0).r('foot' + s, 0.06, 0, -0.03 * g).r('upperArm' + s, 0.20, 0, -0.50 * g).r('lowerArm' + s, 1.32, 0.16 * g, 0.02 * g); };
/** on skis: feet parallel under the hips, shins pressed forward, hands in front */
export const SKI = P => { P.root(0, 0, 0, -0.10, 0, 0); P.r('spine', -0.12, 0, 0).r('chest', -0.10, 0, 0).r('neck', 0.10, 0, 0).r('head', 0.10, 0, 0);
  for (const [s, g] of G) P.r('upperLeg' + s, 0.62 + 0.05 * g, 0, 0.02 * g).r('lowerLeg' + s, -0.78, 0, 0).r('foot' + s, 0.24, 0, -0.02 * g).r('upperArm' + s, 0.35, 0.05 * g, -0.30 * g).r('lowerArm' + s, 0.75, 0.25 * g, 0); };
