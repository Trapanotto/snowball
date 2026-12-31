// Draws everything once, invisibly, while the title is up: the GPU then has all programs ready and nothing stutters when a bear appears for the first time.
const list = k => (Array.isArray(k) ? k.map(x => (typeof x === 'string' ? x : x.name)) : Object.keys(k || {}));
/** returns small jobs; each is run before one frame and hands back a function that restores the scene afterwards. far: false = what the player meets in the first scenes, true = the rest */
export function prewarmJobs(ctx, A, far) {
  const jobs = [], DEEP = -400;
  const show = (o, undo) => o?.traverse(n => { const f = n.frustumCulled, v = n.visible; n.frustumCulled = false; n.visible = true; undo.push(() => { n.frustumCulled = f; n.visible = v; }); });
  const add = fn => jobs.push(() => { const undo = []; try { fn(undo); } catch (e) { console.warn('prewarm', e.message); } return () => { for (const f of undo) f(); /* in this order: whoever goes back to the pool is switched off last */ }; });
  const group = g => g && add(undo => { const y = g.position.y; g.position.y = DEEP; g.updateMatrixWorld(true); show(g, undo); undo.push(() => { g.position.y = y; g.updateMatrixWorld(true); }); });
  const actors = () => { if (A.humans) for (let i = 0; i < A.humans.types.length; i += 3) add(undo => { for (const t of A.humans.types.slice(i, i + 3)) { const a = A.humans.spawn(t, { seed: 1 }); a.root.position.set(0, DEEP, 0); a.update?.(0, null); show(a.root, undo); undo.push(() => A.humans.release(a)); } }); };
  const kinds = m => { const ks = list(A[m]?.kinds); for (let i = 0; i < ks.length; i += 4) add(undo => { for (const k of ks.slice(i, i + 4)) { const h = A[m].place(k, 0, DEEP, 0, { seed: 1 }); if (!h) continue; show(h.group || h.object, undo); undo.push(() => h.remove()); } }); };
  if (!far) { group(A.thrower?.group); kinds('piste'); kinds('rocks'); actors(); group(A.groomer?.group); return jobs; }
  if (A.bear) add(undo => { if (!A.bear.free) return; const a = A.bear.spawn(); a.root.position.set(0, DEEP, 0); a.update?.(0, null); show(a.root, undo); undo.push(() => A.bear.release(a)); });
  group(A.hut?.group); group(A.lake?.group); kinds('village');
  if (A.snowmen) add(undo => { const h = A.snowmen.place(0, DEEP, 0, {}); show(h.group || h.object, undo); undo.push(() => h.remove()); });
  return jobs;
}
