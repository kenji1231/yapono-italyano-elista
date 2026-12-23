/* Фотореалистичная 3D-пицца «Японо-Итальяно» на Three.js (PBR + IBL RoomEnvironment)
 * Процедурные карты цвета, микрорельефа (bumpMap) и шероховатости (roughnessMap),
 * реалистичный леопардовый подпал теста, расплавленная моцарелла с просветами соуса,
 * чашеобразные пепперони, ломтики шампиньонов, черри в разрезе, перепелиные яйца и руккола */

import * as THREE from "./assets/vendor/three.module.js";
import { OrbitControls } from "./assets/vendor/OrbitControls.js";
import { RoomEnvironment } from "./assets/vendor/RoomEnvironment.js";

const STAGE_INFO = [
  {
    step: 1,
    title: "Этап 1 из 5: ручная раскатка теста и воздушный бортик",
    desc: "Вытягиваем тесто вручную на присыпанной семолиной лопате, сохраняя пористый бортик."
  },
  {
    step: 2,
    title: "Этап 2 из 5: протёртый соус по спирали",
    desc: "Распределяем густой томатный соус с травами и оливковым маслом от центра до бортика."
  },
  {
    step: 3,
    title: "Этап 3 из 5: расплавленная моцарелла",
    desc: "Сыр ложится живым слоем так, чтобы сквозь него проглядывал соус, а в печи появилась золотая корочка."
  },
  {
    step: 4,
    title: "Этап 4 из 5: раскладка начинки по рецепту",
    desc: "Свежие ингредиенты выбранной пиццы равномерно распределяются по каждому кусочку."
  },
  {
    step: 5,
    title: "Этап 5 из 5: каменная печь 340 °C",
    desc: "Бортик покрывается хрустящим леопардовым подпалом, пепперони и сыр подрумяниваются, поднимается лёгкий пар."
  }
];

const RECIPES = {
  sorrento: {
    id: "pz-sorrento",
    name: "Пицца «Сорренто»",
    sauceKind: "tomato",
    note: "Соус фреш, моцарелла, шампиньоны, черри, перепелиные яйца, свежая руккола и капли песто"
  },
  pepperoni: {
    id: "pz-pepperoni",
    name: "Пицца «Пепперони»",
    sauceKind: "tomato",
    note: "Красный соус, моцарелла, поджаренные чашечки пепперони, шампиньоны и перец халапеньо"
  },
  fourcheese: {
    id: "pz-4cheese",
    name: "Пицца «4 Сыра»",
    sauceKind: "cream",
    note: "Моцарелла, расплавленный чеддер, сливочный сыр, пармезан и обжаренные кедровые орешки"
  }
};

const TIER_SCALE = { "30": 0.78, "35": 0.89, "40": 1.0, "50": 1.16 };

/* Детерминированный PRNG + гладкий 2D FBM-шум для органических PBR-текстур */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2(ix, iy, seed) {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function smoothNoise(x, y, seed) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy, seed);
  const b = hash2(ix + 1, iy, seed);
  const c = hash2(ix, iy + 1, seed);
  const d = hash2(ix + 1, iy + 1, seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm(x, y, seed, octaves = 4) {
  let v = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    v += amp * smoothNoise(x * freq, y * freq, seed + i * 31);
    freq *= 2.02;
    amp *= 0.5;
  }
  return v;
}

/* 1. PBR-карты теста и румяного бортика (albedo + bump + roughness) */
function makeCrustPBR(baked) {
  const S = 512;
  const cCol = document.createElement("canvas");
  const cBump = document.createElement("canvas");
  cCol.width = cBump.width = S;
  cCol.height = cBump.height = S;
  const ctxC = cCol.getContext("2d");
  const ctxB = cBump.getContext("2d");

  const imgC = ctxC.createImageData(S, S);
  const imgB = ctxB.createImageData(S, S);

  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = (x / S) * 10;
      const v = (y / S) * 10;
      const n1 = fbm(u, v, 17, 4);
      const n2 = fbm(u * 2.8, v * 2.8, 91, 3);
      const grain = hash2(x, y, 5) * 0.08;

      // Базовый цвет теста: от сырого кремового к тёплому золотистому печёному
      let r = baked ? 204 - n1 * 48 : 235 - n1 * 18;
      let g = baked ? 148 - n1 * 56 : 216 - n1 * 20;
      let b = baked ? 86 - n1 * 46 : 180 - n1 * 22;

      // Присыпка мукой на складках (светлые матовые участки)
      if (n2 > 0.66) {
        const fl = (n2 - 0.66) * 2.1;
        r = r + (244 - r) * fl * 0.55;
        g = g + (235 - g) * fl * 0.55;
        b = b + (216 - b) * fl * 0.55;
      }

      // Леопардовый подпал пузырей в печи 340°C
      let bumpVal = 110 + n1 * 90 + n2 * 45;
      if (baked && n1 > 0.63) {
        const blister = Math.min(1, (n1 - 0.63) * 4.4);
        const charFactor = blister * blister;
        r = r * (1 - charFactor * 0.78) + 32 * charFactor * 0.78;
        g = g * (1 - charFactor * 0.84) + 16 * charFactor * 0.84;
        b = b * (1 - charFactor * 0.88) + 8 * charFactor * 0.88;
        bumpVal += blister * 45;
      }

      const idx = (y * S + x) * 4;
      imgC.data[idx] = Math.max(0, Math.min(255, r + grain * 18));
      imgC.data[idx + 1] = Math.max(0, Math.min(255, g + grain * 14));
      imgC.data[idx + 2] = Math.max(0, Math.min(255, b + grain * 10));
      imgC.data[idx + 3] = 255;

      const bv = Math.max(0, Math.min(255, bumpVal));
      imgB.data[idx] = imgB.data[idx + 1] = imgB.data[idx + 2] = bv;
      imgB.data[idx + 3] = 255;
    }
  }
  ctxC.putImageData(imgC, 0, 0);
  ctxB.putImageData(imgB, 0, 0);

  const map = new THREE.CanvasTexture(cCol);
  const bump = new THREE.CanvasTexture(cBump);
  map.wrapS = map.wrapT = bump.wrapS = bump.wrapT = THREE.RepeatWrapping;
  map.repeat.set(3, 1);
  bump.repeat.set(3, 1);
  map.colorSpace = THREE.SRGBColorSpace;
  return { map, bump };
}

