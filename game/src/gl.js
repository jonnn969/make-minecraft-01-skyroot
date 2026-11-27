// SKYROOT's renderer: one WebGL2 mesh for the whole world, drawn under a procedural twilight sky.
//
// Three small programs do the work:
//   sky   - a full-screen quad whose rays give a gradient, a low sun and drifting clouds;
//   solid - the world's opaque faces, with per-face grain, emissive glow and two fogs: one with
//           distance toward the horizon, one with height so the floating islands fade into the sky
//           and read as far above the valley;
//   water - blended faces with upward-scrolling stripes, used for water (and the portal's surface).
//
// The portal is a light source of its own: the solid pass gets a violet halo around the arch whose
// strength the game raises with every crystal collected, and the portal's own surface brightens with
// it, so the way home visibly wakes up as the run goes on.
// A fourth tiny program draws the white box around the block the player is aiming at.
//
// The camera is a plain { x, y, z, yaw, pitch, fov } object; yaw 0 looks down -Z.

import { buildMesh } from './mesher.js';

const SKY_VERT = `
attribute vec2 aPos;
uniform vec3 uForward, uRight, uUp;
uniform float uTanHalfFov, uAspect;
varying vec3 vDir;
void main() {
  vDir = normalize(uForward + uRight * (aPos.x * uTanHalfFov * uAspect) + uUp * (aPos.y * uTanHalfFov));
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

const SKY_FRAG = `
precision highp float;
varying vec3 vDir;
uniform float uTime;
uniform vec3 uHorizon, uZenith, uFog;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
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
  float v = 0.0;
  float amp = 0.5;
  for (int i = 0; i < 5; i++) {
    v += vnoise(p) * amp;
    p *= 2.03;
    amp *= 0.5;
  }
  return v;
}

