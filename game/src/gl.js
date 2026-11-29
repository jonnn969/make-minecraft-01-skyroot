// WebGL2 renderer for EMBERFALL. Four programs share one hand-written look: a golden sunset sky with
// a low sun and a sea of clouds below the horizon, a solid pass with warm sun shading and height
// haze, a blended pass for clouds/lava/living gate light, and a thin wireframe around the aimed cell.
import { buildMesh } from './mesher.js';

const SKY_VS = `#version 300 es
in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

const SKY_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform vec3 uForward;
uniform vec3 uRight;
uniform vec3 uUp;
uniform float uAspect;
uniform float uTanHalfFov;
uniform float uTime;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 5; i++) {
    v += a * noise(p);
    p *= 2.03;
    a *= 0.5;
  }
  return v;
}

void main() {
  vec3 dir = normalize(uForward + uRight * vUv.x * uAspect * uTanHalfFov + uUp * vUv.y * uTanHalfFov);

  vec3 horizon = vec3(0.98, 0.62, 0.28);
  vec3 rose = vec3(0.85, 0.45, 0.42);
  vec3 zenith = vec3(0.16, 0.12, 0.34);

  float h = clamp(dir.y, 0.0, 1.0);
  vec3 col = mix(horizon, rose, smoothstep(0.0, 0.34, h));
  col = mix(col, zenith, smoothstep(0.24, 1.0, h));

  // The low sun: a hot disc and a wide orange bloom.
  vec3 sunDir = normalize(vec3(0.55, -0.08, 0.82));
  float sd = max(dot(dir, sunDir), 0.0);
  col += vec3(1.0, 0.95, 0.82) * pow(sd, 200.0) * 1.2;
  col += vec3(1.0, 0.62, 0.3) * pow(sd, 24.0) * 0.25;

  // Below the horizon the cloud sea glows: warm gold billows drifting slowly.
  float sea = smoothstep(0.03, -0.42, dir.y);
  if (sea > 0.001) {
    float angle = atan(dir.x, dir.z);
    vec2 cp = vec2(angle * 1.6 + uTime * 0.008, dir.y * 5.5 - uTime * 0.004);
    float billow = fbm(cp * 2.4);
    vec3 gold = mix(vec3(0.95, 0.72, 0.42), vec3(0.82, 0.5, 0.3), billow);
    col = mix(col, gold, sea * 0.88);
    float ripple = smoothstep(0.55, 0.9, fbm(cp * 4.0 + 11.0));
    col += vec3(0.25, 0.13, 0.02) * ripple * sea * 0.35;
  }

  // A few high wisps above, lit from below.
  if (dir.y > 0.06) {
    vec2 wp = vec2(atan(dir.x, dir.z) * 2.2, dir.y * 6.0);
    float w = smoothstep(0.55, 0.85, fbm(wp * 1.5 + vec2(uTime * 0.006, 0.0)));
    col = mix(col, vec3(0.98, 0.78, 0.62), w * 0.28 * smoothstep(0.06, 0.4, dir.y));
  }

  outColor = vec4(col, 1.0);
}`;

const WORLD_VS = `#version 300 es
in vec3 aPos;
in vec3 aNormal;
in vec3 aColor;
in float aEmissive;
uniform mat4 uViewProj;
out vec3 vWorld;
out vec3 vNormal;
out vec3 vColor;
out float vEmissive;
void main() {
  vWorld = aPos;
  vNormal = aNormal;
  vColor = aColor;
  vEmissive = aEmissive;
  gl_Position = uViewProj * vec4(aPos, 1.0);
}`;

