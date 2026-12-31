// Renderer + cinematic post pipeline.
//   scene (MRT: colour / normal / velocity+depth, rendered at `scale`) -> GTAO (fed back into next frame's ambient term)
//   -> TAA upscale to output -> FX layer (powder, soft particles) -> tile-max motion blur -> bloom -> lens, grade, grain
import * as THREE from 'three/webgpu';
import {
  pass, mrt, output, normalView, velocity, packNormalToRGB, unpackRGBToNormal, sample, builtinAOContext, positionView,
  texture, screenUV, screenCoordinate, uv, uniform, uniformArray, Fn, If, Loop, int, float, vec2, vec3, vec4, mix, smoothstep, max, min, length, dot, fract, sin, select, rtt, luminance, step, pow, exp, abs, tanh, dFdx, dFdy
} from 'three/tsl';
import { taau } from './taau.js';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { trackView, worldVelocity } from './view.js';
import { programs } from './programs.js';
import './skin.js';

/** The picture stages of three prepare their material anew for every program that reads them, and it would be translated again each time. Once is enough. */
const onceOnly = (node, mat) => { const setup = node.setup; let kept = null; node.setup = function (b) { const r = setup.call(this, b), m = mat(); if (kept) [m.contextNode, m.fragmentNode, m.version] = kept; else kept = [m.contextNode, m.fragmentNode, m.version]; return r; }; return node; };
const stage = (...a) => { const n = rtt(...a); return onceOnly(n, () => n._quadMesh.material); };
/** all five sizes of the glow share one program: weights and offsets come as numbers instead of being written into the code */
function oneGlowProgram(bloomNode) {
  bloomNode._getSeparableBlurMaterial = (ctx, radius) => {
    const s = radius / 3, k = i => (i < radius ? (0.39894 * Math.exp((-0.5 * i * i) / (s * s))) / s : 0), off = [], wgt = []; for (let i = 1; i < 22; i += 2) { const a = k(i), b = k(i + 1), w = a + b; off.push(w ? (i * a + (i + 1) * b) / w : 0); wgt.push(w); }
    const src = texture(null), O = uniformArray(off, 'float'), W = uniformArray(wgt, 'float'), n = uniform(Math.floor(radius / 2), 'int'), mid = uniform(k(0)), invSize = uniform(new THREE.Vector2()), direction = uniform(new THREE.Vector2(0.5, 0.5)), m = new THREE.NodeMaterial(); m.name = 'glow blur'; m.contextNode = ctx;
    m.fragmentNode = Fn(() => { const p = uv(), sum = src.sample(p).rgb.mul(mid).toVar(); Loop({ start: int(0), end: n, type: 'int', condition: '<' }, ({ i }) => { const d = direction.mul(invSize).mul(O.element(i)); sum.addAssign(src.sample(p.add(d)).rgb.add(src.sample(p.sub(d)).rgb).mul(W.element(i))); }); return vec4(sum, 1); })();
    return Object.assign(m, { colorTexture: src, direction, invSize });
  };
  return bloomNode;
}

export class Gfx {
  constructor(canvas, opts = {}) {
    this.opts = { scale: 0.72, maxPixels: 2560 * 1440, ao: true, timestamps: false, ...opts };
    this.renderer = new THREE.WebGPURenderer({ canvas, antialias: false, powerPreference: 'high-performance', trackTimestamp: this.opts.timestamps });
    this.scene = new THREE.Scene();
    this.fxScene = new THREE.Scene();           // premultiplied, depth-tested by hand against the main pass
    this.camera = new THREE.PerspectiveCamera(66, 16 / 9, 0.12, 9000);
    this.camera.rotation.order = 'YXZ';
    this.u = {
      exposure: uniform(1), shutter: uniform(0.62), blurDt: uniform(1), distort: uniform(0.045), vignette: uniform(0.42), grain: uniform(0.028),
      bloom: uniform(0.42), aoDirect: uniform(0.22), aoAmbient: uniform(1.0), sat: uniform(1.04), contrast: uniform(1.0), toe: uniform(0.82), toeAt: uniform(0.022), pale: uniform(0.75), fade: uniform(0), frame: uniform(0), aberration: uniform(0.0012), warmTint: uniform(new THREE.Vector3(1, 1, 1)), speedLines: uniform(0),
    };
    this.frame = 0;
  }

