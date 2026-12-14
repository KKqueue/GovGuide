/* The street film in 3D: the same street and the same story as the drawn film in RouteStory.jsx, built from simple solid
   shapes with real light and shadow, and filmed by a camera that moves through it.

   RouteStory.jsx loads this file only where it will run well (WebGL, enough memory, motion allowed) and keeps the
   drawn film everywhere else. Each film's beats sit at the same times as the drawn film's, so the sentences beside the
   film light up at the same moments either way.

   Every colour is read from the page's `--pp3-*` tokens (product.css), which are mixes of the site's own tokens. */
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { gsap } from "./motion";

const TAU = Math.PI * 2;
const lerp = (a, b, t) => a + (b - a) * t;
const HOME = -9;
const CAFE = -2.2;
const OFFICE = 8;
const LANE = 1.55; // where people walk, on the pavement in front of the buildings
const SPOT = { home: HOME + 0.75, shop: CAFE - 0.55, office: OFFICE - 0.9 };
const CARRY = -1.25; // the arm that holds something: forearm forward
const RAISED = -2.25; // the same arm, holding it out
const MOODS = ["flat", "sad", "happy"];
const NAMES = ["sky-top", "sky-low", "night-top", "night-low", "grass", "pave", "kerb", "road", "white", "wall", "stone",
  "roof", "door", "glass", "warm", "trunk", "leaf", "you", "agent", "officer", "skin", "ink", "coin", "good", "bad", "far", "folder"];

/* --- Colours and small builders --- */

// The tokens are CSS colour mixes; a canvas pixel turns each one into plain red, green and blue.
function readPalette(el) {
  const probe = document.createElement("i");
  probe.hidden = true;
  el.appendChild(probe);
  const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const palette = {};
  NAMES.forEach((name) => {
    probe.style.color = `var(--pp3-${name})`;
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = getComputedStyle(probe).color;
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
    palette[name] = new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
  });
  probe.remove();
  return palette;
}

const css = (color) => `#${color.getHexString()}`;
const std = (color, options) => new THREE.MeshStandardMaterial({ color, roughness: 0.82, metalness: 0, ...options });
// Rounded boxes are the slowest shapes to make, and the street repeats the same few sizes (legs, steps, posts) in both
// films, so each size is made once for the page and shared.
const boxes = new Map();
const rbox = (w, h, d, r = 0.05) => {
  const key = `${w} ${h} ${d} ${r}`;
  if (!boxes.has(key)) boxes.set(key, new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.01, h / 2.01, d / 2.01)));
  return boxes.get(key);
};

function solid(geometry, material, x = 0, y = 0, z = 0, shadow = true) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  return mesh;
}

// A roof or a pediment: a triangle, pushed back to a depth.
function prism(w, h, d) {
  const shape = new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2(0, h)]);
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 2 });
  geometry.translate(0, 0, -d / 2);
  return geometry;
}

function texture(w, h, draw) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext("2d"), w, h);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

// A flat sign that always faces the camera and shows through everything: a bubble, a stamp, a tick. It starts hidden.
function sign(w, h, size, draw, center = [0.5, 0.5]) {
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture(w, h, draw), transparent: true, depthTest: false, depthWrite: false, opacity: 0, fog: false, toneMapped: false }));
  sprite.userData.size = [size, (size * h) / w];
  sprite.scale.set(0.001, 0.001, 1);
  sprite.center.set(center[0], center[1]);
  sprite.renderOrder = 10;
  return sprite;
}

/* --- Drawings for the signs --- */

function sheet(ctx, x, y, w, h, P, lines = true) {
  ctx.fillStyle = css(P.white);
  ctx.strokeStyle = css(P.ink);
  ctx.lineWidth = Math.max(3, w * 0.05);
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, w * 0.08);
  ctx.fill();
  ctx.stroke();
  if (!lines) return;
  ctx.globalAlpha = 0.45;
  ctx.lineCap = "round";
  for (let i = 0; i < 4; i += 1) {
    ctx.beginPath();
    ctx.moveTo(x + w * 0.18, y + h * (0.22 + i * 0.17));
    ctx.lineTo(x + w * (i === 3 ? 0.6 : 0.82), y + h * (0.22 + i * 0.17));
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function mark(ctx, kind, cx, cy, r, color, width) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  if (kind === "no") {
    ctx.moveTo(cx - r, cy - r);
    ctx.lineTo(cx + r, cy + r);
    ctx.moveTo(cx + r, cy - r);
    ctx.lineTo(cx - r, cy + r);
  } else {
    ctx.moveTo(cx - r * 1.1, cy + r * 0.05);
    ctx.lineTo(cx - r * 0.3, cy + r * 0.85);
    ctx.lineTo(cx + r * 1.15, cy - r * 0.8);
  }
  ctx.stroke();
}

function question(ctx, x, y, size, P, font) {
  ctx.fillStyle = css(P.you);
  ctx.font = `800 ${size}px ${font}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("?", x, y);
}

// A filled round badge: a red cross or a green tick.
const badge = (P, kind) => (ctx, w) => {
  ctx.fillStyle = css(kind === "no" ? P.bad : P.good);
  ctx.strokeStyle = css(P.white);
  ctx.lineWidth = w * 0.07;
  ctx.beginPath();
  ctx.arc(w / 2, w / 2, w * 0.43, 0, TAU);
  ctx.fill();
  ctx.stroke();
  mark(ctx, kind, w / 2, w / 2, w * 0.17, css(P.white), w * 0.1);
};

// A rubber stamp: a ring with a cross or a tick inside.
const stamp = (P, kind) => (ctx, w) => {
  const color = css(kind === "no" ? P.bad : P.good);
  ctx.translate(w / 2, w / 2);
  ctx.rotate(kind === "no" ? -0.2 : 0.16);
  ctx.strokeStyle = color;
  ctx.lineWidth = w * 0.07;
  ctx.beginPath();
  ctx.arc(0, 0, w * 0.42, 0, TAU);
  ctx.stroke();
  ctx.lineWidth = w * 0.025;
  ctx.beginPath();
  ctx.arc(0, 0, w * 0.34, 0, TAU);
  ctx.stroke();
  mark(ctx, kind, 0, 0, w * 0.15, color, w * 0.1);
};

const thought = (P, font) => (ctx, w, h) => {
  const puffs = [[0.3, 0.42, 0.2], [0.5, 0.3, 0.24], [0.72, 0.4, 0.2], [0.42, 0.52, 0.2], [0.62, 0.54, 0.19], [0.09, 0.93, 0.035], [0.15, 0.8, 0.06]];
  [css(P.ink), css(P.white)].forEach((color, pass) => {
    ctx.fillStyle = color;
    puffs.forEach(([x, y, r]) => {
      ctx.beginPath();
      ctx.arc(x * w, y * h, r * w - pass * 7, 0, TAU);
      ctx.fill();
    });
  });
  [[0.31, 0.43, -0.12], [0.5, 0.37, 0.04], [0.69, 0.45, 0.14]].forEach(([x, y, tilt]) => {
    ctx.save();
    ctx.translate(x * w, y * h);
    ctx.rotate(tilt);
    sheet(ctx, -w * 0.07, -h * 0.13, w * 0.14, h * 0.26, P, false);
    question(ctx, 0, h * 0.01, h * 0.2, P, font);
    ctx.restore();
  });
};

const speech = (P, font) => (ctx, w, h) => {
  ctx.fillStyle = css(P.white);
  ctx.strokeStyle = css(P.ink);
  ctx.lineWidth = 7;
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.roundRect(8, 8, w - 16, h * 0.74, 28);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(w * 0.16, h * 0.74 + 4);
  ctx.lineTo(w * 0.07, h - 8);
  ctx.lineTo(w * 0.34, h * 0.74 + 4);
  ctx.fill();
  ctx.stroke();
  ctx.fillRect(w * 0.16 + 5, h * 0.74 - 4, w * 0.18 - 12, 9);
  sheet(ctx, w * 0.16, h * 0.14, w * 0.24, h * 0.48, P);
  question(ctx, w * 0.68, h * 0.4, h * 0.56, P, font);
};

const rays = (P) => (ctx, w) => {
  ctx.translate(w / 2, w / 2);
  ctx.strokeStyle = css(P.good);
  ctx.lineWidth = w * 0.025;
  ctx.lineCap = "round";
  for (let i = 0; i < 14; i += 1) {
    ctx.rotate(TAU / 14);
    ctx.beginPath();
    ctx.moveTo(0, -w * 0.3);
    ctx.lineTo(0, -w * (i % 2 ? 0.4 : 0.46));
    ctx.stroke();
  }
};

const glow = (P) => (ctx, w) => {
  const fade = ctx.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
  fade.addColorStop(0, css(P.warm));
  fade.addColorStop(1, "transparent");
  ctx.globalAlpha = 0.9;
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, w, w);
};

const paperFace = (P, ticked) => (ctx, w, h) => {
  ctx.fillStyle = css(P.white);
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = css(P.ink);
  ctx.globalAlpha = 0.4;
  ctx.lineWidth = 7;
  ctx.lineCap = "round";
  for (let i = 0; i < 5; i += 1) {
    ctx.beginPath();
    ctx.moveTo(w * 0.16, h * (0.16 + i * 0.14));
    ctx.lineTo(w * (i === 4 ? 0.55 : 0.84), h * (0.16 + i * 0.14));
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  if (!ticked) return;
  ctx.translate(w * 0.72, h * 0.82);
  ctx.translate(-w * 0.2, -w * 0.2);
  badge(P, "yes")(ctx, w * 0.4);
};

const certificate = (P) => (ctx, w, h) => {
  ctx.fillStyle = css(P.white);
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = css(P.you);
  ctx.lineWidth = 10;
  ctx.strokeRect(14, 14, w - 28, h - 28);
  ctx.lineWidth = 3;
  ctx.strokeRect(30, 30, w - 60, h - 60);
  ctx.strokeStyle = css(P.ink);
  ctx.globalAlpha = 0.45;
  ctx.lineWidth = 10;
  ctx.lineCap = "round";
  [[0.2, 0.8, 0.3], [0.2, 0.7, 0.44], [0.2, 0.55, 0.58]].forEach(([a, b, y]) => {
    ctx.beginPath();
    ctx.moveTo(w * a, h * y);
    ctx.lineTo(w * b, h * y);
    ctx.stroke();
  });
  ctx.globalAlpha = 1;
  ctx.fillStyle = css(P.coin);
  ctx.beginPath();
  ctx.moveTo(w * 0.72, h * 0.74);
  ctx.lineTo(w * 0.68, h * 0.92);
  ctx.lineTo(w * 0.76, h * 0.86);
  ctx.lineTo(w * 0.84, h * 0.92);
  ctx.lineTo(w * 0.8, h * 0.74);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(w * 0.76, h * 0.7, h * 0.11, 0, TAU);
  ctx.fill();
  ctx.save();
  ctx.translate(w * 0.06, h * 0.06);
  badge(P, "yes")(ctx, h * 0.3);
  ctx.restore();
};

const shopSign = (P, font) => (ctx, w, h) => {
  ctx.fillStyle = css(P.ink);
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = css(P.white);
  ctx.lineWidth = 9;
  ctx.lineJoin = "round";
  ctx.strokeRect(w * 0.2, h * 0.24, w * 0.2, h * 0.4);
  ctx.beginPath();
  ctx.moveTo(w * 0.26, h * 0.8);
  ctx.lineTo(w * 0.34, h * 0.8);
  ctx.stroke();
  ctx.fillStyle = css(P.coin);
  ctx.font = `800 ${h * 0.72}px ${font}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("₹", w * 0.68, h * 0.54);
};

