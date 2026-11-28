// WebGL2 renderer for SKYROOT. Four small programs do the whole picture:
//   sky     a fullscreen quad with a twilight gradient, a low sun and drifting clouds
//   solid   the voxel faces, with sun shading, grain, crystal glow and height fog
//   water   blended faces for lakes, the climbing waterfalls and the portal
//   outline a wireframe box around the block you are aiming at
// Meshes are rebuilt on demand from the voxel grid, so mining and building simply mark
// the renderer dirty and the next frame picks the change up.

import { buildMesh } from './mesher.js';

const SKY_VS = `#version 300 es
in vec2 a_pos;
out vec2 v_uv;
void main() {
  v_uv = a_pos;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}`;

const SKY_FS = `#version 300 es
precision highp float;
in vec2 v_uv;
uniform vec3 uForward;
uniform vec3 uRight;
uniform vec3 uUp;
uniform float uTanHalf;
uniform float uAspect;
uniform float uTime;
out vec4 outColor;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 345.45));
  p += dot(p, p + 34.345);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float fbm(vec2 p) {
  float sum = 0.0;
  float amp = 0.5;
  for (int i = 0; i < 4; i++) {
    sum += vnoise(p) * amp;
    p *= 2.03;
    amp *= 0.5;
  }
  return sum;
}

void main() {
  vec3 dir = normalize(uForward + uRight * (v_uv.x * uTanHalf * uAspect) + uUp * (v_uv.y * uTanHalf));
  float h = clamp(dir.y, 0.0, 1.0);
  vec3 sky = mix(vec3(0.52, 0.76, 0.84), vec3(0.07, 0.10, 0.30), pow(h, 0.55));
  float haze = pow(1.0 - h, 6.0);
  sky += vec3(0.18, 0.12, 0.05) * haze;

  vec3 sunDir = normalize(vec3(0.38, 0.16, 0.92));
  float sd = max(dot(dir, sunDir), 0.0);
  sky += vec3(1.0, 0.62, 0.36) * (pow(sd, 120.0) * 0.9 + pow(sd, 14.0) * 0.1);

  if (dir.y > 0.03) {
    vec2 p = dir.xz / dir.y;
    float t = uTime * 0.012;
    float n = fbm(p * 0.35 + vec2(t, t * 0.4));
    float mask = smoothstep(0.52, 0.78, n);
    float fade = smoothstep(0.03, 0.35, dir.y);
    vec3 cloud = mix(vec3(0.55, 0.72, 0.82), vec3(0.95, 0.98, 1.0), n);
    sky = mix(sky, cloud, mask * fade * 0.75);
  }

  outColor = vec4(sky, 1.0);
}`;

const SOLID_VS = `#version 300 es
in vec3 a_pos;
in vec3 a_normal;
in vec3 a_color;
in float a_emissive;
uniform mat4 uViewProj;
out vec3 v_pos;
out vec3 v_normal;
out vec3 v_color;
out float v_emissive;
void main() {
  v_pos = a_pos;
  v_normal = a_normal;
  v_color = a_color;
  v_emissive = a_emissive;
  gl_Position = uViewProj * vec4(a_pos, 1.0);
}`;

const SOLID_FS = `#version 300 es
precision highp float;
in vec3 v_pos;
in vec3 v_normal;
in vec3 v_color;
in float v_emissive;
uniform vec3 uCamera;
uniform vec3 uFogColor;
uniform vec3 uPortal;
uniform float uPortalGlow;
out vec4 outColor;

float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

void main() {
  vec3 n = normalize(v_normal);
  float sun = max(dot(n, normalize(vec3(0.42, 0.78, 0.35))), 0.0);
  float shade = 0.74 + sun * 0.26;
  vec3 color = v_color * shade;

  float speck = hash31(floor(v_pos * 9.0));
  color *= 0.94 + speck * 0.11;

  if (v_emissive > 0.001) {
    color += v_color * v_emissive * 0.85;
    color += vec3(0.10, 0.42, 0.46) * v_emissive * 0.22;
  }

  vec3 dp = v_pos + 0.5 - uPortal;
  float halo = uPortalGlow * exp(-dot(dp, dp) * 0.1) * 0.2;
  color += vec3(0.56, 0.38, 1.0) * halo;

  float dist = length(v_pos - uCamera);
  float fogDist = smoothstep(30.0, 138.0, dist);
  float fogHeight = smoothstep(40.0, 92.0, v_pos.y) * 0.72;
  float fog = 1.0 - (1.0 - fogDist) * (1.0 - fogHeight);
  color = mix(color, uFogColor, fog);

  outColor = vec4(color, 1.0);
}`;

