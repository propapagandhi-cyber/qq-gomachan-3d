// Pure WebGL 3D Engine & Toon-Outlined 3D Gomachan Renderer
// Uses a rock-solid 2-Pass Silhouette Outline approach:
// - Pass 1 (depthMask=false): draws the expanded dark-brown (#3b2212) silhouette behind the character
// - Pass 2 (depthMask=true): draws the pure white mochi body, flippers, and facial features cleanly in front!

import { COLOR_VARIANTS, EVOLUTION_FORMS } from "./config.js";

// --- 4x4 Matrix & Vector3 Math Utilities ---
function mat4Identity() {
  return new Float32Array([
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    0, 0, 0, 1
  ]);
}

function mat4Perspective(fovRad, aspect, near, far) {
  const f = 1.0 / Math.tan(fovRad / 2);
  const nf = 1 / (near - far);
  return new Float32Array([
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, (far + near) * nf, -1,
    0, 0, (2 * far * near) * nf, 0
  ]);
}

function vec3Normalize(v) {
  const len = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / len, v[1] / len, v[2] / len];
}

function vec3Sub(a, b) {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function vec3Cross(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0]
  ];
}

function vec3Dot(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function mat4LookAt(eye, center, up) {
  const z = vec3Normalize(vec3Sub(eye, center));
  const x = vec3Normalize(vec3Cross(up, z));
  const y = vec3Cross(z, x);

  return new Float32Array([
    x[0], y[0], z[0], 0,
    x[1], y[1], z[1], 0,
    x[2], y[2], z[2], 0,
    -vec3Dot(x, eye), -vec3Dot(y, eye), -vec3Dot(z, eye), 1
  ]);
}

function mat4Compose(pos, rotEuler, scale) {
  const [rx, ry, rz] = rotEuler;
  const cx = Math.cos(rx), sx = Math.sin(rx);
  const cy = Math.cos(ry), sy = Math.sin(ry);
  const cz = Math.cos(rz), sz = Math.sin(rz);

  const r00 = cy * cz + sy * sx * sz;
  const r01 = cx * sz;
  const r02 = -sy * cz + cy * sx * sz;

  const r10 = -cy * sz + sy * sx * cz;
  const r11 = cx * cz;
  const r12 = sy * sz + cy * sx * cz;

  const r20 = sy * cx;
  const r21 = -sx;
  const r22 = cy * cx;

  const [scx, scy, scz] = scale;
  return new Float32Array([
    r00 * scx, r01 * scx, r02 * scx, 0,
    r10 * scy, r11 * scy, r12 * scy, 0,
    r20 * scz, r21 * scz, r22 * scz, 0,
    pos[0], pos[1], pos[2], 1
  ]);
}

function createSphereGeometry(latBands = 28, lonBands = 28) {
  const positions = [];
  const normals = [];
  const indices = [];

  for (let lat = 0; lat <= latBands; lat++) {
    const theta = (lat * Math.PI) / latBands;
    const sinTheta = Math.sin(theta);
    const cosTheta = Math.cos(theta);

    for (let lon = 0; lon <= lonBands; lon++) {
      const phi = (lon * 2 * Math.PI) / lonBands;
      const x = Math.cos(phi) * sinTheta;
      const y = cosTheta;
      const z = Math.sin(phi) * sinTheta;

      positions.push(x, y, z);
      normals.push(x, y, z);
    }
  }

  for (let lat = 0; lat < latBands; lat++) {
    for (let lon = 0; lon < lonBands; lon++) {
      const first = lat * (lonBands + 1) + lon;
      const second = first + lonBands + 1;
      indices.push(first, first + 1, second);
      indices.push(second, first + 1, second + 1);
    }
  }

  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    indices: new Uint16Array(indices)
  };
}

/**
 * Deforms a sphere into the exact unified mochi-seal silhouette from the reference image:
 * - Rounded forehead & big face in front (+Z)
 * - Chubby "muni" lower cheek bulge on the front sides
 * - Flat resting belly along the bottom (y ~ -0.40)
 * - Smoothly tapering teardrop slope toward the tail in the back (-Z)
 */