  async init() {
    const { renderer, scene, camera, u, opts } = this;
    await renderer.init();
    // three falls back to WebGL without a word when there is no adapter, and weak adapters lack what the picture needs: say so instead of drawing half a world
    const back = renderer.backend, lim = back.device?.limits; if (!back.isWebGPUBackend || !lim || lim.maxTextureDimension2D < 8192 || lim.maxColorAttachments < 8) throw Object.assign(new Error('no usable WebGPU'), { gpu: true });
    back.compatibilityMode = false; // browsers that do not know the newer feature name yet would get broken shadow code
    programs.loading = !!opts.live; programs.attach(renderer);
    const lost = renderer.onDeviceLost; renderer.onDeviceLost = info => { lost.call(renderer, info); this.lost?.(info); };
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.setClearColor(0x000000, 0); // alpha 0: the FX layer composites with premultiplied alpha

    // --- main pass ------------------------------------------------------------------------------------------------
    const scenePass = this.scenePass = pass(scene, camera);
    scenePass.name = 'Main';
    scenePass.setMRT(mrt({ output, normal: packNormalToRGB(normalView), velocity: vec4(velocity, positionView.z.negate(), 1) }));
    scenePass.setResolutionScale(opts.scale);
    scenePass.getTexture('normal').type = THREE.UnsignedByteType;
    const color = scenePass.getTextureNode('output'), depth = scenePass.getTextureNode('depth'), vel = scenePass.getTextureNode('velocity');
    this.depthNode = depth; this.velocityNode = vel;

    // --- ambient occlusion ----------------------------------------------------------------------------------------
    let lit = color;
    if (opts.ao) {
      const normals = sample(p => unpackRGBToNormal(scenePass.getTextureNode('normal').sample(p)));
      const aoNode = this.aoNode = ao(depth, normals, camera); onceOnly(aoNode, () => aoNode._material);
      aoNode.resolutionScale = 0.5 * opts.scale; aoNode.radius.value = 0.9; aoNode.samples.value = 9; aoNode.scale && (aoNode.scale.value = 1.25);
      // Previous frame's AO, reprojected, drives only the ambient part of every material.
      const prevAO = texture(aoNode._aoRenderTarget.texture);
      const aoLookup = Fn(builder => {
        const { isShadowPassMaterial, userData } = builder.material; if (isShadowPassMaterial || userData.aoMask === 0) return float(1); // shadow maps have no ambient light. aoMask: 0 or a node, where a material takes screen-space occlusion at all
        const mv = velocity.mul(vec2(0.5, -0.5)); // clamped: fast surfaces must not fetch foreign AO; spinning objects opt out via userData.staticAO
        const p = userData.staticAO ? screenUV : screenUV.sub(mv.mul(min(float(1), float(0.03).div(length(mv).max(1e-5)))));
        const k = u.aoAmbient.mul(smoothstep(110, 45, positionView.z.negate())); return mix(float(1), prevAO.sample(p).r, userData.aoMask ? k.mul(userData.aoMask) : k);
      });
      scenePass.contextNode = builtinAOContext(aoLookup());
      lit = vec4(color.rgb.mul(mix(float(1), aoNode.getTextureNode().sample(uv()).r, u.aoDirect.mul(smoothstep(90, 35, vel.sample(uv()).z)))), 1);
    }
    // alpha: 1 = part of the resting world, 0 = moves by itself (ball, people, machines); the upscaler never mixes the two
    const still = Fn(() => { const p = uv(), v = vel.sample(p).toVar(); const ndc = vec2(p.x, p.y.oneMinus()).mul(2).sub(1); return v.z.greaterThan(0.01).select(smoothstep(1.2, 3, length(v.xy.sub(worldVelocity(ndc, v.z)).mul(vec2(vel.size())).mul(0.5))).oneMinus(), float(1)); });
    const litTex = stage(vec4(lit.rgb, still()), null, null, { resolutionScale: opts.scale, type: THREE.HalfFloatType, depthBuffer: false });
    this.litTex = litTex;

    // --- temporal upscale -----------------------------------------------------------------------------------------
    const taa = this.taa = taau(litTex, depth, vel, camera);
    taa.currentFrameWeight = 0.045; taa.maxVelocityLength = 90; taa.depthThreshold = 0.0008;
    const taaTex = taa.getTextureNode();

    // --- soft FX layer (powder etc.) --------------------------------------------------------------------------------
    const fxPass = this.fxPass = pass(this.fxScene, camera, { depthBuffer: false });
    fxPass.name = 'FX';
    fxPass.setResolutionScale(0.5);
    const fxTex = fxPass.getTextureNode();
    const composed = stage(Fn(() => { const f = fxTex.sample(uv()); return vec4(taaTex.sample(uv()).rgb.mul(f.a.oneMinus().max(0)).add(f.rgb), 1); })(), null, null, { type: THREE.HalfFloatType, depthBuffer: false });

    // --- motion blur (McGuire style, tile max + neighbour max) ------------------------------------------------------
    const toUV = vec2(0.5, -0.5), shutter = u.shutter.mul(u.blurDt);
    const TILE = 1 / 40;
    const tileMax = stage(Fn(() => {
      const best = vec3(0).toVar(); const span = abs(vec2(dFdx(uv().x), dFdy(uv().y))); // one pixel here = one tile
      Loop({ start: int(0), end: int(7), name: 'j' }, ({ j }) => { Loop({ start: int(0), end: int(7), name: 'i' }, ({ i }) => {
        const o = vec2(float(i), float(j)).div(6).sub(0.5).mul(span);
        const vw = vel.sample(uv().add(o)); const v = vw.xy.mul(vw.w); const l = dot(v, v);
        best.assign(select(l.greaterThan(best.z), vec3(v, l), best));
      }); });
      return vec4(best, 1);
    })(), null, null, { resolutionScale: TILE, type: THREE.HalfFloatType, depthBuffer: false });
    tileMax.value.minFilter = tileMax.value.magFilter = THREE.NearestFilter;
    const nbMax = stage(Fn(() => {
      const best = vec3(0).toVar(); const px = vec2(1).div(vec2(tileMax.size()));
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const v = tileMax.sample(uv().add(px.mul(vec2(i, j)))).xyz; best.assign(select(v.z.greaterThan(best.z), v, best)); }
      return vec4(best, 1);
    })(), null, null, { resolutionScale: TILE, type: THREE.HalfFloatType, depthBuffer: false });

