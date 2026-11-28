// Pure WebGL 3D Engine & Procedural 3D Gomachan Renderer
// Zero external dependencies. Supports:
// - 360-degree orbit camera (azimuth, elevation, zoom)
// - Exact 3D Ray-Ellipsoid intersection for body part picking (head, face, belly, back, tail)
// - Soft-body "puni-puni" spring deformation at the touched 3D point
// - Breathing, blinking, happy/sad eyes, rolling on back (belly rub), eating 3D food, and evolution/seasonal 3D props

import { COLOR_VARIANTS, EVOLUTION_FORMS } from "./config.js";

// --- Minimal 4x4 Matrix & Vector3 Math Utilities ---
function mat4Identity() {
  return new Float32Array([
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    0, 0, 0, 1
  ]);
}

function mat4Multiply(a, b) {
  const out = new Float32Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      out[c * 4 + r] =
        a[0 * 4 + r] * b[c * 4 + 0] +
        a[1 * 4 + r] * b[c * 4 + 1] +
        a[2 * 4 + r] * b[c * 4 + 2] +
        a[3 * 4 + r] * b[c * 4 + 3];
    }
  }
  return out;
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

  // Rotation Y * X * Z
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

// Create unit sphere mesh (positions & normals)
function createSphereGeometry(latBands = 28, lonBands = 28) {
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];

  for (let lat = 0; lat <= latBands; lat++) {
    const theta = (lat * Math.PI) / latBands;
    const sinTheta = Math.sin(theta);
    const cosTheta = Math.cos(theta);

    for (let lon = 0; lon <= lonBands; lon++) {
      const phi = (lon * 2 * Math.PI) / lonBands;
      const sinPhi = Math.sin(phi);
      const cosPhi = Math.cos(phi);

      const x = cosPhi * sinTheta;
      const y = cosTheta;
      const z = sinPhi * sinTheta;

      positions.push(x, y, z);
      normals.push(x, y, z);
      uvs.push(lon / lonBands, lat / latBands);
    }
  }

  for (let lat = 0; lat < latBands; lat++) {
    for (let lon = 0; lon < lonBands; lon++) {
      const first = lat * (lonBands + 1) + lon;
      const second = first + lonBands + 1;
      indices.push(first, second, first + 1);
      indices.push(second, second + 1, first + 1);
    }
  }

  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    uvs: new Float32Array(uvs),
    indices: new Uint16Array(indices)
  };
}