/* --- People --- */

// Faces, hands and limbs repeat the same few small shapes in every person of both films, so each is made once.
const shapes = new Map();
const shape = (key, make) => {
  if (!shapes.has(key)) shapes.set(key, make());
  return shapes.get(key);
};
const ball = (r, w = 16, h = 12) => shape(`ball ${r} ${w}`, () => new THREE.SphereGeometry(r, w, h));
const pill = (r, len) => shape(`pill ${r} ${len}`, () => new THREE.CapsuleGeometry(r, len, 4, 12));
const ring = (r, thick, arc = TAU) => shape(`ring ${r} ${thick} ${arc}`, () => new THREE.TorusGeometry(r, thick, 8, 24, arc));
const tube = (top, bottom, h, n = 20) => shape(`tube ${top} ${bottom} ${h} ${n}`, () => new THREE.CylinderGeometry(top, bottom, h, n));
// The body from the waist to the shoulders, turned on a lathe and pressed flatter front to back.
const torso = () => shape("torso", () => {
  const outline = [[0, 0.8], [0.215, 0.8], [0.232, 0.86], [0.226, 0.98], [0.25, 1.18], [0.298, 1.35], [0.292, 1.45], [0.225, 1.53], [0.1, 1.575], [0, 1.585]];
  const geometry = new THREE.LatheGeometry(outline.map(([x, y]) => new THREE.Vector2(x, y)), 24);
  geometry.scale(1, 1, 0.74);
  return geometry;
});

