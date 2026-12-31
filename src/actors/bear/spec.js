// Brown bear skeleton, standing square, about 2.1 m long and 1.15 m at the hump (fur included). Same conventions as the human: faces -Z, R = +X, soles on y = 0.
// arm… = front legs, leg… = hind legs, clavicle… = shoulder blade (pivots near the spine, so a small roll lifts the whole shoulder: that is what makes a bear's shoulders roll).
const S = ['L', 'R'];
export const BEAR = {
  bones: [
    { name: 'hips', parent: null, at: [0, 0.86, 0.43] }, { name: 'spine', parent: 'hips', at: [0, 0.88, 0.17] }, { name: 'chest', parent: 'spine', at: [0, 0.86, -0.12] }, { name: 'neck', parent: 'chest', at: [0, 0.885, -0.47] }, { name: 'head', parent: 'neck', at: [0, 0.925, -0.70] },
    { name: 'jaw', parent: 'head', at: [0, 0.8580, -0.7760] }, { name: 'belly', parent: 'spine', at: [0, 0.66, 0.12] }, { name: 'tail', parent: 'hips', at: [0, 0.90, 0.79] },
    ...S.flatMap(s => { const k = s === 'R' ? 1 : -1; return [
      { name: 'ear' + s, parent: 'head', at: [0.110 * k, 0.998, -0.758] },
      { name: 'clavicle' + s, parent: 'chest', at: [0.030 * k, 0.950, -0.345] }, { name: 'upperArm' + s, parent: 'clavicle' + s, at: [0.190 * k, 0.735, -0.530] }, { name: 'lowerArm' + s, parent: 'upperArm' + s, at: [0.205 * k, 0.480, -0.335] }, { name: 'hand' + s, parent: 'lowerArm' + s, at: [0.187 * k, 0.140, -0.385] }, { name: 'fing' + s, parent: 'hand' + s, at: [0.184 * k, 0.036, -0.500] },
      { name: 'upperLeg' + s, parent: 'hips', at: [0.140 * k, 0.755, 0.540] }, { name: 'lowerLeg' + s, parent: 'upperLeg' + s, at: [0.194 * k, 0.405, 0.365] }, { name: 'foot' + s, parent: 'lowerLeg' + s, at: [0.174 * k, 0.112, 0.550] }, { name: 'toe' + s, parent: 'foot' + s, at: [0.184 * k, 0.034, 0.390] },
    ]; }),
  ],
  chains: {
    armL: { bones: ['upperArmL', 'lowerArmL', 'handL'], pole: [-0.15, 0, 1] }, armR: { bones: ['upperArmR', 'lowerArmR', 'handR'], pole: [0.15, 0, 1] },
    legL: { bones: ['upperLegL', 'lowerLegL', 'footL'], pole: [-0.15, 0, -1] }, legR: { bones: ['upperLegR', 'lowerLegR', 'footR'], pole: [0.15, 0, -1] },
  },
  chest: 'chest', head: 'head', mass: 260,
  radii: { hips: 0.27, chest: 0.30, head: 0.17, upperArmL: 0.13, upperArmR: 0.13, lowerArmL: 0.10, lowerArmR: 0.10, handL: 0.09, handR: 0.09, upperLegL: 0.15, upperLegR: 0.15, lowerLegL: 0.11, lowerLegR: 0.11, footL: 0.09, footR: 0.09 },
};
/** jaw opening (radians about X) the mouth was sculpted with; the shipped rest pose is closed */
export const JAW_OPEN = 0.42;