// Vertex and Fragment shaders with soft plush rim-lighting & puni-puni touch indentation
const VERTEX_SHADER_SRC = `
  attribute vec3 aPosition;
  attribute vec3 aNormal;
  attribute vec2 aUv;

  uniform mat4 uProjection;
  uniform mat4 uView;
  uniform mat4 uModel;
  uniform mat4 uRootTransform;

  uniform vec3 uTouchPoint;
  uniform float uTouchStrength;

  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec3 vLocalPos;
  varying vec2 vUv;

  void main() {
    vLocalPos = aPosition;
    vUv = aUv;

    vec4 localWorld = uModel * vec4(aPosition, 1.0);
    vec4 worldPos4 = uRootTransform * localWorld;
    vec3 worldPos = worldPos4.xyz;

    // Transform normal approximately
    vec3 localNorm = mat3(uModel) * aNormal;
    vec3 worldNorm = normalize(mat3(uRootTransform) * localNorm);

    // Puni-puni soft-body depression and surrounding bulge when touched
    if (uTouchStrength > 0.001) {
      float dist = distance(worldPos, uTouchPoint);
      float indent = exp(-dist * dist * 9.0) * uTouchStrength;
      float ripple = sin(dist * 12.0 - uTouchStrength * 8.0) * exp(-dist * 3.5) * uTouchStrength * 0.28;
      worldPos -= worldNorm * (indent * 0.16 - ripple);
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
  varying vec3 vLocalPos;
  varying vec2 vUv;

  uniform vec3 uColor;
  uniform vec3 uSubColor;
  uniform vec3 uCameraPos;
  uniform float uMaterialType; // 0: plush fur, 1: glossy eye/nose, 2: ice stage, 3: blush/glow, 4: patterned body
  uniform float uSpotIntensity;

  void main() {
    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(uCameraPos - vWorldPos);
    vec3 L1 = normalize(vec3(0.45, 0.85, 0.65));
    vec3 L2 = normalize(vec3(-0.6, 0.3, -0.5));

    float ndotl = max(0.0, dot(N, L1));
    float wrapDiff = max(0.0, (dot(N, L1) + 0.55) / 1.55);
    float fillDiff = max(0.0, dot(N, L2)) * 0.25;
    float rim = pow(1.0 - max(0.0, dot(N, V)), 2.4);

    vec3 baseCol = uColor;

    // Patterned seal back spots (goma pattern) & white belly blend
    if (uMaterialType > 3.5 && uMaterialType < 4.5) {
      float bellyMask = smoothstep(-0.15, 0.4, -vLocalPos.y + vLocalPos.z * 0.45);
      // Soft procedural seal spots on the upper back
      float sx = sin(vLocalPos.x * 13.0) * cos(vLocalPos.z * 11.0 + vLocalPos.y * 5.0);
      float sy = cos(vLocalPos.x * 8.0 - vLocalPos.z * 14.0);
      float spotMask = smoothstep(0.56, 0.72, sx * sy) * smoothstep(0.0, 0.45, vLocalPos.y);
      baseCol = mix(uColor, uSubColor, spotMask * uSpotIntensity * (1.0 - bellyMask * 0.85));
    }

    vec3 finalColor = baseCol;

    if (uMaterialType < 0.5 || (uMaterialType > 3.5 && uMaterialType < 4.5)) {
      // Soft plush seal fur shading
      vec3 ambient = baseCol * vec3(0.72, 0.76, 0.85);
      vec3 diffuse = baseCol * (wrapDiff * 0.42 + fillDiff);
      vec3 rimCol = vec3(1.0, 0.98, 1.0) * rim * 0.32;
      finalColor = ambient + diffuse + rimCol;
    } else if (uMaterialType < 1.5) {
      // Glossy eye / nose / sunglasses
      vec3 H = normalize(L1 + V);
      float spec = pow(max(0.0, dot(N, H)), 42.0);
      finalColor = baseCol * (0.35 + wrapDiff * 0.65) + vec3(1.0) * spec * 0.75 + vec3(0.4, 0.5, 0.7) * rim * 0.2;
    } else if (uMaterialType < 2.5) {
      // Ice stage crystal shading
      vec3 H = normalize(L1 + V);
      float spec = pow(max(0.0, dot(N, H)), 24.0);
      finalColor = mix(uSubColor, baseCol, wrapDiff) + vec3(0.85, 0.96, 1.0) * (rim * 0.45 + spec * 0.35);
    } else if (uMaterialType < 3.5) {
      // Unlit / soft glowing blush or halo
      finalColor = baseCol + vec3(0.25) * rim;
    }

    gl_FragColor = vec4( clamp(finalColor, 0.0, 1.0), 1.0 );
  }
`;

export class Gomachan3DScene {
  constructor(canvas, callbacks = {}) {
    this.canvas = canvas;
    this.onPartInteract = callbacks.onPartInteract || (() => {});
    this.onCameraChange = callbacks.onCameraChange || (() => {});

    this.gl = canvas.getContext("webgl", { antialias: true, alpha: true }) ||
              canvas.getContext("experimental-webgl");

    // Camera spherical coordinates
    this.cameraYaw = 0;         // Horizontal angle (radians), 0 = front
    this.cameraPitch = 0.22;    // Vertical elevation (radians)
    this.cameraDistance = 4.3;  // Distance from target
    this.targetYaw = 0;
    this.targetPitch = 0.22;
    this.targetDistance = 4.3;

    // Control mode: "touch" (auto-detects body vs background) or "rotate" (always rotate camera)
    this.interactionMode = "touch";

    // Animation state
    this.time = 0;
    this.blinkTimer = 0;
    this.isBlinking = false;
    this.happyEyeTimer = 0;
    this.bellyRollAmount = 0;
    this.targetBellyRoll = 0;
    this.bounceVel = 0;
    this.bounceOffset = 0;
    this.headTilt = 0;
    this.targetHeadTilt = 0;
    this.tailWagTimer = 0;
    this.eatingTimer = 0;
    this.eatingFoodType = "fish";

    // Soft-body touch ripple
    this.touchPoint = [0, 0, 0];
    this.touchStrength = 0;
    this.touchOscPhase = 0;

    // Current game state snapshot
    this.gameState = {
      fullness: 75,
      mood: 80,
      form: "baby",
      colorVariant: "white",
      accessory: "none"
    };

    // Interactive hit-test spheres in local character space (before root transform)
    this.pickColliders = [
      { partId: "face", center: [0, 0.30, 1.15], radius: 0.38 },
      { partId: "head", center: [0, 0.42, 0.86], radius: 0.56 },
      { partId: "belly", center: [0, -0.25, 0.25], radius: 0.68 },
      { partId: "tail", center: [0, -0.18, -1.18], radius: 0.55 },
      { partId: "back", center: [0, 0.25, -0.20], radius: 0.78 }
    ];

    this.pointerState = {
      isDown: false,
      mode: null, // "pet" | "orbit"
      activePart: null,
      startX: 0,
      startY: 0,
      lastX: 0,
      lastY: 0,
      strokeDistance: 0,
      strokeTriggered: false,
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

    // Attributes & uniforms
    this.attribs = {
      aPosition: gl.getAttribLocation(prog, "aPosition"),
      aNormal: gl.getAttribLocation(prog, "aNormal"),
      aUv: gl.getAttribLocation(prog, "aUv")
    };
    this.uniforms = {
      uProjection: gl.getUniformLocation(prog, "uProjection"),
      uView: gl.getUniformLocation(prog, "uView"),
      uModel: gl.getUniformLocation(prog, "uModel"),
      uRootTransform: gl.getUniformLocation(prog, "uRootTransform"),
      uTouchPoint: gl.getUniformLocation(prog, "uTouchPoint"),
      uTouchStrength: gl.getUniformLocation(prog, "uTouchStrength"),
      uColor: gl.getUniformLocation(prog, "uColor"),
      uSubColor: gl.getUniformLocation(prog, "uSubColor"),
      uCameraPos: gl.getUniformLocation(prog, "uCameraPos"),
      uMaterialType: gl.getUniformLocation(prog, "uMaterialType"),
      uSpotIntensity: gl.getUniformLocation(prog, "uSpotIntensity")
    };

    // Sphere mesh buffers
    const sphere = createSphereGeometry(28, 28);
    this.indexCount = sphere.indices.length;

    this.posBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.posBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, sphere.positions, gl.STATIC_DRAW);

    this.normBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.normBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, sphere.normals, gl.STATIC_DRAW);