const SOLID_FS = `#version 300 es
precision highp float;
in vec3 vWorld;
in vec3 vNormal;
in vec3 vColor;
in float vEmissive;
out vec4 outColor;
uniform vec3 uCamPos;
uniform vec3 uGate;
uniform float uGateGlow;
uniform float uEruption;
uniform vec3 uFogColor;
uniform float uTime;

float hash(vec3 p) {
  return fract(sin(dot(floor(p), vec3(127.1, 311.7, 74.7))) * 43758.5453);
}

void main() {
  vec3 n = normalize(vNormal);
  vec3 sunDir = normalize(vec3(0.55, 0.35, 0.75));
  float sun = max(dot(n, sunDir), 0.0);
  float shade = 0.72 + sun * 0.28;

  // Per-block grain, twinkling very slightly with the sunset.
  float grain = hash(vWorld * 1.7);
  float speckle = 0.96 + grain * 0.08 + sin(uTime * 0.7 + grain * 40.0) * 0.012;

  vec3 col = vColor * shade * speckle;

  // Emissive blocks glow and bleed a little warm light into their own faces.
  float em = clamp(vEmissive, 0.0, 1.0);
  col += vColor * em * 0.9 + vec3(0.45, 0.16, 0.02) * em * 0.25;

  // The gate's halo in the world, strongest when all five shards are home.
  vec3 gd = vWorld + 0.5 - uGate;
  float halo = uGateGlow * exp(-dot(gd, gd) * 0.08) * 0.25;
  col += vec3(1.0, 0.8, 0.35) * halo;

  // Mount Ember's breath: a slow orange pulse high on the cone.
  if (uEruption > 0.001) {
    vec3 vd = vWorld + 0.5 - vec3(64.0, 46.0, 64.0);
    float vg = exp(-dot(vd, vd) * 0.0016);
    col += vec3(1.0, 0.36, 0.08) * vg * uEruption * 0.9;
  }

  // Warm haze: far fog plus a low, thick layer near the cloud sea.
  float dist = length(vWorld - uCamPos);
  float fogDist = smoothstep(30.0, 140.0, dist);
  float fogHeight = smoothstep(12.0, 60.0, vWorld.y) * 0.6;
  float fog = 1.0 - (1.0 - fogDist) * (1.0 - fogHeight);
  col = mix(col, uFogColor, fog);

  outColor = vec4(col, 1.0);
}`;

const WATER_FS = `#version 300 es
precision highp float;
in vec3 vWorld;
in vec3 vNormal;
in vec3 vColor;
in float vEmissive;
out vec4 outColor;
uniform vec3 uCamPos;
uniform vec3 uGate;
uniform float uGateGlow;
uniform vec3 uFogColor;
uniform float uTime;

float hash2(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

void main() {
  vec3 col = vColor;
  float alpha = 0.8;
  float em = vEmissive;

  if (em < 0.1) {
    // Cloud: soft, bright, slowly drifting. Each cell catches a little more or less of the sun so
    // the sheet reads as billows rather than one flat plane.
    float wave = sin(vWorld.x * 0.5 + uTime * 0.7 + sin(vWorld.z * 0.5) * 1.5);
    float cell = hash2(floor(vWorld.xz + 0.5));
    float bright = 0.94 + 0.04 * wave + cell * 0.05;
    vec3 cloudCol = mix(vec3(1.0, 0.97, 0.9), vec3(1.0, 0.85, 0.6), 0.12 + cell * 0.3);
    col = cloudCol * bright;
    alpha = 0.72;
  } else if (vColor.r > vColor.g * 1.8) {
    // Lava: molten swirl with a rolling pulse.
    float burn = 1.0 + 0.25 * sin(uTime * 3.0 + vWorld.x * 1.3 + vWorld.z * 1.1);
    col = vec3(1.0, 0.42, 0.1) * burn;
    col += vec3(1.0, 0.8, 0.3) * pow(max(sin(uTime * 2.0 + vWorld.x + vWorld.z), 0.0), 4.0) * 0.5;
    alpha = 0.92;
  } else {
    // The gate: shimmering gold, breathing with the shards.
    float shimmer = 0.6 + 0.3 * sin(uTime * 2.0 + vWorld.x + vWorld.z);
    col = mix(vColor, vec3(1.0, 0.93, 0.65), 0.4) * (1.1 + shimmer * 0.4);
    alpha = shimmer;
    vec3 gd = vWorld + 0.5 - uGate;
    col += vec3(1.0, 0.75, 0.32) * uGateGlow * exp(-dot(gd, gd) * 0.05) * 0.2;
  }

  float dist = length(vWorld - uCamPos);
  float fogDist = smoothstep(30.0, 140.0, dist);
  float fogHeight = smoothstep(12.0, 60.0, vWorld.y) * 0.6;
  float fog = 1.0 - (1.0 - fogDist) * (1.0 - fogHeight);
  // The cloud sheet keeps more of its own light than rock does, so the sea still billows at range.
  float fogAmount = em < 0.1 ? fog * 0.55 : fog;
  col = mix(col, uFogColor, fogAmount);
  alpha *= 1.0 - fog * 0.35;

  outColor = vec4(col, alpha);
}`;

const OUTLINE_VS = `#version 300 es
in vec3 aPos;
uniform mat4 uViewProj;
uniform vec3 uCell;
void main() {
  vec3 p = uCell + 0.5 + (aPos - 0.5) * 1.008;
  gl_Position = uViewProj * vec4(p, 1.0);
}`;