function deformMochiBodyPoint(ux, uy, uz) {
  let z = uz * 1.12;

  // s goes from 0 (tail -Z) to 1 (front face +Z)
  const s = (uz + 1.0) * 0.5;
  const backTaperWidth = 0.34 + 0.66 * Math.pow(s, 0.45);
  const backTaperHeight = 0.22 + 0.78 * Math.pow(s, 0.55);

  let x = ux * 0.86 * backTaperWidth;
  let y = uy * 0.68 * backTaperHeight;

  // Flatten the bottom belly so Gomachan lies flat like the illustration
  if (y < -0.15) {
    const t = (-0.15 - y) / 0.60;
    y = -0.15 - 0.23 * Math.tanh(t * 1.7);
  }

  // Lift the front forehead dome gently
  if (uz > -0.25 && uy > 0) {
    const domeBoost = Math.max(0, (uz + 0.25) / 1.25);
    y += 0.11 * Math.sin(domeBoost * Math.PI * 0.75) * uy;
  }

  // Signature chubby lower cheeks ("下ぶくれ" puff below eye level)
  const cheekZoneZ = Math.exp(-Math.pow((uz - 0.38) / 0.50, 2));
  const cheekZoneY = Math.exp(-Math.pow((uy + 0.26) / 0.34, 2));
  const cheekPuff = 1.0 + 0.24 * cheekZoneZ * cheekZoneY;
  x *= cheekPuff;

  // Slight indent above the cheek puff (temple indent seen in the illustration)
  const templeZoneY = Math.exp(-Math.pow((uy - 0.16) / 0.24, 2));
  const templeIndent = 1.0 - 0.06 * cheekZoneZ * templeZoneY;
  x *= templeIndent;

  // Flatten the very front face slightly so facial features sit cleanly
  if (z > 0.72) {
    z = 0.72 + (z - 0.72) * 0.52;
  }

  return [x, y, z];
}

function createMochiBodyGeometry(latBands = 42, lonBands = 42) {
  const positions = [];
  const normals = [];
  const indices = [];

  for (let lat = 0; lat <= latBands; lat++) {
    const theta = (lat * Math.PI) / latBands;
    const sinTheta = Math.sin(theta);
    const cosTheta = Math.cos(theta);

    for (let lon = 0; lon <= lonBands; lon++) {
      const phi = (lon * 2 * Math.PI) / lonBands;
      const ux = Math.cos(phi) * sinTheta;
      const uy = cosTheta;
      const uz = Math.sin(phi) * sinTheta;

      const p = deformMochiBodyPoint(ux, uy, uz);
      positions.push(p[0], p[1], p[2]);

      // Outward radial normal for smooth expansion and lighting
      const n = vec3Normalize([ux, uy * 1.15, uz]);
      normals.push(n[0], n[1], n[2]);
    }
  }

  for (let lat = 0; lat < latBands; lat++) {
    for (let lon = 0; lon < lonBands; lon++) {
      const first = lat * (lonBands + 1) + lon;
      const second = first + lonBands + 1;
      indices.push(first, first + 1, second);
      indices.push(second, first + 1, second + 1);
    }
  }

  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    indices: new Uint16Array(indices)
  };
}

const VERTEX_SHADER_SRC = `
  attribute vec3 aPosition;
  attribute vec3 aNormal;

  uniform mat4 uProjection;
  uniform mat4 uView;
  uniform mat4 uModel;
  uniform mat4 uRootTransform;

  uniform vec3 uTouchPoint;
  uniform float uTouchStrength;
  uniform float uOutlineExpand;

  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  void main() {
    vec3 pos = aPosition + aNormal * uOutlineExpand;

    vec4 localWorld = uModel * vec4(pos, 1.0);
    vec4 worldPos4 = uRootTransform * localWorld;
    vec3 worldPos = worldPos4.xyz;

    vec3 localNorm = mat3(uModel) * aNormal;
    vec3 worldNorm = normalize(mat3(uRootTransform) * localNorm);

    if (uTouchStrength > 0.001) {
      float dist = distance(worldPos, uTouchPoint);
      float indent = exp(-dist * dist * 8.5) * uTouchStrength;
      float ripple = sin(dist * 11.0 - uTouchStrength * 7.0) * exp(-dist * 3.2) * uTouchStrength * 0.25;
      worldPos -= worldNorm * (indent * 0.14 - ripple);
    }

    vWorldPos = worldPos;
    vWorldNormal = worldNorm;
    gl_Position = uProjection * uView * vec4(worldPos, 1.0);
  }
`;

const FRAGMENT_SHADER_SRC = `
  precision mediump float;

  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  uniform vec3 uColor;
  uniform float uMaterialType; // 0: Clean White/Colored Toon Body, 1: Flat Feature/Outline, 2: Soft Shadow

  void main() {
    if (uMaterialType > 0.5) {
      gl_FragColor = vec4(uColor, 1.0);
      return;
    }

    // Keep the body crisp white like the 2D illustration with only a very gentle bottom shade
    vec3 N = normalize(vWorldNormal);
    vec3 L = normalize(vec3(0.25, 0.9, 0.55));
    float ndotl = dot(N, L);
    float shade = smoothstep(-0.45, -0.10, ndotl);
    vec3 shadowCol = uColor * vec3(0.95, 0.96, 0.98);
    vec3 col = mix(shadowCol, uColor, shade);

    gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
  }
`;

// Illustration dark-brown outline & feature color (#3b2212)
const LINE_BROWN = [0.23, 0.13, 0.07];
const MUZZLE_GRAY = [0.66, 0.65, 0.64];