// A soft dark patch on the ground under something, so it stands on the street instead of floating over it.
let blobMap;
function blob(P, w, d, opacity = 0.42) {
  blobMap ??= texture(64, 64, (ctx, s) => {
    const fade = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    fade.addColorStop(0, `${css(P.ink)}ff`);
    fade.addColorStop(0.5, `${css(P.ink)}80`);
    fade.addColorStop(1, `${css(P.ink)}00`);
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, s, s);
  });
  const patch = new THREE.Mesh(shape("blob", () => new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)),
    new THREE.MeshBasicMaterial({ map: blobMap, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
  patch.scale.set(w, 1, d);
  patch.position.y = 0.012;
  patch.renderOrder = 1;
  return patch;
}

// A person, dressed and with a face: a shirt with a collar and buttons, trousers and a belt, sleeves, hands with
// thumbs, shoes with soles, and a head with ears, a nose, cheeks, eyes that blink and brows. Legs, arms and head hang
// from pivots so they can walk, hold things and nod; `fig` is the body above the ground, which bobs and jumps. Each
// mood is a mouth with its own brows, and the face shows one. `look` adds what tells the three apart: glasses; a
// uniform with long sleeves, shoulder boards and a badge; a peaked cap; a moustache.
function makePerson(P, bodyColor, look = {}) {
  const root = new THREE.Group();
  const fig = new THREE.Group();
  root.add(fig, blob(P, 0.95, 0.75));
  const cloth = std(bodyColor, { roughness: 0.9 });
  const trim = std(bodyColor.clone().lerp(P.white, 0.45), { roughness: 0.9 });
  const trouser = std(look.uniform ? bodyColor.clone().multiplyScalar(0.55) : P.ink.clone().lerp(P.far, 0.22), { roughness: 0.9 });
  const skin = std(P.skin, { roughness: 0.6 });
  const shade = std(P.skin.clone().multiplyScalar(0.9), { roughness: 0.6 });
  const blush = std(P.skin.clone().lerp(P.bad, 0.22), { roughness: 0.75 });
  const dark = std(P.ink, { roughness: 0.45 });
  const hair = std(P.ink.clone().multiplyScalar(0.55), { roughness: 0.55 });
  const shoe = std(P.trunk.clone().multiplyScalar(0.55), { roughness: 0.4 });
  const sole = std(P.stone, { roughness: 0.9 });
  const white = std(P.white, { roughness: 0.25 });
  const brass = std(P.coin, { roughness: 0.35, metalness: 0.6 });
  const glint = new THREE.MeshBasicMaterial({ color: P.white, toneMapped: false });
  const face = (x, y) => Math.sqrt(Math.max(0, 0.0625 - x * x - y * y)); // how far forward the head's surface is

  // Body
  const hips = solid(tube(0.236, 0.242, 0.2), trouser, 0, 0.82, 0);
  const belt = solid(tube(0.244, 0.244, 0.05), dark, 0, 0.91, 0, false);
  hips.scale.z = 0.74;
  belt.scale.z = 0.74;
  const collar = solid(ring(0.088, 0.032), look.uniform ? cloth : trim, 0, 1.55, 0.008, false);
  collar.rotation.x = Math.PI / 2;
  collar.scale.set(1.12, 1, 1);
  fig.add(
    solid(torso(), cloth),
    hips,
    belt,
    solid(rbox(0.075, 0.055, 0.03, 0.01), brass, 0, 0.91, 0.18, false),
    collar,
    solid(tube(0.068, 0.075, 0.16, 12), skin, 0, 1.62, 0),
  );
  [[1.03, 0.176], [1.18, 0.189], [1.32, 0.218]].forEach(([y, z]) => fig.add(solid(ball(0.017, 8, 6), look.uniform ? brass : trim, 0, y, z, false)));
  if (look.uniform) {
    const badge = solid(rbox(0.07, 0.08, 0.02, 0.008), brass, 0.11, 1.3, 0.195, false);
    badge.rotation.y = 0.35;
    fig.add(badge);
    [-1, 1].forEach((s) => fig.add(solid(rbox(0.15, 0.035, 0.13, 0.015), trouser, s * 0.22, 1.5, 0, false)));
  }

  // Arms: a shoulder, a sleeve with a hem, the forearm (bare, or sleeved for a uniform), a hand and a thumb.
  const arm = (s) => {
    const pivot = new THREE.Group();
    pivot.position.set(s * 0.34, 1.45, 0);
    const hem = solid(ring(0.08, 0.02), look.uniform ? trouser : trim, 0, look.uniform ? -0.5 : -0.3, 0, false);
    hem.rotation.x = Math.PI / 2;
    const hand = solid(ball(0.078), skin, 0, -0.585, 0.01);
    hand.scale.set(0.8, 1.12, 0.72);
    const thumb = solid(pill(0.026, 0.05), skin, -s * 0.045, -0.56, 0.045, false);
    thumb.rotation.set(-0.5, 0, s * 0.5);
    pivot.add(
      solid(ball(0.092), cloth),
      solid(pill(0.084, 0.2), cloth, 0, -0.14, 0),
      solid(pill(0.064, 0.2), look.uniform ? cloth : skin, 0, -0.38, 0),
      hem,
      hand,
      thumb,
    );
    pivot.rotation.z = s * 0.07;
    fig.add(pivot);
    return pivot;
  };
  const armL = arm(1);
  const armR = arm(-1);

  // Legs: trousers, then a shoe on a paler sole.
  const leg = (s) => {
    const pivot = new THREE.Group();
    pivot.position.set(s * 0.12, 0.76, 0);
    pivot.add(
      solid(pill(0.102, 0.48), trouser, 0, -0.29, 0),
      solid(rbox(0.19, 0.12, 0.3, 0.055), shoe, 0, -0.655, 0.05),
      solid(rbox(0.205, 0.04, 0.33, 0.018), sole, 0, -0.705, 0.055, false),
    );
    fig.add(pivot);
    return pivot;
  };
  const legL = leg(1);
  const legR = leg(-1);

  // Head
  const head = new THREE.Group();
  head.position.set(0, 1.92, 0);
  head.add(solid(ball(0.25, 32, 24), skin));
  const nose = solid(ball(0.042), shade, 0, -0.055, 0.235, false);
  nose.scale.set(0.85, 1, 1.1);
  head.add(nose);
  [-1, 1].forEach((s) => {
    const ear = solid(ball(0.06), skin, s * 0.244, -0.02, -0.01);
    ear.scale.set(0.45, 1, 0.75);
    const cheek = solid(ball(0.05, 12, 8), blush, s * 0.15, -0.075, face(0.15, -0.075) - 0.008, false);
    cheek.scale.set(1, 0.7, 0.35);
    head.add(ear, cheek);
  });
  const eyes = [-1, 1].map((s) => {
    const eye = new THREE.Group();
    eye.position.set(s * 0.088, 0, face(0.088, 0) - 0.012);
    const whiteOf = solid(ball(0.058), white, 0, 0, 0, false);
    whiteOf.scale.set(1, 1.08, 0.5);
    const pupil = solid(ball(0.034), dark, 0, -0.004, 0.022, false);
    pupil.scale.set(1, 1.05, 0.5);
    const shine = new THREE.Mesh(ball(0.011, 8, 6), glint);
    shine.position.set(0.012, 0.012, 0.04);
    eye.add(whiteOf, pupil, shine);
    head.add(eye);
    return eye;
  });
  const cap = solid(shape("hair", () => new THREE.SphereGeometry(0.262, 28, 14, 0, TAU, 0, Math.PI * 0.52)), hair);
  cap.rotation.x = -0.6;
  head.add(cap);
  if (look.cap) {
    const peak = solid(shape("peak", () => new THREE.CylinderGeometry(0.2, 0.2, 0.02, 20, 1, false, -Math.PI / 2, Math.PI)), dark, 0, 0.12, 0.1);
    peak.rotation.x = 0.25;
    const crest = solid(ball(0.032, 12, 8), brass, 0, 0.2, 0.262, false);
    crest.scale.z = 0.4;
    head.add(
      solid(tube(0.268, 0.268, 0.1, 28), dark, 0, 0.155, 0),
      solid(tube(0.3, 0.268, 0.08, 28), std(bodyColor.clone().multiplyScalar(0.75), { roughness: 0.8 }), 0, 0.245, 0),
      peak,
      crest,
    );
  } else {
    const tuft = solid(ball(0.11), hair, 0.06, 0.17, 0.16);
    tuft.scale.set(1.5, 0.5, 0.9);
    tuft.rotation.set(-0.5, 0, -0.25);
    head.add(tuft);
  }
  if (look.moustache) {
    [-1, 1].forEach((s) => {
      const half = solid(pill(0.02, 0.05), hair, s * 0.034, -0.1, face(0.034, -0.1) + 0.006, false);
      half.rotation.set(0.4, 0, Math.PI / 2 - s * 0.32);
      head.add(half);
    });
  }
  if (look.glasses) {
    [-1, 1].forEach((s) => {
      const rim = solid(ring(0.068, 0.011), dark, s * 0.088, 0, 0.262, false);
      const arm = solid(new THREE.BoxGeometry(0.012, 0.012, 0.28), dark, s * 0.215, 0.01, 0.131, false);
      arm.rotation.y = -s * 0.365;
      head.add(rim, arm);
    });
    const bridge = solid(pill(0.01, 0.04), dark, 0, 0.01, 0.262, false);
    bridge.rotation.z = Math.PI / 2;
    head.add(bridge);
  }

  // Moods: a mouth and its brows. Worried brows lift at the inner end; glad ones rise.
  const brow = (s, lift, tilt) => {
    const y = 0.1 + lift;
    const line = solid(pill(0.017, 0.07), hair, s * 0.09, y, face(0.09, y) + 0.004, false);
    line.rotation.set(0, s * 0.55, Math.PI / 2 + tilt * s);
    return line;
  };
  const line = solid(pill(0.016, 0.06), dark, 0, -0.13, face(0, -0.13) + 0.004, false);
  line.rotation.set(0.5, 0, Math.PI / 2);
  const frown = solid(ring(0.045, 0.016, Math.PI), dark, 0, -0.165, face(0, -0.14) + 0.01, false);
  frown.rotation.x = 0.55;
  const grin = solid(shape("grin", () => new THREE.CircleGeometry(0.066, 20, Math.PI, Math.PI)), std(P.ink.clone().lerp(P.bad, 0.35), { roughness: 0.6, side: THREE.DoubleSide }), 0, -0.105, face(0, -0.105) + 0.003, false);
  grin.rotation.x = 0.75;
  const moods = { flat: [line, brow(-1, 0, 0), brow(1, 0, 0)], sad: [frown, brow(-1, 0.008, -0.42), brow(1, 0.008, -0.42)], happy: [grin, brow(-1, 0.025, 0.05), brow(1, 0.025, 0.05)] };
  const mouths = {};
  MOODS.forEach((mood) => {
    const group = new THREE.Group();
    group.add(...moods[mood]);
    group.visible = mood === "flat";
    head.add(group);
    mouths[mood] = group;
  });
  fig.add(head);
  return { root, fig, head, legL, legR, armL, armR, mouths, eyes };
}

// One frame of a walk, `t` from 0 to 1: the legs and the free arm swing in turn and the body bobs. It starts and ends
// standing still, so a walk can be scrubbed either way.
function stride(person, t, cycles, amp = 0.62) {
  const ease = Math.min(1, Math.sin(Math.PI * t) * 5);
  const phase = t * cycles * TAU;
  const swing = Math.sin(phase) * ease * amp;
  person.legL.rotation.x = swing;
  person.legR.rotation.x = -swing;
  person.armL.rotation.x = -swing * 0.8;
  if (!person.holds) person.armR.rotation.x = swing * 0.8;
  person.fig.position.y = Math.abs(Math.cos(phase)) * 0.06 * ease;
  person.fig.rotation.z = Math.sin(phase) * 0.035 * ease;
}

/* --- The street --- */

function buildStreet(P, font) {
  const world = new THREE.Group();
  const lit = []; // what glows at night: [material or light, property, value at full night, value by day]
  const drift = []; // clouds
  const flat = (w, h, d, color, x, y, z, options) => solid(new THREE.BoxGeometry(w, h, d), std(color, { roughness: 0.95, ...options }), x, y, z, false);

  // Surfaces, drawn once on small canvases and repeated. They are near white, so each token colour still sets the tone.
  let seed = 7;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const repeat = (map, x, y) => {
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(x, y);
    return map;
  };
  const speckle = (ctx, w, h, count) => {
    for (let i = 0; i < count; i += 1) {
      ctx.fillStyle = css(rand() < 0.55 ? P.ink : P.white);
      ctx.globalAlpha = 0.04 + rand() * 0.1;
      const r = 0.6 + rand() * 1.8;
      ctx.fillRect(rand() * w, rand() * h, r, r);
    }
    ctx.globalAlpha = 1;
  };
  const tint = (k) => css(P.white.clone().multiplyScalar(k));
  // Paving slabs, each a little lighter or darker, with joints between them: four across the pavement.
  const paving = texture(256, 256, (ctx, w) => {
    const step = w / 4;
    for (let i = 0; i < 16; i += 1) {
      ctx.fillStyle = tint(0.88 + rand() * 0.12);
      ctx.fillRect((i % 4) * step, Math.floor(i / 4) * step, step, step);
    }
    speckle(ctx, w, w, 1800);
    ctx.strokeStyle = `${css(P.ink)}44`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let k = 0; k <= 4; k += 1) {
      ctx.moveTo(k * step, 0);
      ctx.lineTo(k * step, w);
      ctx.moveTo(0, k * step);
      ctx.lineTo(w, k * step);
    }
    ctx.stroke();
  });
  const tarmac = texture(256, 256, (ctx, w) => {
    ctx.fillStyle = css(P.white);
    ctx.fillRect(0, 0, w, w);
    speckle(ctx, w, w, 6000);
  });
  // Kerb stones painted in turn dark and yellow, as on Indian roads.
  const kerbPaint = texture(64, 16, (ctx, w, h) => {
    ctx.fillStyle = css(P.ink.clone().lerp(P.kerb, 0.3));
    ctx.fillRect(0, 0, w / 2, h);
    ctx.fillStyle = css(P.coin);
    ctx.fillRect(w / 2, 0, w / 2, h);
  });
  // Lime plaster: fine grain, and a darker band where the wall meets the ground.
  const plaster = texture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = css(P.white);
    ctx.fillRect(0, 0, w, h);
    speckle(ctx, w, h, 2600);
    const base = ctx.createLinearGradient(0, h * 0.8, 0, h);
    base.addColorStop(0, `${css(P.ink)}00`);
    base.addColorStop(1, `${css(P.ink)}30`);
    ctx.fillStyle = base;
    ctx.fillRect(0, h * 0.8, w, h * 0.2);
  });
  // Clay roof tiles in overlapping rows, four rows to a metre, each row shaded toward its lower edge.
  const tiles = texture(128, 128, (ctx, w, h) => {
    ctx.fillStyle = css(P.white);
    ctx.fillRect(0, 0, w, h);
    const rowH = h / 4;
    const colW = w / 4;
    for (let r = 0; r < 4; r += 1) {
      for (let c = -1; c <= 4; c += 1) {
        const x = c * colW + (r % 2) * (colW / 2);
        const y = r * rowH;
        const fade = ctx.createLinearGradient(0, y, 0, y + rowH);
        fade.addColorStop(0, tint(1));
        fade.addColorStop(1, tint(0.7));
        ctx.fillStyle = fade;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x, y + rowH * 0.75);
        ctx.quadraticCurveTo(x + colW / 2, y + rowH * 1.2, x + colW, y + rowH * 0.75);
        ctx.lineTo(x + colW, y);
        ctx.fill();
        ctx.strokeStyle = `${css(P.ink)}30`;
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
  });
  const roofSlope = repeat(tiles.clone(), 1, 1);
  roofSlope.center.set(0.5, 0.5);
  roofSlope.rotation = Math.PI / 2; // on the slopes the rows run along the ridge
  repeat(tiles, 1, 1);

  // Ground: grass behind, the pavement people walk on, the road, and the far side.
  world.add(
    flat(170, 0.4, 62, P.grass, 0, -0.2, -31),
    flat(170, 0.3, 3.2, P.pave, 0, -0.15, 1.6, { map: repeat(paving, 170 / 3.2, 1) }),
    flat(170, 0.3, 0.26, P.white, 0, -0.18, 3.33, { map: repeat(kerbPaint, 170 / 1.6, 1) }),
    flat(170, 0.3, 8.6, P.road, 0, -0.3, 7.76, { map: repeat(tarmac, 170 / 5, 8.6 / 5) }),
    flat(170, 0.3, 0.26, P.white, 0, -0.18, 12.19, { map: kerbPaint }),
    flat(170, 0.3, 3, P.pave, 0, -0.15, 13.8, { map: paving }),
    flat(170, 0.4, 50, P.grass, 0, -0.2, 40.3),
  );
  const dash = new THREE.BoxGeometry(1.3, 0.02, 0.16);
  const dashMaterial = std(P.white, { roughness: 1 });
  for (let x = -36; x <= 36; x += 2.7) if (Math.abs(x - OFFICE) > 1.9) world.add(solid(dash, dashMaterial, x, -0.142, 7.76, false));
  // A zebra crossing to the office.
  const bar = new THREE.BoxGeometry(2.4, 0.02, 0.45);
  for (let z = 4.1; z < 11.6; z += 0.9) world.add(solid(bar, dashMaterial, OFFICE, -0.142, z, false));

  // Home
  const home = new THREE.Group();
  home.position.set(HOME, 0, 0);
  const windowGlass = std(P.glass, { roughness: 0.25, emissive: P.warm, emissiveIntensity: 0 });
  lit.push([windowGlass, "emissiveIntensity", 1.7]);
  home.add(
    solid(rbox(4.3, 0.25, 3.9), std(P.stone), 0, 0.125, -1.8),
    solid(rbox(4, 2.8, 3.6, 0.06), std(P.wall, { map: plaster }), 0, 1.5, -1.8),
    solid(prism(4.7, 1.6, 4.1), [std(P.roof, { roughness: 0.7, map: tiles }), std(P.roof, { roughness: 0.7, map: roofSlope })], 0, 2.9, -1.8),
    solid(rbox(0.45, 0.9, 0.45), std(P.wall), 1.15, 3.7, -2.5),
    solid(rbox(0.56, 0.1, 0.56), std(P.stone), 1.15, 4.18, -2.5),
    solid(rbox(1.2, 2.05, 0.08, 0.03), std(P.stone), 0.75, 1.02, 0.01),
    solid(rbox(0.96, 1.86, 0.1, 0.03), std(P.door, { roughness: 0.55 }), 0.75, 0.96, 0.05),
    solid(new THREE.SphereGeometry(0.05, 12, 10), std(P.coin, { roughness: 0.35, metalness: 0.6 }), 1.07, 0.98, 0.12),
    solid(rbox(1.5, 0.14, 0.7), std(P.stone), 0.75, 0.07, 0.35),
    solid(rbox(1.14, 1.04, 0.1, 0.03), std(P.white), -0.95, 1.75, 0.01),
    solid(rbox(0.94, 0.84, 0.06, 0.02), windowGlass, -0.95, 1.75, 0.05, false),
    solid(new THREE.BoxGeometry(0.05, 0.84, 0.04), std(P.white), -0.95, 1.75, 0.09, false),
    solid(new THREE.BoxGeometry(0.94, 0.05, 0.04), std(P.white), -0.95, 1.75, 0.09, false),
    solid(rbox(1.3, 0.1, 0.24), std(P.stone), -0.95, 1.2, 0.1),
  );
  const leaf = std(P.leaf, { roughness: 0.95 });
  const leafDark = std(P.leaf.clone().multiplyScalar(0.8), { roughness: 0.95 });
  const leafLight = std(P.leaf.clone().lerp(P.white, 0.14), { roughness: 0.95 });
  const trunk = std(P.trunk);
  const tree = (x, z, s = 1) => {
    const group = new THREE.Group();
    group.position.set(x, 0, z);
    group.scale.setScalar(s);
    group.add(
      solid(tube(0.14, 0.2, 1.7, 10), trunk, 0, 0.85, 0),
      solid(ball(1.05, 20, 14), leaf, 0, 2.3, 0),
      solid(ball(0.78, 18, 12), leafDark, 0.72, 1.95, 0.25),
      solid(ball(0.7, 18, 12), leaf, -0.62, 1.85, -0.2),
      solid(ball(0.62, 16, 12), leafLight, 0.22, 2.95, 0.32),
      solid(ball(0.55, 16, 12), leafDark, -0.42, 2.7, 0.5),
      solid(ball(0.5, 16, 12), leafLight, 0.6, 2.55, -0.45),
      blob(P, 2.7, 2.3, 0.32),
    );
    return group;
  };
  home.add(tree(-3.4, -0.9), solid(new THREE.SphereGeometry(0.38, 14, 10), leafDark, -1.75, 0.3, 0.4), solid(new THREE.SphereGeometry(0.3, 14, 10), leaf, -0.25, 0.24, 0.42));
  world.add(home);

  // The cyber café: an open front, the agent behind the counter, a computer, a striped awning, a sign.
  const cafe = new THREE.Group();
  cafe.position.set(CAFE, 0, 0);
  const cafeMaterials = [];
  const cm = (color, options) => {
    const material = std(color, { transparent: true, ...options });
    cafeMaterials.push(material);
    return material;
  };
  const screen = cm(P.glass, { roughness: 0.3, emissive: P.glass, emissiveIntensity: 0.35 });
  lit.push([screen, "emissiveIntensity", 1.4, 0.35]);
  cafe.add(
    solid(rbox(5.3, 0.14, 3.3), cm(P.stone), 0, 0.07, -1.5),
    solid(new THREE.BoxGeometry(5, 3, 0.2), cm(P.wall.clone().multiplyScalar(0.62)), 0, 1.5, -2.9),
    solid(new THREE.BoxGeometry(0.2, 3, 3), cm(P.wall, { map: plaster }), -2.4, 1.5, -1.5),
    solid(new THREE.BoxGeometry(0.2, 3, 3), cm(P.wall, { map: plaster }), 2.4, 1.5, -1.5),
    solid(rbox(5.4, 0.22, 3.5), cm(P.stone), 0, 3.08, -1.4),
    solid(rbox(3.7, 1, 0.7), cm(P.folder), 0.3, 0.52, -0.25),
    solid(rbox(3.9, 0.1, 0.92, 0.04), cm(P.roof.clone().lerp(P.white, 0.25)), 0.3, 1.07, -0.25),
    solid(new THREE.BoxGeometry(0.08, 0.22, 0.08), cm(P.ink), -0.95, 1.23, -0.3),
    solid(rbox(0.78, 0.52, 0.07, 0.03), cm(P.ink), -0.95, 1.58, -0.3),
    solid(new THREE.BoxGeometry(0.68, 0.42, 0.02), screen, -0.95, 1.58, -0.26, false),
    solid(rbox(3.4, 0.08, 0.4), cm(P.stone), 0, 2.05, -2.65),
  );
  [[-1.2, P.you], [-0.6, P.roof], [0.1, P.leaf], [0.9, P.coin], [1.4, P.you]].forEach(([x, color], i) => cafe.add(solid(rbox(0.36, 0.3 + (i % 2) * 0.16, 0.26), cm(color), x, 2.24 + (i % 2) * 0.08, -2.65)));
  for (let i = 0; i < 6; i += 1) {
    const stripe = cm(i % 2 ? P.white : P.roof, { roughness: 0.7 });
    const cloth = solid(rbox(0.9, 0.06, 1.25, 0.02), stripe, -2.25 + i * 0.9, 2.78, 0.5);
    cloth.rotation.x = 0.4;
    cafe.add(cloth, solid(rbox(0.9, 0.24, 0.06, 0.02), stripe, -2.25 + i * 0.9, 2.44, 1.06));
  }
  const board = cm(P.white, { map: texture(512, 128, shopSign(P, font)), roughness: 0.6 });
  cafe.add(solid(rbox(3.4, 0.86, 0.14, 0.04), cm(P.ink), 0, 3.72, -0.1), solid(new THREE.PlaneGeometry(3.3, 0.8), board, 0, 3.72, -0.02, false));
  const agent = makePerson(P, P.agent, { glasses: true });
  agent.root.position.set(0.95, 0.14, -1.05);
  agent.root.traverse((part) => {
    if (part.isMesh) {
      part.material = part.material.clone();
      part.material.transparent = true;
      cafeMaterials.push(part.material);
    }
  });
  cafe.add(agent.root);
  const cafeLight = new THREE.PointLight(P.warm, 0, 9, 1.6);
  cafeLight.position.set(0, 2.5, -1);
  lit.push([cafeLight, "intensity", 16]);
  cafe.add(cafeLight);
  world.add(cafe);

  // The government office: steps, six columns, a pediment with a seal, a flag, and the officer at the door.
  const office = new THREE.Group();
  office.position.set(OFFICE, 0, 0);
  const stone = std(P.stone);
  const officeGlass = std(P.glass, { roughness: 0.25, emissive: P.warm, emissiveIntensity: 0 });
  lit.push([officeGlass, "emissiveIntensity", 1.3]);
  const seal = solid(new THREE.CylinderGeometry(0.34, 0.34, 0.08, 24), std(P.coin, { roughness: 0.4, metalness: 0.5 }), 0, 4.92, -0.1);
  seal.rotation.x = Math.PI / 2;
  office.add(
    solid(rbox(10.2, 0.2, 5), stone, 0, 0.1, -1.9),
    solid(rbox(9.6, 0.2, 4.5), std(P.wall), 0, 0.3, -1.95),
    solid(rbox(9, 0.2, 4), stone, 0, 0.5, -2),
    solid(rbox(7.6, 3.3, 2.6, 0.06), std(P.wall, { map: plaster }), 0, 2.25, -2.5),
    solid(rbox(8.6, 0.45, 3.6), stone, 0, 4.13, -2),
    solid(prism(8.9, 1.5, 3.7), std(P.wall), 0, 4.36, -2),
    seal,
    solid(rbox(1.9, 2.75, 0.08, 0.03), stone, 0, 1.97, -1.2),
    solid(rbox(1.6, 2.5, 0.1, 0.03), std(P.door, { roughness: 0.55 }), 0, 1.85, -1.17),
    solid(new THREE.CylinderGeometry(0.04, 0.04, 2.3, 8), std(P.ink), 0, 6.95, -2),
    solid(new THREE.SphereGeometry(0.08, 10, 8), std(P.coin, { metalness: 0.5, roughness: 0.4 }), 0, 8.12, -2),
  );
  [-3, -1.8, 1.8, 3].forEach((x) => office.add(
    solid(rbox(0.8, 1.4, 0.08, 0.03), std(P.white), x, 2.3, -1.19),
    solid(rbox(0.64, 1.24, 0.06, 0.02), officeGlass, x, 2.3, -1.16, false),
  ));
  [-3.6, -2.4, -1.2, 1.2, 2.4, 3.6].forEach((x) => office.add(
    solid(rbox(0.58, 0.16, 0.58, 0.03), stone, x, 0.68, -0.45),
    solid(new THREE.CylinderGeometry(0.19, 0.22, 3, 20), std(P.white, { roughness: 0.7 }), x, 2.26, -0.45),
    solid(rbox(0.58, 0.16, 0.58, 0.03), stone, x, 3.84, -0.45),
  ));
  const flag = new THREE.Group();
  flag.position.set(0, 7.65, -2);
  flag.add(solid(new THREE.PlaneGeometry(1.15, 0.72), std(P.you, { side: THREE.DoubleSide, roughness: 0.7 }), 0.6, 0, 0));
  office.add(flag);
  const officer = makePerson(P, P.officer, { uniform: true, cap: true, moustache: true });
  officer.root.position.set(0, 0.6, -0.55);
  officer.root.scale.setScalar(0.96);
  office.add(officer.root);
  world.add(office);

  // Street lamps: a bulb, a soft halo and a light, all dark by day.
  const halo = texture(128, 128, glow(P));
  const post = std(P.door, { roughness: 0.5 });
  [HOME + 3.6, CAFE + 4.3, OFFICE + 6.2].forEach((x) => {
    const lamp = new THREE.Group();
    lamp.position.set(x, 0, 0.42);
    const bulb = std(P.warm, { emissive: P.warm, emissiveIntensity: 0 });
    const light = new THREE.PointLight(P.warm, 0, 13, 1.7);
    light.position.set(0.6, 2.95, 0.4);
    const shine = new THREE.Sprite(new THREE.SpriteMaterial({ map: halo, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    shine.position.set(0.6, 3.12, 0);
    shine.scale.set(3.2, 3.2, 1);
    lit.push([bulb, "emissiveIntensity", 4], [light, "intensity", 34], [shine.material, "opacity", 0.85]);
    lamp.add(
      solid(new THREE.CylinderGeometry(0.045, 0.065, 3.3, 10), post, 0, 1.65, 0),
      solid(new THREE.CylinderGeometry(0.1, 0.12, 0.3, 10), post, 0, 0.15, 0),
      solid(new THREE.BoxGeometry(0.72, 0.05, 0.05), post, 0.32, 3.3, 0),
      solid(rbox(0.46, 0.1, 0.26, 0.04), post, 0.6, 3.25, 0),
      solid(new THREE.SphereGeometry(0.11, 12, 10), bulb, 0.6, 3.15, 0, false),
      blob(P, 0.8, 0.8, 0.35),
      light,
      shine,
    );
    world.add(lamp);
  });

  // Small things that make the street lived in: a bench, planters by the office steps, a letterbox.
  const wood = std(P.trunk, { roughness: 0.7 });
  const bench = new THREE.Group();
  bench.position.set(CAFE + 5.9, 0, 0.5);
  bench.add(
    solid(rbox(1.7, 0.08, 0.5, 0.03), wood, 0, 0.5, 0),
    solid(rbox(1.7, 0.42, 0.08, 0.03), wood, 0, 0.9, -0.24),
    solid(rbox(0.08, 0.5, 0.44, 0.02), post, -0.7, 0.25, 0),
    solid(rbox(0.08, 0.5, 0.44, 0.02), post, 0.7, 0.25, 0),
    blob(P, 2.1, 0.9, 0.3),
  );
  world.add(bench);
  [-4.75, 4.75].forEach((x) => world.add(
    solid(rbox(0.8, 0.5, 0.8, 0.06), stone, OFFICE + x, 0.25, 0.95),
    solid(new THREE.SphereGeometry(0.5, 16, 12), leaf, OFFICE + x, 0.85, 0.95),
    new THREE.Group().add(blob(P, 1.6, 1.6, 0.3)).translateX(OFFICE + x).translateZ(0.95),
  ));
  world.add(
    solid(new THREE.CylinderGeometry(0.04, 0.04, 1, 8), post, HOME + 2.75, 0.5, 0.55),
    solid(rbox(0.3, 0.42, 0.24, 0.05), std(P.roof, { roughness: 0.5 }), HOME + 2.75, 1.15, 0.55),
  );

  // An auto-rickshaw and a car pass along the far side of the road now and then.
  const tyre = std(P.ink, { roughness: 0.9 });
  const wheel = (x, z) => {
    const round = solid(new THREE.CylinderGeometry(0.2, 0.2, 0.14, 16), tyre, x, 0.2, z);
    round.rotation.x = Math.PI / 2;
    return round;
  };
  const lamp = (x, y, z) => {
    const beam = std(P.warm, { emissive: P.warm, emissiveIntensity: 0.4 });
    lit.push([beam, "emissiveIntensity", 5, 0.4]);
    return solid(new THREE.SphereGeometry(0.08, 10, 8), beam, x, y, z, false);
  };
  const auto = new THREE.Group();
  const autoPaint = std(P.coin, { roughness: 0.45 });
  auto.add(
    solid(rbox(1.5, 0.6, 1, 0.12), autoPaint, -0.05, 0.56, 0),
    solid(rbox(0.5, 0.42, 0.7, 0.1), autoPaint, 0.72, 0.5, 0),
    solid(rbox(1.5, 0.1, 1.06, 0.05), tyre, -0.05, 1.5, 0),
    solid(rbox(0.1, 0.72, 1, 0.04), autoPaint, -0.75, 1.14, 0),
    solid(rbox(0.05, 0.6, 0.9, 0.02), std(P.glass, { roughness: 0.2, transparent: true, opacity: 0.7 }), 0.62, 1.16, 0, false),
    wheel(0.78, 0), wheel(-0.5, 0.52), wheel(-0.5, -0.52),
    lamp(0.98, 0.56, 0),
    blob(P, 2.1, 1.5, 0.45),
  );
  const car = new THREE.Group();
  car.add(
    solid(rbox(2.2, 0.5, 1.05, 0.14), std(P.you, { roughness: 0.4 }), 0, 0.5, 0),
    solid(rbox(1.2, 0.46, 0.94, 0.14), std(P.glass, { roughness: 0.2 }), -0.1, 0.94, 0),
    wheel(0.7, 0.5), wheel(0.7, -0.5), wheel(-0.7, 0.5), wheel(-0.7, -0.5),
    lamp(1.1, 0.5, 0.34), lamp(1.1, 0.5, -0.34),
    blob(P, 2.8, 1.5, 0.45),
  );
  car.rotation.y = Math.PI;
  auto.position.set(0, -0.15, 9.3); // the road is lower than the pavement
  car.position.set(0, -0.15, 10.9);
  world.add(auto, car);
  const traffic = [[auto, 3.1, 8], [car, -4.2, 55]]; // [vehicle, speed along the road, head start]

  // Electric poles behind the buildings, with three wires that sag from pole to pole.
  const concrete = std(P.stone.clone().multiplyScalar(0.85), { roughness: 0.95 });
  const poles = [-16, -5.9, 3.3, 15.5, 26];
  poles.forEach((x) => world.add(solid(rbox(0.22, 7.4, 0.22, 0.03), concrete, x, 3.7, -4.6), solid(rbox(0.14, 0.12, 1.6, 0.03), concrete, x, 6.95, -4.6)));
  const spans = [];
  poles.slice(1).forEach((x, i) => [-0.65, 0, 0.65].forEach((dz) => {
    const from = new THREE.Vector3(poles[i], 7.03, -4.6 + dz);
    const to = new THREE.Vector3(x, 7.03, -4.6 + dz);
    const sag = from.clone().lerp(to, 0.5).setY(6.1);
    spans.push(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(from, sag, to), 20, 0.018, 4));
  }));
  world.add(solid(mergeGeometries(spans), std(P.ink, { roughness: 0.6 }), 0, 0, 0, false));
  spans.forEach((span) => span.dispose());

  // Far away: a pale town behind, trees between, and clouds.
  const farMaterial = std(P.far, { roughness: 1 });
  [[-34, 5, 7], [-27, 4, 4.5], [-21, 6, 9], [-15, 3.5, 5], [-10, 5, 7.5], [-4, 4, 4], [1, 6, 10], [7, 4, 6], [13, 5, 8.5], [19, 3.5, 4.5], [24, 6, 7], [31, 5, 9.5], [37, 4, 5]]
    .forEach(([x, w, h], i) => world.add(solid(new THREE.BoxGeometry(w, h, 4), farMaterial, x, h / 2, -21 - (i % 3) * 3, false)));
  [[-16, -8, 1.2], [-13.5, -11, 0.9], [-5.8, -9, 1.3], [1.2, -7.5, 1], [3.4, -10, 1.25], [14.5, -8, 1.1], [17.5, -5, 1.4], [21, -10, 1], [-20, -4, 1.3]]
    .forEach(([x, z, s]) => world.add(tree(x, z, s)));
  const cloudMaterial = new THREE.MeshStandardMaterial({ color: P.white, roughness: 1, emissive: P.white, emissiveIntensity: 0.35, fog: false });
  [[-24, 12, -30], [-8, 15, -38], [9, 11.5, -28], [26, 14, -36], [40, 12.5, -32]].forEach(([x, y, z], i) => {
    const cloud = new THREE.Group();
    cloud.position.set(x, y, z);
    cloud.scale.set(1.5 + (i % 2) * 0.5, 0.9, 1);
    [[0, 0, 1.5], [1.6, -0.2, 1.1], [-1.5, -0.25, 1.05], [0.6, 0.6, 1]].forEach(([cx, cy, r]) => cloud.add(solid(new THREE.SphereGeometry(r, 16, 12), cloudMaterial, cx, cy, 0, false)));
    cloud.traverse((part) => { part.receiveShadow = false; });
    drift.push(cloud);
    world.add(cloud);
  });

  return { world, lit, drift, traffic, flag, agent, officer, cafeMaterials };
}

/* --- The film --- */

// Mounts the 3D street in a film's stage, under its drawn overlays. Returns null where WebGL will not start, and
// otherwise { play(timeline), invalidate(), dispose() }. `kind` is "guess" (today) or "guide". `play` adds the
// film's beats to the section's scrubbed timeline, at the drawn film's times.
export function mount(stage, section, kind, { wide }) {
  const canvas = document.createElement("canvas");
  canvas.className = "pp-film__gl";
  canvas.setAttribute("aria-hidden", "true");
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance", failIfMajorPerformanceCaveat: true });
  } catch {
    return null;
  }
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.NeutralToneMapping;

  const P = readPalette(section);
  const font = getComputedStyle(section).fontFamily;
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(P["sky-low"].clone(), wide ? 20 : 34, wide ? 120 : 170);
  const camera = new THREE.PerspectiveCamera(wide ? 30 : 36, 1.875, 0.5, 400);

  const sky = new THREE.Mesh(new THREE.SphereGeometry(180, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: { top: { value: P["sky-top"].clone() }, low: { value: P["sky-low"].clone() } },
    vertexShader: "varying float h; void main() { h = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: "uniform vec3 top; uniform vec3 low; varying float h; void main() { gl_FragColor = vec4(mix(low, top, smoothstep(-0.04, 0.5, h)), 1.0);\n#include <colorspace_fragment>\n}",
  }));
  const sun = new THREE.Mesh(new THREE.SphereGeometry(4.2, 24, 16), new THREE.MeshBasicMaterial({ color: P.warm, fog: false, toneMapped: false }));
  const moon = new THREE.Mesh(new THREE.SphereGeometry(2.6, 24, 16), new THREE.MeshBasicMaterial({ color: P.white, fog: false, transparent: true, opacity: 0, toneMapped: false }));
  moon.position.set(-30, 20, -110);
  const starSpots = [];
  for (let i = 0; i < 240; i += 1) {
    const a = (i * 2.399963) % TAU;
    const up = 0.03 + ((i * 0.754878) % 1) * 0.42;
    starSpots.push(Math.cos(a) * 170 * Math.sqrt(1 - up * up), up * 170, -Math.abs(Math.sin(a)) * 170 * Math.sqrt(1 - up * up));
  }
  const starShape = new THREE.BufferGeometry();
  starShape.setAttribute("position", new THREE.Float32BufferAttribute(starSpots, 3));
  const stars = new THREE.Points(starShape, new THREE.PointsMaterial({ color: P.white, size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false }));
  // Warm sunlight from the front left, so shadows fall across the pavement where the camera sees them, and cool
  // light from the sky to fill them.
  const DAY = { sky: 0.7, sun: 2.6, env: 0.42, rim: 1.1 };
  const hemi = new THREE.HemisphereLight(P["sky-top"].clone().lerp(P.white, 0.55), P.pave, DAY.sky);
  const daylight = new THREE.DirectionalLight(P.white.clone().lerp(P.warm, 0.3), DAY.sun);
  daylight.position.set(-15, 24, 15);
  daylight.castShadow = true;
  daylight.shadow.mapSize.set(wide ? 2048 : 1024, wide ? 2048 : 1024);
  Object.assign(daylight.shadow.camera, { left: -27, right: 27, top: 20, bottom: -16, near: 1, far: 80 });
  daylight.shadow.bias = -0.0004;
  daylight.shadow.normalBias = 0.04;
  daylight.shadow.radius = 5;
  // Soft light from every side, as a room gives it, so the shade on round things is gentle; and a cool light from
  // behind that draws a bright edge round people and buildings, so they stand clear of what is behind them.
  // (The room light is made in prepare(), in a task of its own.)
  const furnish = () => {
    const studio = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    scene.environment = studio.fromScene(room, 0.04).texture;
    room.dispose?.();
    studio.dispose();
  };
  const rim = new THREE.DirectionalLight(P["sky-top"].clone().lerp(P.white, 0.6), DAY.rim);
  rim.position.set(9, 11, -24);
  scene.add(sky, sun, moon, stars, hemi, daylight, daylight.target, rim);

  const street = buildStreet(P, font);
  const { agent, officer } = street;
  scene.add(street.world);
  const you = makePerson(P, P.you);
  you.holds = true;
  you.armR.rotation.x = CARRY;
  you.root.position.set(SPOT.home, 0, LANE);
  scene.add(you.root);

  // Day and night: the sky, the sun and moon, the light, and everything that glows.
  const night = { n: 0 };
  const dayTint = daylight.color.clone();
  const dayFill = hemi.color.clone();
  const setNight = () => {
    const { n } = night;
    sky.material.uniforms.top.value.copy(P["sky-top"]).lerp(P["night-top"], n);
    sky.material.uniforms.low.value.copy(P["sky-low"]).lerp(P["night-low"], n);
    scene.fog.color.copy(sky.material.uniforms.low.value);
    hemi.intensity = lerp(DAY.sky, 0.4, n);
    hemi.color.copy(dayFill).lerp(P["night-low"], n * 0.7);
    daylight.intensity = lerp(DAY.sun, 0.3, n);
    scene.environmentIntensity = lerp(DAY.env, 0.07, n);
    rim.intensity = lerp(DAY.rim, 0.35, n);
    daylight.color.copy(dayTint).lerp(P["sky-top"], n);
    sun.position.set(46, lerp(30, -16, n), -120);
    moon.material.opacity = n;
    stars.material.opacity = n * 0.9;
    street.lit.forEach(([target, key, full, day = 0]) => { target[key] = lerp(day, full, n); });
  };
  setNight();

  // The camera: a plain record the timeline moves; a shake and a slow sway are added when it is written.
  const kNear = wide ? 1 : 1.5;
  const kFar = wide ? 1 : 1.8;
  const shot = (from, at, k) => ({ x: at[0] + (from[0] - at[0]) * k, y: at[1] + (from[1] - at[1]) * k, z: at[2] + (from[2] - at[2]) * k, tx: at[0], ty: at[1], tz: at[2] });
  const shots = {
    home: shot([HOME + 2.9, 2.35, 8.8], [HOME + 0.95, 1.85, 0.6], kNear),
    shop: shot([CAFE + 3.3, 2.45, 8.8], [CAFE + 0.15, 1.75, 0], kNear),
    office: shot([OFFICE + 3.1, 2.6, 10.6], [OFFICE + 0.1, 2.15, 0], kNear),
    full: shot([1.6, 6.2, 28], [-0.4, 2.9, 0], kFar),
    sad: shot([SPOT.office + 1.9, 2.15, 6.9], [SPOT.office + 0.05, 1.7, 1.5], kNear),
    win: shot([SPOT.office + 2.6, 2.6, 10.6], [SPOT.office + 0.5, 2.3, 0.6], kNear),
  };
  const beside = (x) => shot([x, 4.2, 15], [x, 1.7, 0], kNear); // travelling beside a walk
  const cam = { ...shots.home };
  const fx = { shake: 0 };
  let swayX = 0;
  let swayY = 0;
  const aim = () => {
    const jolt = Math.sin(fx.shake * 46) * (1 - fx.shake) * 0.12 * (fx.shake > 0 ? 1 : 0);
    camera.position.set(cam.x + swayX + jolt, cam.y + swayY + jolt * 0.5, cam.z);
    camera.lookAt(cam.tx, cam.ty, cam.tz);
  };

  /* Timeline helpers */
  let dirty = true;
  const invalidate = () => { dirty = true; };
  const show = (tl, sprite, at, duration = 0.45, ease = "back.out(1.8)") => {
    const [w, h] = sprite.userData.size;
    tl.fromTo(sprite.scale, { x: 0.001, y: 0.001 }, { x: w, y: h, duration, ease }, at)
      .fromTo(sprite.material, { opacity: 0 }, { opacity: 1, duration: Math.min(0.15, duration), ease: "none" }, at);
  };
  const slam = (tl, sprite, at) => {
    const [w, h] = sprite.userData.size;
    tl.fromTo(sprite.scale, { x: w * 3.2, y: h * 3.2 }, { x: w, y: h, duration: 0.28, ease: "power4.in" }, at)
      .fromTo(sprite.material, { opacity: 0 }, { opacity: 1, duration: 0.12, ease: "none" }, at)
      .fromTo(sprite.material, { rotation: -0.5 }, { rotation: 0, duration: 0.28, ease: "power2.in" }, at)
      .fromTo(fx, { shake: 0 }, { shake: 1, duration: 0.42, ease: "none" }, at + 0.28);
  };
  const hide = (tl, sprite, at, duration = 0.25) => tl.to(sprite.material, { opacity: 0, duration, ease: "power1.in" }, at);
  const turn = (tl, person, y, at, duration = 0.28) => tl.to(person.root.rotation, { y, duration, ease: "power2.inOut" }, at);
  const feel = (tl, person, mood, at) => MOODS.forEach((m) => tl.set(person.mouths[m], { visible: m === mood }, at));
  const walk = (tl, person, x, at, duration, amp) => {
    const k = { t: 0 };
    const cycles = Math.max(1, Math.round(duration / 0.5));
    tl.to(person.root.position, { x, duration, ease: "sine.inOut" }, at)
      .to(k, { t: 1, duration, ease: "sine.inOut", onUpdate: () => stride(person, k.t, cycles, amp) }, at);
  };
  // Something thrown: from one place to another along an arc, spinning. It is seen only while it flies, unless kept.
  const spot = new THREE.Vector3();
  const fly = (tl, thing, from, to, height, at, duration, { keep = false, spin = 6 } = {}) => {
    const k = { t: 0 };
    const place = () => {
      const { t } = k;
      const a = from();
      const ax = a.x;
      const ay = a.y;
      const az = a.z;
      const b = to();
      thing.position.set(lerp(ax, b.x, t), lerp(ay, b.y, t) + Math.sin(Math.PI * t) * height, lerp(az, b.z, t));
      thing.rotation.set((1 - t) * spin, (1 - t) * spin * 0.6, 0);
      thing.visible = t > 0 && (keep || t < 1);
    };
    place();
    tl.to(k, { t: 1, duration, ease: "power1.inOut", onUpdate: place }, at);
  };
  // A burst of small pieces from one point: dust under a stamp, or confetti.
  const burst = (count, shape, material, { speed, lift, gravity, colors }) => {
    const pieces = new THREE.InstancedMesh(shape, material, count);
    pieces.visible = false;
    pieces.frustumCulled = false;
    const seeds = Array.from({ length: count }, (_, i) => {
      const a = i * 2.399963;
      const r = 0.3 + ((i * 0.754878) % 1) * 0.7;
      return [Math.cos(a) * r * speed, lift * (0.35 + ((i * 0.56984) % 1) * 0.85), Math.sin(a) * r * speed * 0.6, a];
    });
    if (colors) seeds.forEach((_, i) => pieces.setColorAt(i, colors[i % colors.length]));
    const piece = new THREE.Object3D();
    const k = { t: 0 };
    const place = (origin) => {
      const { t } = k;
      pieces.visible = t > 0 && t < 1;
      if (!pieces.visible) return;
      const o = origin();
      const size = t < 0.75 ? 1 : (1 - t) / 0.25;
      seeds.forEach(([vx, vy, vz, a], i) => {
        piece.position.set(o.x + vx * t, o.y + vy * t - gravity * t * t, o.z + vz * t);
        piece.rotation.set(a + t * 9, a * 2 + t * 7, 0);
        piece.scale.setScalar(size);
        piece.updateMatrix();
        pieces.setMatrixAt(i, piece.matrix);
      });
      pieces.instanceMatrix.needsUpdate = true;
    };
    scene.add(pieces);
    return (tl, origin, at, duration) => tl.to(k, { t: 1, duration, ease: "power2.out", onUpdate: () => place(origin) }, at);
  };
  // A way marked along the pavement, laid mark by mark as it is walked, ending in an arrowhead.
  const way = (color, from, to, gap) => {
    const paint = new THREE.MeshBasicMaterial({ color, toneMapped: false });
    const dir = Math.sign(to - from);
    const count = Math.floor(Math.abs(to - from) / 0.62);
    const marks = Array.from({ length: count }, () => new THREE.Mesh(new THREE.BoxGeometry(gap ? 0.4 : 0.64, 0.03, 0.2), paint));
    marks.forEach((mark, i) => mark.position.set(from + dir * (i + 0.5) * 0.62, 0.02, 2.55));
    const head = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(0.75, 0), new THREE.Vector2(-0.3, 0.5), new THREE.Vector2(-0.3, -0.5)])), paint);
    head.geometry.rotateX(-Math.PI / 2);
    head.position.set(to + dir * 0.3, 0.04, 2.55);
    head.rotation.y = dir > 0 ? 0 : Math.PI;
    marks.push(head);
    marks.forEach((mark) => {
      mark.visible = false;
      scene.add(mark);
    });
    const laid = { k: 0 };
    const lay = () => marks.forEach((mark, i) => { mark.visible = laid.k * marks.length > i + 0.5; });
    return (tl, at, duration) => tl.to(laid, { k: 1, duration, ease: "sine.inOut", onUpdate: lay }, at);
  };
  const worldOf = (thing) => () => thing.getWorldPosition(spot);
  const held = (thing) => {
    you.armR.add(thing);
    return thing;
  };

  /* Today: the guess, the fee, the red stamp, and the trips that follow. */
  function playGuess(tl) {
    const paper = held(solid(new THREE.BoxGeometry(0.32, 0.014, 0.42), std(P.white, { map: texture(128, 168, paperFace(P)), roughness: 0.9 }), 0, -0.6, 0.2));
    const reject = sign(128, 128, 0.36, badge(P, "no"));
    reject.position.set(0.12, 0, 0.33);
    const stampNo = sign(256, 256, 1.45, stamp(P, "no"));
    stampNo.position.set(0, 0, 0.2);
    paper.add(reject, stampNo);
    const think = sign(512, 400, 2.7, thought(P, font), [0.06, 0]);
    think.position.set(SPOT.home + 0.2, 2.2, LANE);
    const say = sign(400, 300, 1.9, speech(P, font), [0.06, 0]);
    say.position.set(CAFE + 1.25, 2.25, -0.9);
    scene.add(think, say);
    const coinShape = new THREE.CylinderGeometry(0.11, 0.11, 0.035, 20);
    const coinMaterial = std(P.coin, { roughness: 0.35, metalness: 0.7 });
    const coins = [[-0.05, 1.14, -0.12], [0.2, 1.14, -0.2], [0.08, 1.18, -0.16]].map((to) => {
      const coin = solid(coinShape, coinMaterial);
      scene.add(coin);
      return [coin, new THREE.Vector3(CAFE + to[0], to[1], to[2])];
    });
    const dust = burst(16, new THREE.SphereGeometry(0.07, 8, 6), std(P.stone, { roughness: 1 }), { speed: 1.5, lift: 0.9, gravity: 0.5 });
    const wayBack = way(P.bad, SPOT.office - 0.9, SPOT.home + 0.7, true);

    // 1. Which papers? Nobody says.
    show(tl, think, 0.3, 0.6);
    tl.to(you.head.rotation, { keyframes: { z: [0, 0.22, -0.2, 0.18, 0] }, duration: 1.5, ease: "sine.inOut" }, 0.8)
      .to(think.material, { keyframes: { rotation: [0, 0.05, -0.05, 0.04, 0] }, duration: 1.4, ease: "sine.inOut" }, 0.9);
    hide(tl, think, 2.4);

    // 2. Pay an agent to ask.
    turn(tl, you, Math.PI / 2, 2.45, 0.2);
    walk(tl, you, SPOT.shop, 2.6, 1.4);
    tl.to(cam, { ...shots.shop, duration: 1.5, ease: "power1.inOut" }, 2.6);
    turn(tl, you, Math.PI - 0.55, 3.9, 0.25);
    tl.to(you.armL.rotation, { keyframes: { x: [0, -1.3, -0.4, -1.3, -0.4, -1.3, 0] }, duration: 1.1, ease: "sine.inOut" }, 4.0);
    coins.forEach(([coin, to], i) => fly(tl, coin, () => spot.set(SPOT.shop + 0.45, 1.25, LANE - 0.5), () => to, 0.75, 4.1 + i * 0.22, 0.55, { keep: true, spin: 9 }));
    show(tl, say, 4.9);
    tl.to(agent.armL.rotation, { keyframes: { z: [0.07, 0.95, 0.07] }, duration: 0.8, ease: "sine.inOut" }, 4.95)
      .to(agent.armR.rotation, { keyframes: { z: [-0.07, -0.95, -0.07] }, duration: 0.8, ease: "sine.inOut" }, 4.95)
      .to(agent.head.rotation, { keyframes: { z: [0, 0.2, -0.16, 0] }, duration: 0.9, ease: "sine.inOut" }, 5.0)
      .to(say.material, { keyframes: { rotation: [0, 0.06, -0.06, 0.05, 0] }, duration: 0.9, ease: "sine.inOut" }, 5.2);
    hide(tl, say, 6.1);

    // 3. At the office one paper is missing: a red stamp, a sad face, and the walk home.
    turn(tl, you, Math.PI / 2, 6.15, 0.2);
    walk(tl, you, SPOT.office, 6.3, 1.6);
    tl.to(cam, { ...shots.office, duration: 1.7, ease: "power1.inOut" }, 6.3);
    turn(tl, you, Math.PI - 0.4, 7.8, 0.25);
    tl.to(you.armR.rotation, { x: RAISED, duration: 0.3, ease: "back.out(2)" }, 8.0);
    slam(tl, stampNo, 8.4);
    dust(tl, worldOf(paper), 8.68, 0.6);
    tl.to(officer.head.rotation, { keyframes: { y: [0, 0.4, -0.4, 0.4, 0] }, duration: 0.8, ease: "sine.inOut" }, 8.7);
    hide(tl, stampNo, 9.1);
    show(tl, reject, 9.15, 0.25, "back.out(3)");
    tl.to(you.armR.rotation, { x: CARRY, duration: 0.3 }, 9.3);
    turn(tl, you, TAU, 9.2, 0.4);
    feel(tl, you, "sad", 9.3);
    tl.to(cam, { ...shots.sad, duration: 0.55, ease: "power1.inOut" }, 9.15)
      .to(you.head.rotation, { x: 0.32, duration: 0.3 }, 9.35)
      .to(you.fig.scale, { keyframes: { y: [1, 1.03, 0.96] }, duration: 0.5, ease: "sine.inOut" }, 9.35);
    turn(tl, you, TAU * 0.75, 9.95, 0.2);
    tl.to(cam, { ...beside(SPOT.office - 1.6), duration: 0.5, ease: "power1.inOut" }, 9.92)
      .to(cam, { ...beside(SPOT.home + 1.4), duration: 1.36, ease: "sine.inOut" }, 10.42);
    walk(tl, you, SPOT.home, 10.05, 1.65, 0.45);
    wayBack(tl, 10.05, 1.65);
    turn(tl, you, TAU, 11.72, 0.25);
    // A wide screen pulls back to the whole street for the trips that follow. A phone's square frame would make the
    // street too small, so there the camera keeps travelling beside the walker.
    if (wide) tl.to(cam, { ...shots.full, duration: 0.9, ease: "power1.inOut" }, 11.85);
    else {
      tl.to(cam, { ...beside(SPOT.office - 1.4), duration: 1.4, ease: "sine.inOut" }, 12.5)
        .to(cam, { ...beside(SPOT.home + 1.4), duration: 1.4, ease: "sine.inOut" }, 14.0);
    }

    // 4. Again, and again: three days and nights go by while the trips repeat.
    for (let k = 0; k < 3; k += 1) {
      tl.to(night, { n: 1, duration: 0.45, ease: "sine.inOut", onUpdate: setNight }, 12.5 + k * 1.2)
        .to(night, { n: 0, duration: 0.45, ease: "sine.inOut", onUpdate: setNight }, 13.2 + k * 1.2);
    }
    turn(tl, you, TAU * 1.25, 12.4, 0.2);
    walk(tl, you, SPOT.office, 12.5, 1.4, 0.45);
    turn(tl, you, TAU * 1.75, 13.88, 0.22);
    walk(tl, you, SPOT.home, 14.0, 1.4, 0.45);
    turn(tl, you, TAU * 2, 15.42, 0.25);
    tl.to({}, { duration: 0.8 }, 15.5);
  }

  /* With the guide: the list on the phone, the papers made ready at home, and one trip. */
  function playGuide(tl) {
    const phone = held(solid(rbox(0.17, 0.02, 0.32, 0.008), std(P.ink, { roughness: 0.4 }), 0, -0.6, 0.14));
    phone.add(solid(new THREE.BoxGeometry(0.14, 0.004, 0.28), std(P.glass, { emissive: P.glass, emissiveIntensity: 0.9 }), 0, 0.012, 0, false));
    const folder = held(solid(rbox(0.52, 0.06, 0.4, 0.02), std(P.folder, { roughness: 0.7 }), 0, -0.6, 0.2));
    folder.scale.setScalar(0.001);
    const done = sign(128, 128, 0.4, badge(P, "yes"));
    done.position.set(0.2, 0, 0.36);
    const stampYes = sign(256, 256, 1.45, stamp(P, "yes"));
    stampYes.position.set(0, 0, 0.2);
    folder.add(done, stampYes);
    const skip = sign(128, 128, 1.5, badge(P, "no"));
    skip.position.set(CAFE, 4.95, 0.3);
    const shine = sign(256, 256, 3.6, rays(P));
    shine.renderOrder = 9;
    scene.add(skip, shine);
    const sheetMaterial = std(P.white, { map: texture(128, 168, paperFace(P, true)), roughness: 0.9, side: THREE.DoubleSide });
    const sheets = [0, 1, 2, 3].map(() => {
      const one = solid(new THREE.BoxGeometry(0.44, 0.012, 0.58), sheetMaterial);
      scene.add(one);
      return one;
    });
    const cert = solid(new THREE.PlaneGeometry(1.7, 1.25), new THREE.MeshBasicMaterial({ map: texture(512, 376, certificate(P)), side: THREE.DoubleSide, toneMapped: false, transparent: true, opacity: 0 }), OFFICE, 1.9, -0.2, false);
    cert.receiveShadow = false;
    cert.scale.setScalar(0.2);
    shine.position.set(SPOT.office + 0.3, 3.8, 1.3);
    scene.add(cert);
    const wayThere = way(P.good, SPOT.home + 0.7, SPOT.office - 0.9, false);
    const confetti = burst(90, new THREE.BoxGeometry(0.11, 0.02, 0.17), new THREE.MeshStandardMaterial({ roughness: 0.6 }), { speed: 3.4, lift: 3.6, gravity: 5.2, colors: [P.good, P.coin, P.you, P.roof, P.white] });
    const sparkle = burst(14, new THREE.SphereGeometry(0.05, 8, 6), new THREE.MeshBasicMaterial({ color: P.good, toneMapped: false }), { speed: 1.2, lift: 1, gravity: 0.3 });
    you.head.rotation.x = 0.38;

    // 1. Open the guide (the phone itself is a drawn overlay above the street).
    tl.to(you.head.rotation, { x: 0, duration: 0.4 }, 3.7);
    feel(tl, you, "happy", 3.9);

    // 2. Every paper ready at home: they fly out of the house into the folder.
    tl.to(phone.scale, { x: 0.001, y: 0.001, z: 0.001, duration: 0.2 }, 4.0)
      .to(folder.scale, { x: 1, y: 1, z: 1, duration: 0.35, ease: "back.out(2.5)" }, 4.05);
    sheets.forEach((one, i) => {
      const at = 4.3 + i * 0.35;
      fly(tl, one, () => spot.set(HOME - 0.95, 1.75, 0.3), worldOf(folder), 0.8 + i * 0.18, at, 0.6, { spin: 7 });
      tl.to(folder.scale, { keyframes: { x: [1, 1.22, 1], z: [1, 1.22, 1] }, duration: 0.25, ease: "sine.inOut" }, at + 0.55);
    });
    show(tl, done, 6.0, 0.3, "back.out(3)");
    tl.to(you.fig.position, { keyframes: { y: [0, 0.22, 0] }, duration: 0.4, ease: "sine.inOut" }, 6.0);

    // 3. Go once: one straight walk past the café, a green stamp, the certificate, and a jump for joy.
    tl.to(cam, { ...beside(SPOT.home + 1.6), duration: 0.5, ease: "power1.inOut" }, 6.4)
      .to(cam, { ...beside(SPOT.office - 1.4), duration: 2.0, ease: "sine.inOut" }, 6.9);
    turn(tl, you, Math.PI / 2, 6.75, 0.2);
    walk(tl, you, SPOT.office, 6.9, 2.0);
    wayThere(tl, 6.9, 2.0);
    tl.to(street.cafeMaterials, { opacity: 0.3, duration: 0.5 }, 7.3);
    show(tl, skip, 7.6, 0.3, "back.out(3)");
    tl.to(cam, { ...shots.office, duration: 0.8, ease: "power1.inOut" }, 8.9);
    turn(tl, you, Math.PI - 0.4, 8.9, 0.3);
    tl.to(you.armR.rotation, { x: RAISED, duration: 0.3, ease: "back.out(2)" }, 9.5);
    slam(tl, stampYes, 9.8);
    sparkle(tl, worldOf(folder), 10.08, 0.7);
    tl.to(officer.head.rotation, { keyframes: { x: [0, 0.35, 0, 0.3, 0] }, duration: 0.8, ease: "sine.inOut" }, 10.0);
    hide(tl, stampYes, 10.4);
    tl.to(you.armR.rotation, { x: CARRY, duration: 0.3 }, 10.4)
      .to(cert.material, { opacity: 1, duration: 0.15, ease: "none" }, 10.6)
      .to(cert.position, { x: SPOT.office + 0.3, y: 3.8, z: 1.3, duration: 0.8, ease: "back.out(1.4)" }, 10.6)
      .to(cert.scale, { x: 1, y: 1, z: 1, duration: 0.8, ease: "back.out(1.4)" }, 10.6)
      .fromTo(cert.rotation, { y: -TAU * 1.5 }, { y: 0.2, duration: 0.8, ease: "power2.out" }, 10.6)
      .to(cam, { ...shots.win, duration: 0.9, ease: "power1.inOut" }, 10.7);
    turn(tl, you, TAU, 10.85, 0.4);
    show(tl, shine, 11.0, 0.5, "power2.out");
    tl.to(shine.material, { opacity: 0, duration: 0.5 }, 11.5)
      .to(shine.material, { rotation: 0.6, duration: 1.0, ease: "none" }, 11.0);
    confetti(tl, () => spot.set(SPOT.office + 0.3, 4.0, 1.3), 11.0, 1.5);
    tl.to(you.fig.position, { keyframes: { y: [0, 0.5, 0, 0.42, 0] }, duration: 0.9, ease: "sine.inOut" }, 11.05)
      .to(you.armL.rotation, { keyframes: { z: [0.07, 2.7, 2.4, 2.7, 0.5] }, duration: 1.1, ease: "sine.inOut" }, 11.0)
      .to(you.armR.rotation, { keyframes: { x: [CARRY, -2.7, -2.4, -2.7, CARRY] }, duration: 1.1, ease: "sine.inOut" }, 11.0)
      .to({}, { duration: 0.4 }, 12.12);
  }

  /* Drawing: when something changed, and all the time while the film is on screen (clouds, the flag, breathing). */
  stage.prepend(canvas);
  // If the browser takes the graphics context away, the drawn picture shows again. Taking the film down hands the
  // context back too, and that news arrives late, when the stage may already hold the next film: then it is ignored.
  let closed = false;
  canvas.addEventListener("webglcontextlost", () => {
    if (closed) return;
    stage.classList.remove("is-3d");
    canvas.hidden = true;
  });
  // Sharpness: the screen's own, but never more than about a million drawn pixels (a big film on a big screen would
  // otherwise cost the graphics chip several times more for little gain). If frames still come slowly while the film
  // plays, the film is drawn a step softer, down to two thirds; a soft picture that moves smoothly reads better.
  const budget = wide ? 1.1e6 : 0.6e6;
  let soften = 1;
  const resize = () => {
    const w = stage.clientWidth;
    const h = stage.clientHeight;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, Math.sqrt(budget / (w * h))) * soften);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    dirty = true;
  };
  const watcher = new ResizeObserver(resize);
  watcher.observe(stage);
  resize();
  let seen = false;
  const eye = new IntersectionObserver((entries) => { seen = entries.some((entry) => entry.isIntersecting); });
  eye.observe(stage);
  const began = performance.now();
  let ready = false;
  const draw = () => {
    if (!ready || (!dirty && !seen)) return;
    const s = (performance.now() - began) / 1000;
    street.drift.forEach((cloud, i) => { cloud.position.x = ((cloud.userData.x ?? (cloud.userData.x = cloud.position.x)) + s * (0.35 + i * 0.05) + 50) % 100 - 50; });
    street.traffic.forEach(([vehicle, speed, start]) => { vehicle.position.x = ((((s * speed + start) % 96) + 96) % 96) - 48; });
    street.flag.rotation.y = Math.sin(s * 2.2) * 0.28;
    [agent, officer].forEach((person, i) => { person.fig.scale.y = 1 + Math.sin(s * 1.7 + i * 2) * 0.012; });
    [you, agent, officer].forEach((person, i) => {
      const shut = (s * 0.29 + i * 0.37) % 1 < 0.035; // a blink every three and a half seconds or so
      person.eyes.forEach((eye) => { eye.scale.y = shut ? 0.1 : 1; });
    });
    swayX = Math.sin(s * 0.45) * 0.07;
    swayY = Math.sin(s * 0.6) * 0.035;
    aim();
    if (thin) renderer.shadowMap.needsUpdate = (beat = !beat);
    renderer.render(scene, camera);
    dirty = false;
    pace();
  };
  let lastDrawn = 0;
  let slow = 0;
  let counted = 0;
  let thin = false; // past the softest picture: shadows are then redrawn every other frame
  let beat = false;
  const pace = () => {
    const now = performance.now();
    const gap = now - lastDrawn;
    lastDrawn = now;
    if (gap > 100 || thin) return; // a pause, not a slow frame; or nothing left to give up
    counted += 1;
    if (gap > 24) slow += 1;
    if (counted < 60) return;
    if (slow > 20 && soften <= 0.67) {
      thin = true;
      renderer.shadowMap.autoUpdate = false;
    } else if (slow > 20) {
      soften = Math.max(0.67, soften * 0.85);
      resize();
    }
    counted = 0;
    slow = 0;
  };
  gsap.ticker.add(draw);

  // Before it can draw anything the graphics card turns each kind of material into a program, and the first frame
  // waits for all of them. So every program and picture is started here, once the film is built, and the first frame
  // is drawn a moment later, when they are done: the waiting happens out of sight and never stops a scroll. Until then
  // the drawn street shows.
  const breathe = () => new Promise((resolve) => { setTimeout(resolve, 0); }); // let the page run between steps
  const prepare = async () => {
    await breathe();
    if (closed) return;
    furnish();
    await breathe();
    if (closed) return;
    scene.traverse((part) => [].concat(part.material || []).forEach((material) => material.map && renderer.initTexture(material.map)));
    try {
      await renderer.compileAsync(scene, camera); // where the browser can, the programs are built off the main thread
    } catch {
      renderer.compile(scene, camera);
    }
    setTimeout(() => {
      if (closed) return;
      ready = true;
      dirty = true;
      draw();
      stage.classList.add("is-3d");
    }, 400);
  };

  return {
    invalidate,
    play(tl) {
      if (kind === "guess") playGuess(tl);
      else playGuide(tl);
      prepare();
    },
    dispose() {
      closed = true;
      gsap.ticker.remove(draw);
      watcher.disconnect();
      eye.disconnect();
      scene.traverse((part) => {
        part.geometry?.dispose();
        [].concat(part.material || []).forEach((material) => {
          material.map?.dispose();
          material.dispose();
        });
      });
      scene.environment?.dispose();
      renderer.dispose();
      renderer.forceContextLoss(); // hand the graphics context back now; a page may hold only a few
      canvas.remove();
      stage.classList.remove("is-3d");
    },
  };
}
