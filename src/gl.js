// Dünne Schicht über WebGL2.
/** Ergebnis abholen (blockiert nur, wenn der Treiber noch übersetzt). */
export function finish(gl, o) {
  if (o.u) return o;
  const { p } = o;
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { if (gl.isContextLost()) { o.u = {}; return o; } throw new Error((gl.getShaderInfoLog(o.a) || '') + (gl.getShaderInfoLog(o.b) || '') + (gl.getProgramInfoLog(p) || '')); }
  o.u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); gl.useProgram(p);
  const unit = { tN: 0, tS: 1, tT: 2, t: 3, tB: 4, tR: 5 };
  for (let i = 0; i < n; i++) { const { name } = gl.getActiveUniform(p, i), l = gl.getUniformLocation(p, name); if (!l) continue; o.u[name] = l; if (name in unit) gl.uniform1i(l, unit[name]); }
  const k = gl.getUniformBlockIndex(p, 'F'); if (k !== gl.INVALID_INDEX) gl.uniformBlockBinding(p, k, 0);
  gl.deleteShader(o.a); gl.deleteShader(o.b); return o;
}
export function buffer(gl, data, target = gl.ARRAY_BUFFER, usage = gl.STATIC_DRAW) { const b = gl.createBuffer(); gl.bindBuffer(target, b); gl.bufferData(target, data, usage); return b; }
export function texture(gl, w, h, int, fmt, type, data, { filter = gl.LINEAR, wrap = gl.CLAMP_TO_EDGE } = {}) {
  const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, int, w, h, 0, fmt, type, data);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter === gl.NEAREST ? filter : gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap); return t;
}