export class Gomachan3DScene {
  constructor(canvas, callbacks = {}) {
    this.canvas = canvas;
    this.onPartInteract = callbacks.onPartInteract || (() => {});
    this.onCameraChange = callbacks.onCameraChange || (() => {});

    this.gl = canvas.getContext("webgl", { antialias: true, alpha: true }) ||
              canvas.getContext("experimental-webgl");

    // Start at a cute 3/4 front angle like the uploaded illustration
    this.cameraYaw = -0.24;
    this.cameraPitch = 0.10;
    this.cameraDistance = 3.75;
    this.targetYaw = -0.24;
    this.targetPitch = 0.10;
    this.targetDistance = 3.75;

    this.time = 0;
    this.blinkTimer = 2.5;
    this.isBlinking = false;
    this.happyEyeTimer = 0;
    this.bellyRollAmount = 0;
    this.targetBellyRoll = 0;
    this.bounceVel = 0;
    this.bounceOffset = 0;
    this.tailWagTimer = 0;
    this.eatingTimer = 0;
    this.eatingFoodType = "fish";

    this.touchPoint = [0, 0, 0];
    this.touchStrength = 0;
    this.touchOscPhase = 0;

    this.gameState = {
      fullness: 75,
      mood: 80,
      form: "baby",
      colorVariant: "white",
      accessory: "none"
    };

    this.pickColliders = [
      { partId: "face", center: [0, -0.04, 0.82], radius: 0.45 },
      { partId: "head", center: [0, 0.30, 0.45], radius: 0.56 },
      { partId: "belly", center: [0, -0.25, 0.15], radius: 0.60 },
      { partId: "tail", center: [0, -0.15, -1.05], radius: 0.52 },
      { partId: "back", center: [0, 0.10, -0.25], radius: 0.70 }
    ];

    this.pointerState = {
      isDown: false,
      startedOnBody: false,
      activePart: null,
      lastX: 0,
      lastY: 0,
      totalDragDist: 0,
      petAccumulator: 0,
      pinchStartDist: 0
    };

    if (this.gl) {
      this.initGL();
    }
    this.bindEvents();
    this.resize();
  }

  initGL() {
    const gl = this.gl;
    const vs = this.compileShader(gl.VERTEX_SHADER, VERTEX_SHADER_SRC);
    const fs = this.compileShader(gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SRC);

    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.useProgram(prog);
    this.program = prog;

    this.attribs = {
      aPosition: gl.getAttribLocation(prog, "aPosition"),
      aNormal: gl.getAttribLocation(prog, "aNormal")
    };
    this.uniforms = {
      uProjection: gl.getUniformLocation(prog, "uProjection"),
      uView: gl.getUniformLocation(prog, "uView"),
      uModel: gl.getUniformLocation(prog, "uModel"),
      uRootTransform: gl.getUniformLocation(prog, "uRootTransform"),
      uTouchPoint: gl.getUniformLocation(prog, "uTouchPoint"),
      uTouchStrength: gl.getUniformLocation(prog, "uTouchStrength"),
      uOutlineExpand: gl.getUniformLocation(prog, "uOutlineExpand"),
      uColor: gl.getUniformLocation(prog, "uColor"),
      uMaterialType: gl.getUniformLocation(prog, "uMaterialType")
    };

    this.sphereMesh = this.createGLBuffers(createSphereGeometry(28, 28));
    this.mochiBodyMesh = this.createGLBuffers(createMochiBodyGeometry(44, 44));

    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
  }

  createGLBuffers(geom) {
    const gl = this.gl;
    const posBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, geom.positions, gl.STATIC_DRAW);

