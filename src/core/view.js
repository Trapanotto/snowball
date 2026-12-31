// Screen motion for things that spin in place: a rolling ball keeps a clean outline when only its travel, not its spin, is reprojected.
import * as THREE from 'three/webgpu';
import { uniform, positionWorld, vec4, Fn } from 'three/tsl';
const vp = uniform(new THREE.Matrix4()), prev = uniform(new THREE.Matrix4()), back = uniform(new THREE.Matrix4()), focal = uniform(new THREE.Vector2(1, 1)), movers = [], here = new THREE.Vector3(), before = new THREE.Vector3();
/** way of the camera while the shutter is open, in its own axes (metres). Grains smaller than their own streak would turn into dotted lines */
export const rush = uniform(new THREE.Vector3());
/** called once per rendered frame, before the camera gets its sub-pixel jitter */
export function trackView(camera, open = 0) { here.setFromMatrixPosition(camera.matrixWorld); rush.value.copy(here).sub(before).multiplyScalar(open).transformDirection(camera.matrixWorldInverse).multiplyScalar(here.distanceTo(before) * open); before.copy(here); prev.value.copy(vp.value); vp.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); back.value.multiplyMatrices(prev.value, camera.matrixWorld); const e = camera.projectionMatrix.elements; focal.value.set(e[0], e[5]); for (const m of movers) { m.delta.value.copy(m.pos).sub(m.last); m.last.copy(m.pos); } }
/** pos: live world position (kept by reference). returns a uniform with the movement since the last frame */
export function trackMover(pos) { const m = { pos, last: pos.clone(), delta: uniform(new THREE.Vector3()) }; movers.push(m); return m.delta; }
export const rigidVelocity = delta => { const a = vp.mul(vec4(positionWorld, 1)), b = prev.mul(vec4(positionWorld.sub(delta), 1)); return a.xy.div(a.w).sub(b.xy.div(b.w)); };
/** screen motion (ndc) that a point at rest would have at this place of the picture, z metres away: whatever moves differently moves by itself */
export const worldVelocity = Fn(([ndc, z]) => { const c = back.mul(vec4(ndc.mul(z).div(focal), z.negate(), 1)); return ndc.sub(c.xy.div(c.w)); });
