// A roll of printed photos that stands on its edge and unrolls to the right, drawn with three.js.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

const PAPER = '#fbf7ef';
const THICK = 0.022;

/** The middle line of the roll seen from above, as points at equal distances. */
function path({ turns, inner, outer, tail, wave, step = 0.012 }) {
  const raw = [];
  const total = turns * Math.PI * 2;
  for (let i = 0; i <= 4000; i++) {
    const angle = (i / 4000 - 1) * total;
    const r = inner + (outer - inner) * (i / 4000);
    raw.push([r * Math.sin(angle), r * Math.cos(angle)]);
  }
  for (let i = 1; i <= 4000; i++) {
    const x = (i / 4000) * tail;
    raw.push([x, outer + wave(x)]);
  }
  const points = [raw[0]];
  let left = step;
  for (let i = 1; i < raw.length; i++) {
    let [ax, az] = raw[i - 1];
    const [bx, bz] = raw[i];
    let length = Math.hypot(bx - ax, bz - az);
    while (length >= left) {
      const t = left / length;
      ax += (bx - ax) * t;
      az += (bz - az) * t;
      points.push([ax, az]);
      length -= left;
      left = step;
    }
    left -= length;
  }
  return points;
}

/** One stretch of the strip: its printed face, its back, and its edges. */
function piece(points, from, to, height, lift, face, paper) {
  const group = new THREE.Group();
  const sides = { front: [], back: [], top: [], base: [] };
  const uv = [];
  for (let i = from; i <= to; i++) {
    const [ax, az] = points[Math.max(0, i - 1)];
    const [bx, bz] = points[Math.min(points.length - 1, i + 1)];
    const length = Math.hypot(bx - ax, bz - az) || 1;
    // Away from the middle of the roll.
    const [nx, nz] = [(-(bz - az) / length) * (THICK / 2), ((bx - ax) / length) * (THICK / 2)];
    const [x, z] = points[i];
    const up = lift(i);
    const [low, high] = [up, up + height];
    sides.front.push([x + nx, low, z + nz], [x + nx, high, z + nz]);
    sides.back.push([x - nx, high, z - nz], [x - nx, low, z - nz]);
    sides.top.push([x + nx, high, z + nz], [x - nx, high, z - nz]);
    sides.base.push([x - nx, low, z - nz], [x + nx, low, z + nz]);
    const u = (i - from) / (to - from);
    uv.push(u, 0, u, 1);
  }
  for (const [name, list] of Object.entries(sides)) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(list.flat(), 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    const index = [];
    for (let i = 0; i < to - from; i++) index.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, name === 'front' ? face : paper);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}

async function print(url, aspect, renderer) {
  const image = new Image();
  image.src = url;
  await image.decode();
  const canvas = document.createElement('canvas');
  const high = 1000;
  canvas.height = high;
  canvas.width = Math.round(high * aspect);
  const pen = canvas.getContext('2d');
  pen.fillStyle = PAPER;
  pen.fillRect(0, 0, canvas.width, high);
  const [side, edge] = [22, 62];
  const [w, h] = [canvas.width - side * 2, high - edge * 2];
  pen.beginPath();
  pen.roundRect(side, edge, w, h, 46);
  pen.clip();
  const scale = Math.max(w / image.width, h / image.height);
  pen.filter = 'saturate(1.12) contrast(1.04)';
  pen.drawImage(
    image,
    side + (w - image.width * scale) / 2,
    edge + (h - image.height * scale) / 2,
    image.width * scale,
    image.height * scale,
  );
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return new THREE.MeshPhysicalMaterial({
    map,
    roughness: 0.42,
    clearcoat: 0.35,
    clearcoatRoughness: 0.25,
    envMapIntensity: 0.55,
  });
}