const WATER_VS = SOLID_VS;

const WATER_FS = `#version 300 es
precision highp float;
in vec3 v_pos;
in vec3 v_normal;
in vec3 v_color;
in float v_emissive;
uniform vec3 uCamera;
uniform vec3 uFogColor;
uniform vec3 uPortal;
uniform float uGlow;
uniform float uTime;
out vec4 outColor;

void main() {
  float wave = sin(v_pos.y * 2.1 - uTime * 5.0 + sin(v_pos.x * 0.8 + v_pos.z * 0.8) * 2.2);
  float band = 0.5 + 0.5 * wave;
  vec3 color = v_color * (0.78 + 0.38 * band);
  float alpha = 0.5 + 0.26 * band;

  if (v_emissive > 0.5) {
    float ang = atan(v_pos.z - uPortal.z, v_pos.x - uPortal.x);
    float radius = length(v_pos.xz - uPortal.xz);
    float swirl = sin(ang * 3.0 + radius * 1.6 - uTime * 2.2);
    float bright = 0.7 + 0.3 * swirl;
    float burn = 1.0 + (uGlow - 1.0) * 0.3;
    color = v_color * bright * burn;
    color += vec3(0.36, 0.22, 0.62) * (0.5 + 0.5 * sin(v_pos.y * 3.0 - uTime * 3.0)) * 0.5;
    alpha = 0.58 + 0.3 * bright;
  }

  float dist = length(v_pos - uCamera);
  float fogDist = smoothstep(30.0, 138.0, dist);
  float fogHeight = smoothstep(40.0, 92.0, v_pos.y) * 0.72;
  float fog = 1.0 - (1.0 - fogDist) * (1.0 - fogHeight);
  color = mix(color, uFogColor, fog);
  alpha = min(alpha, 0.95) * (1.0 - fog * 0.35);

  outColor = vec4(color, alpha);
}`;

const OUTLINE_VS = `#version 300 es
in vec3 a_pos;
uniform mat4 uViewProj;
uniform vec3 uOffset;
void main() {
  gl_Position = uViewProj * vec4(a_pos + uOffset, 1.0);
}`;

const OUTLINE_FS = `#version 300 es
precision highp float;
uniform vec4 uColor;
out vec4 outColor;
void main() {
  outColor = uColor;
}`;

const FOG = [0.47, 0.62, 0.72];

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`shader compile failed: ${log}`);
  }
  return shader;
}

function program(gl, vsSource, fsSource) {
  const vs = compile(gl, gl.VERTEX_SHADER, vsSource);
  const fs = compile(gl, gl.FRAGMENT_SHADER, fsSource);
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    throw new Error(`program link failed: ${gl.getProgramInfoLog(prog)}`);
  }
  return prog;
}

function uniforms(gl, prog, names) {
  const out = {};
  for (const name of names) out[name] = gl.getUniformLocation(prog, name);
  return out;
}

// Column-major 4x4 multiply: a * b.
function multiply(a, b) {
  const out = new Float32Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) sum += a[k * 4 + r] * b[c * 4 + k];
      out[c * 4 + r] = sum;
    }
  }
  return out;
}

function perspective(fovDeg, aspect, near, far) {
  const f = 1 / Math.tan((fovDeg * Math.PI) / 360);
  const nf = 1 / (near - far);
  const out = new Float32Array(16);
  out[0] = f / aspect;
  out[5] = f;
  out[10] = (far + near) * nf;
  out[11] = -1;
  out[14] = 2 * far * near * nf;
  return out;
}

