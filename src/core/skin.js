// Bones and morph shapes as plain number buffers. three keeps both in textures, and a graphics program that has to read textures while it places its vertices takes the driver up to twice as long to translate
// (0.14 s for each kind of texture). Same results, same names; works for every node material without further ado.
import * as THREE from 'three/webgpu';
import { Loop, OnObjectUpdate, attribute, buffer, float, int, mat3, normalLocal, positionLocal, positionPrevious, reference, storage, tangentLocal, uniform, uniformArray, vec3, vec4, vertexIndex } from 'three/tsl';

const moved = new WeakMap(), binds = new WeakMap(), shapes = new WeakMap(), before = new WeakMap();
const BONES = 64; // same room for every skeleton: figures with a different number of bones share their programs
const bonesNow = s => { if (s.boneMatrices.length < BONES * 16) { const a = new Float32Array(BONES * 16); a.set(s.boneMatrices); s.boneMatrices = a; } return s.boneMatrices; };
const bonesBefore = s => { if (!(s.previousBoneMatrices?.length >= BONES * 16)) { bonesNow(s); s.update(); s.previousBoneMatrices = s.boneMatrices.slice(); } return s.previousBoneMatrices; };

function bend(mesh, builder) {
  if (mesh.skeleton.bones.length > BONES) throw new Error(`skin: more than ${BONES} bones`);
  const I = attribute('skinIndex', 'uvec4'), W = attribute('skinWeight', 'vec4'), B = reference('bindMatrix', 'mat4'), Bi = reference('bindMatrixInverse', 'mat4'), blur = builder.needsPreviousData();
  OnObjectUpdate(({ object, frameId }) => { const s = object.skeleton; if (blur) bonesBefore(s); if (moved.get(s) === frameId) return; moved.set(s, frameId); s.previousBoneMatrices?.set(bonesNow(s)); s.update(); });
  const blend = of => { const b = buffer(of(mesh.skeleton), 'mat4', BONES).onObjectUpdate(({ object }) => of(object.skeleton)); return b.element(I.x).mul(W.x).add(b.element(I.y).mul(W.y)).add(b.element(I.z).mul(W.z)).add(b.element(I.w).mul(W.w)).toVar(); };
  if (blur) {
    const old = uniform(new THREE.Matrix4()).onObjectUpdate(({ object, frameId }, self) => { let d = binds.get(object); if (!d) binds.set(object, (d = { frameId, was: object.bindMatrixInverse.clone(), is: object.bindMatrixInverse.clone() })); else if (d.frameId !== frameId) { d.frameId = frameId; d.was.copy(d.is); d.is.copy(object.bindMatrixInverse); } self.value.copy(d.was); });
    positionPrevious.assign(old.mul(blend(bonesBefore).mul(B.mul(vec4(positionPrevious, 1)))).xyz);
  }
  const M = blend(bonesNow); positionLocal.assign(Bi.mul(M.mul(B.mul(vec4(positionLocal, 1)))).xyz);
  if (builder.hasGeometryAttribute('normal')) { const R = mat3(Bi.mul(M).mul(B)).toVar(); normalLocal.assign(R.mul(normalLocal)); if (builder.hasGeometryAttribute('tangent')) tangentLocal.assign(R.mul(tangentLocal)); }
}

function shapesOf(g) {
  let e = shapes.get(g); if (e) return e; const P = g.morphAttributes.position, N = g.morphAttributes.normal, n = P.length, w = N ? 2 : 1, v = P[0].count, a = new Float32Array(v * n * w * 4);
  for (let i = 0; i < n; i++) for (let j = 0; j < v; j++) { const o = (j * n + i) * w * 4; a[o] = P[i].getX(j); a[o + 1] = P[i].getY(j); a[o + 2] = P[i].getZ(j); if (N) { a[o + 4] = N[i].getX(j); a[o + 5] = N[i].getY(j); a[o + 6] = N[i].getZ(j); } }
  shapes.set(g, (e = { n, w, data: new THREE.StorageBufferAttribute(a, 4) })); return e;
}
const strengthBefore = (o, frameId) => { const now = o.morphTargetInfluences; let d = before.get(o); if (!d) before.set(o, (d = { frameId, was: now.slice(), is: now.slice() })); else if (d.frameId !== frameId) { d.frameId = frameId; for (let i = 0; i < now.length; i++) { d.was[i] = d.is[i]; d.is[i] = now[i]; } } return d.was; };
function morph(g, builder) {
  const { n, w, data } = shapesOf(g), D = storage(data, 'vec4', data.count).toReadOnly(), blur = builder.needsPreviousData(), at = int(vertexIndex).mul(n * w).toVar(), none = () => new Array(n).fill(0);
  const now = uniformArray(none(), 'float').onObjectUpdate(({ object }, self) => { self.array = object.morphTargetInfluences; }), was = blur ? uniformArray(none(), 'float').onObjectUpdate(({ object, frameId }, self) => { self.array = strengthBefore(object, frameId); }) : null;
  const dp = vec3(0).toVar(), dq = vec3(0).toVar(), dn = vec3(0).toVar(), nor = w === 2 && builder.hasGeometryAttribute('normal');
  Loop({ start: int(0), end: int(n), type: 'int', condition: '<', name: 'shape' }, ({ shape }) => { const k = at.add(shape.mul(w)).toVar(), p = D.element(k).xyz.toVar(), s = float(now.element(shape)).toVar(); dp.addAssign(p.mul(s)); if (blur) dq.addAssign(p.mul(was.element(shape))); if (nor) dn.addAssign(D.element(k.add(1)).xyz.mul(s)); });
  positionLocal.addAssign(dp); if (blur) positionPrevious.addAssign(dq); if (nor) normalLocal.addAssign(dn);
}

const M = THREE.NodeMaterial.prototype, place = M.setupPosition, NONE = {};
M.setupPosition = function (builder) {
  const { object: o, geometry: g } = builder, A = g.morphAttributes, bones = o.isSkinnedMesh === true, forms = !!A.position && g.morphTargetsRelative && !A.color && !o.isInstancedMesh; if (!bones && !forms) return place.call(this, builder);
  if (forms) morph(g, builder); if (bones) bend(o, builder);
  // the rest is up to three, which must not do it a second time
  o.isSkinnedMesh = false; if (forms) g.morphAttributes = NONE; try { return place.call(this, builder); } finally { o.isSkinnedMesh = bones; g.morphAttributes = A; }
};