    this.uvBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.uvBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, sphere.uvs, gl.STATIC_DRAW);

    this.idxBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.idxBuffer);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, sphere.indices, gl.STATIC_DRAW);

    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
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

  setInteractionMode(mode) {
    this.interactionMode = mode;
  }

  rotateCameraBy(deltaYaw, deltaPitch = 0) {
    this.targetYaw += deltaYaw;
    this.targetPitch = Math.max(-0.15, Math.min(1.15, this.targetPitch + deltaPitch));
  }

  resetCamera() {
    this.targetYaw = 0;
    this.targetPitch = 0.22;
    this.targetDistance = 4.3;
    this.targetBellyRoll = 0;
  }

  toggleBellyRoll() {
    if (Math.abs(this.targetBellyRoll) > 1.0) {
      this.targetBellyRoll = 0;
    } else {
      this.targetBellyRoll = Math.PI * 0.88;
      this.happyEyeTimer = 2.8;
      this.bounceVel = 0.12;
    }
  }

  triggerFeedAnimation(foodId = "fish") {
    this.eatingTimer = 2.2;
    this.eatingFoodType = foodId;
    this.happyEyeTimer = 2.5;
    this.bounceVel = 0.14;
    this.targetBellyRoll = 0;
  }

  triggerHappyReaction(partId, isStroke = false) {
    this.happyEyeTimer = isStroke ? 2.4 : 1.4;
    this.bounceVel = isStroke ? 0.10 : 0.13;

    if (partId === "face" || partId === "head") {
      this.targetHeadTilt = (Math.random() > 0.5 ? 1 : -1) * 0.26;
      setTimeout(() => { this.targetHeadTilt = 0; }, 900);
    } else if (partId === "belly") {
      if (isStroke) {
        this.targetBellyRoll = Math.PI * 0.88;
      } else {
        this.targetBellyRoll = this.targetBellyRoll > 1 ? 0 : 0.45;
        setTimeout(() => {
          if (this.targetBellyRoll < 1) this.targetBellyRoll = 0;
        }, 700);
      }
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
      this.cameraDistance * sinP + 0.15,
      this.cameraDistance * cosP * cosY
    ];
  }

  getRootTransformMatrix() {
    const formCfg = EVOLUTION_FORMS[this.gameState.form] || EVOLUTION_FORMS.baby;
    const breathe = Math.sin(this.time * 2.6) * 0.025;
    const rollZ = this.bellyRollAmount;
    const rollYOffset = Math.abs(Math.sin(rollZ * 0.5)) * 0.12 + this.bounceOffset;

    return mat4Compose(
      [0, rollYOffset, 0],
      [0, 0, rollZ],
      [
        formCfg.scale[0] * (1 + breathe * 0.5),
        formCfg.scale[1] * (1 - breathe * 0.6),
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

  /**
   * Casts a 3D ray from screen (clientX, clientY) and tests intersection against Gomachan's body parts.
   */
  raycastBodyPart(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -(((clientY - rect.top) / rect.height) * 2 - 1);

    const aspect = rect.width / Math.max(1, rect.height);
    const fov = 42 * (Math.PI / 180);
    const tanHalfFov = Math.tan(fov / 2);

    const eye = this.getCameraPosition();
    const target = [0, 0.05, 0];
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

          // Refine belly vs back depending on whether hit point is on the belly side or back side
          let resolvedPart = col.partId;
          if (resolvedPart === "back" || resolvedPart === "belly") {
            const isUpsideDown = Math.cos(this.bellyRollAmount) < -0.15;
            if (isUpsideDown) {
              resolvedPart = hitPoint[1] > -0.15 ? "belly" : "back";
            } else {
              resolvedPart = hitPoint[1] < 0.02 && hitPoint[2] > -0.35 ? "belly" : "back";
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
      this.pointerState.startX = clientX;
      this.pointerState.startY = clientY;
      this.pointerState.lastX = clientX;
      this.pointerState.lastY = clientY;
      this.pointerState.strokeDistance = 0;
      this.pointerState.strokeTriggered = false;

      if (this.interactionMode === "rotate") {
        this.pointerState.mode = "orbit";
        this.pointerState.activePart = null;
        return;
      }

      const hit = this.raycastBodyPart(clientX, clientY);
      if (hit) {
        this.pointerState.mode = "pet";
        this.pointerState.activePart = hit.partId;
        this.touchPoint = hit.point;
        this.touchStrength = 1.0;
        this.touchOscPhase = 0;
      } else {
        this.pointerState.mode = "orbit";
        this.pointerState.activePart = null;
      }
    };

    const onMove = (clientX, clientY) => {
      if (!this.pointerState.isDown) return;
      const dx = clientX - this.pointerState.lastX;
      const dy = clientY - this.pointerState.lastY;
      this.pointerState.lastX = clientX;
      this.pointerState.lastY = clientY;

      if (this.pointerState.mode === "orbit") {
        this.rotateCameraBy(-dx * 0.011, dy * 0.008);
        this.onCameraChange(this.targetYaw);
      } else if (this.pointerState.mode === "pet") {
        this.pointerState.strokeDistance += Math.hypot(dx, dy);
        const hit = this.raycastBodyPart(clientX, clientY);
        if (hit) {
          this.touchPoint = hit.point;
          this.touchStrength = 1.15;
          this.pointerState.activePart = hit.partId;
        }
        // Trigger stroke reaction every ~75px of rubbing
        if (this.pointerState.strokeDistance > 70) {
          this.pointerState.strokeDistance = 0;
          this.pointerState.strokeTriggered = true;
          const partId = this.pointerState.activePart || "head";
          this.triggerHappyReaction(partId, true);
          this.onPartInteract(partId, "stroke", clientX, clientY);
        }
      }
    };

    const onUp = (clientX, clientY) => {
      if (!this.pointerState.isDown) return;
      const wasPet = this.pointerState.mode === "pet";
      const strokeTriggered = this.pointerState.strokeTriggered;
      const activePart = this.pointerState.activePart;
      this.pointerState.isDown = false;
      this.pointerState.mode = null;

      if (wasPet && !strokeTriggered && activePart) {
        this.triggerHappyReaction(activePart, false);
        this.onPartInteract(activePart, "tap", clientX, clientY);
      }
    };

    // Mouse events
    canvas.addEventListener("mousedown", (e) => {
      onDown(e.clientX, e.clientY);
    });
    window.addEventListener("mousemove", (e) => {
      onMove(e.clientX, e.clientY);
    });
    window.addEventListener("mouseup", (e) => {
      onUp(e.clientX, e.clientY);
    });

    // Touch events (1 finger = pet or orbit, 2 fingers = orbit + pinch zoom)
    canvas.addEventListener("touchstart", (e) => {
      if (e.touches.length === 1) {
        const t = e.touches[0];
        onDown(t.clientX, t.clientY);
      } else if (e.touches.length === 2) {
        this.pointerState.mode = "pinch";
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        this.pointerState.pinchStartDist = Math.hypot(dx, dy);
        this.pointerState.lastX = (e.touches[0].clientX + e.touches[1].clientX) * 0.5;
        this.pointerState.lastY = (e.touches[0].clientY + e.touches[1].clientY) * 0.5;
      }
    }, { passive: true });

    canvas.addEventListener("touchmove", (e) => {
      if (e.touches.length === 1 && this.pointerState.mode !== "pinch") {
        const t = e.touches[0];
        onMove(t.clientX, t.clientY);
      } else if (e.touches.length === 2) {
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        const dist = Math.hypot(dx, dy);
        if (this.pointerState.pinchStartDist > 10) {
          const delta = (this.pointerState.pinchStartDist - dist) * 0.012;
          this.targetDistance = Math.max(2.9, Math.min(6.0, this.targetDistance + delta));
          this.pointerState.pinchStartDist = dist;
        }
        const midX = (e.touches[0].clientX + e.touches[1].clientX) * 0.5;
        const midY = (e.touches[0].clientY + e.touches[1].clientY) * 0.5;
        this.rotateCameraBy(-(midX - this.pointerState.lastX) * 0.01, (midY - this.pointerState.lastY) * 0.008);
        this.pointerState.lastX = midX;
        this.pointerState.lastY = midY;
      }
    }, { passive: true });

    canvas.addEventListener("touchend", (e) => {
      const t = e.changedTouches[0];
      onUp(t ? t.clientX : this.pointerState.lastX, t ? t.clientY : this.pointerState.lastY);
    }, { passive: true });

    // Mouse wheel zoom
    canvas.addEventListener("wheel", (e) => {
      e.preventDefault();
      this.targetDistance = Math.max(2.9, Math.min(6.0, this.targetDistance + e.deltaY * 0.003));
    }, { passive: false });
  }

  drawPart(pos, rot, scale, color, materialType = 0, subColor = [1, 1, 1], spotIntensity = 0.25) {
    const gl = this.gl;
    const modelMat = mat4Compose(pos, rot, scale);
    gl.uniformMatrix4fv(this.uniforms.uModel, false, modelMat);
    gl.uniform3fv(this.uniforms.uColor, color);
    gl.uniform3fv(this.uniforms.uSubColor, subColor);
    gl.uniform1f(this.uniforms.uMaterialType, materialType);
    gl.uniform1f(this.uniforms.uSpotIntensity, spotIntensity);
    gl.drawElements(gl.TRIANGLES, this.indexCount, gl.UNSIGNED_SHORT, 0);
  }

  update(dt) {
    this.time += dt;

    // Smooth camera interpolation
    this.cameraYaw += (this.targetYaw - this.cameraYaw) * Math.min(1, dt * 10);
    this.cameraPitch += (this.targetPitch - this.cameraPitch) * Math.min(1, dt * 10);
    this.cameraDistance += (this.targetDistance - this.cameraDistance) * Math.min(1, dt * 10);

    // Smooth belly roll & head tilt
    this.bellyRollAmount += (this.targetBellyRoll - this.bellyRollAmount) * Math.min(1, dt * 6);
    this.headTilt += (this.targetHeadTilt - this.headTilt) * Math.min(1, dt * 8);

    // Bounce spring
    this.bounceOffset += this.bounceVel;
    this.bounceVel -= this.bounceOffset * 0.28;
    this.bounceVel *= 0.82;

    // Touch soft-body spring decay
    if (this.touchStrength > 0.001) {
      this.touchOscPhase += dt * 20;
      this.touchStrength *= Math.pow(0.08, dt);
    } else {
      this.touchStrength = 0;
    }

    // Timers
    if (this.happyEyeTimer > 0) this.happyEyeTimer -= dt;
    if (this.tailWagTimer > 0) this.tailWagTimer -= dt;
    if (this.eatingTimer > 0) this.eatingTimer -= dt;

    // Auto blink every 3.5 - 6 seconds
    this.blinkTimer -= dt;
    if (this.blinkTimer <= 0) {
      this.isBlinking = true;
      if (this.blinkTimer <= -0.14) {
        this.isBlinking = false;
        this.blinkTimer = 3.0 + Math.random() * 2.8;
      }
    }
  }

  render(dt = 0.016) {
    this.update(dt);
    const gl = this.gl;
    if (!gl) return;

    this.resize();
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    gl.useProgram(this.program);

    // Bind sphere buffers
    gl.bindBuffer(gl.ARRAY_BUFFER, this.posBuffer);
    gl.enableVertexAttribArray(this.attribs.aPosition);
    gl.vertexAttribPointer(this.attribs.aPosition, 3, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, this.normBuffer);
    gl.enableVertexAttribArray(this.attribs.aNormal);
    gl.vertexAttribPointer(this.attribs.aNormal, 3, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, this.uvBuffer);
    gl.enableVertexAttribArray(this.attribs.aUv);
    gl.vertexAttribPointer(this.attribs.aUv, 2, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.idxBuffer);

    const aspect = this.canvas.width / Math.max(1, this.canvas.height);
    const projMat = mat4Perspective(42 * (Math.PI / 180), aspect, 0.1, 30.0);
    const camPos = this.getCameraPosition();
    const viewMat = mat4LookAt(camPos, [0, 0.05, 0], [0, 1, 0]);

    gl.uniformMatrix4fv(this.uniforms.uProjection, false, projMat);
    gl.uniformMatrix4fv(this.uniforms.uView, false, viewMat);
    gl.uniform3fv(this.uniforms.uCameraPos, camPos);
    gl.uniform3fv(this.uniforms.uTouchPoint, this.touchPoint);
    gl.uniform1f(
      this.uniforms.uTouchStrength,
      this.touchStrength * Math.cos(this.touchOscPhase)
    );

    // 1. Draw Ice Stage Platform (doesn't roll with Gomachan)
    gl.uniformMatrix4fv(this.uniforms.uRootTransform, false, mat4Identity());
    this.drawPart([0, -0.76, 0], [0, 0, 0], [1.65, 0.22, 1.65], [0.88, 0.96, 1.0], 2, [0.58, 0.80, 0.95]);
    this.drawPart([0, -0.84, 0], [0, 0, 0], [1.85, 0.12, 1.85], [0.68, 0.87, 0.98], 2, [0.42, 0.68, 0.90]);

    // 2. Draw Gomachan with root transform (breathing, bouncing, belly roll, evolution scale)
    const rootMat = this.getRootTransformMatrix();
    gl.uniformMatrix4fv(this.uniforms.uRootTransform, false, rootMat);

    const colorCfg = COLOR_VARIANTS[this.gameState.colorVariant] || COLOR_VARIANTS.white;
    const bodyCol = colorCfg.bodyColor;
    const spotCol = colorCfg.spotColor;
    const isHungry = this.gameState.fullness <= 30;
    const isHappy = this.happyEyeTimer > 0;
    const isDelinquent = this.gameState.form === "delinquent";
    const isAngel = this.gameState.form === "angel";

    const idleSway = Math.sin(this.time * 1.9) * 0.04;
    const flipperFlap = isHappy
      ? Math.sin(this.time * 18) * 0.35
      : Math.sin(this.time * 2.5) * 0.08;
    const tailWag = this.tailWagTimer > 0
      ? Math.sin(this.time * 24) * 0.28
      : Math.sin(this.time * 2.2) * 0.05;

    // Main plump seal body (with subtle goma pattern on back)
    this.drawPart([0, -0.04, -0.05], [0.05, 0, 0], [0.76, 0.62, 1.05], bodyCol, 4, spotCol, 0.32);

    // Soft round chest / belly highlight
    this.drawPart([0, -0.10, 0.32], [0, 0, 0], [0.68, 0.54, 0.72], colorCfg.bellyColor, 0);

    // Round head
    const headYaw = idleSway + (this.eatingTimer > 0 ? Math.sin(this.time * 16) * 0.06 : 0);
    const headPitch = this.eatingTimer > 0 ? Math.sin(this.time * 18) * 0.12 : (isHungry ? 0.14 : -0.04);
    const headRoll = this.headTilt;

    this.drawPart([0, 0.28, 0.76], [headPitch, headYaw, headRoll], [0.58, 0.53, 0.56], bodyCol, 0);

    // Cute plump muzzle (snout cheeks)
    this.drawPart([-0.11, 0.19, 1.24], [0, 0, 0], [0.17, 0.13, 0.14], [1.0, 1.0, 1.0], 0);
    this.drawPart([0.11, 0.19, 1.24], [0, 0, 0], [0.17, 0.13, 0.14], [1.0, 1.0, 1.0], 0);

    // Shiny dark nose
    this.drawPart([0, 0.27, 1.33], [0, 0, 0], [0.075, 0.055, 0.06], [0.15, 0.16, 0.20], 1);

    // Mouth (opens when crying happily, eating, or hungry)
    const mouthOpen = this.eatingTimer > 0
      ? 0.055 + Math.abs(Math.sin(this.time * 18)) * 0.05
      : (isHappy ? 0.065 : (isHungry ? 0.035 : 0.02));
    this.drawPart([0, 0.12, 1.26], [0.2, 0, 0], [0.085, mouthOpen, 0.05], [0.95, 0.48, 0.58], 3);

    // Whiskers (3 on each side)
    for (let side of [-1, 1]) {
      for (let i = -1; i <= 1; i++) {
        this.drawPart(
          [side * 0.22, 0.19 + i * 0.035, 1.26],
          [0, side * 0.3, i * 0.18 * side],
          [0.11, 0.008, 0.008],
          [0.75, 0.78, 0.84],
          0
        );
      }
    }

    // Rosy cheeks (brighter when happy or stroked)
    const blushColor = isHappy ? [1.0, 0.48, 0.62] : [1.0, 0.66, 0.75];
    const blushScale = isHappy ? [0.125, 0.08, 0.05] : [0.105, 0.065, 0.04];
    this.drawPart([-0.33, 0.19, 1.14], [0, -0.35, 0], blushScale, blushColor, 3);
    this.drawPart([0.33, 0.19, 1.14], [0, 0.35, 0], blushScale, blushColor, 3);

    // Big expressive eyes + sparkles
    const eyeSquintY = (this.isBlinking || isHappy) ? 0.028 : (isHungry ? 0.105 : 0.125);
    const eyeTiltZ = isHungry ? -0.25 : (isDelinquent ? 0.22 : 0.05);

    // Left eye
    this.drawPart([-0.23, 0.36, 1.18], [0, -0.22, -eyeTiltZ], [0.115, eyeSquintY, 0.07], [0.08, 0.09, 0.13], 1);
    // Right eye
    this.drawPart([0.23, 0.36, 1.18], [0, 0.22, eyeTiltZ], [0.115, eyeSquintY, 0.07], [0.08, 0.09, 0.13], 1);

    // White eye catchlights (when eyes are open)
    if (!this.isBlinking && !isHappy) {
      this.drawPart([-0.26, 0.40, 1.24], [0, 0, 0], [0.038, 0.038, 0.02], [1.0, 1.0, 1.0], 3);
      this.drawPart([0.20, 0.40, 1.24], [0, 0, 0], [0.038, 0.038, 0.02], [1.0, 1.0, 1.0], 3);
      this.drawPart([-0.20, 0.33, 1.24], [0, 0, 0], [0.018, 0.018, 0.02], [1.0, 1.0, 1.0], 3);
      this.drawPart([0.26, 0.33, 1.24], [0, 0, 0], [0.018, 0.018, 0.02], [1.0, 1.0, 1.0], 3);
    }

    // Eyebrows (expressive for delinquent, hungry, or happy)
    const browTilt = isDelinquent ? 0.38 : (isHungry ? -0.32 : 0.08);
    this.drawPart([-0.23, 0.50, 1.16], [0, -0.2, -browTilt], [0.09, 0.022, 0.03], [0.45, 0.48, 0.55], 0);
    this.drawPart([0.23, 0.50, 1.16], [0, 0.2, browTilt], [0.09, 0.022, 0.03], [0.45, 0.48, 0.55], 0);

    // Front flippers (left & right)
    this.drawPart(
      [-0.72, -0.32, 0.36],
      [0.2, 0.35, -0.45 + flipperFlap],
      [0.34, 0.09, 0.20],
      bodyCol,
      0
    );
    this.drawPart(
      [0.72, -0.32, 0.36],
      [0.2, -0.35, 0.45 - flipperFlap],
      [0.34, 0.09, 0.20],
      bodyCol,
      0
    );

    // Back flippers / tail (left & right)
    this.drawPart(
      [-0.24 + tailWag, -0.26, -1.12],
      [-0.15, -0.25 + tailWag, -0.2],
      [0.20, 0.085, 0.38],
      bodyCol,
      0
    );
    this.drawPart(
      [0.24 + tailWag, -0.26, -1.12],
      [-0.15, 0.25 + tailWag, 0.2],
      [0.20, 0.085, 0.38],
      bodyCol,
      0
    );
    // Cute stubby tail center
    this.drawPart([tailWag * 0.5, -0.10, -1.04], [0, 0, 0], [0.15, 0.13, 0.22], bodyCol, 0);

    // --- 3. Evolution Form Specific 3D Features ---
    if (isDelinquent) {
      // Delinquent Pompadour (リーゼント) + Cool Sunglasses
      this.drawPart([0, 0.78, 0.92], [-0.35, 0, 0], [0.24, 0.22, 0.48], [0.12, 0.11, 0.16], 1);
      this.drawPart([0, 0.85, 1.24], [-0.15, 0, 0], [0.20, 0.20, 0.26], [0.15, 0.13, 0.20], 1);
      // Sunglasses lenses & bridge
      this.drawPart([-0.24, 0.38, 1.25], [0, -0.18, 0.12], [0.16, 0.09, 0.04], [0.08, 0.08, 0.12], 1);
      this.drawPart([0.24, 0.38, 1.25], [0, 0.18, -0.12], [0.16, 0.09, 0.04], [0.08, 0.08, 0.12], 1);
      this.drawPart([0, 0.40, 1.27], [0, 0, 0], [0.14, 0.02, 0.03], [0.85, 0.72, 0.25], 1);
    }

    if (isAngel) {
      // Floating Golden Halo Ring & cute angel wings on back
      const haloBob = Math.sin(this.time * 3.5) * 0.04;
      this.drawPart([0, 0.96 + haloBob, 0.76], [0.15, 0, 0], [0.34, 0.045, 0.34], [1.0, 0.88, 0.32], 3);
      // Little angel wings
      const wingFlap = Math.sin(this.time * 6.0) * 0.15;
      this.drawPart([-0.46, 0.38, -0.05], [0.2, -0.4 - wingFlap, 0.35], [0.32, 0.18, 0.07], [1.0, 0.98, 1.0], 3);
      this.drawPart([0.46, 0.38, -0.05], [0.2, 0.4 + wingFlap, -0.35], [0.32, 0.18, 0.07], [1.0, 0.98, 1.0], 3);
    }

    // --- 4. Seasonal & Special 3D Accessories ---
    const acc = this.gameState.accessory;
    if (acc === "santa") {
      // Red Santa hat + white brim + white pom-pom
      this.drawPart([0, 0.72, 0.74], [0.1, 0, 0], [0.42, 0.10, 0.42], [1.0, 1.0, 1.0], 0);
      this.drawPart([0, 0.92, 0.70], [-0.25, 0, 0.15], [0.32, 0.32, 0.32], [0.92, 0.16, 0.22], 0);
      this.drawPart([0.16, 1.16, 0.56], [0, 0, 0], [0.12, 0.12, 0.12], [1.0, 1.0, 1.0], 3);
    } else if (acc === "mikan") {
      // New Year Kagami-mochi Orange (Mikan) + green leaf
      this.drawPart([0, 0.82, 0.78], [0, 0, 0], [0.20, 0.16, 0.20], [1.0, 0.55, 0.08], 0);
      this.drawPart([0.06, 0.97, 0.78], [0, 0, -0.4], [0.10, 0.03, 0.05], [0.22, 0.75, 0.32], 0);
    } else if (acc === "ribbon") {
      // Cute pink bow ribbon on head
      this.drawPart([-0.14, 0.78, 0.86], [0, 0, 0.3], [0.16, 0.11, 0.08], [1.0, 0.38, 0.68], 0);
      this.drawPart([0.14, 0.78, 0.86], [0, 0, -0.3], [0.16, 0.11, 0.08], [1.0, 0.38, 0.68], 0);
      this.drawPart([0, 0.78, 0.88], [0, 0, 0], [0.07, 0.07, 0.07], [1.0, 0.25, 0.55], 0);
    } else if (acc === "crown") {
      // Royal Gold Crown
      this.drawPart([0, 0.82, 0.78], [0, 0, 0], [0.26, 0.14, 0.26], [1.0, 0.82, 0.18], 1);
      this.drawPart([0, 0.94, 0.96], [0, 0, 0], [0.05, 0.05, 0.05], [0.95, 0.20, 0.35], 3);
    }

    // --- 5. 3D Food Animation when Eating ---
    if (this.eatingTimer > 0) {
      const progress = 1.0 - (this.eatingTimer / 2.2);
      const scaleShrink = Math.max(0, 1.0 - progress * 0.85);
      const bobY = 0.14 + Math.sin(this.time * 16) * 0.06;
      const foodZ = 1.65 - Math.min(0.32, progress * 0.45);

      if (this.eatingFoodType === "fish") {
        // Blue/silver 3D fish
        this.drawPart([0, bobY, foodZ], [0, 0.4, 0.1], [0.22 * scaleShrink, 0.09 * scaleShrink, 0.07 * scaleShrink], [0.35, 0.72, 0.98], 1);
        this.drawPart([0.18 * scaleShrink, bobY, foodZ - 0.06], [0, 0.4, 0], [0.09 * scaleShrink, 0.11 * scaleShrink, 0.03 * scaleShrink], [0.25, 0.58, 0.88], 1);
      } else if (this.eatingFoodType === "shrimp") {
        // Coral pink shrimp
        this.drawPart([0, bobY, foodZ], [0, 0.3, 0.3], [0.18 * scaleShrink, 0.10 * scaleShrink, 0.09 * scaleShrink], [1.0, 0.48, 0.38], 1);
      } else {
        // Sweet pink cupcake
        this.drawPart([0, bobY, foodZ], [0, 0, 0], [0.15 * scaleShrink, 0.14 * scaleShrink, 0.15 * scaleShrink], [1.0, 0.65, 0.85], 0);
        this.drawPart([0, bobY + 0.12 * scaleShrink, foodZ], [0, 0, 0], [0.05 * scaleShrink, 0.05 * scaleShrink, 0.05 * scaleShrink], [0.95, 0.18, 0.28], 3);
      }
    }
  }
}