    const ign = Fn(([p]) => fract(float(52.9829189).mul(fract(dot(p, vec2(0.06711056, 0.00583715))))));
    const lens = Fn(([p]) => { // barrel distortion of an action-cam lens, normalised so corners stay inside the frame
      const asp = u.aspect; const d = p.sub(0.5).mul(2).mul(vec2(asp, 1)); const r2 = dot(d, d); const c2 = asp.mul(asp).add(1);
      const f = u.distort.mul(r2).add(1).div(u.distort.mul(c2).add(1)); return p.sub(0.5).mul(f).add(0.5);
    });
    u.aspect = uniform(16 / 9);
    const BLUR = 20; // samples at most: fewer show as a hatch on people who fly past
    const blurred = Fn(([p]) => {
      const n = ign(screenCoordinate.xy.add(u.frame.mul(5.588238)));
      const vn = nbMax.sample(p.add(vec2(n.sub(0.5), fract(n.mul(7.13)).sub(0.5)).mul(TILE * 0.5))).xy.mul(toUV).mul(shutter).toVar();
      const px = vec2(composed.size()); const lenN = length(vn.mul(px)); const maxLen = px.y.mul(0.085);
      vn.mulAssign(min(float(1), maxLen.div(lenN.max(1e-3))));
      const c0 = vel.sample(p); const v0 = c0.xy.mul(c0.w).mul(toUV).mul(shutter); const l0 = min(length(v0.mul(px)), maxLen).max(0.5).toVar(); const z0 = c0.z;
      const base = composed.sample(p).rgb.toVar(), res = base.toVar();
      If(lenN.greaterThan(0.75), () => { // short streaks need few samples, resting pixels none
      const N = min(lenN, maxLen).mul(0.4).add(3).clamp(4, BLUR).floor().toVar(), w0 = N.div(l0).mul(0.6).clamp(0.05, 8), acc = vec4(base.mul(w0), w0).toVar();
      Loop({ start: int(0), end: int(N), name: 'i' }, ({ i }) => {
        const t = float(i).add(n).div(N).sub(0.5); const q = p.add(vn.mul(t)); const c = vel.sample(q).level(0);
        const lq = min(length(c.xy.mul(c.w).mul(toUV).mul(shutter).mul(px)), maxLen).max(0.5); const zq = c.z; const dist = abs(t).mul(min(lenN, maxLen));
        const soft = min(z0, zq).mul(0.06).add(0.12);
        const front = zq.sub(z0).div(soft).oneMinus().clamp(0, 1), back = z0.sub(zq).div(soft).oneMinus().clamp(0, 1);
        const coneQ = dist.div(lq.mul(0.5)).oneMinus().clamp(0, 1), cone0 = dist.div(l0.mul(0.5)).oneMinus().clamp(0, 1);
        const cylQ = smoothstep(lq.mul(0.48), lq.mul(0.53), dist).oneMinus(), cyl0 = smoothstep(l0.mul(0.48), l0.mul(0.53), dist).oneMinus();
        const w = front.mul(coneQ).add(back.mul(cone0)).add(cylQ.mul(cyl0).mul(2));
        acc.addAssign(vec4(composed.sample(q).level(0).rgb.mul(w), w));
      });
      res.assign(acc.rgb.div(acc.a.max(1e-4))); });
      return res;
    });