/* 2. PBR-карта соуса (протёртые томаты с травами или сливочная база) */
function makeSaucePBR(kind) {
  const S = 512;
  const cCol = document.createElement("canvas");
  const cBump = document.createElement("canvas");
  cCol.width = cBump.width = S;
  cCol.height = cBump.height = S;
  const ctxC = cCol.getContext("2d");
  const ctxB = cBump.getContext("2d");
  const imgC = ctxC.createImageData(S, S);
  const imgB = ctxB.createImageData(S, S);

  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const dx = x / S - 0.5;
      const dy = y / S - 0.5;
      const dist = Math.hypot(dx, dy);
      const ang = Math.atan2(dy, dx);
      // Лёгкий след половника по спирали
      const swirl = Math.sin(dist * 42 + ang * 2) * 0.08;
      const n = fbm((x / S) * 14, (y / S) * 14, 41, 4) + swirl;
      const herb = hash2(x >> 1, y >> 1, 88);

      let r, g, b;
      if (kind === "cream") {
        r = 228 - n * 24;
        g = 204 - n * 28;
        b = 152 - n * 30;
      } else {
        r = 166 - n * 44;
        g = 34 - n * 16;
        b = 20 - n * 12;
      }

      // Крошечные кусочки орегано и базилика в соусе
      if (herb > 0.988) {
        r *= 0.35;
        g = Math.min(255, g * 0.9 + 34);
        b *= 0.35;
      }

      const idx = (y * S + x) * 4;
      imgC.data[idx] = Math.max(0, Math.min(255, r));
      imgC.data[idx + 1] = Math.max(0, Math.min(255, g));
      imgC.data[idx + 2] = Math.max(0, Math.min(255, b));
      imgC.data[idx + 3] = 255;

      const bv = Math.max(0, Math.min(255, 110 + n * 110));
      imgB.data[idx] = imgB.data[idx + 1] = imgB.data[idx + 2] = bv;
      imgB.data[idx + 3] = 255;
    }
  }
  ctxC.putImageData(imgC, 0, 0);
  ctxB.putImageData(imgB, 0, 0);
  const map = new THREE.CanvasTexture(cCol);
  const bump = new THREE.CanvasTexture(cBump);
  map.colorSpace = THREE.SRGBColorSpace;
  return { map, bump };
}

/* 3. Фотореалистичная карта расплавленной моцареллы с просветами соуса и золотистыми пятнами Майяра */
function makeCheesePBR(baked) {
  const S = 512;
  const cCol = document.createElement("canvas");
  const cBump = document.createElement("canvas");
  const cRough = document.createElement("canvas");
  cCol.width = cBump.width = cRough.width = S;
  cCol.height = cBump.height = cRough.height = S;

  const ctxC = cCol.getContext("2d");
  const ctxB = cBump.getContext("2d");
  const ctxR = cRough.getContext("2d");
  const imgC = ctxC.createImageData(S, S);
  const imgB = ctxB.createImageData(S, S);
  const imgR = ctxR.createImageData(S, S);

  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const dx = (x / S - 0.5) * 2;
      const dy = (y / S - 0.5) * 2;
      const rad = Math.hypot(dx, dy);

      const n1 = fbm((x / S) * 9, (y / S) * 9, 123, 4);
      const n2 = fbm((x / S) * 22, (y / S) * 22, 234, 3);

      // Живой рваный край сыра + маленькие «окошки», где проглядывает соус
      const edgeMask = 1 - Math.max(0, (rad - 0.82 + (n1 - 0.5) * 0.16) * 7.5);
      const hole = n1 < 0.27 ? 0 : Math.min(1, (n1 - 0.27) * 7);
      const alpha = Math.max(0, Math.min(1, edgeMask * hole));

      // Базовый сливочный цвет моцареллы
      let r = baked ? 244 - n2 * 18 : 250 - n2 * 10;
      let g = baked ? 222 - n2 * 26 : 241 - n2 * 14;
      let b = baked ? 168 - n2 * 40 : 210 - n2 * 22;

      // Румяные золотисто-янтарные пузыри запечённого сыра на шаге 5
      let rough = baked ? 62 + n2 * 45 : 135 + n2 * 40;
      if (baked && n2 > 0.58) {
        const brown = Math.min(1, (n2 - 0.58) * 3.4);
        r = r * (1 - brown * 0.42) + 158 * brown * 0.42;
        g = g * (1 - brown * 0.64) + 84 * brown * 0.64;
        b = b * (1 - brown * 0.82) + 24 * brown * 0.82;
        rough += brown * 90;
      }

      const idx = (y * S + x) * 4;
      imgC.data[idx] = Math.max(0, Math.min(255, r));
      imgC.data[idx + 1] = Math.max(0, Math.min(255, g));
      imgC.data[idx + 2] = Math.max(0, Math.min(255, b));
      imgC.data[idx + 3] = Math.round(alpha * 255);

      const bv = Math.max(0, Math.min(255, 80 + n1 * 90 + n2 * 80));
      imgB.data[idx] = imgB.data[idx + 1] = imgB.data[idx + 2] = bv;
      imgB.data[idx + 3] = 255;

      const rv = Math.max(30, Math.min(240, rough));
      imgR.data[idx] = imgR.data[idx + 1] = imgR.data[idx + 2] = rv;
      imgR.data[idx + 3] = 255;
    }
  }

  ctxC.putImageData(imgC, 0, 0);
  ctxB.putImageData(imgB, 0, 0);
  ctxR.putImageData(imgR, 0, 0);

  const map = new THREE.CanvasTexture(cCol);
  const bump = new THREE.CanvasTexture(cBump);
  const roughMap = new THREE.CanvasTexture(cRough);
  map.colorSpace = THREE.SRGBColorSpace;
  return { map, bump, roughMap };
}