const OUTLINE_FS = `#version 300 es
precision highp float;
out vec4 outColor;
void main() {
  outColor = vec4(1.0, 0.9, 0.7, 0.9);
}`;

function perspective(fovDeg, aspect, near, far) {
  const f = 1 / Math.tan((fovDeg * Math.PI) / 360);
  const nf = 1 / (near - far);
  return new Float32Array([
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, (far + near) * nf, -1,
    0, 0, 2 * far * near * nf, 0,
  ]);
}

function multiply(a, b) {
  const out = new Float32Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      out[c * 4 + r] =
        a[r] * b[c * 4] +
        a[4 + r] * b[c * 4 + 1] +
        a[8 + r] * b[c * 4 + 2] +
        a[12 + r] * b[c * 4 + 3];
    }
  }
  return out;
}

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    throw new Error(`Shader compile failed: ${gl.getShaderInfoLog(shader)}`);
  }
  return shader;
}

function program(gl, vsSource, fsSource) {
  const prog = gl.createProgram();
  gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, vsSource));
  gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, fsSource));
  // Shared attribute locations so one VAO feeds both world passes.
  gl.bindAttribLocation(prog, 0, 'aPos');
  gl.bindAttribLocation(prog, 1, 'aNormal');
  gl.bindAttribLocation(prog, 2, 'aColor');
  gl.bindAttribLocation(prog, 3, 'aEmissive');
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    throw new Error(`Program link failed: ${gl.getProgramInfoLog(prog)}`);
  }
  return prog;
}

export class Renderer {
  constructor() {
    this.gl = null;
    this.world = null;
    this.gate = [0, 0, 0];
    this.gateGlow = 0;
    this.highlight = null;
    this.eruptionGlow = 0;
    this.fogColor = [0.92, 0.66, 0.48];
    this.dirty = false;
    this.waterStart = 0;
    this.indexCount = 0;
  }