    const bloomNode = this.bloomNode = oneGlowProgram(bloom(composed, 1, 0.55, 0.86)); bloomNode.setResolutionScale(0.25);

    // --- lens, grade, encode ----------------------------------------------------------------------------------------
    const finish = Fn(() => {
      const s = screenUV; const p = lens(s); const c2 = s.sub(0.5);
      const ca = c2.mul(dot(c2, c2)).mul(u.aberration.mul(8));
      const mid = blurred(p).toVar();
      mid.r.assign(mix(mid.r, composed.sample(p.add(ca)).r, smoothstep(0.0, 0.004, length(ca)).mul(0.5)));
      mid.addAssign(bloomNode.sample(p).rgb.mul(u.bloom));
      const x = mid.mul(u.exposure).mul(u.warmTint).toVar();
      const r = length(c2.mul(vec2(1.0, 0.92)));
      x.mulAssign(smoothstep(0.32, 0.86, r).mul(u.vignette).oneMinus());
      const L = luminance(x); x.assign(mix(vec3(L), x, u.sat).max(0));
      x.assign(pow(x.div(0.18), vec3(u.contrast)).mul(0.18));
      // the camera of the clip lets the darkest tenth sink to near black: only below ~5 % brightness, mostly by brightness so the blues keep their hue
      const toe = v => exp(v.div(u.toeAt).negate()).mul(u.toe).oneMinus(); x.mulAssign(mix(vec3(toe(luminance(x))), toe(x), 0.3));
      // the brightest snow turns cream, not yellow
      const lum = luminance(x), pale = smoothstep(0.34, 1.0, lum).mul(u.pale); x.assign(mix(x, vec3(1.03, 1, 0.965).mul(lum), pale));
      // identity up to `a`, then a soft per-channel shoulder: keeps the saturated blue hour and rolls lamps off gently
      const a = 0.56; const y = select(x.lessThan(a), x, tanh(x.sub(a).div(1 - a).mul(0.82).min(9)).mul(1 - a).add(a));
      const enc = select(y.lessThan(0.0031308), y.mul(12.92), pow(y.max(1e-5), vec3(1 / 2.4)).mul(1.055).sub(0.055)).toVar();
      const g = fract(sin(dot(screenCoordinate.xy.add(u.frame.mul(1.618)), vec2(12.9898, 78.233))).mul(43758.5453)).sub(0.5);
      enc.addAssign(g.mul(u.grain).mul(mix(float(1), float(0.45), luminance(enc))));
      return vec4(mix(enc, vec3(0.02, 0.05, 0.11), u.fade), 1);
    });
    const pipe = this.pipeline = new THREE.RenderPipeline(renderer);
    pipe.outputColorTransform = false;
    pipe.outputNode = finish();
    this.debugNodes = { color, taa: taaTex, composed, nbMax, tileMax, vel, ao: this.aoNode?.getTextureNode(), still: litTex };
    const view = new URLSearchParams(location.search).get('view');
    if (view && this.debugNodes[view]) { const d = this.debugNodes; const v = d[view]; pipe.outputNode = view === 'vel' ? vec4(abs(v.sample(screenUV).xy).mul(8), 0, 1) : view === 'still' ? vec4(vec3(v.sample(screenUV).a), 1) : view === 'ao' ? vec4(vec3(v.sample(screenUV).r), 1) : vec4(pow(v.sample(screenUV).rgb.max(0), vec3(1 / 2.2)), 1); }
    this.resize();
  }

  setScale(s) { this.opts.scale = s; this.scenePass.setResolutionScale(s); this.litTex.setResolutionScale(s); if (this.aoNode) this.aoNode.resolutionScale = 0.5 * s; }

  resize(w = window.innerWidth, h = window.innerHeight) {
    let pr = this.opts.pixelRatio ?? Math.min(window.devicePixelRatio || 1, 2); const px = w * h * pr * pr; if (px > this.opts.maxPixels) pr *= Math.sqrt(this.opts.maxPixels / px);
    this.renderer.setPixelRatio(pr); this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.u.aspect.value = w / h;
  }

  /** camera jumped: forget the accumulated picture and skip motion blur, so nothing of the old view lingers */
  cut() { this._cut = 2; this.taa._historyRenderTarget.setSize(2, 2); this.onCut?.(); }

  /** dt of the presented frame: keeps the shutter angle constant regardless of frame rate. */
  render(dt = 1 / 60) {
    this.frame++; this.u.frame.value = this.frame % 64; this.u.blurDt.value = Math.min(1.6, (1 / 60) / Math.max(dt, 1 / 240)); if (this._cut > 0) { this._cut--; this.u.blurDt.value = 0; }
    trackView(this.camera, this.u.shutter.value * this.u.blurDt.value); this.pipeline.render();
  }
}