// The 12 edges of a unit cube grown slightly, so the box never z-fights its block.
function outlineVertices() {
  const lo = -0.004;
  const hi = 1.004;
  const c = [
    [lo, lo, lo], [hi, lo, lo], [hi, lo, hi], [lo, lo, hi],
    [lo, hi, lo], [hi, hi, lo], [hi, hi, hi], [lo, hi, hi],
  ];
  const edges = [
    [0, 1], [1, 2], [2, 3], [3, 0],
    [4, 5], [5, 6], [6, 7], [7, 4],
    [0, 4], [1, 5], [2, 6], [3, 7],
  ];
  const verts = [];
  for (const [a, b] of edges) verts.push(...c[a], ...c[b]);
  return new Float32Array(verts);
}

export class Renderer {
  constructor() {
    this.gl = null;
    this.canvas = null;
    this.programs = {};
    this.mesh = null;
    this.world = null;
    this.dirty = true;
    this.portal = [0, 0, 0];
    this.portalGlow = 0;
    this.highlight = null;
    this.dpr = 1;
    this.width = 1;
    this.height = 1;
  }

  init(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, depth: true });
    if (!gl) throw new Error('WebGL2 is not available in this browser.');
    this.gl = gl;

    const sky = program(gl, SKY_VS, SKY_FS);
    const solid = program(gl, SOLID_VS, SOLID_FS);
    const water = program(gl, WATER_VS, WATER_FS);
    const outline = program(gl, OUTLINE_VS, OUTLINE_FS);
    this.programs = {
      sky: { prog: sky, u: uniforms(gl, sky, ['uForward', 'uRight', 'uUp', 'uTanHalf', 'uAspect', 'uTime']) },
      solid: {
        prog: solid,
        u: uniforms(gl, solid, ['uViewProj', 'uCamera', 'uFogColor', 'uPortal', 'uPortalGlow']),
      },
      water: {
        prog: water,
        u: uniforms(gl, water, ['uViewProj', 'uCamera', 'uFogColor', 'uPortal', 'uGlow', 'uTime']),
      },
      outline: { prog: outline, u: uniforms(gl, outline, ['uViewProj', 'uOffset', 'uColor']) },
    };

    // Sky: one quad, two triangles.
    this.skyVao = gl.createVertexArray();
    gl.bindVertexArray(this.skyVao);
    const skyBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, skyBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    // World mesh buffers, filled by uploadMesh.
    this.meshVao = gl.createVertexArray();
    gl.bindVertexArray(this.meshVao);
    this.buffers = {
      position: gl.createBuffer(),
      normal: gl.createBuffer(),
      color: gl.createBuffer(),
      emissive: gl.createBuffer(),
      index: gl.createBuffer(),
    };
    const bind = (buffer, size, location) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, size, gl.FLOAT, false, 0, 0);
    };
    bind(this.buffers.position, 3, 0);
    bind(this.buffers.normal, 3, 1);
    bind(this.buffers.color, 3, 2);
    bind(this.buffers.emissive, 1, 3);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.buffers.index);

    // Outline: fixed cube edges, moved by a uniform per frame.
    this.outlineVao = gl.createVertexArray();
    gl.bindVertexArray(this.outlineVao);
    const edgeBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, edgeBuf);
    gl.bufferData(gl.ARRAY_BUFFER, outlineVertices(), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    this.edgeCount = 24;

    gl.bindVertexArray(null);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.clearColor(FOG[0], FOG[1], FOG[2], 1);
    this.resize();
    return this;
  }

  resize() {
    const gl = this.gl;
    if (!gl) return;
    const canvas = this.canvas;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const width = Math.max(1, Math.floor((canvas.clientWidth || 1280) * dpr));
    const height = Math.max(1, Math.floor((canvas.clientHeight || 720) * dpr));
    this.dpr = dpr;
    this.width = width;
    this.height = height;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    gl.viewport(0, 0, width, height);
  }

  // Mark the mesh stale; when the world is already known, build it now so shot staging
  // and the HUD see a consistent renderer.
  rebuild() {
    if (this.world) {
      this.uploadMesh(this.world);
      this.dirty = false;
    } else {
      this.dirty = true;
    }
  }

  uploadMesh(world) {
    const gl = this.gl;
    if (!gl || !world) return;
    const mesh = buildMesh(world);
    this.world = world;
    this.mesh = mesh;
    gl.bindVertexArray(this.meshVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers.position);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.positions, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers.normal);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.normals, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers.color);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.colors, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers.emissive);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.emissive, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.buffers.index);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.DYNAMIC_DRAW);
    gl.bindVertexArray(null);
    this.dirty = false;
  }

  render(world, camera, time) {
    const gl = this.gl;
    if (!gl) return;
    if (world !== this.world) {
      this.world = world;
      this.dirty = true;
    }
    if (this.dirty) this.rebuild();

    const aspect = this.width / this.height;
    const view = camera.viewMatrix();
    const proj = perspective(camera.fov, aspect, 0.1, 400);
    const viewProj = multiply(proj, view);

    // Basis straight out of the view rotation, so roll turns the sky too.
    const forward = [-view[2], -view[6], -view[10]];
    const right = [view[0], view[4], view[8]];
    const up = [view[1], view[5], view[9]];
    const tanHalf = Math.tan((camera.fov * Math.PI) / 360);

    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // Sky.
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.useProgram(this.programs.sky.prog);
    const su = this.programs.sky.u;
    gl.uniform3fv(su.uForward, forward);
    gl.uniform3fv(su.uRight, right);
    gl.uniform3fv(su.uUp, up);
    gl.uniform1f(su.uTanHalf, tanHalf);
    gl.uniform1f(su.uAspect, aspect);
    gl.uniform1f(su.uTime, time);
    gl.bindVertexArray(this.skyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.depthMask(true);
    gl.enable(gl.DEPTH_TEST);

    if (!this.mesh) {
      gl.bindVertexArray(null);
      return;
    }

    // Solid world.
    gl.useProgram(this.programs.solid.prog);
    const pu = this.programs.solid.u;
    gl.uniformMatrix4fv(pu.uViewProj, false, viewProj);
    gl.uniform3fv(pu.uCamera, [camera.x, camera.y, camera.z]);
    gl.uniform3fv(pu.uFogColor, FOG);
    gl.uniform3fv(pu.uPortal, this.portal);
    gl.uniform1f(pu.uPortalGlow, this.portalGlow);
    gl.bindVertexArray(this.meshVao);
    const solidCount = this.mesh.waterStart;
    if (solidCount > 0) gl.drawElements(gl.TRIANGLES, solidCount, gl.UNSIGNED_INT, 0);

    // Aim outline.
    if (this.highlight) {
      gl.useProgram(this.programs.outline.prog);
      const ou = this.programs.outline.u;
      gl.uniformMatrix4fv(ou.uViewProj, false, viewProj);
      gl.uniform3fv(ou.uOffset, [this.highlight.x, this.highlight.y, this.highlight.z]);
      gl.uniform4f(ou.uColor, 0.86, 1, 1, 0.9);
      gl.bindVertexArray(this.outlineVao);
      gl.drawArrays(gl.LINES, 0, this.edgeCount);
    }

    // Blended water and portal faces.
    const waterCount = this.mesh.indices.length - solidCount;
    if (waterCount > 0) {
      gl.useProgram(this.programs.water.prog);
      const wu = this.programs.water.u;
      gl.uniformMatrix4fv(wu.uViewProj, false, viewProj);
      gl.uniform3fv(wu.uCamera, [camera.x, camera.y, camera.z]);
      gl.uniform3fv(wu.uFogColor, FOG);
      gl.uniform3fv(wu.uPortal, this.portal);
      gl.uniform1f(wu.uGlow, this.portalGlow);
      gl.uniform1f(wu.uTime, time);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      gl.bindVertexArray(this.meshVao);
      gl.drawElements(gl.TRIANGLES, waterCount, gl.UNSIGNED_INT, solidCount * 4);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }

    gl.bindVertexArray(null);
  }
}