/* 4. PBR-карта деревянной лопаты (тёплый обожжённый дуб с прожилками) */
function makeWoodPBR() {
  const S = 512;
  const cCol = document.createElement("canvas");
  const cBump = document.createElement("canvas");
  cCol.width = cBump.width = S;
  cCol.height = cBump.height = S;
  const ctxC = cCol.getContext("2d");
  const ctxB = cBump.getContext("2d");
  const imgC = ctxC.createImageData(S, S);
  const imgB = ctxB.createImageData(S, S);

  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const n = fbm((x / S) * 3.5, (y / S) * 28, 303, 4);
      const ring = Math.sin((y / S) * 44 + n * 7) * 0.5 + 0.5;
      const grain = ring * 0.55 + n * 0.45;

      // Лёгкое потемнение к краю лопаты от печи
      const edge = Math.hypot(x / S - 0.5, y / S - 0.5);
      const scorch = Math.max(0, (edge - 0.36) * 0.9);

      const r = (176 - grain * 44) * (1 - scorch * 0.35);
      const g = (122 - grain * 38) * (1 - scorch * 0.42);
      const b = (72 - grain * 26) * (1 - scorch * 0.48);

      const idx = (y * S + x) * 4;
      imgC.data[idx] = Math.max(0, Math.min(255, r));
      imgC.data[idx + 1] = Math.max(0, Math.min(255, g));
      imgC.data[idx + 2] = Math.max(0, Math.min(255, b));
      imgC.data[idx + 3] = 255;

      const bv = Math.round(90 + grain * 130);
      imgB.data[idx] = imgB.data[idx + 1] = imgB.data[idx + 2] = bv;
      imgB.data[idx + 3] = 255;
    }
  }
  ctxC.putImageData(imgC, 0, 0);
  ctxB.putImageData(imgB, 0, 0);
  const map = new THREE.CanvasTexture(cCol);
  const bump = new THREE.CanvasTexture(cBump);
  map.colorSpace = THREE.SRGBColorSpace;
  return { map, bump };
}

/* 5. Текстура пепперони (мраморный срез с тёмным поджаренным краем) */
function makePepperoniPBR() {
  const S = 256;
  const c = document.createElement("canvas");
  const cb = document.createElement("canvas");
  c.width = cb.width = S;
  c.height = cb.height = S;
  const ctx = c.getContext("2d");
  const ctxB = cb.getContext("2d");
  const rng = mulberry32(707);

  const grad = ctx.createRadialGradient(128, 128, 10, 128, 128, 126);
  grad.addColorStop(0, "#992116");
  grad.addColorStop(0.76, "#7f180f");
  grad.addColorStop(0.92, "#4a0c07");
  grad.addColorStop(1, "#2b0704");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, S, S);

  ctxB.fillStyle = "#808080";
  ctxB.fillRect(0, 0, S, S);

  for (let i = 0; i < 160; i++) {
    const a = rng() * Math.PI * 2;
    const rad = Math.sqrt(rng()) * 105;
    const px = 128 + Math.cos(a) * rad;
    const py = 128 + Math.sin(a) * rad;
    const sz = 1.5 + rng() * 4.5;
    const isFat = rng() > 0.32;
    ctx.fillStyle = isFat ? "rgba(236,184,158,0.68)" : "rgba(62,10,6,0.45)";
    ctx.beginPath();
    ctx.ellipse(px, py, sz, sz * (0.6 + rng() * 0.6), rng() * 3, 0, Math.PI * 2);
    ctx.fill();

    ctxB.fillStyle = isFat ? "rgba(220,220,220,0.5)" : "rgba(40,40,40,0.5)";
    ctxB.beginPath();
    ctxB.arc(px, py, sz, 0, Math.PI * 2);
    ctxB.fill();
  }

  const map = new THREE.CanvasTexture(c);
  const bump = new THREE.CanvasTexture(cb);
  map.colorSpace = THREE.SRGBColorSpace;
  return { map, bump };
}

