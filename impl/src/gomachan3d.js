// Pure WebGL 3D Engine & High-Cuteness Toon 3D Gomachan Renderer
// Features:
// - Unified mochi-seal body sculpted faithfully to spec/reference_gomachan.png
// - Analytical surface normals + world-space Inverted-Hull outline pass so both outer silhouette
//   and interior overlapping edges (front flippers, bifurcated tail, hats) render with crisp uniform #3b2212 lines
// - Smooth procedural meshes for ω mouth, donut eyes, happy "^ ^" eyes, tearful hungry eyes,
//   surface-conforming 3 whiskers per cheek, teardrop flippers, heart-butterfly tail, halo torus, cone santa hat, crown
// - Switchable rendering styles: "illust" (flat 2D-illustration fidelity) & "plush" (soft 3D plush shading + velvet rim)
// - Aspect-aware smart camera so full body + tail fits cleanly on Pixel 10 portrait screens
// - Intuitive touch/drag: drag on Gomachan = continuous petting in place, drag background / 2-finger = 360° orbit + pinch zoom

import { COLOR_VARIANTS, EVOLUTION_FORMS } from "./config.js";

// --- Reusable 4x4 Matrix & Vector3 Utilities ---
const IDENTITY_MAT4 = new Float32Array([
  1, 0, 0, 0,
  0, 1, 0, 0,
  0, 0, 1, 0,
  0, 0, 0, 1
]);