  init(canvas) {
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: false });
    if (!gl) throw new Error('WebGL2 is not available in this browser.');
    this.gl = gl;
    this.canvas = canvas;

    this.skyProgram = program(gl, SKY_VS, SKY_FS);
    this.solidProgram = program(gl, WORLD_VS, SOLID_FS);
    this.waterProgram = program(gl, WORLD_VS, WATER_FS);
    this.outlineProgram = program(gl, OUTLINE_VS, OUTLINE_FS);

    this.skyVao = gl.createVertexArray();
    gl.bindVertexArray(this.skyVao);
    const skyBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, skyBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    // World mesh: four attribute buffers + one shared index buffer.
    this.worldVao = gl.createVertexArray();
    gl.bindVertexArray(this.worldVao);
    this.positionBuffer = gl.createBuffer();
    this.normalBuffer = gl.createBuffer();
    this.colorBuffer = gl.createBuffer();
    this.emissiveBuffer = gl.createBuffer();
    this.indexBuffer = gl.createBuffer();
    for (const [buffer, location, size] of [
      [this.positionBuffer, 0, 3],
      [this.normalBuffer, 1, 3],
      [this.colorBuffer, 2, 3],
    ]) {
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, size, gl.FLOAT, false, 0, 0);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.emissiveBuffer);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 1, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.indexBuffer);

    // Outline: the twelve edges of a unit box.
    const e = 0;
    const o = 1;
    const edges = [];
    const corners = [
      [e, e, e], [o, e, e], [o, o, e], [e, o, e],
      [e, e, o], [o, e, o], [o, o, o], [e, o, o],
    ];
    const pairs = [
      [0, 1], [1, 2], [2, 3], [3, 0],
      [4, 5], [5, 6], [6, 7], [7, 4],
      [0, 4], [1, 5], [2, 6], [3, 7],
    ];
    for (const [a, b] of pairs) {
      edges.push(...corners[a], ...corners[b]);
    }
    this.outlineVao = gl.createVertexArray();
    gl.bindVertexArray(this.outlineVao);
    const outlineBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, outlineBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(edges), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);

    gl.bindVertexArray(null);

    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.clearColor(this.fogColor[0], this.fogColor[1], this.fogColor[2], 1);

    this.identity = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    this.resize();
    return this;
  }

  resize() {
    const gl = this.gl;
    if (!gl) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const width = Math.floor(this.canvas.clientWidth * dpr) || this.canvas.width;
    const height = Math.floor(this.canvas.clientHeight * dpr) || this.canvas.height;
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
  }

  rebuild() {
    if (!this.world) return;
    this.uploadMesh(buildMesh(this.world));
    this.dirty = false;
  }

  uploadMesh(mesh) {
    const gl = this.gl;
    if (!gl) return;
    gl.bindVertexArray(this.worldVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.positionBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.positions, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.normalBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.normals, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.colorBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.colors, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.emissiveBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.emissive, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.indexBuffer);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.DYNAMIC_DRAW);
    gl.bindVertexArray(null);
    this.waterStart = mesh.waterStart;
    this.indexCount = mesh.indices.length;
  }

  viewProjection(camera) {
    const fov = camera.fov ?? 72;
    const aspect = this.canvas.width / Math.max(1, this.canvas.height);
    const proj = perspective(fov, aspect, 0.1, 400);
    const view = camera.viewMatrix();
    return multiply(proj, view);
  }

  render(world, camera, time) {
    const gl = this.gl;
    if (!gl) return;
    if (world !== this.world) {
      this.world = world;
      this.rebuild();
    } else if (this.dirty) {
      this.rebuild();
    }

    this.resize();
    gl.clearColor(this.fogColor[0], this.fogColor[1], this.fogColor[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    const vp = this.viewProjection(camera);
    const basis = camera.basis();

    // Sky first, without depth, filling every pixel above the horizon.
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);
    gl.useProgram(this.skyProgram);
    gl.uniform3fv(gl.getUniformLocation(this.skyProgram, 'uForward'), basis.forward);
    gl.uniform3fv(gl.getUniformLocation(this.skyProgram, 'uRight'), basis.right);
    gl.uniform3fv(gl.getUniformLocation(this.skyProgram, 'uUp'), basis.up);
    gl.uniform1f(gl.getUniformLocation(this.skyProgram, 'uAspect'), this.canvas.width / Math.max(1, this.canvas.height));
    gl.uniform1f(gl.getUniformLocation(this.skyProgram, 'uTanHalfFov'), Math.tan((camera.fov * Math.PI) / 360));
    gl.uniform1f(gl.getUniformLocation(this.skyProgram, 'uTime'), time);
    gl.bindVertexArray(this.skyVao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.depthMask(true);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);

    // Solid world.
    gl.useProgram(this.solidProgram);
    gl.uniformMatrix4fv(gl.getUniformLocation(this.solidProgram, 'uViewProj'), false, vp);
    gl.uniform3f(gl.getUniformLocation(this.solidProgram, 'uCamPos'), camera.x, camera.y, camera.z);
    gl.uniform3fv(gl.getUniformLocation(this.solidProgram, 'uGate'), this.gate);
    gl.uniform1f(gl.getUniformLocation(this.solidProgram, 'uGateGlow'), this.gateGlow);
    gl.uniform1f(gl.getUniformLocation(this.solidProgram, 'uEruption'), this.eruptionGlow);
    gl.uniform3fv(gl.getUniformLocation(this.solidProgram, 'uFogColor'), this.fogColor);
    gl.uniform1f(gl.getUniformLocation(this.solidProgram, 'uTime'), time);
    gl.bindVertexArray(this.worldVao);
    gl.drawElements(gl.TRIANGLES, this.waterStart, gl.UNSIGNED_INT, 0);

    // The aimed block, a warm thin box.
    if (this.highlight) {
      gl.useProgram(this.outlineProgram);
      gl.uniformMatrix4fv(gl.getUniformLocation(this.outlineProgram, 'uViewProj'), false, vp);
      gl.uniform3f(gl.getUniformLocation(this.outlineProgram, 'uCell'), this.highlight.x, this.highlight.y, this.highlight.z);
      gl.bindVertexArray(this.outlineVao);
      gl.drawArrays(gl.LINES, 0, 24);
    }

    // Blended pass: cloud sheet, lava, gate light.
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.useProgram(this.waterProgram);
    gl.uniformMatrix4fv(gl.getUniformLocation(this.waterProgram, 'uViewProj'), false, vp);
    gl.uniform3f(gl.getUniformLocation(this.waterProgram, 'uCamPos'), camera.x, camera.y, camera.z);
    gl.uniform3fv(gl.getUniformLocation(this.waterProgram, 'uGate'), this.gate);
    gl.uniform1f(gl.getUniformLocation(this.waterProgram, 'uGateGlow'), this.gateGlow);
    gl.uniform3fv(gl.getUniformLocation(this.waterProgram, 'uFogColor'), this.fogColor);
    gl.uniform1f(gl.getUniformLocation(this.waterProgram, 'uTime'), time);
    gl.bindVertexArray(this.worldVao);
    gl.drawElements(
      gl.TRIANGLES,
      this.indexCount - this.waterStart,
      gl.UNSIGNED_INT,
      this.waterStart * 4,
    );
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  }
}