    const normBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, normBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, geom.normals, gl.STATIC_DRAW);

    const idxBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuffer);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, geom.indices, gl.STATIC_DRAW);

    return {
      posBuffer,
      normBuffer,
      idxBuffer,
      indexCount: geom.indices.length
    };
  }

  bindMesh(mesh) {
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.posBuffer);
    gl.enableVertexAttribArray(this.attribs.aPosition);
    gl.vertexAttribPointer(this.attribs.aPosition, 3, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.normBuffer);
    gl.enableVertexAttribArray(this.attribs.aNormal);
    gl.vertexAttribPointer(this.attribs.aNormal, 3, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.idxBuffer);
    this.currentBoundIndexCount = mesh.indexCount;
  }

  compileShader(type, source) {
    const gl = this.gl;
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    return shader;
  }

  setGameState(state) {
    this.gameState = { ...state };
  }

  rotateCameraBy(deltaYaw, deltaPitch = 0) {
    this.targetYaw += deltaYaw;
    this.targetPitch = Math.max(-0.22, Math.min(1.05, this.targetPitch + deltaPitch));
  }

  resetCamera() {
    this.targetYaw = -0.24;
    this.targetPitch = 0.10;
    this.targetDistance = 3.75;
    this.targetBellyRoll = 0;
  }

  toggleBellyRoll() {
    if (Math.abs(this.targetBellyRoll) > 1.0) {
      this.targetBellyRoll = 0;
    } else {
      this.targetBellyRoll = Math.PI * 0.92;
      this.happyEyeTimer = 2.8;
      this.bounceVel = 0.11;
    }
  }

  triggerFeedAnimation(foodId = "fish") {
    this.eatingTimer = 2.2;
    this.eatingFoodType = foodId;
    this.happyEyeTimer = 2.5;
    this.bounceVel = 0.12;
    this.targetBellyRoll = 0;
  }

  triggerHappyReaction(partId, isStroke = false) {
    this.happyEyeTimer = isStroke ? 2.0 : 1.2;
    this.bounceVel = isStroke ? 0.08 : 0.11;

    if (partId === "belly" && isStroke) {
      this.targetBellyRoll = Math.abs(this.targetBellyRoll) > 1.0 ? 0 : Math.PI * 0.92;
    } else if (partId === "tail") {
      this.tailWagTimer = 1.4;
    }
  }

  resize() {
    if (!this.canvas) return;
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const width = Math.max(1, Math.floor(rect.width * dpr));
    const height = Math.max(1, Math.floor(rect.height * dpr));
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    if (this.gl) {
      this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    }
  }

  getCameraPosition() {
    const cosP = Math.cos(this.cameraPitch);
    const sinP = Math.sin(this.cameraPitch);
    const sinY = Math.sin(this.cameraYaw);
    const cosY = Math.cos(this.cameraYaw);
    return [
      this.cameraDistance * cosP * sinY,
      this.cameraDistance * sinP + 0.02,
      this.cameraDistance * cosP * cosY
    ];
  }

  getRootTransformMatrix() {
    const formCfg = EVOLUTION_FORMS[this.gameState.form] || EVOLUTION_FORMS.baby;
    const breathe = Math.sin(this.time * 2.5) * 0.02;
    const rollZ = this.bellyRollAmount;
    const rollYOffset = Math.abs(Math.sin(rollZ * 0.5)) * 0.15 + this.bounceOffset;

    return mat4Compose(
      [0, rollYOffset, 0],
      [0, 0, rollZ],
      [
        formCfg.scale[0] * (1 + breathe * 0.55),
        formCfg.scale[1] * (1 - breathe * 0.65),
        formCfg.scale[2]
      ]
    );
  }

  transformPoint(m, p) {
    return [
      m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
      m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
      m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]
    ];
  }

  raycastBodyPart(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -(((clientY - rect.top) / rect.height) * 2 - 1);

    const aspect = rect.width / Math.max(1, rect.height);
    const fov = 40 * (Math.PI / 180);
    const tanHalfFov = Math.tan(fov / 2);

    const eye = this.getCameraPosition();
    const target = [0, 0.0, 0];
    const up = [0, 1, 0];

    const forward = vec3Normalize(vec3Sub(target, eye));
    const right = vec3Normalize(vec3Cross(forward, up));
    const camUp = vec3Cross(right, forward);

    const rayDir = vec3Normalize([
      forward[0] + right[0] * nx * aspect * tanHalfFov + camUp[0] * ny * tanHalfFov,
      forward[1] + right[1] * nx * aspect * tanHalfFov + camUp[1] * ny * tanHalfFov,
      forward[2] + right[2] * nx * aspect * tanHalfFov + camUp[2] * ny * tanHalfFov
    ]);

    const rootMat = this.getRootTransformMatrix();
    let bestHit = null;
    let minDistance = Infinity;

    for (const col of this.pickColliders) {
      const worldCenter = this.transformPoint(rootMat, col.center);
      const oc = vec3Sub(eye, worldCenter);
      const b = vec3Dot(oc, rayDir);
      const c = vec3Dot(oc, oc) - col.radius * col.radius;
      const disc = b * b - c;
      if (disc >= 0) {
        const t = -b - Math.sqrt(disc);
        if (t > 0.1 && t < minDistance) {
          minDistance = t;
          const hitPoint = [
            eye[0] + rayDir[0] * t,
            eye[1] + rayDir[1] * t,
            eye[2] + rayDir[2] * t
          ];

          let resolvedPart = col.partId;
          if (resolvedPart === "back" || resolvedPart === "belly") {
            const isUpsideDown = Math.cos(this.bellyRollAmount) < -0.15;
            if (isUpsideDown) {
              resolvedPart = hitPoint[1] > -0.15 ? "belly" : "back";
            } else {
              resolvedPart = hitPoint[1] < -0.12 ? "belly" : "back";
            }
          }

          bestHit = {
            partId: resolvedPart,
            point: hitPoint,
            distance: t
          };
        }
      }
    }

    return bestHit;
  }

  bindEvents() {
    const canvas = this.canvas;

    const onDown = (clientX, clientY) => {
      this.pointerState.isDown = true;
      this.pointerState.lastX = clientX;
      this.pointerState.lastY = clientY;
      this.pointerState.totalDragDist = 0;
      this.pointerState.petAccumulator = 0;

      const hit = this.raycastBodyPart(clientX, clientY);
      if (hit) {
        this.pointerState.startedOnBody = true;
        this.pointerState.activePart = hit.partId;
        this.touchPoint = hit.point;
        this.touchStrength = 1.0;
        this.touchOscPhase = 0;
      } else {
        this.pointerState.startedOnBody = false;
        this.pointerState.activePart = null;
      }
    };

    const onMove = (clientX, clientY) => {
      if (!this.pointerState.isDown) return;
      const dx = clientX - this.pointerState.lastX;
      const dy = clientY - this.pointerState.lastY;
      this.pointerState.lastX = clientX;
      this.pointerState.lastY = clientY;

      const stepDist = Math.hypot(dx, dy);
      this.pointerState.totalDragDist += stepDist;

      // Always rotate smoothly when dragging/moving finger
      this.rotateCameraBy(-dx * 0.0115, dy * 0.0085);
      this.onCameraChange(this.targetYaw);

      const hit = this.raycastBodyPart(clientX, clientY);
      if (hit) {
        this.touchPoint = hit.point;
        this.touchStrength = 0.95;
        this.pointerState.activePart = hit.partId;
        this.pointerState.petAccumulator += stepDist;

        if (this.pointerState.petAccumulator > 105) {
          this.pointerState.petAccumulator = 0;
          this.triggerHappyReaction(hit.partId, true);
          this.onPartInteract(hit.partId, "stroke", clientX, clientY);
        }
      }
    };

    const onUp = (clientX, clientY) => {
      if (!this.pointerState.isDown) return;
      const wasQuickTap = this.pointerState.totalDragDist < 16;
      const activePart = this.pointerState.activePart;
      const startedOnBody = this.pointerState.startedOnBody;

      this.pointerState.isDown = false;

      if (wasQuickTap && startedOnBody && activePart) {
        this.triggerHappyReaction(activePart, false);
        this.onPartInteract(activePart, "tap", clientX, clientY);
      }
    };

    canvas.addEventListener("mousedown", (e) => onDown(e.clientX, e.clientY));
    window.addEventListener("mousemove", (e) => onMove(e.clientX, e.clientY));
    window.addEventListener("mouseup", (e) => onUp(e.clientX, e.clientY));

    canvas.addEventListener("touchstart", (e) => {
      if (e.touches.length === 1) {
        const t = e.touches[0];
        onDown(t.clientX, t.clientY);
      } else if (e.touches.length === 2) {
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        this.pointerState.pinchStartDist = Math.hypot(dx, dy);
      }
    }, { passive: true });

    canvas.addEventListener("touchmove", (e) => {
      if (e.touches.length === 1) {
        const t = e.touches[0];
        onMove(t.clientX, t.clientY);
      } else if (e.touches.length === 2) {
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        const dist = Math.hypot(dx, dy);
        if (this.pointerState.pinchStartDist > 10) {
          const delta = (this.pointerState.pinchStartDist - dist) * 0.012;
          this.targetDistance = Math.max(2.7, Math.min(5.5, this.targetDistance + delta));
          this.pointerState.pinchStartDist = dist;
        }
      }
    }, { passive: true });

    canvas.addEventListener("touchend", (e) => {
      const t = e.changedTouches[0];
      onUp(t ? t.clientX : this.pointerState.lastX, t ? t.clientY : this.pointerState.lastY);
    }, { passive: true });

    canvas.addEventListener("wheel", (e) => {
      e.preventDefault();
      this.targetDistance = Math.max(2.7, Math.min(5.5, this.targetDistance + e.deltaY * 0.003));
    }, { passive: false });
  }

  drawSinglePass(pos, rot, scale, color, materialType = 0, expand = 0.0) {
    const gl = this.gl;
    const modelMat = mat4Compose(pos, rot, scale);
    gl.uniformMatrix4fv(this.uniforms.uModel, false, modelMat);
    gl.uniform1f(this.uniforms.uOutlineExpand, expand);
    gl.uniform3fv(this.uniforms.uColor, color);
    gl.uniform1f(this.uniforms.uMaterialType, materialType);
    gl.drawElements(gl.TRIANGLES, this.currentBoundIndexCount, gl.UNSIGNED_SHORT, 0);
  }

  update(dt) {
    this.time += dt;

    this.cameraYaw += (this.targetYaw - this.cameraYaw) * Math.min(1, dt * 12);
    this.cameraPitch += (this.targetPitch - this.cameraPitch) * Math.min(1, dt * 12);
    this.cameraDistance += (this.targetDistance - this.cameraDistance) * Math.min(1, dt * 12);

    this.bellyRollAmount += (this.targetBellyRoll - this.bellyRollAmount) * Math.min(1, dt * 6);

    this.bounceOffset += this.bounceVel;
    this.bounceVel -= this.bounceOffset * 0.28;
    this.bounceVel *= 0.82;

    if (this.touchStrength > 0.001) {
      this.touchOscPhase += dt * 20;
      this.touchStrength *= Math.pow(0.08, dt);
    } else {
      this.touchStrength = 0;
    }

    if (this.happyEyeTimer > 0) this.happyEyeTimer -= dt;
    if (this.tailWagTimer > 0) this.tailWagTimer -= dt;
    if (this.eatingTimer > 0) this.eatingTimer -= dt;

    this.blinkTimer -= dt;
    if (this.blinkTimer <= 0) {
      this.isBlinking = true;
      if (this.blinkTimer <= -0.13) {
        this.isBlinking = false;
        this.blinkTimer = 3.2 + Math.random() * 2.8;
      }
    }
  }

  /**
   * Draws all body/flipper/tail parts either as the expanded dark-brown outline (isOutlinePass=true)
   * or as the crisp white/colored body fill (isOutlinePass=false).
   */
  drawBodyAndFlippers(bodyCol, flipperFlap, tailWag, isOutlinePass) {
    const col = isOutlinePass ? LINE_BROWN : bodyCol;
    const mat = isOutlinePass ? 1 : 0;

    // 1. Unified mochi body
    this.bindMesh(this.mochiBodyMesh);
    this.drawSinglePass([0, 0, 0], [0, 0, 0], [1.0, 1.0, 1.0], col, mat, isOutlinePass ? 0.042 : 0.0);

    // 2. Front flippers & bifurcated tail lobes
    this.bindMesh(this.sphereMesh);
    const finExpand = isOutlinePass ? 0.16 : 0.0;

    // Front left & right flippers
    this.drawSinglePass(
      [-0.58, -0.34, 0.42],
      [0.12, 0.48, -0.18 + flipperFlap],
      [0.27, 0.072, 0.16],
      col,
      mat,
      finExpand
    );
    this.drawSinglePass(
      [0.58, -0.34, 0.42],
      [0.12, -0.48, 0.18 - flipperFlap],
      [0.27, 0.072, 0.16],
      col,
      mat,
      finExpand
    );

    // Bifurcated V-shaped tail lobes at the rear tip
    this.drawSinglePass(
      [tailWag * 0.4, -0.08, -1.14],
      [0.55, tailWag, 0],
      [0.11, 0.15, 0.25],
      col,
      mat,
      finExpand
    );
    this.drawSinglePass(
      [-0.10 + tailWag * 0.4, -0.22, -1.16],
      [-0.10, -0.25 + tailWag, -0.15],
      [0.12, 0.095, 0.24],
      col,
      mat,
      finExpand
    );
    this.drawSinglePass(
      [0.10 + tailWag * 0.4, -0.22, -1.16],
      [-0.10, 0.25 + tailWag, 0.15],
      [0.12, 0.095, 0.24],
      col,
      mat,
      finExpand
    );
  }

  render(dt = 0.016) {
    this.update(dt);
    const gl = this.gl;
    if (!gl) return;

    this.resize();
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    gl.useProgram(this.program);

    const aspect = this.canvas.width / Math.max(1, this.canvas.height);
    const projMat = mat4Perspective(40 * (Math.PI / 180), aspect, 0.1, 30.0);
    const camPos = this.getCameraPosition();
    const viewMat = mat4LookAt(camPos, [0, 0.0, 0], [0, 1, 0]);

    gl.uniformMatrix4fv(this.uniforms.uProjection, false, projMat);
    gl.uniformMatrix4fv(this.uniforms.uView, false, viewMat);
    gl.uniform3fv(this.uniforms.uTouchPoint, this.touchPoint);
    gl.uniform1f(
      this.uniforms.uTouchStrength,
      this.touchStrength * Math.cos(this.touchOscPhase)
    );

    // 0. Soft ground shadow disc (drawn first with depthMask=false so it never occludes Gomachan)
    gl.depthMask(false);
    this.bindMesh(this.sphereMesh);
    gl.uniformMatrix4fv(this.uniforms.uRootTransform, false, mat4Identity());
    this.drawSinglePass([0, -0.44, -0.05], [0, 0, 0], [1.14, 0.015, 1.26], [0.80, 0.89, 0.96], 2, 0.0);

    // Root transform for Gomachan
    const rootMat = this.getRootTransformMatrix();
    gl.uniformMatrix4fv(this.uniforms.uRootTransform, false, rootMat);

    const colorCfg = COLOR_VARIANTS[this.gameState.colorVariant] || COLOR_VARIANTS.white;
    const bodyCol = colorCfg.bodyColor;
    const isHungry = this.gameState.fullness <= 30;
    const isHappy = this.happyEyeTimer > 0;
    const isDelinquent = this.gameState.form === "delinquent";
    const isAngel = this.gameState.form === "angel";

    const flipperFlap = isHappy
      ? Math.sin(this.time * 18) * 0.25
      : Math.sin(this.time * 2.4) * 0.05;
    const tailWag = this.tailWagTimer > 0
      ? Math.sin(this.time * 24) * 0.22
      : Math.sin(this.time * 2.2) * 0.04;

    // --- PASS 1: Dark-Brown Silhouette Outline (depthMask = false) ---
    // Renders the slightly expanded dark-brown silhouette into color buffer without writing depth,
    // so Pass 2 (the white body) completely paints over the interior and leaves a crisp brown outline around the border!
    gl.depthMask(false);
    this.drawBodyAndFlippers(bodyCol, flipperFlap, tailWag, true);

    // --- PASS 2: Crisp White Mochi Body & Flippers (depthMask = true) ---
    gl.depthMask(true);
    this.drawBodyAndFlippers(bodyCol, flipperFlap, tailWag, false);

    // --- PASS 3: Facial Features & Props on the Front Surface ---
    this.bindMesh(this.sphereMesh);

    // 1. Thick oval eyebrows ("マロ眉")
    const browTilt = isDelinquent ? 0.35 : (isHungry ? -0.28 : 0.03);
    this.drawSinglePass([-0.23, 0.29, 0.87], [0.15, -0.14, -browTilt], [0.092, 0.042, 0.04], LINE_BROWN, 1, 0.0);
    this.drawSinglePass([0.23, 0.29, 0.87], [0.15, 0.14, browTilt], [0.092, 0.042, 0.04], LINE_BROWN, 1, 0.0);

    // 2. Signature "Kyoton" Donut Eyes (Dark brown outer circle + big white center circle!)
    if (this.isBlinking || isHappy) {
      const arcTilt = isHappy ? 0.12 : 0.0;
      this.drawSinglePass([-0.23, 0.11, 0.92], [0, -0.16, arcTilt], [0.098, 0.028, 0.04], LINE_BROWN, 1, 0.0);
      this.drawSinglePass([0.23, 0.11, 0.92], [0, 0.16, -arcTilt], [0.098, 0.028, 0.04], LINE_BROWN, 1, 0.0);
    } else {
      // Dark outer circle
      this.drawSinglePass([-0.23, 0.11, 0.91], [0, -0.16, 0], [0.102, 0.102, 0.045], LINE_BROWN, 1, 0.0);
      this.drawSinglePass([0.23, 0.11, 0.91], [0, 0.16, 0], [0.102, 0.102, 0.045], LINE_BROWN, 1, 0.0);

      // Big round white pupil center (placed slightly forward at z=0.945 so it cleanly shows inside the dark eye)
      this.drawSinglePass([-0.23, 0.11, 0.945], [0, -0.16, 0], [0.048, 0.048, 0.03], [1.0, 1.0, 1.0], 1, 0.0);
      this.drawSinglePass([0.23, 0.11, 0.945], [0, 0.16, 0], [0.048, 0.048, 0.03], [1.0, 1.0, 1.0], 1, 0.0);
    }

    // 3. Light-gray horizontal oval muzzle patch ("グレーの鼻まわり")
    this.drawSinglePass([0, -0.07, 0.93], [0.05, 0, 0], [0.21, 0.118, 0.06], MUZZLE_GRAY, 1, 0.0);

    // 4. Small dark-brown nose dot at the top-center of the gray muzzle
    this.drawSinglePass([0, -0.02, 0.985], [0, 0, 0], [0.044, 0.032, 0.03], LINE_BROWN, 1, 0.0);

    // 5. Crisp dark-brown "ω" (W-shaped) mouth curve around the bottom of the gray muzzle
    this.drawSinglePass([0, -0.075, 0.988], [0, 0, 0], [0.017, 0.055, 0.025], LINE_BROWN, 1, 0.0);
    for (const side of [-1, 1]) {
      this.drawSinglePass([side * 0.092, -0.142, 0.98], [0, 0, side * 0.08], [0.102, 0.022, 0.025], LINE_BROWN, 1, 0.0);
      this.drawSinglePass([side * 0.19, -0.102, 0.965], [0, side * 0.2, side * 0.85], [0.052, 0.022, 0.025], LINE_BROWN, 1, 0.0);
      this.drawSinglePass([side * 0.035, -0.122, 0.985], [0, 0, -side * 0.65], [0.044, 0.020, 0.025], LINE_BROWN, 1, 0.0);
    }

    // Open mouth animation when eating or crying happily
    if (this.eatingTimer > 0 || isHappy) {
      const openAmt = this.eatingTimer > 0
        ? 0.035 + Math.abs(Math.sin(this.time * 18)) * 0.035
        : 0.038;
      this.drawSinglePass([0, -0.14, 0.985], [0, 0, 0], [0.052, openAmt, 0.025], [0.92, 0.42, 0.52], 1, 0.0);
    }

    // 6. Soft rosy blush on cheeks when happy/petted
    if (isHappy) {
      this.drawSinglePass([-0.37, -0.02, 0.86], [0, -0.35, 0], [0.085, 0.052, 0.025], [1.0, 0.62, 0.72], 1, 0.0);
      this.drawSinglePass([0.37, -0.02, 0.86], [0, 0.35, 0], [0.085, 0.052, 0.025], [1.0, 0.62, 0.72], 1, 0.0);
    }

    // 7. Three distinct dark-brown whiskers on each chubby lower cheek
    for (const side of [-1, 1]) {
      for (let i = -1; i <= 1; i++) {
        const wy = -0.075 + i * 0.052;
        const tilt = i * 0.08 * side;
        this.drawSinglePass(
          [side * 0.48, wy, 0.81],
          [0, side * 0.38, tilt],
          [0.105, 0.015, 0.02],
          LINE_BROWN,
          1,
          0.0
        );
      }
    }

    // --- Evolution Form Specific 3D Props ---
    if (isDelinquent) {
      this.drawSinglePass([0, 0.60, 0.52], [-0.32, 0, 0], [0.24, 0.19, 0.46], LINE_BROWN, 1, 0.0);
      this.drawSinglePass([0, 0.66, 0.84], [-0.15, 0, 0], [0.19, 0.17, 0.24], LINE_BROWN, 1, 0.0);
      this.drawSinglePass([-0.23, 0.12, 0.96], [0, -0.15, 0.1], [0.145, 0.082, 0.03], [0.1, 0.1, 0.14], 1, 0.0);
      this.drawSinglePass([0.23, 0.12, 0.96], [0, 0.15, -0.1], [0.145, 0.082, 0.03], [0.1, 0.1, 0.14], 1, 0.0);
      this.drawSinglePass([0, 0.14, 0.97], [0, 0, 0], [0.14, 0.018, 0.02], [0.85, 0.72, 0.25], 1, 0.0);
    }

    if (isAngel) {
      const haloBob = Math.sin(this.time * 3.5) * 0.035;
      this.drawSinglePass([0, 0.78 + haloBob, 0.36], [0.1, 0, 0], [0.30, 0.038, 0.30], [1.0, 0.86, 0.28], 1, 0.0);
      const wingFlap = Math.sin(this.time * 6.0) * 0.14;
      this.drawSinglePass([-0.54, 0.20, -0.12], [0.2, -0.4 - wingFlap, 0.35], [0.26, 0.15, 0.06], [1.0, 1.0, 1.0], 0, 0.0);
      this.drawSinglePass([0.54, 0.20, -0.12], [0.2, 0.4 + wingFlap, -0.35], [0.26, 0.15, 0.06], [1.0, 1.0, 1.0], 0, 0.0);
    }

    // --- Seasonal & Special 3D Accessories ---
    const acc = this.gameState.accessory;
    if (acc === "santa") {
      this.drawSinglePass([0, 0.56, 0.40], [0.1, 0, 0], [0.38, 0.085, 0.38], [1.0, 1.0, 1.0], 0, 0.0);
      this.drawSinglePass([0, 0.75, 0.36], [-0.25, 0, 0.15], [0.28, 0.28, 0.28], [0.92, 0.18, 0.22], 1, 0.0);
      this.drawSinglePass([0.14, 0.98, 0.24], [0, 0, 0], [0.10, 0.10, 0.10], [1.0, 1.0, 1.0], 0, 0.0);
    } else if (acc === "mikan") {
      this.drawSinglePass([0, 0.64, 0.42], [0, 0, 0], [0.18, 0.14, 0.18], [1.0, 0.55, 0.08], 1, 0.0);
      this.drawSinglePass([0.05, 0.77, 0.42], [0, 0, -0.4], [0.085, 0.028, 0.045], [0.22, 0.75, 0.32], 1, 0.0);
    } else if (acc === "ribbon") {
      this.drawSinglePass([-0.12, 0.60, 0.50], [0, 0, 0.3], [0.14, 0.095, 0.065], [1.0, 0.42, 0.68], 1, 0.0);
      this.drawSinglePass([0.12, 0.60, 0.50], [0, 0, -0.3], [0.14, 0.095, 0.065], [1.0, 0.42, 0.68], 1, 0.0);
      this.drawSinglePass([0, 0.60, 0.52], [0, 0, 0], [0.06, 0.06, 0.06], [1.0, 0.28, 0.55], 1, 0.0);
    } else if (acc === "crown") {
      this.drawSinglePass([0, 0.64, 0.42], [0, 0, 0], [0.22, 0.12, 0.22], [1.0, 0.82, 0.18], 1, 0.0);
    }

    // --- 3D Food Animation when Eating ---
    if (this.eatingTimer > 0) {
      const progress = 1.0 - (this.eatingTimer / 2.2);
      const scaleShrink = Math.max(0, 1.0 - progress * 0.85);
      const bobY = -0.10 + Math.sin(this.time * 16) * 0.05;
      const foodZ = 1.32 - Math.min(0.28, progress * 0.38);

      if (this.eatingFoodType === "fish") {
        this.drawSinglePass([0, bobY, foodZ], [0, 0.4, 0.1], [0.19 * scaleShrink, 0.08 * scaleShrink, 0.06 * scaleShrink], [0.38, 0.75, 0.98], 1, 0.0);
        this.drawSinglePass([0.15 * scaleShrink, bobY, foodZ - 0.05], [0, 0.4, 0], [0.075 * scaleShrink, 0.095 * scaleShrink, 0.03 * scaleShrink], [0.28, 0.62, 0.90], 1, 0.0);
      } else if (this.eatingFoodType === "shrimp") {
        this.drawSinglePass([0, bobY, foodZ], [0, 0.3, 0.3], [0.16 * scaleShrink, 0.09 * scaleShrink, 0.08 * scaleShrink], [1.0, 0.50, 0.40], 1, 0.0);
      } else {
        this.drawSinglePass([0, bobY, foodZ], [0, 0, 0], [0.13 * scaleShrink, 0.12 * scaleShrink, 0.13 * scaleShrink], [1.0, 0.68, 0.86], 1, 0.0);
      }
    }
  }
}
