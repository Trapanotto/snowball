// Human skeleton in A-pose (arms 45 degrees down), 1.78 m tall in boots. Bone names are used by gameplay and ragdoll: do not rename.
// The first 19 bones are the skeleton. Everything after them is a leaf that only shapes the mesh: finger / jaw bones driven by clips,
// and "half" bones that always take half the turn of their sibling joint, which keeps elbows, knees, hips and shoulders full when they bend.
const S = ['L', 'R'], sg = s => (s === 'R' ? 1 : -1);
const J = { // right side joints
  clavicle: [0.035, 1.415, 0.010], upperArm: [0.176, 1.402, 0.018], lowerArm: [0.374, 1.199, 0.026], hand: [0.556, 1.013, 0.000],
  upperLeg: [0.094, 0.925, 0.000], lowerLeg: [0.112, 0.505, -0.008], foot: [0.122, 0.098, 0.022],
  fingers: [0.6205, 0.9475, -0.0115], tips: [0.6515, 0.9165, -0.0155], thumb: [0.5730, 0.9900, -0.0300],
};
const at = (n, s) => [J[n][0] * sg(s), J[n][1], J[n][2]];
export const HUMAN = {
  bones: [
    { name: 'hips', parent: null, at: [0, 0.97, 0] }, { name: 'spine', parent: 'hips', at: [0, 1.09, 0.012] }, { name: 'chest', parent: 'spine', at: [0, 1.25, 0.018] }, { name: 'neck', parent: 'chest', at: [0, 1.495, 0.022] }, { name: 'head', parent: 'neck', at: [0, 1.575, 0.008] },
    ...S.flatMap(s => [
      { name: 'clavicle' + s, parent: 'chest', at: at('clavicle', s) }, { name: 'upperArm' + s, parent: 'clavicle' + s, at: at('upperArm', s) }, { name: 'lowerArm' + s, parent: 'upperArm' + s, at: at('lowerArm', s) }, { name: 'hand' + s, parent: 'lowerArm' + s, at: at('hand', s) },
      { name: 'upperLeg' + s, parent: 'hips', at: at('upperLeg', s) }, { name: 'lowerLeg' + s, parent: 'upperLeg' + s, at: at('lowerLeg', s) }, { name: 'foot' + s, parent: 'lowerLeg' + s, at: at('foot', s) },
    ]),
    { name: 'jaw', parent: 'head', at: [0, 1.600, -0.012] },
    ...S.flatMap(s => [
      { name: 'fingers' + s, parent: 'hand' + s, at: at('fingers', s) }, { name: 'tips' + s, parent: 'fingers' + s, at: at('tips', s) }, { name: 'thumb' + s, parent: 'hand' + s, at: at('thumb', s) },
      { name: 'halfArm' + s, parent: 'clavicle' + s, at: at('upperArm', s), half: 'upperArm' + s }, { name: 'halfElbow' + s, parent: 'upperArm' + s, at: at('lowerArm', s), half: 'lowerArm' + s },
      { name: 'halfLeg' + s, parent: 'hips', at: at('upperLeg', s), half: 'upperLeg' + s }, { name: 'halfKnee' + s, parent: 'upperLeg' + s, at: at('lowerLeg', s), half: 'lowerLeg' + s },
    ]),
  ],
  chains: { armL: { bones: ['upperArmL', 'lowerArmL', 'handL'], pole: [-0.2, -0.5, 1] }, armR: { bones: ['upperArmR', 'lowerArmR', 'handR'], pole: [0.2, -0.5, 1] }, legL: { bones: ['upperLegL', 'lowerLegL', 'footL'], pole: [0, 0, -1] }, legR: { bones: ['upperLegR', 'lowerLegR', 'footR'], pole: [0, 0, -1] } },
  chest: 'chest', head: 'head', mass: 78,
  radii: { hips: 0.15, chest: 0.17, head: 0.135, upperArmL: 0.07, upperArmR: 0.07, lowerArmL: 0.06, lowerArmR: 0.06, handL: 0.06, handR: 0.06, upperLegL: 0.1, upperLegR: 0.1, lowerLegL: 0.075, lowerLegR: 0.075, footL: 0.075, footR: 0.075 },
};
/** number of real joints: poses and IK only ever touch these plus jaw / fingers / tips / thumb */
export const CORE = 19;
