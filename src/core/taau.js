// Temporal upscaler: three.js' TAAUNode (MIT) with one more reason to drop old pixels.
// The original trusts its history wherever near and far things meet in one pixel, in a forest that is everywhere, so a flying ball or a skier drew a dotted trail
// in front of trees. Here the alpha channel says whether a pixel belongs to something that moves by itself; history of the other sort is thrown away.
// What appears from behind a mover starts as the average of its own kind and then takes in new samples as a running mean (1/2, 1/3, …) instead of a fixed small share,
// so it is clean after a few frames. Alpha in the history: 1 - AGE * share for the resting world, AGE * share for movers.
import TAAUNode from 'three/addons/tsl/display/TAAUNode.js';
import { clipAABB, flickerReduction } from 'three/addons/tsl/utils/TAAUtils.js';
import { float, Fn, uv, vec2, vec4, luminance, ivec2, mix, context, OnBeforeRenderPipeline, OnAfterRenderPipeline, safeHalfFloat, convertToTexture, projectionDepth } from 'three/tsl';
const AGE = 0.45;
class Taau extends TAAUNode {
  /** another inner resolution is no reason to start over: the history has the size of the output and stays valid. (The first question asks for a restart, the second one fits the stored depth) */
  updateBefore(frame) {
    const r = this._reprojection, real = r.needsHistoryReset, old = r.previousDepthNode.value.image.width > 1; let asked = 0;
    r.needsHistoryReset = () => (old && asked++ === 0 ? false : real.call(r)); try { super.updateBefore(frame); } finally { delete r.needsHistoryReset; }
  }
  setup(builder) {
    this.depthNode.build(builder); this.velocityNode.build(builder); this.beautyNode.build(builder);
    if (builder.renderPipeline && !builder.context.renderPipelineState.viewOffsetOwner) {
      builder.context.renderPipelineState.viewOffsetOwner = this;
      OnBeforeRenderPipeline(() => { const rt = this.beautyNode.isRTTNode ? this.beautyNode.renderTarget : this.beautyNode.passNode.renderTarget; this.setViewOffset(rt.texture.width, rt.texture.height); });
      OnAfterRenderPipeline(() => this.clearViewOffset());
    }
    const historyNode = this._historyTextureNode;
    const resolve = Fn(() => {
      const uvNode = uv(), inputSize = this.beautyNode.size(), inputSizeF = vec2(inputSize), pIn = uvNode.mul(inputSizeF);
      const closestTapF = pIn.sub(vec2(0.5).add(this._jitterOffset)).round(), closestTap = ivec2(closestTapF);
      // the 3 x 3 input pixels around the output pixel: how far away they are …
      const grid = [[0, 0], [-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]], cells = grid.map(([x, y]) => closestTap.add(ivec2(x, y)).clamp(ivec2(0), ivec2(inputSize).sub(1)).toConst());
      const depths = cells.map(c => projectionDepth(this.depthNode.load(c).r, this._cameraNearFar.x, this._cameraNearFar.y).toConst());
      const closestDepth = depths[0].toVar(), farthestDepth = depths[0].toVar(), closestTexel = cells[0].toVar(); for (let i = 1; i < 9; i++) { closestTexel.assign(depths[i].lessThan(closestDepth).select(cells[i], closestTexel)); closestDepth.assign(closestDepth.min(depths[i])); farthestDepth.assign(farthestDepth.max(depths[i])); }
      const historyUV = this._reprojection.getHistoryUV(uvNode, closestTexel).toConst(), previousDepth = this._reprojection.getPreviousDepth(historyUV, this._cameraNearFar);
      const historyColor = safeHalfFloat(historyNode.sample(historyUV)).toConst();
      // … and their colours
      const taps = []; let lo, hi; const moment1 = vec4(0).toVar(), moment2 = vec4(0).toVar(), kin = vec4(0).toVar(); // kin: neighbours that move like the pixel itself and are about as far away
      for (let i = 0; i < 9; i++) {
        const tap = closestTap.add(ivec2(...grid[i])), c = safeHalfFloat(this.beautyNode.load(cells[i])).toConst(), here = depths[0].oneMinus(), there = depths[i].oneMinus(); taps.push([tap, c]);
        const level = here.min(there).greaterThanEqual(here.max(there).mul(0.72)); // about equally far away
        lo = lo ? lo.min(c) : c; hi = hi ? hi.max(c) : c; moment1.addAssign(c); moment2.addAssign(c.pow2()); kin.addAssign(vec4(c.rgb, 1).mul(c.a.sub(taps[0][1].a).abs().lessThan(0.5).and(level).select(float(1), float(0))));
      }
      const sampleMin = lo.toConst(), sampleMax = hi.toConst(), centerColor = taps[0][1];
      const wasStill = historyColor.a.greaterThan(0.5).toConst(), seam = sampleMin.a.lessThan(0.5).and(sampleMax.a.greaterThan(0.5)).toConst(); // seam: mover and world side by side
      const foreign = seam.not().and(wasStill.notEqual(sampleMin.a.greaterThan(0.5))); // the old pixel showed a mover and this one does not, or the other way round
      const share = wasStill.select(historyColor.a.oneMinus(), historyColor.a).div(AGE).clamp(0, 1).toConst();
      const isValidUV = historyUV.greaterThanEqual(0).all().and(historyUV.lessThanEqual(1).all()).and(foreign.not()).toConst();
      const isEdge = farthestDepth.sub(closestDepth).greaterThan(this.edgeDepthDiff), isDisocclusion = closestDepth.sub(previousDepth).greaterThan(this.depthThreshold);
      let before = previousDepth.oneMinus(); { const px = vec2(0.8).div(inputSizeF); for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) before = before.max(this._reprojection.previousDepthNode.sample(historyUV.add(px.mul(vec2(x, y)))).r.oneMinus()); }
      const uncovered = closestDepth.oneMinus().add(4e-6).lessThan(before.mul(0.72)); // the constant swallows rounding errors in the sky // something much nearer stood here or right beside it before (1 - depth goes with 1 / distance)
      const hasValidHistory = isValidUV.and(uncovered.not()).and(isEdge.or(isDisocclusion.not())).and(seam.or(share.lessThan(0.9))).toConst(); // a pixel that was part of a seam starts afresh
      // Lanczos reconstruction from the jittered samples
      const kernelScale = hasValidHistory.select(vec2(historyNode.size()).div(inputSizeF).min(1.99), vec2(1)).toConst(), sumColor = vec4(0).toVar(), sumWeight = float(0).toVar();
      for (const [tap, c] of taps) { const delta = pIn.sub(vec2(tap).add(vec2(0.5).add(this._jitterOffset))).mul(kernelScale), d2 = delta.dot(delta), taper = d2.mul(0.25).oneMinus().max(0), w = d2.oneMinus().mul(taper.pow2()).mul(taper).toConst(); sumColor.addAssign(c.mul(w)); sumWeight.addAssign(w); }
      const hasCoverage = sumWeight.greaterThan(1e-5), currentColor = hasCoverage.select(sumColor.div(sumWeight.max(1e-5)).clamp(sampleMin, sampleMax), centerColor).toConst();
      // variance clipping
      const mean = moment1.div(9).toConst(), motionFactor = uvNode.sub(historyUV).mul(inputSizeF).length().div(this.maxVelocityLength).saturate(), varianceGamma = mix(0.5, 1, motionFactor.oneMinus().pow2());
      const variance = moment2.div(9).sub(mean.pow2()).max(0).sqrt().mul(varianceGamma), minColor = mean.sub(variance), maxColor = mean.add(variance);
      const past = vec4(historyColor.rgb, mean.a).toConst(), clipped = clipAABB(mean.clamp(minColor, maxColor), past, minColor, maxColor);
      const meanLuma = luminance(mean.rgb).toConst(), thinFeature = luminance(currentColor.rgb).sub(meanLuma).abs().div(meanLuma).smoothstep(0, 0.2);
      const canLock = isValidUV.and(closestDepth.sub(previousDepth).abs().greaterThan(this.depthThreshold).not()), kept = past.clamp(sampleMin.mul(0.5), sampleMax.mul(1.5)), locked = mix(clipped, vec4(kept.rgb, past.a), canLock.select(thinFeature, float(0)));
      const currentWeight = hasCoverage.select(sumWeight.mul(kernelScale.x.mul(kernelScale.y)), 0).mul(this.currentFrameWeight).toVar(); currentWeight.assign(hasValidHistory.select(currentWeight.add(motionFactor).saturate(), 1));
      const young = hasValidHistory.select(seam.select(float(0), share), float(1)).toConst(), own = kin.rgb.div(kin.a.max(1)).toConst(); currentWeight.assign(currentWeight.max(young));
      const color = flickerReduction(vec4(mix(currentColor.rgb, own, young.mul(0.85)), 1), locked, currentWeight).rgb, next = seam.select(float(1), young.div(young.add(1))).mul(AGE).toConst();
      return vec4(color, centerColor.a.greaterThan(0.5).select(next.oneMinus(), next));
    });
    const sharedContext = context(builder.getSharedContext()); this._resolveMaterial.contextNode = sharedContext; this._resolveMaterial.fragmentNode = resolve(); this._seedMaterial.contextNode = sharedContext; const first = this.beautyNode.sample(uv()); this._seedMaterial.fragmentNode = vec4(first.rgb, first.a.greaterThan(0.5).select(float(1 - AGE), float(AGE))); /* one sample old, so the next ones count fully */
    return this._textureNode;
  }
}
export const taau = (beauty, depth, velocity, camera) => new Taau(convertToTexture(beauty), depth, velocity, camera);