/** Draws it and gives back a canvas. Many passes with the lamp moved a little make the shadows soft. */
export async function draw({ width, height, photos, ground, view, look, fov, roll, strip, first = 0, passes = 40 }) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setSize(width, height);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.NoToneMapping;
  const scene = new THREE.Scene();
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.42;

  const wave = (x) => {
    const ease = Math.min(1, x / 1.6) ** 2 * (3 - 2 * Math.min(1, x / 1.6));
    return ease * strip.swing * Math.sin(x * strip.pace + strip.phase) + strip.lean * x;
  };
  const points = path({ ...roll, tail: strip.length, wave });
  const paper = new THREE.MeshStandardMaterial({
    color: PAPER,
    roughness: 0.8,
    side: THREE.DoubleSide,
    envMapIntensity: 0.7,
  });
  const per = Math.round(strip.aspect / 0.012);
  const faces = await Promise.all(photos.map((url) => print(url, strip.aspect, renderer)));
  // Counted from where it leaves the roll, so what's at the front can be chosen.
  const start = points.findIndex(([x, z], i) => i > 100 && Math.abs(x) < 0.007 && Math.abs(z - roll.outer) < 0.004);
  const shift = Math.round(first * per);
  const things = new THREE.Group();
  for (let at = start - shift, n = 0; at < points.length - 1; at += per, n++)
    things.add(piece(points, at, Math.min(at + per, points.length - 1), 1, () => 0, faces[n % faces.length], paper));
  for (let at = start - shift, n = faces.length * 50 - 1; at > 0; at -= per, n--)
    things.add(piece(points, Math.max(0, at - per), at, 1, () => 0, faces[n % faces.length], paper));
  scene.add(things);

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(60, 60),
    new THREE.ShadowMaterial({ color: ground, opacity: 0.62 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.001;
  floor.receiveShadow = true;
  scene.add(floor);

  const lamp = new THREE.DirectionalLight('#fff1dc', 1.15);
  lamp.castShadow = true;
  lamp.shadow.mapSize.set(2048, 2048);
  Object.assign(lamp.shadow.camera, { left: -4, right: 7, top: 5, bottom: -5, near: 0.1, far: 30 });
  lamp.shadow.bias = -0.0006;
  lamp.shadow.normalBias = 0.012;
  scene.add(lamp);
  // Light on the pictures from the front, without a shadow.
  const front = new THREE.DirectionalLight('#eef6ff', 1.35);
  front.position.set(-1.5, 1.2, 8);
  scene.add(front);

  const camera = new THREE.PerspectiveCamera(fov, width / height, 0.1, 60);
  camera.position.set(...view);
  camera.lookAt(...look);

  const sum = new Float32Array(width * height * 4);
  const gl = renderer.getContext();
  const bytes = new Uint8Array(width * height * 4);
  for (let i = 0; i < passes; i++) {
    const angle = i * 2.39996;
    const far = Math.sqrt((i + 0.5) / passes) * 1.9;
    lamp.position.set(-3 + Math.cos(angle) * far, 7, -3.4 + Math.sin(angle) * far);
    // Also moved by less than a pixel, for smooth edges.
    camera.setViewOffset(width, height, ((i * 0.7549) % 1) - 0.5, ((i * 0.5698) % 1) - 0.5, width, height);
    renderer.render(scene, camera);
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
    for (let p = 0; p < sum.length; p++) sum[p] += bytes[p];
  }
  const canvas = document.createElement('canvas');
  Object.assign(canvas, { width, height });
  const pen = canvas.getContext('2d');
  const out = pen.createImageData(width, height);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const from = ((height - 1 - y) * width + x) * 4;
      const to = (y * width + x) * 4;
      const alpha = sum[from + 3] / passes;
      // The browser keeps the colours multiplied by their opacity.
      for (let c = 0; c < 3; c++)
        out.data[to + c] = alpha ? Math.min(255, (sum[from + c] / passes) * (255 / alpha)) : 0;
      out.data[to + 3] = alpha;
    }
  pen.putImageData(out, 0, 0);
  renderer.dispose();
  return canvas;
}
window.draw = draw;