function mat4PerspectiveInto(out, fovRad, aspect, near, far) {
  const f = 1.0 / Math.tan(fovRad * 0.5);
  const nf = 1 / (near - far);
  out[0] = f / aspect; out[1] = 0; out[2] = 0; out[3] = 0;
  out[4] = 0; out[5] = f; out[6] = 0; out[7] = 0;
  out[8] = 0; out[9] = 0; out[10] = (far + near) * nf; out[11] = -1;
  out[12] = 0; out[13] = 0; out[14] = (2 * far * near) * nf; out[15] = 0;
  return out;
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

function mat4LookAtInto(out, eye, center, up) {
  const z = vec3Normalize(vec3Sub(eye, center));
  const x = vec3Normalize(vec3Cross(up, z));
  const y = vec3Cross(z, x);

  out[0] = x[0]; out[1] = y[0]; out[2] = z[0]; out[3] = 0;
  out[4] = x[1]; out[5] = y[1]; out[6] = z[1]; out[7] = 0;
  out[8] = x[2]; out[9] = y[2]; out[10] = z[2]; out[11] = 0;
  out[12] = -vec3Dot(x, eye);
  out[13] = -vec3Dot(y, eye);
  out[14] = -vec3Dot(z, eye);
  out[15] = 1;
  return out;
}

function mat4ComposeInto(out, pos, rotEuler, scale) {
  const rx = rotEuler[0], ry = rotEuler[1], rz = rotEuler[2];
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

  const scx = scale[0], scy = scale[1], scz = scale[2];
  out[0] = r00 * scx; out[1] = r01 * scx; out[2] = r02 * scx; out[3] = 0;
  out[4] = r10 * scy; out[5] = r11 * scy; out[6] = r12 * scy; out[7] = 0;
  out[8] = r20 * scz; out[9] = r21 * scz; out[10] = r22 * scz; out[11] = 0;
  out[12] = pos[0];   out[13] = pos[1];   out[14] = pos[2];   out[15] = 1;
  return out;
}

function mat4InvertAffine(m) {
  // General 4x4 inverse via cofactor expansion for accurate ray-to-local transforms
  const inv = new Float32Array(16);
  const a00 = m[0], a01 = m[1], a02 = m[2], a03 = m[3];
  const a10 = m[4], a11 = m[5], a12 = m[6], a13 = m[7];
  const a20 = m[8], a21 = m[9], a22 = m[10], a23 = m[11];
  const a30 = m[12], a31 = m[13], a32 = m[14], a33 = m[15];

  const b00 = a00 * a11 - a01 * a10;
  const b01 = a00 * a12 - a02 * a10;
  const b02 = a00 * a13 - a03 * a10;
  const b03 = a01 * a12 - a02 * a11;
  const b04 = a01 * a13 - a03 * a11;
  const b05 = a02 * a13 - a03 * a12;
  const b06 = a20 * a31 - a21 * a30;
  const b07 = a20 * a32 - a22 * a30;
  const b08 = a20 * a33 - a23 * a30;
  const b09 = a21 * a32 - a22 * a31;
  const b10 = a21 * a33 - a23 * a31;
  const b11 = a22 * a33 - a23 * a32;

  let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
  if (Math.abs(det) < 1e-8) return IDENTITY_MAT4;
  det = 1.0 / det;

  inv[0] = (a11 * b11 - a12 * b10 + a13 * b09) * det;
  inv[1] = (a02 * b10 - a01 * b11 - a03 * b09) * det;
  inv[2] = (a31 * b05 - a32 * b04 + a33 * b03) * det;
  inv[3] = (a22 * b04 - a21 * b05 - a23 * b03) * det;
  inv[4] = (a12 * b08 - a10 * b11 - a13 * b07) * det;
  inv[5] = (a00 * b11 - a02 * b08 + a03 * b07) * det;
  inv[6] = (a32 * b02 - a30 * b05 - a33 * b01) * det;
  inv[7] = (a20 * b05 - a22 * b02 + a23 * b01) * det;
  inv[8] = (a10 * b10 - a11 * b08 + a13 * b06) * det;
  inv[9] = (a01 * b08 - a00 * b10 - a03 * b06) * det;
  inv[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det;
  inv[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
  inv[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det;
  inv[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det;
  inv[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det;
  inv[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
  return inv;
}

// --- Mochi Body Sculpting Function (Faithful to spec/reference_gomachan.png) ---
/**
 * Maps a unit sphere point (ux, uy, uz) to the unified mochi Gomachan body:
 * - Soft rounded dome head (+Z) with plump, gently curving back tapering smoothly to the tail (-Z)
 * - Signature chubby lower cheek puff ("下ぶくれ") below subtle temple indent
 * - Flat resting mochi belly at bottom (y ~ -0.39)
 */
function deformMochiBodyPoint(ux, uy, uz) {
  let z = uz * 1.06;

  // s goes from 0 (tail tip at -Z) to 1 (front face at +Z)
  const s = Math.max(0, Math.min(1, (uz + 1.0) * 0.5));

  // Smooth plump dome silhouette instead of a sharp cone:
  // Wide and rounded across the head/mid-back, gently curving down into the tail root.
  const backWidthCurve = 0.25 + 0.75 * Math.pow(s, 0.36);
  const midBackPlump = 1.0 + 0.08 * Math.sin(s * Math.PI);
  const backHeightCurve = 0.20 + 0.80 * Math.pow(s, 0.42);

  let x = ux * 0.82 * backWidthCurve * midBackPlump;
  let y = uy * 0.67 * backHeightCurve;

  // Gentle rounded dome arch over forehead & upper back (matches illustration's soft curve)
  if (uy > 0) {
    const domeArch = Math.sin(Math.pow(s, 0.78) * Math.PI);
    y += 0.125 * domeArch * Math.pow(uy, 0.85);
  }

  // Flatten the resting bottom belly softly like a mochi seal lying down
  if (y < -0.14) {
    const t = (-0.14 - y) / 0.36;
    y = -0.14 - 0.25 * Math.tanh(t * 1.25);
  }

  // Signature chubby lower cheeks ("むにっ" puff on the front lower sides)
  const cheekZoneZ = Math.exp(-Math.pow((uz - 0.44) / 0.44, 2));
  const cheekZoneY = Math.exp(-Math.pow((uy + 0.28) / 0.33, 2));
  const cheekPuff = 1.0 + 0.24 * cheekZoneZ * cheekZoneY;

  // Subtle temple curve above cheeks so forehead rounds cleanly into chubby cheeks
  const templeZoneY = Math.exp(-Math.pow((uy - 0.16) / 0.26, 2));
  const templeIndent = 1.0 - 0.075 * cheekZoneZ * templeZoneY;
  x *= cheekPuff * templeIndent;

  // Gentle softness at the front face so facial features hug a cute pillowy curve
  if (z > 0.62) {
    z = 0.62 + (z - 0.62) * 0.66;
  }

  // Lift tail root slightly so the bifurcated tail sits jauntily off the ground
  if (uz < -0.55) {
    const tailLift = Math.pow((-0.55 - uz) / 0.45, 1.4);
    y += 0.05 * tailLift;
  }

  return [x, y, z];
}

/**
 * Computes exact position & outward surface normal on the mochi body for a given unit direction.
 * Used to conform facial features and whiskers tightly to the 3D surface without ever burying them.
 */
function sampleMochiSurface(ux, uy, uz) {
  const u = vec3Normalize([ux, uy, uz]);
  const theta = Math.acos(Math.max(-1, Math.min(1, u[1])));
  const phi = Math.atan2(u[2], u[0]);

  const p = deformMochiBodyPoint(u[0], u[1], u[2]);

  const eps = 0.004;
  const sinT = Math.sin(theta);
  let normal;
  if (sinT < 1e-3) {
    normal = [0, u[1] >= 0 ? 1 : -1, 0];
  } else {
    const t1 = Math.min(Math.PI - 1e-4, theta + eps);
    const t0 = Math.max(1e-4, theta - eps);
    const pt1 = deformMochiBodyPoint(Math.cos(phi) * Math.sin(t1), Math.cos(t1), Math.sin(phi) * Math.sin(t1));
    const pt0 = deformMochiBodyPoint(Math.cos(phi) * Math.sin(t0), Math.cos(t0), Math.sin(phi) * Math.sin(t0));

    const pp1 = deformMochiBodyPoint(Math.cos(phi + eps) * sinT, Math.cos(theta), Math.sin(phi + eps) * sinT);
    const pp0 = deformMochiBodyPoint(Math.cos(phi - eps) * sinT, Math.cos(theta), Math.sin(phi - eps) * sinT);

    const dPhi = vec3Sub(pp1, pp0);
    const dTheta = vec3Sub(pt1, pt0);
    normal = vec3Normalize(vec3Cross(dPhi, dTheta));
  }

  return { pos: p, normal };
}

/**
 * Builds a surface-offset point on the mochi body using spherical angles on the front face:
 * yawAngle: horizontal angle from +Z (negative = left side -X, positive = right side +X)
 * pitchAngle: vertical angle from equator (positive = up +Y, negative = down -Y)
 */
function mochiFrontPoint(yawAngle, pitchAngle, offset = 0.012) {
  const cosP = Math.cos(pitchAngle);
  const ux = Math.sin(yawAngle) * cosP;
  const uy = Math.sin(pitchAngle);
  const uz = Math.cos(yawAngle) * cosP;
  const { pos, normal } = sampleMochiSurface(ux, uy, uz);
  return {
    pos: [pos[0] + normal[0] * offset, pos[1] + normal[1] * offset, pos[2] + normal[2] * offset],
    normal
  };
}

// --- Procedural Geometry Generators (All Strictly Outward CCW Winding) ---

function createSphereGeometry(latBands = 24, lonBands = 24) {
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

function createMochiBodyGeometry(latBands = 48, lonBands = 48) {
  const positions = [];
  const normals = [];
  const indices = [];
  const eps = 0.003;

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

      // Exact numerical surface normal so world-space outline thickness is perfectly uniform
      let n;
      if (sinTheta < 1e-3) {
        n = [0, cosTheta >= 0 ? 1 : -1, 0];
      } else {
        const t1 = Math.min(Math.PI - 1e-4, theta + eps);
        const t0 = Math.max(1e-4, theta - eps);
        const pt1 = deformMochiBodyPoint(Math.cos(phi) * Math.sin(t1), Math.cos(t1), Math.sin(phi) * Math.sin(t1));
        const pt0 = deformMochiBodyPoint(Math.cos(phi) * Math.sin(t0), Math.cos(t0), Math.sin(phi) * Math.sin(t0));
        const pp1 = deformMochiBodyPoint(Math.cos(phi + eps) * sinTheta, cosTheta, Math.sin(phi + eps) * sinTheta);
        const pp0 = deformMochiBodyPoint(Math.cos(phi - eps) * sinTheta, cosTheta, Math.sin(phi - eps) * sinTheta);
        n = vec3Normalize(vec3Cross(vec3Sub(pp1, pp0), vec3Sub(pt1, pt0)));
      }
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

/**
 * Teardrop cute flipper geometry (wider rounded root at -X, cute tapered rounded tip at +X).
 */
function createFlipperGeometry(latBands = 20, lonBands = 20) {
  const positions = [];
  const normals = [];
  const indices = [];

  const deform = (ux, uy, uz) => {
    // u along +X goes from -1 (root) to +1 (tip)
    const tipT = (ux + 1) * 0.5;
    const taper = 1.0 - 0.52 * Math.pow(tipT, 1.5);
    const x = ux * 1.0;
    const y = uy * 0.34 * taper - 0.08 * tipT * tipT;
    const z = uz * 0.62 * taper;
    return [x, y, z];
  };

  const eps = 0.004;
  for (let lat = 0; lat <= latBands; lat++) {
    const theta = (lat * Math.PI) / latBands;
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);
    for (let lon = 0; lon <= lonBands; lon++) {
      const phi = (lon * 2 * Math.PI) / lonBands;
      const p = deform(Math.cos(phi) * sinT, cosT, Math.sin(phi) * sinT);
      positions.push(p[0], p[1], p[2]);
      let n;
      if (sinT < 1e-3) {
        n = [0, cosT >= 0 ? 1 : -1, 0];
      } else {
        const t1 = Math.min(Math.PI - 1e-4, theta + eps);
        const t0 = Math.max(1e-4, theta - eps);
        const pt1 = deform(Math.cos(phi) * Math.sin(t1), Math.cos(t1), Math.sin(phi) * Math.sin(t1));
        const pt0 = deform(Math.cos(phi) * Math.sin(t0), Math.cos(t0), Math.sin(phi) * Math.sin(t0));
        const pp1 = deform(Math.cos(phi + eps) * sinT, cosT, Math.sin(phi + eps) * sinT);
        const pp0 = deform(Math.cos(phi - eps) * sinT, cosT, Math.sin(phi - eps) * sinT);
        n = vec3Normalize(vec3Cross(vec3Sub(pp1, pp0), vec3Sub(pt1, pt0)));
      }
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

/**
 * True hollow Torus geometry for Angel Halo (strictly outward CCW).
 */
function createTorusGeometry(majorR = 1.0, minorR = 0.14, majorSegs = 32, minorSegs = 16) {
  const positions = [];
  const normals = [];
  const indices = [];

  for (let i = 0; i <= majorSegs; i++) {
    const u = (i / majorSegs) * Math.PI * 2;
    const cosU = Math.cos(u);
    const sinU = Math.sin(u);

    for (let j = 0; j <= minorSegs; j++) {
      const v = (j / minorSegs) * Math.PI * 2;
      const cosV = Math.cos(v);
      const sinV = Math.sin(v);

      const r = majorR + minorR * cosV;
      const x = r * cosU;
      const y = minorR * sinV;
      const z = r * sinU;

      const nx = cosV * cosU;
      const ny = sinV;
      const nz = cosV * sinU;

      positions.push(x, y, z);
      normals.push(nx, ny, nz);
    }
  }

  for (let i = 0; i < majorSegs; i++) {
    for (let j = 0; j < minorSegs; j++) {
      const a = i * (minorSegs + 1) + j;
      const b = (i + 1) * (minorSegs + 1) + j;
      // Verified outward CCW for (cosU, sinU) and (cosV, sinV)
      indices.push(a, a + 1, b);
      indices.push(b, a + 1, b + 1);
    }
  }

  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    indices: new Uint16Array(indices)
  };
}

/**
 * Soft rounded Cone geometry for Santa Hat (base y=0, tip y=1, radius=1).
 */
function createConeGeometry(radialSegs = 28, heightSegs = 12) {
  const positions = [];
  const normals = [];
  const indices = [];

  for (let h = 0; h <= heightSegs; h++) {
    const t = h / heightSegs; // 0 = base, 1 = tip
    const y = t;
    const r = Math.max(0.03, (1 - t) * (1 - 0.12 * t));
    // Slight cute droop curve toward +X near tip
    const bendX = Math.pow(t, 2.2) * 0.38;

    for (let s = 0; s <= radialSegs; s++) {
      const phi = (s / radialSegs) * Math.PI * 2;
      const cosP = Math.cos(phi);
      const sinP = Math.sin(phi);
      positions.push(cosP * r + bendX, y, sinP * r);
      const n = vec3Normalize([cosP, 0.45, sinP]);
      normals.push(n[0], n[1], n[2]);
    }
  }

  for (let h = 0; h < heightSegs; h++) {
    for (let s = 0; s < radialSegs; s++) {
      const a = h * (radialSegs + 1) + s;
      const b = (h + 1) * (radialSegs + 1) + s;
      // h increases upward (+Y), s increases +phi (+X->+Z) -> (a, b, a+1) is outward CCW
      indices.push(a, b, a + 1);
      indices.push(b, b + 1, a + 1);
    }
  }

  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    indices: new Uint16Array(indices)
  };
}

/**
 * Cute 5-point royal crown ring geometry.
 */
function createCrownGeometry(points = 5, segsPerPoint = 8) {
  const totalSegs = points * segsPerPoint;
  const positions = [];
  const normals = [];
  const indices = [];

  // Two rings: bottom (h=0) and jagged top (h=1)
  for (let layer = 0; layer <= 1; layer++) {
    for (let i = 0; i <= totalSegs; i++) {
      const u = i / totalSegs;
      const phi = u * Math.PI * 2;
      const wave = Math.abs(((u * points) % 1) * 2 - 1); // 0..1..0 triangular spikes
      const r = layer === 0 ? 0.85 : 1.02;
      const y = layer === 0 ? 0.0 : 0.45 + 0.55 * (1 - wave);
      const cosP = Math.cos(phi);
      const sinP = Math.sin(phi);
      positions.push(cosP * r, y, sinP * r);
      normals.push(cosP, layer === 1 ? 0.25 : -0.1, sinP);
    }
  }

  for (let i = 0; i < totalSegs; i++) {
    const a = i;
    const b = (totalSegs + 1) + i;
    // Outer wall
    indices.push(a, b, a + 1);
    indices.push(b, b + 1, a + 1);
    // Inner wall so crown is solid from any angle
    indices.push(a, a + 1, b);
    indices.push(b, a + 1, b + 1);
  }

  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    indices: new Uint16Array(indices)
  };
}

/**
 * Generates a smooth 3D tube with spherical rounded end-caps along a polyline.
 * Used for seamless ω mouth, "^ ^" smile eyes, blinking lines, and curved whiskers!
 */
function createTubeCurveGeometry(points, radius = 0.018, radialSegs = 10) {
  const positions = [];
  const normals = [];
  const indices = [];

  const nPts = points.length;
  const frames = [];

  for (let i = 0; i < nPts; i++) {
    let tangent;
    if (i === 0) tangent = vec3Sub(points[1], points[0]);
    else if (i === nPts - 1) tangent = vec3Sub(points[nPts - 1], points[nPts - 2]);
    else tangent = vec3Sub(points[i + 1], points[i - 1]);
    tangent = vec3Normalize(tangent);

    // Pick a stable reference up vector not parallel to tangent
    const ref = Math.abs(tangent[2]) < 0.9 ? [0, 0, 1] : [0, 1, 0];
    const side = vec3Normalize(vec3Cross(ref, tangent));
    const binorm = vec3Cross(tangent, side);
    frames.push({ tangent, side, binorm });
  }

  // Tube body rings
  for (let i = 0; i < nPts; i++) {
    const p = points[i];
    const { side, binorm } = frames[i];
    for (let s = 0; s <= radialSegs; s++) {
      const ang = (s / radialSegs) * Math.PI * 2;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      const nx = side[0] * ca + binorm[0] * sa;
      const ny = side[1] * ca + binorm[1] * sa;
      const nz = side[2] * ca + binorm[2] * sa;
      positions.push(p[0] + nx * radius, p[1] + ny * radius, p[2] + nz * radius);
      normals.push(nx, ny, nz);
    }
  }

  const stride = radialSegs + 1;
  for (let i = 0; i < nPts - 1; i++) {
    for (let s = 0; s < radialSegs; s++) {
      const a = i * stride + s;
      const b = (i + 1) * stride + s;
      indices.push(a, a + 1, b);
      indices.push(b, a + 1, b + 1);
    }
  }

  // Add cute rounded spherical end caps at start and end
  const addCap = (center, dirSign, frame) => {
    const baseIdx = positions.length / 3;
    const rings = 4;
    for (let r = 0; r <= rings; r++) {
      const elev = (r / rings) * (Math.PI * 0.5);
      const cosE = Math.cos(elev);
      const sinE = Math.sin(elev) * dirSign;
      for (let s = 0; s <= radialSegs; s++) {
        const ang = (s / radialSegs) * Math.PI * 2;
        const ca = Math.cos(ang) * cosE;
        const sa = Math.sin(ang) * cosE;
        const nx = frame.side[0] * ca + frame.binorm[0] * sa + frame.tangent[0] * sinE;
        const ny = frame.side[1] * ca + frame.binorm[1] * sa + frame.tangent[1] * sinE;
        const nz = frame.side[2] * ca + frame.binorm[2] * sa + frame.tangent[2] * sinE;
        positions.push(center[0] + nx * radius, center[1] + ny * radius, center[2] + nz * radius);
        normals.push(nx, ny, nz);
      }
    }
    for (let r = 0; r < rings; r++) {
      for (let s = 0; s < radialSegs; s++) {
        const a = baseIdx + r * stride + s;
        const b = baseIdx + (r + 1) * stride + s;
        if (dirSign > 0) {
          indices.push(a, a + 1, b);
          indices.push(b, a + 1, b + 1);
        } else {
          indices.push(a, b, a + 1);
          indices.push(b, b + 1, a + 1);
        }
      }
    }
  };

  addCap(points[0], -1, frames[0]);
  addCap(points[nPts - 1], 1, frames[nPts - 1]);

  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    indices: new Uint16Array(indices)
  };
}

/**
 * Merges an array of geometry objects into a single draw-call mesh for zero overhead.
 */
function mergeGeometries(list) {
  let totalVerts = 0;
  let totalIdx = 0;
  for (const g of list) {
    totalVerts += g.positions.length / 3;
    totalIdx += g.indices.length;
  }
  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const indices = new Uint16Array(totalIdx);

  let vOff = 0;
  let iOff = 0;
  for (const g of list) {
    positions.set(g.positions, vOff * 3);
    normals.set(g.normals, vOff * 3);
    for (let k = 0; k < g.indices.length; k++) {
      indices[iOff + k] = g.indices[k] + vOff;
    }
    vOff += g.positions.length / 3;
    iOff += g.indices.length;
  }
  return { positions, normals, indices };
}

/**
 * Builds the seamless signature "ω" mouth + center vertical philtrum line projected onto the mochi face!
 */
function createOmegaMouthGeometry() {
  const curves = [];

  // Center vertical stroke from nose dot down to center of ω
  const stemPts = [];
  for (let i = 0; i <= 6; i++) {
    const t = i / 6;
    const pitch = -0.042 - t * 0.082;
    stemPts.push(mochiFrontPoint(0, pitch, 0.045).pos);
  }
  curves.push(createTubeCurveGeometry(stemPts, 0.019, 10));

  // Left and right smooth U-shaped curves forming a crisp, gap-free "ω"
  for (const side of [-1, 1]) {
    const pts = [];
    const segs = 14;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs; // 0 = center junction, 1 = outer curl tip
      const angle = Math.PI * (0.0 + t * 0.94);
      const yaw = side * (0.112 - 0.112 * Math.cos(angle));
      const pitch = -0.124 - 0.062 * Math.sin(angle);
      pts.push(mochiFrontPoint(yaw, pitch, 0.045).pos);
    }
    curves.push(createTubeCurveGeometry(pts, 0.020, 10));
  }

  return mergeGeometries(curves);
}

/**
 * Builds the cute "^ ^" smiling eyes geometry hugged tightly to the mochi face.
 */
function createHappyEyesGeometry() {
  const curves = [];
  for (const side of [-1, 1]) {
    const pts = [];
    const segs = 12;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const localX = (t - 0.5) * 0.22;
      const yaw = side * 0.305 + localX;
      const pitch = 0.075 + 0.062 * Math.cos((t - 0.5) * Math.PI);
      pts.push(mochiFrontPoint(yaw, pitch, 0.025).pos);
    }
    curves.push(createTubeCurveGeometry(pts, 0.0195, 10));
  }
  return mergeGeometries(curves);
}

/**
 * Builds gentle blinking eyes curves hugged to the mochi face.
 */
function createBlinkEyesGeometry() {
  const curves = [];
  for (const side of [-1, 1]) {
    const pts = [];
    const segs = 10;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const yaw = side * 0.305 + (t - 0.5) * 0.21;
      const pitch = 0.095 - 0.012 * Math.cos((t - 0.5) * Math.PI);
      pts.push(mochiFrontPoint(yaw, pitch, 0.025).pos);
    }
    curves.push(createTubeCurveGeometry(pts, 0.0175, 10));
  }
  return mergeGeometries(curves);
}

/**
 * Builds all 6 adorable cheek whiskers (3 per side), tightly conformed to the chubby cheek surface
 * so they NEVER bury inside the mesh from any angle!
 */
function createWhiskersGeometry() {
  const curves = [];
  for (const side of [-1, 1]) {
    // 3 whiskers fanning gently outward on each chubby cheek (exact match to reference_gomachan.png)
    const configs = [
      { yawStart: 0.45, yawEnd: 0.67, pitchStart: -0.055, pitchEnd: -0.025 },
      { yawStart: 0.46, yawEnd: 0.69, pitchStart: -0.118, pitchEnd: -0.116 },
      { yawStart: 0.45, yawEnd: 0.67, pitchStart: -0.180, pitchEnd: -0.212 }
    ];
    for (const cfg of configs) {
      const pts = [];
      for (let i = 0; i <= 6; i++) {
        const t = i / 6;
        const yaw = side * (cfg.yawStart + (cfg.yawEnd - cfg.yawStart) * t);
        const pitch = cfg.pitchStart + (cfg.pitchEnd - cfg.pitchStart) * t;
        pts.push(mochiFrontPoint(yaw, pitch, 0.020).pos);
      }
      curves.push(createTubeCurveGeometry(pts, 0.0135, 8));
    }
  }
  return mergeGeometries(curves);
}

// --- GLSL Shaders ---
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
    vec4 localWorld = uModel * vec4(aPosition, 1.0);
    vec4 worldPos4 = uRootTransform * localWorld;
    vec3 worldPos = worldPos4.xyz;

    // Transform normal safely even under non-uniform scaling (approximate inverse-transpose via normalized axis)
    vec3 localNorm = mat3(uModel) * aNormal;
    vec3 worldNorm = normalize(mat3(uRootTransform) * localNorm);

    // World-space outline expansion keeps dark-brown outlines perfectly uniform on both body & thin flippers!
    if (uOutlineExpand > 0.0) {
      worldPos += worldNorm * uOutlineExpand;
    }

    // Soft-body "puni-puni" spring squish where touched
    if (uTouchStrength > 0.001) {
      float dist = distance(worldPos, uTouchPoint);
      float indent = exp(-dist * dist * 7.5) * uTouchStrength;
      float ripple = sin(dist * 10.5 - uTouchStrength * 6.5) * exp(-dist * 3.0) * uTouchStrength * 0.22;
      worldPos -= worldNorm * (indent * 0.13 - ripple);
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
  uniform vec3 uCameraPos;
  uniform float uMaterialType; // 0: Body/Toon, 1: Flat Feature/Outline, 2: Soft Ground Shadow
  uniform float uRenderStyle;  // 0: Illustration-faithful Flat Toon, 1: Soft Plush 3D Toon

  void main() {
    if (uMaterialType > 1.5) {
      // Soft translucent sky-blue ground shadow
      gl_FragColor = vec4(uColor, 0.48);
      return;
    }
    if (uMaterialType > 0.5) {
      // Crisp flat illustration features & #3b2212 outline
      gl_FragColor = vec4(uColor, 1.0);
      return;
    }

    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(uCameraPos - vWorldPos);
    vec3 L = normalize(vec3(-0.35, 0.86, 0.52));
    float ndotl = dot(N, L);

    if (uRenderStyle < 0.5) {
      // STYLE 0: Illustration-Faithful Toon (crisp pure white like spec/reference_gomachan.png)
      float shade = smoothstep(-0.58, -0.22, ndotl);
      vec3 shadowCol = uColor * vec3(0.96, 0.972, 0.992);
      vec3 col = mix(shadowCol, uColor, shade);
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    } else {
      // STYLE 1: Soft Plush 3D Toon (distinctive soft 3D volume, pastel lavender-blue shadows, velvet rim & sheen)
      float wrapDiff = clamp((ndotl + 0.35) / 1.35, 0.0, 1.0);
      float band1 = smoothstep(0.18, 0.58, wrapDiff);
      float band2 = smoothstep(0.62, 0.94, wrapDiff);
      vec3 deepShadow = uColor * vec3(0.78, 0.85, 0.94);
      vec3 midTone = uColor * vec3(0.93, 0.955, 0.99);
      vec3 brightTone = min(vec3(1.0), uColor * vec3(1.03, 1.025, 1.02));

      vec3 col = mix(deepShadow, midTone, band1);
      col = mix(col, brightTone, band2);

      // Soft warm ambient bounce from below + plush velvet rim glow
      float fresnel = pow(1.0 - max(0.0, dot(N, V)), 2.2);
      col += vec3(0.13, 0.16, 0.20) * fresnel;

      // Gentle mochi-plush highlight on forehead & curved back
      vec3 H = normalize(L + V);
      float spec = pow(max(0.0, dot(N, H)), 14.0) * 0.16;
      col += vec3(spec);

      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  }
`;

// Exact reference illustration palette
const LINE_BROWN = [0.231, 0.133, 0.071];   // #3b2212 warm dark brown
const MUZZLE_GRAY = [0.68, 0.67, 0.66];     // soft light gray oval muzzle
const WHITE = [1.0, 1.0, 1.0];
const BLUSH_PINK = [1.0, 0.66, 0.76];
const MOUTH_PINK = [0.95, 0.45, 0.56];
const TEAR_BLUE = [0.62, 0.88, 1.0];

export class Gomachan3DScene {
  constructor(canvas, callbacks = {}) {
    this.canvas = canvas;
    this.onPartInteract = callbacks.onPartInteract || (() => {});
    this.onCameraChange = callbacks.onCameraChange || (() => {});

    this.gl = canvas.getContext("webgl", { antialias: true, alpha: true, premultipliedAlpha: false }) ||
              canvas.getContext("experimental-webgl", { antialias: true, alpha: true });

    // Start at the exact adorable 3/4 left-facing angle from spec/reference_gomachan.png
    // (+yaw places camera on +X/+Z so Gomachan's face is on the left and curved back + bifurcated tail are visible on the right!)
    this.defaultYaw = 0.60;
    this.defaultPitch = 0.12;
    this.cameraYaw = this.defaultYaw;
    this.cameraPitch = this.defaultPitch;
    this.targetYaw = this.defaultYaw;
    this.targetPitch = this.defaultPitch;
    this.zoomScale = 1.0;
    this.targetZoomScale = 1.0;

    this.time = 0;
    this.blinkTimer = 2.6;
    this.isBlinking = false;
    this.happyEyeTimer = 0;
    this.headTilt = 0;
    this.targetHeadTilt = 0;
    this.bellyRollAmount = 0;
    this.targetBellyRoll = 0;
    this.bounceVel = 0;
    this.bounceOffset = 0;
    this.tailWagTimer = 0;
    this.eatingTimer = 0;
    this.eatingFoodType = "fish";
    this.gazeYaw = 0;
    this.gazePitch = 0;
    this.gazeTargetYaw = 0;
    this.gazeTargetPitch = 0;
    this.gazeTimer = 2.0;

    this.touchPoint = [0, 0, 0];
    this.touchStrength = 0;
    this.touchOscPhase = 0;

    this.gameState = {
      fullness: 75,
      mood: 80,
      form: "baby",
      colorVariant: "white",
      accessory: "none",
      renderStyle: "illust"
    };

    // Reusable matrix buffers for zero-GC rendering loop
    this._projMat = new Float32Array(16);
    this._viewMat = new Float32Array(16);
    this._rootMat = new Float32Array(16);
    this._modelMat = new Float32Array(16);
    this._lastCanvasW = 0;
    this._lastCanvasH = 0;

    // Precisely tuned 3D body-part hit spheres in local Gomachan space
    this.pickColliders = [
      { partId: "face",  center: [0, -0.02, 0.78],  radius: 0.44 },
      { partId: "head",  center: [0, 0.34, 0.36],   radius: 0.52 },
      { partId: "tail",  center: [0, -0.14, -1.06], radius: 0.48 },
      { partId: "belly", center: [0, -0.26, 0.14],  radius: 0.54 },
      { partId: "back",  center: [0, 0.10, -0.32],  radius: 0.64 }
    ];

    this.pointerState = {
      isDown: false,
      mode: "none", // "pet" | "orbit"
      startedOnBody: false,
      activePart: null,
      lastX: 0,
      lastY: 0,
      totalDragDist: 0,
      petAccumulator: 0,
      pinchStartDist: 0,
      twoFingerMidX: 0,
      twoFingerMidY: 0,
      lastTapTime: 0
    };

    if (this.gl) {
      this.initGL();
    }
    this.bindEvents();
    this.resize(true);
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
      uCameraPos: gl.getUniformLocation(prog, "uCameraPos"),
      uMaterialType: gl.getUniformLocation(prog, "uMaterialType"),
      uRenderStyle: gl.getUniformLocation(prog, "uRenderStyle")
    };

    // Pre-build all high-cuteness procedural 3D meshes once at startup
    this.sphereMesh = this.createGLBuffers(createSphereGeometry(26, 26));
    this.mochiBodyMesh = this.createGLBuffers(createMochiBodyGeometry(48, 48));
    this.flipperMesh = this.createGLBuffers(createFlipperGeometry(20, 20));
    this.haloMesh = this.createGLBuffers(createTorusGeometry(0.28, 0.042, 32, 16));
    this.coneMesh = this.createGLBuffers(createConeGeometry(28, 12));
    this.crownMesh = this.createGLBuffers(createCrownGeometry(5, 8));

    // Surface-conformed crisp facial curve meshes
    this.omegaMouthMesh = this.createGLBuffers(createOmegaMouthGeometry());
    this.happyEyesMesh = this.createGLBuffers(createHappyEyesGeometry());
    this.blinkEyesMesh = this.createGLBuffers(createBlinkEyesGeometry());
    this.whiskersMesh = this.createGLBuffers(createWhiskersGeometry());

    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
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
    if (this._boundMesh === mesh) return;
    this._boundMesh = mesh;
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
    // Allow tilting underneath (-0.48) to peek at & pet Gomachan's cute belly too!
    this.targetPitch = Math.max(-0.48, Math.min(1.15, this.targetPitch + deltaPitch));
  }

  resetCamera() {
    this.targetYaw = this.defaultYaw;
    this.targetPitch = this.defaultPitch;
    this.targetZoomScale = 1.0;
    this.targetBellyRoll = 0;
  }

  toggleBellyRoll() {
    if (Math.abs(this.targetBellyRoll) > 1.0) {
      this.targetBellyRoll = 0;
    } else {
      this.targetBellyRoll = Math.PI * 0.92;
      this.happyEyeTimer = 2.8;
      this.bounceVel = 0.095;
    }
  }

  triggerFeedAnimation(foodId = "fish") {
    this.eatingTimer = 2.3;
    this.eatingFoodType = foodId;
    this.happyEyeTimer = 2.6;
    this.bounceVel = 0.11;
    this.targetBellyRoll = 0;
  }

  triggerHappyReaction(partId, isStroke = false) {
    this.happyEyeTimer = isStroke ? 2.1 : 1.3;
    this.bounceVel = isStroke ? 0.075 : 0.105;

    if (partId === "face") {
      this.targetHeadTilt = (Math.random() < 0.5 ? -1 : 1) * 0.14;
    } else if (partId === "belly" && isStroke) {
      this.targetBellyRoll = Math.abs(this.targetBellyRoll) > 1.0 ? 0 : Math.PI * 0.92;
    } else if (partId === "tail") {
      this.tailWagTimer = 1.6;
    }
  }

  resize(force = false) {
    if (!this.canvas) return;
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const width = Math.max(1, Math.floor(rect.width * dpr));
    const height = Math.max(1, Math.floor(rect.height * dpr));
    if (force || this._lastCanvasW !== width || this._lastCanvasH !== height) {
      this._lastCanvasW = width;
      this._lastCanvasH = height;
      this.canvas.width = width;
      this.canvas.height = height;
      if (this.gl) {
        this.gl.viewport(0, 0, width, height);
      }
    }
  }

  /**
   * Computes aspect-aware base camera distance so Gomachan's full silhouette + tail
   * fits adorably on narrow portrait phones (Pixel 10 412x915) AND wide desktop screens!
   */
  getEffectiveCameraDistance() {
    const aspect = Math.max(0.42, (this.canvas.width || 400) / Math.max(1, this.canvas.height || 600));
    const fovY = 38 * (Math.PI / 180);
    const tanHalfFovY = Math.tan(fovY * 0.5);
    const tanHalfFovX = tanHalfFovY * aspect;

    // Require enough horizontal & vertical framing for full mochi body + tail (+ chubby form buffer)
    const isChubby = this.gameState.form === "chubby";
    const neededHalfWidth = isChubby ? 1.56 : 1.42;
    const neededHalfHeight = isChubby ? 1.18 : 1.05;

    const distForWidth = neededHalfWidth / tanHalfFovX;
    const distForHeight = neededHalfHeight / tanHalfFovY;
    const baseDist = Math.max(3.65, distForWidth, distForHeight);
    return baseDist * this.zoomScale;
  }

  getCameraPosition() {
    const dist = this.getEffectiveCameraDistance();
    const cosP = Math.cos(this.cameraPitch);
    const sinP = Math.sin(this.cameraPitch);
    const sinY = Math.sin(this.cameraYaw);
    const cosY = Math.cos(this.cameraYaw);
    return [
      dist * cosP * sinY,
      dist * sinP + 0.04,
      dist * cosP * cosY
    ];
  }

  computeRootTransform(outMat) {
    const formCfg = EVOLUTION_FORMS[this.gameState.form] || EVOLUTION_FORMS.baby;
    const breathe = Math.sin(this.time * 2.4) * 0.022;
    const rollZ = this.bellyRollAmount + this.headTilt;
    const rollYOffset = Math.abs(Math.sin(this.bellyRollAmount * 0.5)) * 0.16 + this.bounceOffset;
    const idleSwayY = Math.sin(this.time * 1.45) * 0.028;

    return mat4ComposeInto(
      outMat,
      [0, rollYOffset, 0],
      [0, idleSwayY, rollZ],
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
    if (rect.width < 1 || rect.height < 1) return null;
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -(((clientY - rect.top) / rect.height) * 2 - 1);

    const aspect = rect.width / Math.max(1, rect.height);
    const fov = 38 * (Math.PI / 180);
    const tanHalfFov = Math.tan(fov * 0.5);

    const eye = this.getCameraPosition();
    const target = [0, 0.02, -0.05];
    const up = [0, 1, 0];

    const forward = vec3Normalize(vec3Sub(target, eye));
    const right = vec3Normalize(vec3Cross(forward, up));
    const camUp = vec3Cross(right, forward);

    const rayDir = vec3Normalize([
      forward[0] + right[0] * nx * aspect * tanHalfFov + camUp[0] * ny * tanHalfFov,
      forward[1] + right[1] * nx * aspect * tanHalfFov + camUp[1] * ny * tanHalfFov,
      forward[2] + right[2] * nx * aspect * tanHalfFov + camUp[2] * ny * tanHalfFov
    ]);

    const rootMat = this.computeRootTransform(this._rootMat);
    const invRoot = mat4InvertAffine(rootMat);

    // Transform ray into Gomachan's local space so evolution scale & belly-roll stay 100% accurate
    const localEye = this.transformPoint(invRoot, eye);
    const localFar = this.transformPoint(invRoot, [
      eye[0] + rayDir[0],
      eye[1] + rayDir[1],
      eye[2] + rayDir[2]
    ]);
    const localDir = vec3Normalize(vec3Sub(localFar, localEye));

    let bestHit = null;
    let minDistance = Infinity;

    for (const col of this.pickColliders) {
      const oc = vec3Sub(localEye, col.center);
      const b = vec3Dot(oc, localDir);
      const c = vec3Dot(oc, oc) - col.radius * col.radius;
      const disc = b * b - c;
      if (disc >= 0) {
        const t = -b - Math.sqrt(disc);
        if (t > 0.05 && t < minDistance) {
          minDistance = t;
          const localHit = [
            localEye[0] + localDir[0] * t,
            localEye[1] + localDir[1] * t,
            localEye[2] + localDir[2] * t
          ];
          const worldHit = this.transformPoint(rootMat, localHit);

          let resolvedPart = col.partId;
          if (resolvedPart === "back" || resolvedPart === "belly") {
            resolvedPart = localHit[1] < -0.10 ? "belly" : "back";
          }

          bestHit = {
            partId: resolvedPart,
            point: worldHit,
            distance: t
          };
        }
      }
    }

    return bestHit;
  }

  bindEvents() {
    const canvas = this.canvas;

    const onDown = (clientX, clientY, forceOrbit = false) => {
      this.pointerState.isDown = true;
      this.pointerState.lastX = clientX;
      this.pointerState.lastY = clientY;
      this.pointerState.totalDragDist = 0;
      this.pointerState.petAccumulator = 0;

      const hit = !forceOrbit ? this.raycastBodyPart(clientX, clientY) : null;
      if (hit) {
        // Started on Gomachan -> petting mode (in-place puni-puni petting without spinning away!)
        this.pointerState.mode = "pet";
        this.pointerState.startedOnBody = true;
        this.pointerState.activePart = hit.partId;
        this.touchPoint = hit.point;
        this.touchStrength = 1.0;
        this.touchOscPhase = 0;
      } else {
        // Started on background (or right-click) -> smooth 360° orbit camera mode!
        this.pointerState.mode = "orbit";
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

      if (this.pointerState.mode === "orbit") {
        this.rotateCameraBy(-dx * 0.0115, dy * 0.0085);
        this.onCameraChange(this.targetYaw);
        return;
      }

      // Petting mode: stay still & deform wherever the finger strokes on Gomachan!
      const hit = this.raycastBodyPart(clientX, clientY);
      if (hit) {
        this.touchPoint = hit.point;
        this.touchStrength = 0.98;
        this.pointerState.activePart = hit.partId;
        this.pointerState.petAccumulator += stepDist;

        if (this.pointerState.petAccumulator > 78) {
          this.pointerState.petAccumulator = 0;
          this.triggerHappyReaction(hit.partId, true);
          this.onPartInteract(hit.partId, "stroke", clientX, clientY);
        }
      }
    };

    const onUp = (clientX, clientY) => {
      if (!this.pointerState.isDown) return;
      const wasQuickTap = this.pointerState.totalDragDist < 15;
      const activePart = this.pointerState.activePart;
      const startedOnBody = this.pointerState.startedOnBody;

      this.pointerState.isDown = false;
      this.pointerState.mode = "none";

      if (wasQuickTap && startedOnBody && activePart) {
        const now = performance.now();
        const isDoubleTap = (now - this.pointerState.lastTapTime) < 310;
        this.pointerState.lastTapTime = now;

        if (isDoubleTap && (activePart === "belly" || activePart === "back" || activePart === "head")) {
          // Double-tap Gomachan to roll playfully onto his back (ヘソ天) or back up!
          this.toggleBellyRoll();
          this.onPartInteract("belly", "stroke", clientX, clientY);
        } else {
          this.triggerHappyReaction(activePart, false);
          this.onPartInteract(activePart, "tap", clientX, clientY);
        }
      }
    };

    canvas.addEventListener("mousedown", (e) => {
      onDown(e.clientX, e.clientY, e.button === 2);
    });
    canvas.addEventListener("contextmenu", (e) => e.preventDefault());
    window.addEventListener("mousemove", (e) => onMove(e.clientX, e.clientY));
    window.addEventListener("mouseup", (e) => onUp(e.clientX, e.clientY));

    canvas.addEventListener("touchstart", (e) => {
      if (e.touches.length === 1) {
        const t = e.touches[0];
        onDown(t.clientX, t.clientY, false);
      } else if (e.touches.length === 2) {
        // Two-finger gesture works from anywhere to rotate & pinch-zoom!
        this.pointerState.isDown = false;
        this.pointerState.mode = "orbit";
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        this.pointerState.pinchStartDist = Math.hypot(dx, dy);
        this.pointerState.twoFingerMidX = (e.touches[0].clientX + e.touches[1].clientX) * 0.5;
        this.pointerState.twoFingerMidY = (e.touches[0].clientY + e.touches[1].clientY) * 0.5;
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
        const midX = (e.touches[0].clientX + e.touches[1].clientX) * 0.5;
        const midY = (e.touches[0].clientY + e.touches[1].clientY) * 0.5;

        // 2-finger orbit
        const mdx = midX - this.pointerState.twoFingerMidX;
        const mdy = midY - this.pointerState.twoFingerMidY;
        this.pointerState.twoFingerMidX = midX;
        this.pointerState.twoFingerMidY = midY;
        this.rotateCameraBy(-mdx * 0.011, mdy * 0.0085);

        // Pinch zoom
        if (this.pointerState.pinchStartDist > 10) {
          const delta = (this.pointerState.pinchStartDist - dist) * 0.0032;
          this.targetZoomScale = Math.max(0.68, Math.min(1.45, this.targetZoomScale + delta));
          this.pointerState.pinchStartDist = dist;
        }
      }
    }, { passive: true });

    canvas.addEventListener("touchend", (e) => {
      if (e.touches.length === 0) {
        const t = e.changedTouches[0];
        onUp(t ? t.clientX : this.pointerState.lastX, t ? t.clientY : this.pointerState.lastY);
      }
    }, { passive: true });

    canvas.addEventListener("wheel", (e) => {
      e.preventDefault();
      this.targetZoomScale = Math.max(0.68, Math.min(1.45, this.targetZoomScale + e.deltaY * 0.0008));
    }, { passive: false });

    window.addEventListener("resize", () => this.resize(true));
  }

  drawSingle(pos, rot, scale, color, materialType = 0, expand = 0.0) {
    const gl = this.gl;
    mat4ComposeInto(this._modelMat, pos, rot, scale);
    gl.uniformMatrix4fv(this.uniforms.uModel, false, this._modelMat);
    gl.uniform1f(this.uniforms.uOutlineExpand, expand);
    gl.uniform3fv(this.uniforms.uColor, color);
    gl.uniform1f(this.uniforms.uMaterialType, materialType);
    gl.drawElements(gl.TRIANGLES, this.currentBoundIndexCount, gl.UNSIGNED_SHORT, 0);
  }

  /**
   * Draws a 3D mesh with crisp world-space Inverted-Hull dark-brown outline (#3b2212)
   * followed by its clean toon-shaded body fill, preserving interior overlap lines!
   */
  drawOutlined(pos, rot, scale, color, outlineWidth = 0.034, materialType = 0) {
    const gl = this.gl;
    mat4ComposeInto(this._modelMat, pos, rot, scale);
    gl.uniformMatrix4fv(this.uniforms.uModel, false, this._modelMat);

    // 1. Back-face extruded outline (FRONT culled -> only backfaces expanded outward show at silhouette & inner seams)
    gl.cullFace(gl.FRONT);
    gl.uniform1f(this.uniforms.uOutlineExpand, outlineWidth);
    gl.uniform3fv(this.uniforms.uColor, LINE_BROWN);
    gl.uniform1f(this.uniforms.uMaterialType, 1);
    gl.drawElements(gl.TRIANGLES, this.currentBoundIndexCount, gl.UNSIGNED_SHORT, 0);

    // 2. Front-face clean fill
    gl.cullFace(gl.BACK);
    gl.uniform1f(this.uniforms.uOutlineExpand, 0.0);
    gl.uniform3fv(this.uniforms.uColor, color);
    gl.uniform1f(this.uniforms.uMaterialType, materialType);
    gl.drawElements(gl.TRIANGLES, this.currentBoundIndexCount, gl.UNSIGNED_SHORT, 0);
  }

  update(dt) {
    this.time += dt;

    const camLerp = Math.min(1, dt * 11);
    this.cameraYaw += (this.targetYaw - this.cameraYaw) * camLerp;
    this.cameraPitch += (this.targetPitch - this.cameraPitch) * camLerp;
    this.zoomScale += (this.targetZoomScale - this.zoomScale) * camLerp;

    this.bellyRollAmount += (this.targetBellyRoll - this.bellyRollAmount) * Math.min(1, dt * 6);
    this.headTilt += (this.targetHeadTilt - this.headTilt) * Math.min(1, dt * 7);
    this.targetHeadTilt *= Math.pow(0.22, dt);

    // Cute gentle spring bounce
    this.bounceOffset += this.bounceVel;
    this.bounceVel -= this.bounceOffset * 0.26;
    this.bounceVel *= 0.80;

    if (this.touchStrength > 0.001) {
      this.touchOscPhase += dt * 19;
      this.touchStrength *= Math.pow(0.06, dt);
    } else {
      this.touchStrength = 0;
    }

    if (this.happyEyeTimer > 0) this.happyEyeTimer -= dt;
    if (this.tailWagTimer > 0) this.tailWagTimer -= dt;
    if (this.eatingTimer > 0) this.eatingTimer -= dt;

    // Occasional cute subtle eye look-around
    this.gazeTimer -= dt;
    if (this.gazeTimer <= 0) {
      this.gazeTimer = 2.4 + Math.random() * 2.8;
      if (Math.random() < 0.55) {
        this.gazeTargetYaw = 0;
        this.gazeTargetPitch = 0;
      } else {
        this.gazeTargetYaw = (Math.random() - 0.5) * 0.022;
        this.gazeTargetPitch = (Math.random() - 0.5) * 0.014;
      }
    }
    this.gazeYaw += (this.gazeTargetYaw - this.gazeYaw) * Math.min(1, dt * 6);
    this.gazePitch += (this.gazeTargetPitch - this.gazePitch) * Math.min(1, dt * 6);

    // Natural blinking
    this.blinkTimer -= dt;
    if (this.blinkTimer <= 0) {
      this.isBlinking = true;
      if (this.blinkTimer <= -0.12) {
        this.isBlinking = false;
        this.blinkTimer = 3.0 + Math.random() * 2.8;
      }
    }
  }

  render(dt = 0.016) {
    this.update(dt);
    const gl = this.gl;
    if (!gl) return;

    this.resize(false);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    gl.useProgram(this.program);
    this._boundMesh = null;

    const aspect = this.canvas.width / Math.max(1, this.canvas.height);
    mat4PerspectiveInto(this._projMat, 38 * (Math.PI / 180), aspect, 0.1, 30.0);
    const camPos = this.getCameraPosition();
    mat4LookAtInto(this._viewMat, camPos, [0, 0.02, -0.05], [0, 1, 0]);

    const isPlush = this.gameState.renderStyle === "plush";
    gl.uniformMatrix4fv(this.uniforms.uProjection, false, this._projMat);
    gl.uniformMatrix4fv(this.uniforms.uView, false, this._viewMat);
    gl.uniform3fv(this.uniforms.uCameraPos, camPos);
    gl.uniform1f(this.uniforms.uRenderStyle, isPlush ? 1.0 : 0.0);
    gl.uniform3fv(this.uniforms.uTouchPoint, this.touchPoint);
    gl.uniform1f(
      this.uniforms.uTouchStrength,
      this.touchStrength * Math.cos(this.touchOscPhase)
    );

    // 0. Soft ground shadow ellipse (no depth write so it stays gently under Gomachan)
    gl.depthMask(false);
    gl.cullFace(gl.BACK);
    this.bindMesh(this.sphereMesh);
    gl.uniformMatrix4fv(this.uniforms.uRootTransform, false, IDENTITY_MAT4);
    this.drawSingle([0, -0.43, -0.06], [0, 0, 0], [1.06, 0.014, 1.24], [0.76, 0.87, 0.96], 2, 0.0);
    gl.depthMask(true);

    // Root transform for Gomachan
    this.computeRootTransform(this._rootMat);
    gl.uniformMatrix4fv(this.uniforms.uRootTransform, false, this._rootMat);

    const colorCfg = COLOR_VARIANTS[this.gameState.colorVariant] || COLOR_VARIANTS.white;
    const bodyCol = colorCfg.bodyColor;
    const isHungry = this.gameState.fullness <= 30;
    const isHappy = this.happyEyeTimer > 0;
    const isDelinquent = this.gameState.form === "delinquent";
    const isAngel = this.gameState.form === "angel";
    const isChubby = this.gameState.form === "chubby";

    const outlineW = isPlush ? 0.030 : 0.036;

    const flipperFlap = isHappy || Math.abs(this.bellyRollAmount) > 1.0
      ? Math.sin(this.time * 17) * 0.24
      : Math.sin(this.time * 2.4) * 0.055;
    const tailWag = this.tailWagTimer > 0
      ? Math.sin(this.time * 22) * 0.24
      : Math.sin(this.time * 2.1) * 0.045;

    // --- 1. Unified Mochi Body (with crisp dark-brown outline) ---
    this.bindMesh(this.mochiBodyMesh);
    this.drawOutlined([0, 0, 0], [0, 0, 0], [1, 1, 1], bodyCol, outlineW, 0);

    // --- 2. Cute Teardrop Front Flippers (positive scale + rotation so outline culling stays crisp!) ---
    this.bindMesh(this.flipperMesh);
    // Left front flipper (extends forward-left-down like reference_gomachan.png)
    this.drawOutlined(
      [-0.55, -0.32, 0.34],
      [0.06, Math.PI + 0.58, -0.16 + flipperFlap],
      [0.29, 0.26, 0.23],
      bodyCol,
      outlineW,
      0
    );
    // Right front flipper (extends forward-right-down)
    this.drawOutlined(
      [0.55, -0.32, 0.34],
      [0.06, -0.58, -0.16 - flipperFlap],
      [0.29, 0.26, 0.23],
      bodyCol,
      outlineW,
      0
    );

    // --- 3. Heart / Butterfly Bifurcated Tail Lobes ---
    this.bindMesh(this.sphereMesh);
    // Upper cute rounded lobe
    this.drawOutlined(
      [tailWag * 0.35, -0.02, -1.11],
      [0.58, tailWag, 0],
      [0.125, 0.14, 0.22],
      bodyCol,
      outlineW,
      0
    );
    // Lower bifurcated lobes (cute V-split from rear & heart curve from side)
    this.drawOutlined(
      [-0.085 + tailWag * 0.35, -0.20, -1.13],
      [-0.22, -0.24 + tailWag, -0.12],
      [0.115, 0.105, 0.22],
      bodyCol,
      outlineW,
      0
    );
    this.drawOutlined(
      [0.085 + tailWag * 0.35, -0.20, -1.13],
      [-0.22, 0.24 + tailWag, 0.12],
      [0.115, 0.105, 0.22],
      bodyCol,
      outlineW,
      0
    );

    // --- 4. Facial Features Hugged Tightly to the Mochi Surface ---
    gl.cullFace(gl.BACK);

    // 4a. Thick oval eyebrows ("マロ眉")
    const browTilt = isDelinquent ? 0.32 : ((isHungry || this.gameState.mood <= 30) ? -0.26 : 0.02);
    const leftBrow = mochiFrontPoint(-0.300, 0.312, 0.012);
    const rightBrow = mochiFrontPoint(0.300, 0.312, 0.012);
    this.drawSingle(leftBrow.pos, [0.16, -0.26, -browTilt], [0.082, 0.036, 0.026], LINE_BROWN, 1, 0.0);
    this.drawSingle(rightBrow.pos, [0.16, 0.26, browTilt], [0.082, 0.036, 0.026], LINE_BROWN, 1, 0.0);

    // 4b. Eyes: Happy "^ ^" smile / Gentle Blink / Signature Kyoton Donut Eyes (+ tearful hungry glint)
    if (isHappy) {
      this.bindMesh(this.happyEyesMesh);
      this.drawSingle([0, 0, 0], [0, 0, 0], [1, 1, 1], LINE_BROWN, 1, 0.0);
      this.bindMesh(this.sphereMesh);
    } else if (this.isBlinking) {
      this.bindMesh(this.blinkEyesMesh);
      this.drawSingle([0, 0, 0], [0, 0, 0], [1, 1, 1], LINE_BROWN, 1, 0.0);
      this.bindMesh(this.sphereMesh);
    } else {
      const leftEye = mochiFrontPoint(-0.305, 0.098, 0.011);
      const rightEye = mochiFrontPoint(0.305, 0.098, 0.011);
      // Dark-brown outer circle
      this.drawSingle(leftEye.pos, [0.05, -0.28, 0], [0.098, 0.100, 0.026], LINE_BROWN, 1, 0.0);
      this.drawSingle(rightEye.pos, [0.05, 0.28, 0], [0.098, 0.100, 0.026], LINE_BROWN, 1, 0.0);

      // Large pure-white center donut pupil (ratio ~48% for authentic kyoton cuteness + subtle gaze)
      const leftPupil = mochiFrontPoint(-0.305 + this.gazeYaw, 0.098 + this.gazePitch, 0.032);
      const rightPupil = mochiFrontPoint(0.305 + this.gazeYaw, 0.098 + this.gazePitch, 0.032);
      this.drawSingle(leftPupil.pos, [0.05, -0.28, 0], [0.048, 0.049, 0.018], WHITE, 1, 0.0);
      this.drawSingle(rightPupil.pos, [0.05, 0.28, 0], [0.048, 0.049, 0.018], WHITE, 1, 0.0);

      // Tearful shiny glint when hungry or lonely
      if (isHungry || this.gameState.mood <= 30) {
        const tearPulse = 1.0 + Math.sin(this.time * 5.0) * 0.15;
        const leftTear = mochiFrontPoint(-0.35, 0.036, 0.034);
        const rightTear = mochiFrontPoint(0.35, 0.036, 0.034);
        this.drawSingle(leftTear.pos, [0, -0.28, 0], [0.024 * tearPulse, 0.028 * tearPulse, 0.016], TEAR_BLUE, 1, 0.0);
        this.drawSingle(rightTear.pos, [0, 0.28, 0], [0.024 * tearPulse, 0.028 * tearPulse, 0.016], TEAR_BLUE, 1, 0.0);
      }
    }

    // 4c. Soft light-gray horizontal oval muzzle patch ("グレーの鼻まわり")
    const muzzlePt = mochiFrontPoint(0, -0.104, 0.008);
    this.drawSingle(muzzlePt.pos, [0.06, 0, 0], [0.215, 0.122, 0.034], MUZZLE_GRAY, 1, 0.0);

    // 4d. Small rounded dark-brown nose dot
    const nosePt = mochiFrontPoint(0, -0.042, 0.046);
    this.drawSingle(nosePt.pos, [0, 0, 0], [0.040, 0.029, 0.024], LINE_BROWN, 1, 0.0);

    // 4e. Seamless procedural "ω" mouth tube mesh (zero gaps, zero bumpiness!)
    this.bindMesh(this.omegaMouthMesh);
    this.drawSingle([0, 0, 0], [0, 0, 0], [1, 1, 1], LINE_BROWN, 1, 0.0);

    // 4f. All 6 surface-conformed whiskers (3 per cheek, guaranteed never buried!)
    this.bindMesh(this.whiskersMesh);
    this.drawSingle([0, 0, 0], [0, 0, 0], [1, 1, 1], LINE_BROWN, 1, 0.0);

    this.bindMesh(this.sphereMesh);

    // 4g. Cute pink open mouth when eating or happily crying
    if (this.eatingTimer > 0 || isHappy) {
      const openY = this.eatingTimer > 0
        ? 0.034 + Math.abs(Math.sin(this.time * 18)) * 0.034
        : 0.036;
      const mouthPt = mochiFrontPoint(0, -0.180, 0.048);
      this.drawSingle(mouthPt.pos, [0.1, 0, 0], [0.048, openY, 0.022], MOUTH_PINK, 1, 0.0);
    }

    // 4h. Soft rosy blush cheeks when petted/happy, angel, chubby, or max mood (keeps resting face pure like reference_gomachan.png)
    if (isHappy || isAngel || isChubby || this.gameState.mood >= 96) {
      const blushScale = isHappy ? 1.12 : 0.88;
      const leftBlush = mochiFrontPoint(-0.445, -0.015, 0.016);
      const rightBlush = mochiFrontPoint(0.445, -0.015, 0.016);
      this.drawSingle(leftBlush.pos, [0.05, -0.44, 0], [0.080 * blushScale, 0.048 * blushScale, 0.018], BLUSH_PINK, 1, 0.0);
      this.drawSingle(rightBlush.pos, [0.05, 0.44, 0], [0.080 * blushScale, 0.048 * blushScale, 0.018], BLUSH_PINK, 1, 0.0);
    }

    // --- 5. Evolution Form 3D Props (all crisp-outlined!) ---
    const acc = this.gameState.accessory;

    if (isDelinquent) {
      // Plump retro pompadour hair + shiny highlight
      this.drawOutlined([0, 0.60, 0.42], [-0.30, 0, 0], [0.22, 0.17, 0.44], [0.17, 0.12, 0.10], 0.024, 0);
      this.drawOutlined([0, 0.66, 0.74], [-0.14, 0, 0], [0.18, 0.15, 0.22], [0.17, 0.12, 0.10], 0.024, 0);
      this.drawSingle([-0.06, 0.72, 0.76], [-0.20, 0.1, 0.25], [0.045, 0.022, 0.11], [0.46, 0.40, 0.36], 1, 0.0);

      // Cool shades (slide down slightly when petted & blushing for maximum gap-moe!)
      const shadeDrop = isHappy ? -0.045 : 0.0;
      const leftShade = mochiFrontPoint(-0.28, 0.105 + shadeDrop, 0.055);
      const rightShade = mochiFrontPoint(0.28, 0.105 + shadeDrop, 0.055);
      const bridgePt = mochiFrontPoint(0, 0.130 + shadeDrop, 0.062);
      this.drawSingle(leftShade.pos, [0.06, -0.25, 0.10], [0.148, 0.078, 0.024], [0.10, 0.10, 0.14], 1, 0.0);
      this.drawSingle(rightShade.pos, [0.06, 0.25, -0.10], [0.148, 0.078, 0.024], [0.10, 0.10, 0.14], 1, 0.0);
      // White anime lens shine stripes
      this.drawSingle([leftShade.pos[0] - 0.035, leftShade.pos[1] + 0.015, leftShade.pos[2] + 0.018], [0.06, -0.25, 0.55], [0.052, 0.012, 0.012], WHITE, 1, 0.0);
      this.drawSingle([rightShade.pos[0] - 0.035, rightShade.pos[1] + 0.015, rightShade.pos[2] + 0.018], [0.06, 0.25, 0.55], [0.052, 0.012, 0.012], WHITE, 1, 0.0);
      // Gold bridge
      this.drawSingle(bridgePt.pos, [0, 0, 0], [0.14, 0.018, 0.018], [0.95, 0.78, 0.24], 1, 0.0);
    }

    if (isAngel) {
      // True hollow golden halo torus bobbing cleanly above head (or above any hat!)
      const haloBaseY = acc === "santa" ? 1.12 : (acc !== "none" ? 0.96 : 0.84);
      const haloBob = Math.sin(this.time * 3.4) * 0.030;
      this.bindMesh(this.haloMesh);
      this.drawOutlined([0, haloBaseY + haloBob, 0.26], [0.12, 0, 0], [1.0, 1.0, 1.0], [1.0, 0.87, 0.28], 0.018, 1);

      // Cute two-feather flapping angel wings clearly visible from 3/4 front & side!
      this.bindMesh(this.sphereMesh);
      const wingFlap = Math.sin(this.time * 6.2) * 0.18;
      for (const side of [-1, 1]) {
        this.drawOutlined(
          [side * 0.62, 0.26, -0.02],
          [0.16, side * (0.48 + wingFlap), -side * 0.42],
          [0.24, 0.115, 0.055],
          WHITE,
          0.024,
          0
        );
        this.drawOutlined(
          [side * 0.56, 0.14, -0.12],
          [0.14, side * (0.40 + wingFlap), -side * 0.24],
          [0.17, 0.085, 0.048],
          WHITE,
          0.022,
          0
        );
      }
    }

    // --- 6. Seasonal & Dress-up 3D Accessories (all crisp-outlined!) ---
    if (acc === "santa") {
      // Fluffy white brim resting cleanly atop forehead + drooping red cone + white pom-pom
      this.bindMesh(this.haloMesh);
      this.drawOutlined([0, 0.62, 0.30], [0.10, 0, 0], [1.14, 1.40, 1.14], WHITE, 0.022, 0);
      this.bindMesh(this.coneMesh);
      this.drawOutlined([0, 0.63, 0.30], [-0.12, 0, 0.08], [0.30, 0.43, 0.30], [0.92, 0.19, 0.24], 0.024, 0);
      this.bindMesh(this.sphereMesh);
      this.drawOutlined([0.13, 1.05, 0.23], [0, 0, 0], [0.092, 0.092, 0.092], WHITE, 0.022, 0);
    } else if (acc === "mikan") {
      // Kagami-mochi tangerine resting atop head with calyx & green leaf
      this.drawOutlined([0, 0.69, 0.30], [0, 0, 0], [0.175, 0.138, 0.175], [1.0, 0.56, 0.10], 0.024, 0);
      this.drawSingle([0, 0.82, 0.30], [0, 0, 0], [0.032, 0.018, 0.032], [0.22, 0.52, 0.22], 1, 0.0);
      this.drawOutlined([0.07, 0.83, 0.30], [0, 0, -0.45], [0.085, 0.028, 0.048], [0.24, 0.76, 0.34], 0.016, 1);
    } else if (acc === "ribbon") {
      // Cute pink bow with dark-brown outlines
      this.drawOutlined([-0.13, 0.64, 0.38], [0.12, 0.15, 0.32], [0.145, 0.095, 0.062], [1.0, 0.44, 0.70], 0.022, 0);
      this.drawOutlined([0.13, 0.64, 0.38], [0.12, -0.15, -0.32], [0.145, 0.095, 0.062], [1.0, 0.44, 0.70], 0.022, 0);
      this.drawOutlined([0, 0.64, 0.41], [0, 0, 0], [0.058, 0.058, 0.058], [1.0, 0.28, 0.56], 0.018, 0);
    } else if (acc === "crown") {
      // True 5-point royal gold crown + ruby front gem!
      this.bindMesh(this.crownMesh);
      this.drawOutlined([0, 0.61, 0.30], [0.10, 0, 0], [0.21, 0.22, 0.21], [1.0, 0.84, 0.20], 0.018, 0);
      this.bindMesh(this.sphereMesh);
      this.drawSingle([0, 0.70, 0.49], [0, 0, 0], [0.038, 0.038, 0.025], [0.96, 0.24, 0.36], 1, 0.0);
    }

    // --- 7. Cute Outlined 3D Food Animation when Eating ---
    if (this.eatingTimer > 0) {
      const progress = 1.0 - (this.eatingTimer / 2.3);
      const scaleShrink = Math.max(0.05, 1.0 - progress * 0.85);
      const bobY = -0.12 + Math.sin(this.time * 16) * 0.05;
      const foodZ = 1.24 - Math.min(0.24, progress * 0.34);

      this.bindMesh(this.sphereMesh);
      if (this.eatingFoodType === "fish") {
        // Adorable blue fish with tail fin & eye
        this.drawOutlined([0, bobY, foodZ], [0, 0.35, 0.08], [0.19 * scaleShrink, 0.085 * scaleShrink, 0.06 * scaleShrink], [0.40, 0.76, 0.98], 0.018 * scaleShrink, 0);
        this.drawOutlined([0.17 * scaleShrink, bobY, foodZ - 0.05], [0, 0.35, 0], [0.075 * scaleShrink, 0.095 * scaleShrink, 0.03 * scaleShrink], [0.30, 0.64, 0.92], 0.015 * scaleShrink, 0);
        this.drawSingle([-0.09 * scaleShrink, bobY + 0.02 * scaleShrink, foodZ + 0.055 * scaleShrink], [0, 0, 0], [0.022 * scaleShrink, 0.022 * scaleShrink, 0.018 * scaleShrink], LINE_BROWN, 1, 0.0);
      } else if (this.eatingFoodType === "shrimp") {
        // Plump curled sweet shrimp
        this.drawOutlined([-0.04 * scaleShrink, bobY + 0.02 * scaleShrink, foodZ], [0, 0.2, 0.35], [0.13 * scaleShrink, 0.075 * scaleShrink, 0.07 * scaleShrink], [1.0, 0.56, 0.44], 0.018 * scaleShrink, 0);
        this.drawOutlined([0.07 * scaleShrink, bobY - 0.02 * scaleShrink, foodZ], [0, 0.2, -0.55], [0.10 * scaleShrink, 0.062 * scaleShrink, 0.06 * scaleShrink], [1.0, 0.78, 0.70], 0.016 * scaleShrink, 0);
        this.drawOutlined([0.14 * scaleShrink, bobY - 0.07 * scaleShrink, foodZ], [0, 0.2, 0.4], [0.06 * scaleShrink, 0.045 * scaleShrink, 0.03 * scaleShrink], [0.95, 0.32, 0.26], 0.014 * scaleShrink, 0);
      } else {
        // Shaved ice / sweet dessert cup with pink syrup & red cherry
        this.drawOutlined([0, bobY - 0.04 * scaleShrink, foodZ], [0, 0, 0], [0.11 * scaleShrink, 0.08 * scaleShrink, 0.11 * scaleShrink], [0.60, 0.86, 1.0], 0.016 * scaleShrink, 0);
        this.drawOutlined([0, bobY + 0.04 * scaleShrink, foodZ], [0, 0, 0], [0.125 * scaleShrink, 0.10 * scaleShrink, 0.125 * scaleShrink], [1.0, 0.74, 0.88], 0.018 * scaleShrink, 0);
        this.drawOutlined([0, bobY + 0.14 * scaleShrink, foodZ], [0, 0, 0], [0.038 * scaleShrink, 0.038 * scaleShrink, 0.038 * scaleShrink], [0.96, 0.24, 0.34], 0.012 * scaleShrink, 1);
      }
    }
  }
}