void main() {
  vec3 dir = normalize(vDir);
  float h = clamp(dir.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 mid = vec3(0.30, 0.34, 0.58);
  vec3 col = mix(uHorizon, mid, smoothstep(0.49, 0.67, h));
  col = mix(col, uZenith, smoothstep(0.64, 0.99, h));
  // A thin warm haze hugging the horizon, cooler as the sky rises.
  col = mix(col, uFog, pow(1.0 - clamp(abs(dir.y), 0.0, 1.0), 8.0) * 0.35);

  // The sun sits low behind the floating islands, a warm accent rather than the whole sky.
  vec3 sunDir = normalize(vec3(0.38, 0.16, 0.92));
  float sun = max(dot(dir, sunDir), 0.0);
  col += vec3(1.0, 0.72, 0.40) * pow(sun, 120.0) * 0.9;
  col += vec3(1.0, 0.62, 0.40) * pow(sun, 14.0) * 0.1;

  // Clouds are a plane of noise above the world, drifting slowly.
  if (dir.y > 0.015) {
    vec2 cp = dir.xz / dir.y;
    float cloud = fbm(cp * 0.55 + vec2(uTime * 0.004, uTime * 0.002));
    cloud = smoothstep(0.52, 0.78, cloud) * smoothstep(0.0, 0.22, dir.y);
    vec3 cloudLight = mix(vec3(0.46, 0.42, 0.62), vec3(1.0, 0.90, 0.84), 0.7);
    col = mix(col, cloudLight, cloud * 0.66);
  }
  gl_FragColor = vec4(col, 1.0);
}`;

const WORLD_VERT = `
attribute vec3 aPosition;
attribute vec3 aNormal;
attribute vec3 aColor;
attribute float aEmissive;
uniform mat4 uViewProjection;
uniform vec3 uEye;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vColor;
varying float vEmissive;
varying float vDistance;
void main() {
  vWorld = aPosition;
  vNormal = aNormal;
  vColor = aColor;
  vEmissive = aEmissive;
  vDistance = length(aPosition - uEye);
  gl_Position = uViewProjection * vec4(aPosition, 1.0);
}`;

const SOLID_FRAG = `
precision highp float;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vColor;
varying float vEmissive;
varying float vDistance;
uniform vec3 uFogColor;
uniform float uFogNear, uFogFar;
uniform float uFogHeightNear, uFogHeightFar;
uniform vec3 uPortal;
uniform float uPortalGlow;
uniform float uTime;

float grain(vec3 p) {
  vec3 q = floor(p * 7.0);
  float h = dot(q, vec3(12.9898, 78.233, 37.719));
  return fract(sin(h) * 43758.5453);
}

void main() {
  vec3 n = normalize(vNormal);
  vec3 sunDir = normalize(vec3(0.42, 0.78, 0.35));
  float sun = max(dot(n, sunDir), 0.0);
  float shade = 0.74 + sun * 0.26;
  float speck = grain(vWorld);
  vec3 col = vColor * shade * (0.93 + speck * 0.14);
  // Emissive blocks (crystal, skyroot, canopy) add their own colour and a soft cyan bleed.
  col += vColor * vEmissive * 0.85;
  col += vec3(0.10, 0.42, 0.46) * vEmissive * 0.22;
  // The open portal throws violet light on the stone and grass around it. uPortalGlow climbs with
  // every crystal, so the arch goes from a faint shimmer to a pool of light at five.
  vec3 toPortal = vWorld + 0.5 - uPortal;
  float halo = uPortalGlow * exp(-dot(toPortal, toPortal) * 0.1) * 0.2;
  col += vec3(0.56, 0.38, 1.0) * halo;
  // Fog: distance pulls colour toward the horizon, height lifts the same haze over the islands.
  float fogDist = smoothstep(uFogNear, uFogFar, vDistance);
  float fogHeight = smoothstep(uFogHeightNear, uFogHeightFar, vWorld.y) * 0.72;
  float fog = 1.0 - (1.0 - fogDist) * (1.0 - fogHeight);
  col = mix(col, uFogColor, fog);
  gl_FragColor = vec4(col, 1.0);
}`;

const WATER_FRAG = `
precision highp float;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vColor;
varying float vEmissive;
varying float vDistance;
uniform vec3 uFogColor;
uniform float uFogNear, uFogFar;
uniform float uFogHeightNear, uFogHeightFar;
uniform float uGlow;
uniform float uTime;

void main() {
  float wave = sin(vWorld.y * 2.1 - uTime * 5.0 + sin(vWorld.x * 0.8 + vWorld.z * 0.8) * 2.2);
  float band = 0.5 + 0.5 * wave;
  vec3 col = vColor * (0.78 + 0.38 * band);
  float alpha = 0.5 + 0.26 * band;
  if (vEmissive > 0.5) {
    // The portal uses the same blended pass: a slow violet shimmer rather than water stripes, and
    // it burns brighter and more solid with each crystal the player brings home (uGlow).
    float swirl = 0.5 + 0.5 * sin(vWorld.y * 3.0 + uTime * 2.2 + vWorld.x * 1.7);
    // A soft, bounded burn: two thirds brighter at the brightest crystal, never a white-out.
    float burn = 1.0 + (uGlow - 1.0) * 0.3;
    col = vColor * (1.15 + 0.5 * swirl) * burn;
    col += vec3(0.2, 0.09, 0.34) * (uGlow - 1.0) * 0.5;
    alpha = clamp((0.62 + 0.24 * swirl) * (0.8 + 0.14 * uGlow), 0.0, 0.95);
  }
  float fogDist = smoothstep(uFogNear, uFogFar, vDistance);
  float fogHeight = smoothstep(uFogHeightNear, uFogHeightFar, vWorld.y) * 0.72;
  float fog = 1.0 - (1.0 - fogDist) * (1.0 - fogHeight);
  col = mix(col, uFogColor, fog);
  alpha = mix(alpha, 0.0, fog * 0.35);
  gl_FragColor = vec4(col, alpha);
}`;

const OUTLINE_VERT = `
attribute vec3 aPosition;
uniform mat4 uViewProjection;
uniform vec3 uOrigin;
void main() {
  gl_Position = uViewProjection * vec4(aPosition + uOrigin, 1.0);
}`;

const OUTLINE_FRAG = `
precision highp float;
uniform vec4 uColor;
void main() { gl_FragColor = uColor; }`;

const SKY_HORIZON = [0.52, 0.76, 0.84];
const SKY_ZENITH = [0.07, 0.10, 0.30];
const FOG_COLOR = [0.47, 0.62, 0.72];

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    throw new Error(`shader failed: ${gl.getShaderInfoLog(shader)}`);
  }
  return shader;
}

function program(gl, vert, frag) {
  const p = gl.createProgram();
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vert));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, frag));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`program failed: ${gl.getProgramInfoLog(p)}`);
  return p;
}

function uniforms(gl, p, names) {
  const out = {};
  for (const name of names) out[name] = gl.getUniformLocation(p, name);
  return out;
}

/** Column-major perspective matrix. */
function perspective(fovyRadians, aspect, near, far) {
  const f = 1 / Math.tan(fovyRadians / 2);
  const nf = 1 / (near - far);
  return new Float32Array([
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, (far + near) * nf, -1,
    0, 0, 2 * far * near * nf, 0,
  ]);
}

/** Column-major multiply a * b. */
function multiply(a, b) {
  const out = new Float32Array(16);
  for (let c = 0; c < 4; c += 1) {
    for (let r = 0; r < 4; r += 1) {
      out[c * 4 + r] =
        a[r] * b[c * 4] +
        a[4 + r] * b[c * 4 + 1] +
        a[8 + r] * b[c * 4 + 2] +
        a[12 + r] * b[c * 4 + 3];
    }
  }
  return out;
}

/** View matrix and camera basis for a yaw/pitch first-person camera. */
function cameraFrame(camera) {
  const yaw = camera.yaw ?? 0;
  const pitch = camera.pitch ?? 0;
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  // World -> view rotation, rows R (see the class comment for the derivation).
  const r00 = cy, r01 = 0, r02 = -sy;
  const r10 = sp * sy, r11 = cp, r12 = sp * cy;
  const r20 = cp * sy, r21 = -sp, r22 = cp * cy;
  const ex = camera.x ?? 0;
  const ey = camera.y ?? 0;
  const ez = camera.z ?? 0;
  const tx = -(r00 * ex + r02 * ez);
  const ty = -(r10 * ex + r11 * ey + r12 * ez);
  const tz = -(r20 * ex + r21 * ey + r22 * ez);
  // Roll the view about its own forward axis, so an inverted player sees the world upside down.
  const roll = camera.roll ?? 0;
  const cr = Math.cos(roll);
  const sr = Math.sin(roll);
  const m00 = cr * r00 - sr * r10;
  const m01 = cr * r01 - sr * r11;
  const m02 = cr * r02 - sr * r12;
  const m10 = sr * r00 + cr * r10;
  const m11 = sr * r01 + cr * r11;
  const m12 = sr * r02 + cr * r12;

  const rtx = -(m00 * ex + m01 * ey + m02 * ez);
  const rty = -(m10 * ex + m11 * ey + m12 * ez);
  const rtz = tz;
  const view = new Float32Array([
    m00, m10, r20, 0,
    m01, m11, r21, 0,
    m02, m12, r22, 0,
    rtx, rty, rtz, 1,
  ]);
  return {
    view,
    // The camera looks down view -Z, so its world forward is -R2, not R2.
    forward: [-cp * sy, sp, -cp * cy],
    right: [m00, m01, m02],
    up: [m10, m11, m12],
  };
}

/** The 12 edges of a block, as line segments, slightly grown so they sit proud of the face. */
function outlineVertices() {
  const e = 0.004;
  const a = -e;
  const b = 1 + e;
  const corners = [
    [a, a, a], [b, a, a], [b, a, b], [a, a, b],
    [a, b, a], [b, b, a], [b, b, b], [a, b, b],
  ];
  const edges = [
    [0, 1], [1, 2], [2, 3], [3, 0],
    [4, 5], [5, 6], [6, 7], [7, 4],
    [0, 4], [1, 5], [2, 6], [3, 7],
  ];
  const out = [];
  for (const [i, j] of edges) out.push(...corners[i], ...corners[j]);
  return new Float32Array(out);
}

export class Renderer {
  constructor() {
    this.canvas = null;
    this.gl = null;
    this.mesh = null;
    this.world = null;
    this.needsRebuild = false;
    /** The cell to draw the aim box around, or null. Set by the game each frame. */
    this.highlight = null;
    /** The portal's centre, and how strongly it lights the stone around it (the game raises it). */
    this.portal = [0, 0, 0];
    this.portalGlow = 1;
    this.time = 0;
    this.bufferSize = { width: 0, height: 0 };
  }

  init(canvas) {
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('SKYROOT needs WebGL2, which this browser did not give it');
    this.canvas = canvas;
    this.gl = gl;

    this.skyProgram = program(gl, SKY_VERT, SKY_FRAG);
    this.solidProgram = program(gl, WORLD_VERT, SOLID_FRAG);
    this.waterProgram = program(gl, WORLD_VERT, WATER_FRAG);
    this.outlineProgram = program(gl, OUTLINE_VERT, OUTLINE_FRAG);

    this.solidUniforms = uniforms(gl, this.solidProgram, [
      'uViewProjection', 'uEye', 'uFogColor', 'uFogNear', 'uFogFar',
      'uFogHeightNear', 'uFogHeightFar', 'uPortal', 'uPortalGlow', 'uTime',
    ]);
    this.waterUniforms = uniforms(gl, this.waterProgram, [
      'uViewProjection', 'uEye', 'uFogColor', 'uFogNear', 'uFogFar',
      'uFogHeightNear', 'uFogHeightFar', 'uGlow', 'uTime',
    ]);
    this.skyUniforms = uniforms(gl, this.skyProgram, ['uForward', 'uRight', 'uUp', 'uTanHalfFov', 'uAspect', 'uTime', 'uHorizon', 'uZenith', 'uFog']);
    this.outlineUniforms = uniforms(gl, this.outlineProgram, ['uViewProjection', 'uOrigin', 'uColor']);

    this.solidAttribs = {
      position: gl.getAttribLocation(this.solidProgram, 'aPosition'),
      normal: gl.getAttribLocation(this.solidProgram, 'aNormal'),
      color: gl.getAttribLocation(this.solidProgram, 'aColor'),
      emissive: gl.getAttribLocation(this.solidProgram, 'aEmissive'),
    };
    this.waterAttribs = {
      position: gl.getAttribLocation(this.waterProgram, 'aPosition'),
      normal: gl.getAttribLocation(this.waterProgram, 'aNormal'),
      color: gl.getAttribLocation(this.waterProgram, 'aColor'),
      emissive: gl.getAttribLocation(this.waterProgram, 'aEmissive'),
    };

    // Vertex buffers, filled when the world mesh is (re)built.
    this.buffers = {
      position: gl.createBuffer(),
      normal: gl.createBuffer(),
      color: gl.createBuffer(),
      emissive: gl.createBuffer(),
      index: gl.createBuffer(),
    };
    this.meshInfo = { waterStart: 0, total: 0 };

    // Full-screen quad for the sky.
    this.skyBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.skyBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

    // Wire cube for the aim outline.
    this.outlineBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.outlineBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, outlineVertices(), gl.STATIC_DRAW);

    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.clearColor(FOG_COLOR[0], FOG_COLOR[1], FOG_COLOR[2], 1);

    this.resize();
    return this;
  }

  /** Match the drawing buffer to the canvas's on-page size (at most 1.5x pixels). */
  resize() {
    const canvas = this.canvas;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const width = Math.max(1, Math.round((canvas.clientWidth || 1280) * dpr));
    const height = Math.max(1, Math.round((canvas.clientHeight || 720) * dpr));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    this.bufferSize = { width, height };
  }

  /** Force a rebuild on the next frame (after a block changed). */
  rebuild() {
    this.needsRebuild = true;
  }

  /** Upload a freshly built world mesh. */
  uploadMesh(mesh) {
    const gl = this.gl;
    const upload = (buffer, data) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
    };
    upload(this.buffers.position, mesh.positions);
    upload(this.buffers.normal, mesh.normals);
    upload(this.buffers.color, mesh.colors);
    upload(this.buffers.emissive, mesh.emissive);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.buffers.index);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);
    this.meshInfo = { waterStart: mesh.waterStart, total: mesh.indices.length };
    this.mesh = mesh;
    this.needsRebuild = false;
  }

  bindWorldAttributes(program, attribs) {
    const gl = this.gl;
    const bind = (buffer, location, size) => {
      if (location < 0) return;
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, size, gl.FLOAT, false, 0, 0);
    };
    bind(this.buffers.position, attribs.position, 3);
    bind(this.buffers.normal, attribs.normal, 3);
    bind(this.buffers.color, attribs.color, 3);
    bind(this.buffers.emissive, attribs.emissive, 1);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.buffers.index);
  }

  drawSky(frame, time) {
    const gl = this.gl;
    const u = this.skyUniforms;
    gl.useProgram(this.skyProgram);
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.skyBuffer);
    const loc = gl.getAttribLocation(this.skyProgram, 'aPos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const aspect = this.bufferSize.width / this.bufferSize.height;
    gl.uniform3fv(u.uForward, frame.forward);
    gl.uniform3fv(u.uRight, frame.right);
    gl.uniform3fv(u.uUp, frame.up);
    gl.uniform1f(u.uTanHalfFov, Math.tan(((frame.fov ?? 70) * Math.PI) / 180 / 2));
    gl.uniform1f(u.uAspect, aspect);
    gl.uniform1f(u.uTime, time);
    gl.uniform3fv(u.uHorizon, SKY_HORIZON);
    gl.uniform3fv(u.uZenith, SKY_ZENITH);
    gl.uniform3fv(u.uFog, FOG_COLOR);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.depthMask(true);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
  }

  drawWorld(program, attribs, uniformSet, frame, viewProjection, camera, time, from, count, blended) {
    const gl = this.gl;
    gl.useProgram(program);
    this.bindWorldAttributes(program, attribs);
    gl.uniformMatrix4fv(uniformSet.uViewProjection, false, viewProjection);
    gl.uniform3f(uniformSet.uEye, camera.x, camera.y, camera.z);
    gl.uniform3fv(uniformSet.uFogColor, FOG_COLOR);
    gl.uniform1f(uniformSet.uFogNear, 30);
    gl.uniform1f(uniformSet.uFogFar, 138);
    // Height fog: the islands above the valley fade into the sky instead of floating in front of it.
    gl.uniform1f(uniformSet.uFogHeightNear, 40);
    gl.uniform1f(uniformSet.uFogHeightFar, 92);
    if (uniformSet.uPortal) gl.uniform3fv(uniformSet.uPortal, this.portal);
    if (uniformSet.uPortalGlow) gl.uniform1f(uniformSet.uPortalGlow, this.portalGlow);
    if (uniformSet.uGlow) gl.uniform1f(uniformSet.uGlow, this.portalGlow);
    gl.uniform1f(uniformSet.uTime, time);
    if (blended) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
    } else {
      gl.disable(gl.BLEND);
      gl.depthMask(true);
    }
    gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, from * 4);
    if (blended) {
      gl.disable(gl.BLEND);
      gl.depthMask(true);
    }
  }

  drawOutline(viewProjection) {
    if (!this.highlight) return;
    const gl = this.gl;
    gl.useProgram(this.outlineProgram);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.outlineBuffer);
    const loc = gl.getAttribLocation(this.outlineProgram, 'aPosition');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 0, 0);
    gl.uniformMatrix4fv(this.outlineUniforms.uViewProjection, false, viewProjection);
    gl.uniform3f(this.outlineUniforms.uOrigin, this.highlight.x, this.highlight.y, this.highlight.z);
    gl.uniform4f(this.outlineUniforms.uColor, 0.86, 1.0, 1.0, 0.9);
    gl.drawArrays(gl.LINES, 0, 24);
  }

  /** Draw one frame of `world` from `camera`; rebuilds the mesh if the world or a block changed. */
  render(world, camera, time = 0) {
    if (!this.gl) return;
    this.resize();
    const gl = this.gl;
    this.time = time;

    if (this.world !== world || this.needsRebuild || !this.mesh) {
      this.world = world;
      this.uploadMesh(buildMesh(world));
    }

    const frame = cameraFrame(camera);
    frame.fov = camera.fov ?? 70;
    const aspect = this.bufferSize.width / this.bufferSize.height;
    const projection = perspective((frame.fov * Math.PI) / 180, aspect, 0.1, 400);
    const viewProjection = multiply(projection, frame.view);

    gl.viewport(0, 0, this.bufferSize.width, this.bufferSize.height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    this.drawSky(frame, time);

    if (this.mesh) {
      const { waterStart, total } = this.meshInfo;
      this.drawWorld(this.solidProgram, this.solidAttribs, this.solidUniforms, frame, viewProjection, camera, time, 0, waterStart, false);
      this.drawOutline(viewProjection);
      if (total > waterStart) {
        this.drawWorld(this.waterProgram, this.waterAttribs, this.waterUniforms, frame, viewProjection, camera, time, waterStart, total - waterStart, true);
      }
    }
  }
}