/* 6. Текстура разрезанного помидора черри (камеры с семенами и соком) */
function makeCherryCutTexture() {
  const S = 128;
  const c = document.createElement("canvas");
  c.width = c.height = S;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#a81d14";
  ctx.fillRect(0, 0, S, S);

  const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  g.addColorStop(0, "#e86c52");
  g.addColorStop(0.28, "#c93122");
  g.addColorStop(0.75, "#9c1910");
  g.addColorStop(1, "#6b0e08");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(64, 64, 62, 0, Math.PI * 2);
  ctx.fill();

  // Две сочные камеры с семенами
  for (const side of [-1, 1]) {
    ctx.fillStyle = "rgba(110,16,10,0.65)";
    ctx.beginPath();
    ctx.ellipse(64 + side * 22, 64, 18, 28, side * 0.15, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = "rgba(244,218,142,0.85)";
      ctx.beginPath();
      ctx.ellipse(64 + side * (16 + (i % 3) * 6), 48 + i * 6, 3.2, 1.8, side * 0.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/* 7. Текстура натурального листа рукколы с центральной прожилкой */
function makeLeafTexture() {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext("2d");
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, "#244d21");
  g.addColorStop(0.55, "#32642a");
  g.addColorStop(1, "#447835");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 256);

  // Центральная светлая прожилка и боковые жилки
  ctx.strokeStyle = "rgba(176,204,132,0.55)";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(64, 256);
  ctx.lineTo(64, 18);
  ctx.stroke();

  ctx.lineWidth = 2;
  for (let y = 50; y < 230; y += 34) {
    ctx.beginPath();
    ctx.moveTo(64, y);
    ctx.lineTo(22, y - 24);
    ctx.moveTo(64, y);
    ctx.lineTo(106, y - 24);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeSteamTexture() {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 60);
  g.addColorStop(0, "rgba(255,246,232,0.28)");
  g.addColorStop(0.55, "rgba(255,244,228,0.09)");
  g.addColorStop(1, "rgba(255,244,228,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

function initPizza3D() {
  const container = document.getElementById("pizza-3d-canvas-wrap");
  if (!container) return;

  const width = container.clientWidth || 560;
  const height = container.clientHeight || 420;

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
  } catch (err) {
    container.innerHTML =
      '<div class="pizza-3d-fallback">Ваш браузер отключил WebGL: выберите размер пиццы ниже или посмотрите живые фото в меню.</div>';
    return;
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.domElement.className = "pizza-3d-canvas";
  renderer.domElement.setAttribute(
    "aria-label",
    "Фотореалистичная 3D-модель пиццы Японо-Итальяно: вращайте мышкой или пальцем"
  );
  container.innerHTML = "";
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();

  /* Реальное IBL-освещение для мокрого жирного блеска сыра, томатов и пепперони */
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.62;
  pmrem.dispose();

  const camera = new THREE.PerspectiveCamera(32, width / height, 0.1, 40);
  camera.position.set(0.35, 3.85, 4.15);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.enablePan = false;
  controls.minDistance = 2.6;
  controls.maxDistance = 7.4;
  controls.minPolarAngle = 0.14;
  controls.maxPolarAngle = Math.PI * 0.45;
  controls.target.set(0, 0.15, 0);
  controls.autoRotate = true;
  controls.autoRotateSpeed = 0.65;

  controls.addEventListener("start", () => {
    state.autoRotate = false;
    syncAutoRotateBtn();
  });

  /* Фуд-студийный свет: тёплый контровой, мягкий заполняющий и жар печи */
  const keyLight = new THREE.DirectionalLight(0xfff1dc, 1.85);
  keyLight.position.set(4.0, 6.8, 3.4);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.near = 1;
  keyLight.shadow.camera.far = 18;
  keyLight.shadow.camera.left = -3.6;
  keyLight.shadow.camera.right = 3.6;
  keyLight.shadow.camera.top = 3.6;
  keyLight.shadow.camera.bottom = -3.6;
  keyLight.shadow.bias = -0.0004;
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0xffddb0, 0.9);
  rimLight.position.set(-4.2, 3.2, -3.8);
  scene.add(rimLight);

  const coolFill = new THREE.DirectionalLight(0xd9e6f6, 0.35);
  coolFill.position.set(0, 2.5, -5.0);
  scene.add(coolFill);

  const ovenGlow = new THREE.PointLight(0xff6b22, 0, 8, 1.5);
  ovenGlow.position.set(-1.9, 1.35, -1.3);
  scene.add(ovenGlow);

  /* Тёмный каменный под печи + деревянная лопата с крупинками семолины */
  const stoneDeck = new THREE.Mesh(
    new THREE.CylinderGeometry(3.4, 3.55, 0.24, 56),
    new THREE.MeshStandardMaterial({ color: 0x221c19, roughness: 0.94, metalness: 0.04 })
  );
  stoneDeck.position.y = -0.23;
  stoneDeck.receiveShadow = true;
  scene.add(stoneDeck);

  const woodPBR = makeWoodPBR();
  const woodMat = new THREE.MeshStandardMaterial({
    map: woodPBR.map,
    bumpMap: woodPBR.bump,
    bumpScale: 0.018,
    roughness: 0.72,
    metalness: 0.02
  });

  const peelGroup = new THREE.Group();
  const peelPaddle = new THREE.Mesh(new THREE.CylinderGeometry(1.94, 1.98, 0.075, 56), woodMat);
  peelPaddle.position.y = -0.04;
  peelPaddle.receiveShadow = true;
  peelPaddle.castShadow = true;
  peelGroup.add(peelPaddle);

  const peelHandle = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.07, 1.5), woodMat);
  peelHandle.position.set(0, -0.04, 2.42);
  peelHandle.castShadow = true;
  peelHandle.receiveShadow = true;
  peelGroup.add(peelHandle);

  // Россыпь мелкой золотистой семолины на деревянной лопате вокруг пиццы
  const semoGeo = new THREE.DodecahedronGeometry(0.014, 0);
  const semoMat = new THREE.MeshStandardMaterial({ color: 0xe9d4a6, roughness: 0.92 });
  const semoCount = 150;
  const semoInst = new THREE.InstancedMesh(semoGeo, semoMat, semoCount);
  const dummy = new THREE.Object3D();
  const rngSemo = mulberry32(909);
  for (let i = 0; i < semoCount; i++) {
    const a = rngSemo() * Math.PI * 2;
    const r = 1.38 + rngSemo() * 0.5;
    dummy.position.set(Math.cos(a) * r, 0.002, Math.sin(a) * r);
    dummy.rotation.set(rngSemo() * 3, rngSemo() * 3, rngSemo() * 3);
    dummy.scale.setScalar(0.55 + rngSemo() * 0.9);
    dummy.updateMatrix();
    semoInst.setMatrixAt(i, dummy.matrix);
  }
  peelGroup.add(semoInst);
  scene.add(peelGroup);

  /* Группа самой пиццы */
  const pizzaRoot = new THREE.Group();
  scene.add(pizzaRoot);

  /* 1. Тесто + естественный пузырчатый неаполитанский бортик (тонкий FBM-рельеф вместо крупных волн) */
  const rawCrust = makeCrustPBR(false);
  const bakedCrust = makeCrustPBR(true);
  const doughMat = new THREE.MeshStandardMaterial({
    map: bakedCrust.map,
    bumpMap: bakedCrust.bump,
    bumpScale: 0.045,
    roughness: 0.88,
    metalness: 0.01
  });

  const doughGroup = new THREE.Group();
  const baseDisc = new THREE.Mesh(new THREE.CylinderGeometry(1.44, 1.46, 0.075, 64), doughMat);
  baseDisc.position.y = 0.038;
  baseDisc.castShadow = true;
  baseDisc.receiveShadow = true;
  doughGroup.add(baseDisc);

  // Органический бортик: мелкие естественные пузыри брожения без мультяшной "ромашки"
  const crustGeo = new THREE.TorusGeometry(1.41, 0.145, 28, 96);
  const posAttr = crustGeo.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vy = posAttr.getY(i);
    const vz = posAttr.getZ(i);
    const ang = Math.atan2(vy, vx);
    const microBubble = fbm(Math.cos(ang) * 4.5 + 5, Math.sin(ang) * 4.5 + 5, 55, 3);
    const rScale = 0.97 + microBubble * 0.065;
    const hScale = 0.72 + microBubble * 0.34;
    posAttr.setXYZ(i, vx * rScale, vy * rScale, vz * hScale);
  }
  crustGeo.computeVertexNormals();
  const crustMesh = new THREE.Mesh(crustGeo, doughMat);
  crustMesh.rotation.x = Math.PI / 2;
  crustMesh.position.y = 0.105;
  crustMesh.scale.set(1, 1, 0.68);
  crustMesh.castShadow = true;
  crustMesh.receiveShadow = true;
  doughGroup.add(crustMesh);
  pizzaRoot.add(doughGroup);

  /* 2. Соус Mutti / Сливочный соус (влажный блеск с clearcoat) */
  const tomatoSaucePBR = makeSaucePBR("tomato");
  const creamSaucePBR = makeSaucePBR("cream");
  const sauceMat = new THREE.MeshPhysicalMaterial({
    map: tomatoSaucePBR.map,
    bumpMap: tomatoSaucePBR.bump,
    bumpScale: 0.028,
    roughness: 0.28,
    clearcoat: 0.58,
    clearcoatRoughness: 0.24
  });
  const sauceMesh = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.31, 0.022, 56), sauceMat);
  sauceMesh.position.y = 0.088;
  sauceMesh.receiveShadow = true;
  pizzaRoot.add(sauceMesh);

  /* 3. Расплавленная моцарелла с просветами соуса, пятнами Майяра и жирным блеском */
  const rawCheesePBR = makeCheesePBR(false);
  const bakedCheesePBR = makeCheesePBR(true);
  const cheeseMat = new THREE.MeshPhysicalMaterial({
    map: bakedCheesePBR.map,
    bumpMap: bakedCheesePBR.bump,
    bumpScale: 0.036,
    roughnessMap: bakedCheesePBR.roughMap,
    roughness: 0.34,
    clearcoat: 0.48,
    clearcoatRoughness: 0.28,
    transparent: true,
    alphaTest: 0.08
  });

  const cheeseGroup = new THREE.Group();
  const cheesePlaneGeo = new THREE.CircleGeometry(1.29, 64);
  // Лёгкая 3D-волнистость поверхности расплавленного сыра
  const cPos = cheesePlaneGeo.attributes.position;
  for (let i = 0; i < cPos.count; i++) {
    const cx = cPos.getX(i);
    const cy = cPos.getY(i);
    const bump = (fbm(cx * 3.2 + 4, cy * 3.2 + 4, 313, 3) - 0.5) * 0.035;
    cPos.setZ(i, bump);
  }
  cheesePlaneGeo.computeVertexNormals();
  const cheeseLayer = new THREE.Mesh(cheesePlaneGeo, cheeseMat);
  cheeseLayer.rotation.x = -Math.PI / 2;
  cheeseLayer.position.y = 0.115;
  cheeseLayer.receiveShadow = true;
  cheeseGroup.add(cheeseLayer);
  pizzaRoot.add(cheeseGroup);

  /* 4. Фотореалистичные объёмные начинки */
  const toppingsGroup = new THREE.Group();
  pizzaRoot.add(toppingsGroup);
  let toppingItems = [];

  const pepPBR = makePepperoniPBR();
  const matPep = new THREE.MeshPhysicalMaterial({
    map: pepPBR.map,
    bumpMap: pepPBR.bump,
    bumpScale: 0.022,
    roughness: 0.34,
    clearcoat: 0.62,
    clearcoatRoughness: 0.24
  });

  // Чашеобразная геометрия запечённого ломтика пепперони (приподнятый хрустящий край!)
  const pepPoints = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.11, 0.002),
    new THREE.Vector2(0.175, 0.012),
    new THREE.Vector2(0.205, 0.034),
    new THREE.Vector2(0.198, 0.044),
    new THREE.Vector2(0.165, 0.024),
    new THREE.Vector2(0.1, 0.014),
    new THREE.Vector2(0.0, 0.012)
  ];
  const pepCupGeo = new THREE.LatheGeometry(pepPoints, 24);
  // Планарный UV сверху для правильного наложения круглой текстуры колбасы
  const pepPos = pepCupGeo.attributes.position;
  const pepUv = pepCupGeo.attributes.uv;
  for (let i = 0; i < pepPos.count; i++) {
    const px = pepPos.getX(i);
    const pz = pepPos.getZ(i);
    pepUv.setXY(i, px / 0.42 + 0.5, pz / 0.42 + 0.5);
  }

  // Объёмный срез настоящего шампиньона (ExtrudeGeometry)
  const mushShape = new THREE.Shape();
  mushShape.moveTo(-0.04, -0.095);
  mushShape.lineTo(0.04, -0.095);
  mushShape.lineTo(0.048, -0.015);
  mushShape.quadraticCurveTo(0.12, -0.015, 0.125, 0.03);
  mushShape.quadraticCurveTo(0.11, 0.11, 0, 0.115);
  mushShape.quadraticCurveTo(-0.11, 0.11, -0.125, 0.03);
  mushShape.quadraticCurveTo(-0.12, -0.015, -0.048, -0.015);
  mushShape.closePath();
  const mushGeo = new THREE.ExtrudeGeometry(mushShape, {
    depth: 0.024,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.006,
    bevelSegments: 2
  });
  mushGeo.rotateX(Math.PI / 2);

  const matMush = new THREE.MeshStandardMaterial({
    color: 0xc2ab8e,
    bumpMap: bakedCrust.bump,
    bumpScale: 0.015,
    roughness: 0.78
  });

  const cherryCutTex = makeCherryCutTexture();
  const matCherrySkin = new THREE.MeshPhysicalMaterial({
    color: 0x9c180f,
    roughness: 0.22,
    clearcoat: 0.85,
    clearcoatRoughness: 0.14
  });
  const matCherryCut = new THREE.MeshPhysicalMaterial({
    map: cherryCutTex,
    roughness: 0.24,
    clearcoat: 0.75,
    clearcoatRoughness: 0.18
  });

  const matEggWhite = new THREE.MeshPhysicalMaterial({
    color: 0xf7f0e2,
    roughness: 0.36,
    clearcoat: 0.32
  });
  const matEggYolk = new THREE.MeshPhysicalMaterial({
    color: 0xe6921c,
    roughness: 0.28,
    clearcoat: 0.45
  });

  const leafTex = makeLeafTexture();
  const matLeaf = new THREE.MeshStandardMaterial({
    map: leafTex,
    roughness: 0.56,
    side: THREE.DoubleSide
  });

  const matPesto = new THREE.MeshPhysicalMaterial({
    color: 0x265c20,
    roughness: 0.18,
    clearcoat: 0.85
  });

  const matJalapeno = new THREE.MeshPhysicalMaterial({
    color: 0x3b6e26,
    roughness: 0.3,
    clearcoat: 0.55
  });

  const matCheddar = new THREE.MeshPhysicalMaterial({
    color: 0xe39b2b,
    roughness: 0.32,
    clearcoat: 0.45
  });

  const matPineNut = new THREE.MeshStandardMaterial({
    color: 0xc99c5e,
    roughness: 0.48
  });

  function makeCherryHalf() {
    const g = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.SphereGeometry(0.115, 18, 12, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5),
      matCherrySkin
    );
    body.scale.y = 0.72;
    const cap = new THREE.Mesh(new THREE.CircleGeometry(0.114, 18), matCherryCut);
    cap.rotation.x = -Math.PI / 2;
    g.add(body, cap);
    return g;
  }

  function makeQuailEgg() {
    const g = new THREE.Group();
    const white = new THREE.Mesh(new THREE.SphereGeometry(0.125, 20, 14), matEggWhite);
    white.scale.set(1.22, 0.3, 0.9);
    const yolk = new THREE.Mesh(new THREE.SphereGeometry(0.064, 16, 12), matEggYolk);
    yolk.scale.set(1.05, 0.48, 0.98);
    yolk.position.y = 0.022;
    g.add(white, yolk);
    return g;
  }

  function makeCurvedArugulaLeaf() {
    const geo = new THREE.PlaneGeometry(0.15, 0.34, 4, 8);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i); // -0.17..0.17
      const t = (y + 0.17) / 0.34;
      // Естественный фигурный силуэт листа рукколы + лёгкая дуга в 3D
      const lobe = 0.45 + 0.55 * Math.sin(t * Math.PI) * (0.78 + 0.22 * Math.sin(t * Math.PI * 5));
      const arch = Math.sin(t * Math.PI) * 0.055 - Math.abs(x) * 0.18;
      pos.setXYZ(i, x * lobe, y, arch);
    }
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, matLeaf);
    mesh.rotation.x = -Math.PI / 2;
    return mesh;
  }

  function buildToppings(recipeKey) {
    while (toppingsGroup.children.length) {
      toppingsGroup.remove(toppingsGroup.children[0]);
    }
    toppingItems = [];
    const rng = mulberry32(recipeKey === "sorrento" ? 311 : recipeKey === "pepperoni" ? 419 : 523);
    const recipe = RECIPES[recipeKey] || RECIPES.sorrento;

    const sPBR = recipe.sauceKind === "cream" ? creamSaucePBR : tomatoSaucePBR;
    sauceMat.map = sPBR.map;
    sauceMat.bumpMap = sPBR.bump;
    sauceMat.needsUpdate = true;

    const addPiece = (mesh, x, y, z, idx, rotY, tilt = 0.06) => {
      mesh.position.set(x, y, z);
      if (rotY !== undefined) mesh.rotation.y = rotY;
      mesh.rotation.x += (rng() - 0.5) * tilt;
      mesh.rotation.z += (rng() - 0.5) * tilt;
      mesh.traverse((o) => {
        if (o.isMesh) {
          o.castShadow = true;
          o.receiveShadow = true;
        }
      });
      mesh.userData.targetY = y;
      mesh.userData.delay = (idx % 15) * 0.04;
      toppingsGroup.add(mesh);
      toppingItems.push(mesh);
    };

    if (recipeKey === "sorrento") {
      // Перепелиные яйца (8 половинок — точно как на реальной фотке Сорренто!)
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + 0.25;
        const r = 0.72 + (i % 2) * 0.2;
        addPiece(makeQuailEgg(), Math.cos(a) * r, 0.135, Math.sin(a) * r, i, a + 0.4, 0.08);
      }
      // Сочные половинки черри срезом вверх
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2 + 0.55;
        const r = 0.3 + (i % 3) * 0.33;
        addPiece(makeCherryHalf(), Math.cos(a) * r, 0.165, Math.sin(a) * r, i + 3, rng() * 6, 0.22);
      }
      // Настоящие ломтики шампиньонов
      for (let i = 0; i < 11; i++) {
        const a = (i / 11) * Math.PI * 2 + 0.15;
        const r = 0.24 + rng() * 0.82;
        addPiece(new THREE.Mesh(mushGeo, matMush), Math.cos(a) * r, 0.145, Math.sin(a) * r, i + 1, rng() * 6, 0.12);
      }
      // Натуральная изогнутая руккола + глянцевые капли песто
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * Math.PI * 2 + rng() * 0.22;
        const r = 0.14 + rng() * 0.88;
        const leaf = makeCurvedArugulaLeaf();
        leaf.rotation.z = rng() * Math.PI * 2;
        addPiece(leaf, Math.cos(a) * r, 0.175 + rng() * 0.02, Math.sin(a) * r, i + 5, undefined, 0.16);
      }
      for (let i = 0; i < 12; i++) {
        const a = rng() * Math.PI * 2;
        const r = 0.18 + rng() * 0.85;
        const drop = new THREE.Mesh(new THREE.SphereGeometry(0.042, 12, 8), matPesto);
        drop.scale.set(1.2, 0.2, 1.0);
        addPiece(drop, Math.cos(a) * r, 0.126, Math.sin(a) * r, i + 8);
      }
    } else if (recipeKey === "pepperoni") {
      // 16 чашеобразных хрустящих ломтиков пепперони
      for (let i = 0; i < 11; i++) {
        const a = (i / 11) * Math.PI * 2;
        addPiece(new THREE.Mesh(pepCupGeo, matPep), Math.cos(a) * 0.86, 0.122, Math.sin(a) * 0.86, i, rng() * 6, 0.1);
      }
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + 0.35;
        addPiece(new THREE.Mesh(pepCupGeo, matPep), Math.cos(a) * 0.36, 0.126, Math.sin(a) * 0.36, i + 5, rng() * 6, 0.1);
      }
      // Кольца острого халапеньо
      for (let i = 0; i < 11; i++) {
        const a = (i / 11) * Math.PI * 2 + 0.42;
        const r = 0.22 + (i % 3) * 0.35;
        const jal = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.022, 12, 20), matJalapeno);
        jal.rotation.x = Math.PI / 2;
        addPiece(jal, Math.cos(a) * r, 0.15, Math.sin(a) * r, i + 7, rng() * 6, 0.15);
      }
      // Ломтики шампиньонов
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2 + 0.2;
        const r = 0.56 + (i % 2) * 0.28;
        addPiece(new THREE.Mesh(mushGeo, matMush), Math.cos(a) * r, 0.145, Math.sin(a) * r, i + 2, rng() * 6, 0.12);
      }
    } else {
      // 4 Сыра: расплавленные островки чеддера, сливочного сыра и кедровые орешки
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2 + rng() * 0.22;
        const r = 0.18 + rng() * 0.86;
        const ch = new THREE.Mesh(new THREE.SphereGeometry(0.16, 18, 12), matCheddar);
        ch.scale.set(1.28, 0.14, 0.95);
        addPiece(ch, Math.cos(a) * r, 0.126, Math.sin(a) * r, i, rng() * 6);
      }
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2 + 0.35;
        const r = 0.3 + (i % 2) * 0.48;
        const cream = new THREE.Mesh(new THREE.SphereGeometry(0.11, 16, 12), matEggWhite);
        cream.scale.set(1.15, 0.24, 1.0);
        addPiece(cream, Math.cos(a) * r, 0.132, Math.sin(a) * r, i + 4);
      }
      for (let i = 0; i < 28; i++) {
        const a = rng() * Math.PI * 2;
        const r = 0.1 + rng() * 0.96;
        const nut = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 8), matPineNut);
        nut.scale.set(1.65, 0.58, 0.78);
        addPiece(nut, Math.cos(a) * r, 0.145, Math.sin(a) * r, i + 6, rng() * 6);
      }
    }
  }

  /* 5. Тонкий реалистичный пар от горячей пиццы */
  const steamGroup = new THREE.Group();
  const steamTex = makeSteamTexture();
  const steamSprites = [];
  for (let i = 0; i < 8; i++) {
    const smat = new THREE.SpriteMaterial({ map: steamTex, transparent: true, opacity: 0, depthWrite: false });
    const sp = new THREE.Sprite(smat);
    const a = (i / 8) * Math.PI * 2;
    const r = 0.2 + (i % 3) * 0.34;
    sp.position.set(Math.cos(a) * r, 0.3 + (i % 4) * 0.25, Math.sin(a) * r);
    sp.scale.set(0.65, 0.65, 1);
    sp.userData = { baseAngle: a, baseR: r, phase: i * 0.78 };
    steamGroup.add(sp);
    steamSprites.push(sp);
  }
  pizzaRoot.add(steamGroup);

  const state = {
    recipe: "sorrento",
    tier: "40",
    stage: 5,
    stageProgress: 1,
    playingStory: false,
    autoRotate: true,
    inView: true,
    currentScale: TIER_SCALE["40"]
  };

  buildToppings(state.recipe);

  function setStage(stageNum, fromPlay = false) {
    state.stage = Math.max(1, Math.min(5, stageNum));
    state.stageProgress = 0;
    if (!fromPlay) state.playingStory = false;

    const isBaked = state.stage >= 5;
    doughMat.map = isBaked ? bakedCrust.map : rawCrust.map;
    doughMat.bumpMap = isBaked ? bakedCrust.bump : rawCrust.bump;
    doughMat.needsUpdate = true;

    cheeseMat.map = isBaked ? bakedCheesePBR.map : rawCheesePBR.map;
    cheeseMat.bumpMap = isBaked ? bakedCheesePBR.bump : rawCheesePBR.bump;
    cheeseMat.roughnessMap = isBaked ? bakedCheesePBR.roughMap : rawCheesePBR.roughMap;
    cheeseMat.clearcoat = isBaked ? 0.55 : 0.15;
    cheeseMat.needsUpdate = true;

    syncUI();
  }

  function startCookingTour() {
    state.playingStory = true;
    setStage(1, true);
  }

  function setRecipe(recipeKey) {
    if (!RECIPES[recipeKey]) return;
    state.recipe = recipeKey;
    buildToppings(recipeKey);
    if (state.stage >= 4) state.stageProgress = 0;
    syncUI();
  }

  function setTier(tierKey) {
    if (!TIER_SCALE[tierKey]) return;
    state.tier = tierKey;
    syncUI();
  }

  function setCameraPreset(mode) {
    if (mode === "top") {
      camera.position.set(0, 5.2, 0.75);
    } else {
      camera.position.set(0.35, 3.85, 4.15);
    }
    controls.update();
  }

  function syncAutoRotateBtn() {
    const b = document.getElementById("pizza-3d-autorotate");
    if (b) {
      b.setAttribute("aria-pressed", state.autoRotate ? "true" : "false");
      b.classList.toggle("is-active", state.autoRotate);
    }
    controls.autoRotate = state.autoRotate;
  }

  function syncUI() {
    const info = STAGE_INFO[state.stage - 1];
    const rec = RECIPES[state.recipe];
    const tierData = (window.YAPONO_DATA?.meta?.pizzaTiers || []).find((t) => t.key === state.tier) || {
      cm: 40,
      grams: 1000,
      price: 650
    };

    const titleEl = document.getElementById("pizza-3d-stage-title");
    const descEl = document.getElementById("pizza-3d-stage-desc");
    if (titleEl) titleEl.textContent = info.title;
    if (descEl) descEl.textContent = state.stage === 4 ? rec.note : info.desc;

    document.querySelectorAll("[data-3d-step]").forEach((btn) => {
      const s = Number(btn.getAttribute("data-3d-step"));
      btn.classList.toggle("is-active", s === state.stage);
      btn.setAttribute("aria-pressed", s === state.stage ? "true" : "false");
    });

    document.querySelectorAll("[data-3d-recipe]").forEach((btn) => {
      const active = btn.getAttribute("data-3d-recipe") === state.recipe;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    });

    document.querySelectorAll("[data-iso-btn]").forEach((btn) => {
      const active = btn.getAttribute("data-iso-btn") === state.tier;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    });

    const readout = document.getElementById("iso-live-readout");
    if (readout) {
      readout.textContent = `${rec.name}: диаметр ${tierData.cm} см, вес ${tierData.grams} г, цена ${tierData.price} \u20BD`;
    }

    const playBtn = document.getElementById("pizza-3d-play-btn");
    if (playBtn) {
      playBtn.textContent = state.playingStory ? "Идёт сборка…" : "Показать приготовление";
    }

    const addBtn = document.getElementById("iso-pick-pizza-btn");
    if (addBtn) {
      const available = window.YAPONO_DATA?.pizzas?.some((dish) => dish.id === rec.id);
      addBtn.disabled = !available;
      addBtn.textContent = available
        ? `Добавить ${rec.name.replace("Пицца ", "")} ${tierData.cm} см за ${tierData.price} \u20BD`
        : "Временно нет";
    }
    syncAutoRotateBtn();
  }

  document.querySelectorAll("[data-3d-step]").forEach((btn) => {
    btn.addEventListener("click", () => setStage(Number(btn.getAttribute("data-3d-step"))));
  });
  document.querySelectorAll("[data-3d-recipe]").forEach((btn) => {
    btn.addEventListener("click", () => setRecipe(btn.getAttribute("data-3d-recipe")));
  });
  document.querySelectorAll("[data-iso-btn]").forEach((btn) => {
    btn.addEventListener("click", () => setTier(btn.getAttribute("data-iso-btn")));
  });
  document.getElementById("pizza-3d-play-btn")?.addEventListener("click", startCookingTour);
  document.getElementById("pizza-3d-cam-top")?.addEventListener("click", () => setCameraPreset("top"));
  document.getElementById("pizza-3d-cam-angle")?.addEventListener("click", () => setCameraPreset("angle"));
  document.getElementById("pizza-3d-autorotate")?.addEventListener("click", () => {
    state.autoRotate = !state.autoRotate;
    syncAutoRotateBtn();
  });

  document.getElementById("iso-pick-pizza-btn")?.addEventListener("click", () => {
    const rec = RECIPES[state.recipe];
    if (typeof window.YAPONO_ADD_PIZZA === "function") {
      window.YAPONO_ADD_PIZZA(rec.id, state.tier);
    }
  });

  const ro = new ResizeObserver((entries) => {
    const rect = entries[0]?.contentRect;
    if (!rect || rect.width < 10 || rect.height < 10) return;
    camera.aspect = rect.width / rect.height;
    camera.updateProjectionMatrix();
    renderer.setSize(rect.width, rect.height, false);
  });
  ro.observe(container);

  const io = new IntersectionObserver(
    (entries) => {
      state.inView = entries[0]?.isIntersecting !== false;
    },
    { threshold: 0.05 }
  );
  io.observe(container);

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reducedMotion) state.autoRotate = false;

  syncUI();

  let lastTime = performance.now();
  function animate(now) {
    requestAnimationFrame(animate);
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    if (!state.inView) return;

    if (state.stageProgress < 1) {
      state.stageProgress = Math.min(1, state.stageProgress + dt * (reducedMotion ? 10 : 1.15));
    } else if (state.playingStory) {
      if (state.stage < 5) {
        setStage(state.stage + 1, true);
      } else {
        state.playingStory = false;
        syncUI();
      }
    }

    const p = 1 - Math.pow(1 - state.stageProgress, 3);
    const targetScale = TIER_SCALE[state.tier] || 1;
    state.currentScale += (targetScale - state.currentScale) * Math.min(1, dt * 8);
    pizzaRoot.scale.setScalar(state.currentScale);

    doughGroup.visible = true;
    const dScale = state.stage === 1 ? 0.58 + 0.42 * p : 1;
    doughGroup.scale.set(dScale, 0.72 + 0.28 * dScale, dScale);

    sauceMesh.visible = state.stage >= 2;
    const sScale = state.stage === 2 ? Math.max(0.02, p) : 1;
    sauceMesh.scale.set(sScale, 1, sScale);

    cheeseGroup.visible = state.stage >= 3;
    const chScale = state.stage === 3 ? Math.max(0.02, p) : 1;
    cheeseLayer.scale.set(chScale, chScale, 1);

    toppingsGroup.visible = state.stage >= 4;
    if (toppingsGroup.visible) {
      toppingItems.forEach((item) => {
        if (state.stage === 4) {
          const lp = Math.max(0, Math.min(1, (state.stageProgress - item.userData.delay) * 2.4));
          const e = 1 - Math.pow(1 - lp, 3);
          item.position.y = item.userData.targetY + (1 - e) * 1.4;
          item.visible = lp > 0.01;
        } else {
          item.position.y = item.userData.targetY;
          item.visible = true;
        }
      });
    }

    const heat = state.stage >= 5 ? (state.stage === 5 ? p : 1) : 0;
    ovenGlow.intensity = heat * (2.2 + Math.sin(now * 0.005) * 0.3);

    steamGroup.visible = state.stage >= 5 && !reducedMotion;
    if (steamGroup.visible) {
      const tSec = now * 0.00048;
      steamSprites.forEach((sp) => {
        const cycle = (tSec + sp.userData.phase) % 1;
        sp.position.y = 0.22 + cycle * 1.25;
        sp.position.x = Math.cos(sp.userData.baseAngle + cycle * 0.8) * sp.userData.baseR;
        sp.position.z = Math.sin(sp.userData.baseAngle + cycle * 0.8) * sp.userData.baseR;
        const fade = Math.sin(cycle * Math.PI);
        sp.material.opacity = fade * 0.25 * heat;
        const sz = 0.5 + cycle * 0.65;
        sp.scale.set(sz, sz, 1);
      });
    }

    controls.update();
    renderer.render(scene, camera);
  }

  requestAnimationFrame(animate);
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initPizza3D);
} else {
  initPizza3D();
}
