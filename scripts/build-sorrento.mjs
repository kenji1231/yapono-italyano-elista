import { chromium } from '@playwright/test';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { draco, textureCompress, weld } from '@gltf-transform/functions';
import draco3d from 'draco3dgltf';
import sharp from 'sharp';
import { copyFile, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const scratch = '.pr1-generated/pr4-model';
const target = 'public/models';
const asset = join(target, 'pizza-sorrento.glb');
const maxBytes = 1_500_000;
const origin = 'http://127.0.0.1:4399';

const take = (source, begin, end) => {
  const start = source.indexOf(begin);
  const limit = source.indexOf(end, start + begin.length);
  if (start < 0 || limit < 0) throw new Error('Legacy source anchors changed: ' + begin);
  return source.slice(start, limit);
};

const legacy = await readFile('pizza-3d.js', 'utf8');
const helpers = take(legacy, 'const RECIPES =', 'function initPizza3D()')
  .replace('function makeCrustPBR(baked) {\n  const S = 512;', 'function makeCrustPBR(baked) {\n  const S = 1024;');
const geometry = take(legacy, '  /* Группа самой пиццы */', '  /* 5. Тонкий')
  .replace('  const rawCrust = makeCrustPBR(false);', '')
  .replace('  const rawCheesePBR = makeCheesePBR(false);', '');
const source = `
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
${helpers}

function normalFromHeight(height, intensity) {
  const canvas = document.createElement('canvas');
  const { width, height: h } = height.image;
  canvas.width = width;
  canvas.height = h;
  const pixel = height.image.getContext('2d').getImageData(0, 0, width, h).data;
  const ctx = canvas.getContext('2d');
  const out = ctx.createImageData(width, h);
  const sample = (x, y) => pixel[(y * width + x) * 4] / 255;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const dx = (sample((x + width - 1) % width, y) - sample((x + 1) % width, y)) * intensity;
      const dy = (sample(x, (y + 1) % h) - sample(x, (y + h - 1) % h)) * intensity;
      const z = 1 / Math.hypot(dx, dy, 1);
      out.data[i] = Math.round(127.5 + 127.5 * dx * z);
      out.data[i + 1] = Math.round(127.5 + 127.5 * dy * z);
      out.data[i + 2] = Math.round(127.5 + 127.5 * z);
      out.data[i + 3] = 255;
    }
  }
  ctx.putImageData(out, 0, 0);
  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = height.wrapS; map.wrapT = height.wrapT;
  map.repeat.copy(height.repeat);
  return map;
}

export function makeAsset() {
  const scene = new THREE.Scene();
${geometry}
  buildToppings('sorrento');
  const chickenMat = new THREE.MeshStandardMaterial({ color: 0xf3dec0, roughness: 0.8, map: bakedCrust.map });
  chickenMat.name = 'Куриное филе';
  const meat = mulberry32(505);
  for (let i = 0; i < 9; i++) {
    const chunk = new THREE.SphereGeometry(0.125, 12, 8);
    const p = chunk.getAttribute('position');
    for (let j = 0; j < p.count; j++) {
      const x = p.getX(j), y = p.getY(j), z = p.getZ(j);
      const variation = 0.83 + 0.27 * smoothNoise(x * 56 + 8, z * 48 + 11, 142);
      p.setXYZ(j, x * variation, y * variation, z * variation);
    }
    chunk.computeVertexNormals();
    const piece = new THREE.Mesh(chunk, chickenMat);
    const angle = i * 2.399963 + 0.22;
    const radius = 0.25 + 0.84 * Math.sqrt((i + 1) / 10);
    piece.position.set(Math.cos(angle) * radius, 0.129, Math.sin(angle) * radius);
    piece.scale.set(1 + 0.3 * meat(), 0.29, 0.65 + 0.4 * meat());
    piece.rotation.y = Math.PI * meat();
    toppingsGroup.add(piece);
  }
  for (const topping of toppingItems) topping.position.y = topping.userData.targetY;
  const labels = [
    [doughMat,'Бортик и тесто'],[sauceMat,'Соус фреш'],[cheeseMat,'Моцарелла'],
    [matMush,'Шампиньоны'],[matCherrySkin,'Черри: кожица'],[matCherryCut,'Черри: мякоть'],
    [matEggWhite,'Перепелиное яйцо: белок'],[matEggYolk,'Перепелиное яйцо: желток'],
    [matLeaf,'Руккола'],[matPesto,'Песто']
  ];
  for (const [material, label] of labels) material.name = label;
  pizzaRoot.updateMatrixWorld(true);
  const grouped = new Map();
  pizzaRoot.traverse((object) => {
    if (!object.isMesh) return;
    if (Array.isArray(object.material)) throw new Error('Unexpected mesh material array');
    const material = object.material;
    const geometry = object.geometry.clone().applyMatrix4(object.matrixWorld);
    if (!geometry.index) geometry.setIndex(Array.from({ length: geometry.attributes.position.count }, (_, i) => i));
    if (!grouped.has(material)) grouped.set(material, []);
    grouped.get(material).push(geometry);
  });
  const result = new THREE.Group();
  result.name = 'Сорренто · процедурная модель';
  for (const [material, surfaces] of grouped) {
    if (material.bumpMap) {
      material.normalMap = normalFromHeight(material.bumpMap, material.bumpScale * 50);
      material.bumpMap = null;
      material.bumpScale = 1;
    }
    const joined = mergeGeometries(surfaces);
    if (!joined) throw new Error('Could not batch: ' + material.name);
    const mesh = new THREE.Mesh(joined, material);
    mesh.name = material.name || 'Начинка';
    result.add(mesh);
  }
  return result;
}
`;

const edge = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || 'msedge' });
let raw;
try {
  const browser = await edge.newContext({ serviceWorkers: 'block' });
  await browser.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === '/') return route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><meta charset="utf-8"><script type="importmap">{"imports":{"three":"/three/three.module.js","three/addons/":"/addons/"}}</script>'
    });
    if (url.pathname === '/author.mjs') return route.fulfill({ contentType: 'text/javascript', body: source });
    const files = {
      '/three/three.module.js': 'node_modules/three/build/three.module.js',
      '/three/three.core.js': 'node_modules/three/build/three.core.js',
      '/addons/utils/BufferGeometryUtils.js': 'node_modules/three/examples/jsm/utils/BufferGeometryUtils.js',
      '/addons/exporters/GLTFExporter.js': 'node_modules/three/examples/jsm/exporters/GLTFExporter.js',
    };
    const file = files[url.pathname];
    return file ? route.fulfill({ path: file, contentType: 'text/javascript' }) : route.fulfill({ status: 404 });
  });
  const page = await browser.newPage();
  await page.goto(origin);
  const encoded = await page.evaluate(async () => {
    const { makeAsset } = await import('/author.mjs');
    const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js');
    const glb = await new GLTFExporter().parseAsync(makeAsset(), { binary: true, maxTextureSize: 1024 });
    const bytes = new Uint8Array(glb);
    let text = '';
    for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768));
    return btoa(text);
  });
  raw = Buffer.from(encoded, 'base64');
} finally { await edge.close(); }

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'draco3d.encoder': await draco3d.createEncoderModule(),
  'draco3d.decoder': await draco3d.createDecoderModule(),
});
const doc = await io.readBinary(raw);
await doc.transform(
  weld(),
  textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [1024, 1024], quality: 81 }),
  draco({ method: 'edgebreaker', quantizePosition: 14, quantizeNormal: 11, quantizeTexcoord: 12 }),
);
const packed = await io.writeBinary(doc);
if (packed.byteLength >= maxBytes) throw new Error('GLB exceeds 1 500 000 B: ' + packed.byteLength);
const checked = await io.readBinary(packed);
const textures = checked.getRoot().listTextures();
const sizes = await Promise.all(textures.map(async (texture) => {
  const info = await sharp(texture.getImage()).metadata();
  if (info.format !== 'webp' || Math.max(info.width, info.height) > 1024) throw new Error('Unexpected texture');
  return [info.width, info.height];
}));
const primitives = checked.getRoot().listMeshes().flatMap((mesh) => mesh.listPrimitives());
if (!primitives.length || !sizes.some(([w, h]) => w === 1024 || h === 1024)) throw new Error('Incomplete staged asset');
await mkdir(scratch, { recursive: true });
await mkdir(join(target, 'draco'), { recursive: true });
await writeFile(join(scratch, 'sorrento-uncompressed.glb'), raw);
await writeFile(asset + '.tmp', packed);
await rename(asset + '.tmp', asset);
for (const name of ['draco_decoder.wasm', 'draco_wasm_wrapper.js']) {
  await copyFile(join('node_modules/three/examples/jsm/libs/draco/gltf', name), join(target, 'draco', name));
}
await readFile(join(target, 'draco', 'LICENSE.txt'));
console.log(JSON.stringify({ asset, bytes: packed.byteLength, primitives: primitives.length,
  triangles: primitives.reduce((sum, part) => sum + part.getIndices().getCount() / 3, 0),
  webp: sizes, extensions: checked.getRoot().listExtensionsUsed().map((entry) => entry.extensionName) }, null, 2));
