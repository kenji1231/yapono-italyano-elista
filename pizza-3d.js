/* Интерактивная 3D-пицца «Японо-Итальяно» на Three.js
 * Вращение 360° (мышь и палец), 5 этапов приготовления, 3 реальных рецепта (Сорренто, Пепперони, 4 Сыра)
 * и масштабирование диаметра 30 / 35 / 40 / 50 см на деревянной лопате */

import * as THREE from "./assets/vendor/three.module.js";
import { OrbitControls } from "./assets/vendor/OrbitControls.js";

const STAGE_INFO = [
  {
    step: 1,
    short: "1. Тесто",
    title: "Этап 1 из 5: ручная раскатка теста и воздушный бортик",
    desc: "Вытягиваем тесто вручную без скалки, чтобы сохранить пузырьки воздуха в бортике."
  },
  {
    step: 2,
    short: "2. Соус",
    title: "Этап 2 из 5: соус по спирали от центра к краю",
    desc: "Наносим протёртые томаты или сливочный соус ровным слоем до самой кромки бортика."
  },
  {
    step: 3,
    short: "3. Моцарелла",
    title: "Этап 3 из 5: щедрая подушка из моцареллы",
    desc: "Выкладываем сливочную моцареллу так, чтобы сыр расплавился единым тянущимся слоем."
  },
  {
    step: 4,
    short: "4. Начинка",
    title: "Этап 4 из 5: раскладка свежей начинки по рецепту",
    desc: "Добавляем ингредиенты выбранной пиццы равномерно, чтобы начинка была в каждом куске."
  },
  {
    step: 5,
    short: "5. Печь 340 °C",
    title: "Этап 5 из 5: запекание на камне при 340 °C",
    desc: "Бортик подрумянивается с лёгким леопардовым подпалом, сыр пузырится, и пицца уходит в термосумку."
  }
];

const RECIPES = {
  sorrento: {
    id: "pz-sorrento",
    name: "Пицца «Сорренто»",
    sauceColor: 0xb83024,
    note: "Соус фреш, моцарелла, шампиньоны, черри, перепелиные яйца, свежая руккола и песто"
  },
  pepperoni: {
    id: "pz-pepperoni",
    name: "Пицца «Пепперони»",
    sauceColor: 0xa62117,
    note: "Красный соус, моцарелла, острая колбаса пепперони, шампиньоны и перец халапеньо"
  },
  fourcheese: {
    id: "pz-4cheese",
    name: "Пицца «4 Сыра»",
    sauceColor: 0xd9a85b,
    note: "Моцарелла, чеддер, сливочный сыр, пармезан и обжаренные кедровые орешки"
  }
};

const TIER_SCALE = { "30": 0.78, "35": 0.89, "40": 1.0, "50": 1.18 };

/* Детерминированный генератор псевдослучайных чисел (чтобы начинка ложилась красиво и ровно) */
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

/* Процедурные PBR-текстуры на Canvas */
function makeDoughTexture(bakedAmount) {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext("2d");
  const rng = mulberry32(101);

  // База теста: от светлого сырого к золотистому печёному
  const r = Math.round(236 - bakedAmount * 42);
  const g = Math.round(216 - bakedAmount * 76);
  const b = Math.round(179 - bakedAmount * 96);
  ctx.fillStyle = `rgb(${r},${g},${b})`;
  ctx.fillRect(0, 0, 512, 512);

  // Зерно муки и фактура теста
  for (let i = 0; i < 1400; i++) {
    const x = rng() * 512;
    const y = rng() * 512;
    const rad = 1 + rng() * 5;
    ctx.fillStyle = rng() > 0.5
      ? `rgba(255,248,235,${0.08 + rng() * 0.12})`
      : `rgba(140,95,48,${0.05 + bakedAmount * 0.14})`;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  // Пузыри и леопардовый подпал в печи
  if (bakedAmount > 0.1) {
    for (let i = 0; i < 65; i++) {
      const x = rng() * 512;
      const y = rng() * 512;
      const rad = 5 + rng() * 16;
      const grd = ctx.createRadialGradient(x, y, 1, x, y, rad);
      grd.addColorStop(0, `rgba(58,28,12,${0.48 * bakedAmount})`);
      grd.addColorStop(0.6, `rgba(138,72,26,${0.26 * bakedAmount})`);
      grd.addColorStop(1, "rgba(138,72,26,0)");
      ctx.fillStyle = grd;
      ctx.beginPath();
      ctx.arc(x, y, rad, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeWoodTexture() {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#b58654";
  ctx.fillRect(0, 0, 512, 512);
  const rng = mulberry32(42);
  for (let y = 0; y < 512; y += 2) {
    const shade = Math.round(150 + Math.sin(y * 0.05) * 18 + (rng() - 0.5) * 14);
    ctx.fillStyle = `rgba(${shade}, ${Math.round(shade * 0.68)}, ${Math.round(shade * 0.38)}, 0.42)`;
    ctx.fillRect(0, y, 512, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makePepperoniTexture() {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#9e2519";
  ctx.fillRect(0, 0, 128, 128);
  const rng = mulberry32(77);
  for (let i = 0; i < 65; i++) {
    ctx.fillStyle = rng() > 0.35 ? "rgba(246,214,195,0.65)" : "rgba(95,18,12,0.5)";
    ctx.beginPath();
    ctx.arc(rng() * 128, rng() * 128, 1.5 + rng() * 3.5, 0, Math.PI * 2);
    ctx.fill();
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
  g.addColorStop(0, "rgba(255,248,238,0.42)");
  g.addColorStop(0.55, "rgba(255,245,232,0.14)");
  g.addColorStop(1, "rgba(255,245,232,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  return tex;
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
  renderer.toneMappingExposure = 1.08;
  renderer.domElement.className = "pizza-3d-canvas";
  renderer.domElement.setAttribute(
    "aria-label",
    "Интерактивная 3D-модель пиццы Японо-Итальяно: вращайте мышкой или пальцем"
  );
  container.innerHTML = "";
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();

  const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 40);
  camera.position.set(0, 4.15, 4.35);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.065;
  controls.enablePan = false;
  controls.minDistance = 2.9;
  controls.maxDistance = 8.0;
  controls.minPolarAngle = 0.16;
  controls.maxPolarAngle = Math.PI * 0.46;
  controls.target.set(0, 0.16, 0);
  controls.autoRotate = true;
  controls.autoRotateSpeed = 0.85;

  // Отключаем автовращение, когда пользователь сам крутит пиццу
  controls.addEventListener("start", () => {
    state.autoRotate = false;
    syncAutoRotateBtn();
  });

  /* Тёплое студийное освещение + свет каменной печи */
  const hemi = new THREE.HemisphereLight(0xfff6e8, 0x4b3526, 1.05);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight(0xfff1dc, 1.75);
  keyLight.position.set(4.2, 7.2, 3.6);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.near = 1;
  keyLight.shadow.camera.far = 18;
  keyLight.shadow.camera.left = -4;
  keyLight.shadow.camera.right = 4;
  keyLight.shadow.camera.top = 4;
  keyLight.shadow.camera.bottom = -4;
  keyLight.shadow.bias = -0.0005;
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0xf6c992, 0.75);
  rimLight.position.set(-4.5, 3.5, -4.0);
  scene.add(rimLight);

  const ovenGlow = new THREE.PointLight(0xff6b26, 0, 9, 1.4);
  ovenGlow.position.set(-2.2, 1.5, -1.6);
  scene.add(ovenGlow);

  /* Основание: тёмный каменный под печи + деревянная лопата */
  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0x2c2420,
    roughness: 0.92,
    metalness: 0.04
  });
  const stoneDeck = new THREE.Mesh(new THREE.CylinderGeometry(3.3, 3.45, 0.22, 48), stoneMat);
  stoneDeck.position.y = -0.22;
  stoneDeck.receiveShadow = true;
  scene.add(stoneDeck);

  const woodTex = makeWoodTexture();
  const woodMat = new THREE.MeshStandardMaterial({
    map: woodTex,
    roughness: 0.68,
    metalness: 0.02
  });

  const peelGroup = new THREE.Group();
  const peelPaddle = new THREE.Mesh(new THREE.CylinderGeometry(1.98, 2.02, 0.08, 48), woodMat);
  peelPaddle.position.y = -0.04;
  peelPaddle.receiveShadow = true;
  peelPaddle.castShadow = true;
  peelGroup.add(peelPaddle);

  const peelHandle = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.075, 1.55), woodMat);
  peelHandle.position.set(0, -0.04, 2.48);
  peelHandle.castShadow = true;
  peelHandle.receiveShadow = true;
  peelGroup.add(peelHandle);
  scene.add(peelGroup);

  /* Группа самой пиццы (масштабируется под 30 / 35 / 40 / 50 см) */
  const pizzaRoot = new THREE.Group();
  scene.add(pizzaRoot);

  /* 1. Тесто + рельефный ручной бортик */
  const rawDoughTex = makeDoughTexture(0.08);
  const bakedDoughTex = makeDoughTexture(0.95);
  const doughMat = new THREE.MeshStandardMaterial({
    map: bakedDoughTex,
    roughness: 0.84,
    metalness: 0.02
  });

  const doughGroup = new THREE.Group();
  const baseDisc = new THREE.Mesh(new THREE.CylinderGeometry(1.48, 1.5, 0.09, 56), doughMat);
  baseDisc.position.y = 0.045;
  baseDisc.castShadow = true;
  baseDisc.receiveShadow = true;
  doughGroup.add(baseDisc);

  const crustGeo = new THREE.TorusGeometry(1.44, 0.165, 22, 72);
  // Живая ручная неровность бортика
  const posAttr = crustGeo.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vy = posAttr.getY(i);
    const vz = posAttr.getZ(i);
    const angle = Math.atan2(vy, vx);
    const wobble = 1 + 0.045 * Math.sin(angle * 7) + 0.03 * Math.cos(angle * 11);
    posAttr.setXYZ(i, vx * wobble, vy * wobble, vz * (1 + 0.08 * Math.sin(angle * 5)));
  }
  crustGeo.computeVertexNormals();
  const crustMesh = new THREE.Mesh(crustGeo, doughMat);
  crustMesh.rotation.x = Math.PI / 2;
  crustMesh.position.y = 0.12;
  crustMesh.scale.set(1, 1, 0.72);
  crustMesh.castShadow = true;
  crustMesh.receiveShadow = true;
  doughGroup.add(crustMesh);
  pizzaRoot.add(doughGroup);

  /* 2. Томатный / сливочный соус */
  const sauceMat = new THREE.MeshStandardMaterial({
    color: RECIPES.sorrento.sauceColor,
    roughness: 0.32,
    metalness: 0.05
  });
  const sauceMesh = new THREE.Mesh(new THREE.CylinderGeometry(1.31, 1.32, 0.025, 48), sauceMat);
  sauceMesh.position.y = 0.1;
  sauceMesh.receiveShadow = true;
  pizzaRoot.add(sauceMesh);

  /* 3. Моцарелла (основа + органичные расплавленные островки) */
  const cheeseGroup = new THREE.Group();
  const cheeseMat = new THREE.MeshStandardMaterial({
    color: 0xf8ebd0,
    roughness: 0.4,
    metalness: 0.02
  });
  const cheeseBase = new THREE.Mesh(new THREE.CylinderGeometry(1.24, 1.26, 0.03, 48), cheeseMat);
  cheeseBase.position.y = 0.125;
  cheeseBase.receiveShadow = true;
  cheeseGroup.add(cheeseBase);

  const cheesePuddles = [];
  const rngC = mulberry32(202);
  for (let i = 0; i < 20; i++) {
    const ang = (i / 20) * Math.PI * 2 + rngC() * 0.3;
    const rad = 0.22 + rngC() * 0.92;
    const s = 0.14 + rngC() * 0.13;
    const puddle = new THREE.Mesh(new THREE.SphereGeometry(s, 16, 12), cheeseMat);
    puddle.scale.set(1.2, 0.22, 1.0);
    puddle.position.set(Math.cos(ang) * rad, 0.135, Math.sin(ang) * rad);
    puddle.rotation.y = rngC() * Math.PI;
    puddle.userData.targetY = 0.135;
    puddle.userData.delay = i * 0.035;
    cheeseGroup.add(puddle);
    cheesePuddles.push(puddle);
  }
  pizzaRoot.add(cheeseGroup);

  /* 4. Начинки (динамически пересобираются под выбранный рецепт) */
  const toppingsGroup = new THREE.Group();
  pizzaRoot.add(toppingsGroup);
  let toppingItems = [];

  const pepTex = makePepperoniTexture();
  const matPep = new THREE.MeshStandardMaterial({ map: pepTex, roughness: 0.45 });
  const matMush = new THREE.MeshStandardMaterial({ color: 0xcab9a3, roughness: 0.72 });
  const matMushGill = new THREE.MeshStandardMaterial({ color: 0x5c4637, roughness: 0.85 });
  const matCherry = new THREE.MeshStandardMaterial({ color: 0xd62d20, roughness: 0.28 });
  const matEggWhite = new THREE.MeshStandardMaterial({ color: 0xfbf7ef, roughness: 0.35 });
  const matEggYolk = new THREE.MeshStandardMaterial({ color: 0xf0a623, roughness: 0.32 });
  const matLeaf = new THREE.MeshStandardMaterial({ color: 0x3b7a38, roughness: 0.58, side: THREE.DoubleSide });
  const matPesto = new THREE.MeshStandardMaterial({ color: 0x2e6b29, roughness: 0.22 });
  const matJalapeno = new THREE.MeshStandardMaterial({ color: 0x458b32, roughness: 0.36 });
  const matCheddar = new THREE.MeshStandardMaterial({ color: 0xf0ad38, roughness: 0.36 });
  const matPineNut = new THREE.MeshStandardMaterial({ color: 0xdcb478, roughness: 0.52 });

  function makeMushroom() {
    const g = new THREE.Group();
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.035, 14, 1, false, 0, Math.PI), matMush);
    cap.position.z = -0.02;
    const stem = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.032, 0.1), matMushGill);
    stem.position.z = 0.04;
    g.add(cap, stem);
    return g;
  }

  function makeQuailEgg() {
    const g = new THREE.Group();
    const white = new THREE.Mesh(new THREE.SphereGeometry(0.125, 16, 12), matEggWhite);
    white.scale.set(1.18, 0.36, 0.92);
    const yolk = new THREE.Mesh(new THREE.SphereGeometry(0.068, 14, 10), matEggYolk);
    yolk.scale.set(1, 0.55, 1);
    yolk.position.y = 0.028;
    g.add(white, yolk);
    return g;
  }

  function makeArugulaLeaf() {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.quadraticCurveTo(0.08, 0.06, 0.04, 0.16);
    shape.quadraticCurveTo(0.11, 0.22, 0.02, 0.31);
    shape.quadraticCurveTo(0, 0.35, -0.02, 0.31);
    shape.quadraticCurveTo(-0.11, 0.22, -0.04, 0.16);
    shape.quadraticCurveTo(-0.08, 0.06, 0, 0);
    const geo = new THREE.ShapeGeometry(shape, 8);
    const mesh = new THREE.Mesh(geo, matLeaf);
    mesh.rotation.x = -Math.PI / 2 + 0.18;
    return mesh;
  }

  function buildToppings(recipeKey) {
    while (toppingsGroup.children.length) {
      toppingsGroup.remove(toppingsGroup.children[0]);
    }
    toppingItems = [];
    const rng = mulberry32(recipeKey === "sorrento" ? 301 : recipeKey === "pepperoni" ? 401 : 501);
    const recipe = RECIPES[recipeKey] || RECIPES.sorrento;
    sauceMat.color.setHex(recipe.sauceColor);

    const addPiece = (mesh, x, y, z, idx, rotY) => {
      mesh.position.set(x, y, z);
      if (rotY !== undefined) mesh.rotation.y = rotY;
      mesh.traverse((o) => {
        if (o.isMesh) {
          o.castShadow = true;
          o.receiveShadow = true;
        }
      });
      mesh.userData.targetY = y;
      mesh.userData.delay = (idx % 14) * 0.045;
      toppingsGroup.add(mesh);
      toppingItems.push(mesh);
    };

    if (recipeKey === "sorrento") {
      // Перепелиные яйца (8 половинок по кругу — визитная карточка Сорренто!)
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + 0.2;
        const r = 0.78 + (i % 2) * 0.16;
        addPiece(makeQuailEgg(), Math.cos(a) * r, 0.165, Math.sin(a) * r, i, a);
      }
      // Помидоры черри
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2 + 0.5;
        const r = 0.34 + (i % 3) * 0.32;
        const cherry = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), matCherry);
        cherry.scale.y = 0.72;
        addPiece(cherry, Math.cos(a) * r, 0.155, Math.sin(a) * r, i + 4, rng() * 6);
      }
      // Шампиньоны
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2 + 0.12;
        const r = 0.28 + rng() * 0.78;
        addPiece(makeMushroom(), Math.cos(a) * r, 0.16, Math.sin(a) * r, i + 2, rng() * 6);
      }
      // Листья свежей рукколы + капли песто
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2 + rng() * 0.25;
        const r = 0.15 + rng() * 0.85;
        const leaf = makeArugulaLeaf();
        leaf.rotation.z = rng() * Math.PI * 2;
        addPiece(leaf, Math.cos(a) * r, 0.215, Math.sin(a) * r, i + 6);
      }
      for (let i = 0; i < 10; i++) {
        const a = rng() * Math.PI * 2;
        const r = 0.2 + rng() * 0.85;
        const drop = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.055, 0.015, 10), matPesto);
        addPiece(drop, Math.cos(a) * r, 0.155, Math.sin(a) * r, i + 8);
      }
    } else if (recipeKey === "pepperoni") {
      // 15 ломтиков пепперони (внешнее + внутреннее кольцо)
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        const pep = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.2, 0.028, 22), matPep);
        addPiece(pep, Math.cos(a) * 0.88, 0.158, Math.sin(a) * 0.88, i, rng() * 6);
      }
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + 0.3;
        const pep = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.2, 0.028, 22), matPep);
        addPiece(pep, Math.cos(a) * 0.38, 0.165, Math.sin(a) * 0.38, i + 6, rng() * 6);
      }
      // Кольца острого халапеньо
      for (let i = 0; i < 11; i++) {
        const a = (i / 11) * Math.PI * 2 + 0.4;
        const r = 0.25 + (i % 3) * 0.34;
        const jal = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.026, 10, 18), matJalapeno);
        jal.rotation.x = Math.PI / 2;
        addPiece(jal, Math.cos(a) * r, 0.185, Math.sin(a) * r, i + 8);
      }
      // Шампиньоны
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + 0.25;
        const r = 0.62 + (i % 2) * 0.22;
        addPiece(makeMushroom(), Math.cos(a) * r, 0.165, Math.sin(a) * r, i + 3, rng() * 6);
      }
    } else {
      // 4 Сыра: островки чеддера, сливочного сыра и кедровые орешки
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2 + rng() * 0.2;
        const r = 0.2 + rng() * 0.88;
        const ch = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 12), matCheddar);
        ch.scale.set(1.25, 0.2, 0.95);
        addPiece(ch, Math.cos(a) * r, 0.155, Math.sin(a) * r, i, rng() * 6);
      }
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2 + 0.35;
        const r = 0.32 + (i % 2) * 0.5;
        const cream = new THREE.Mesh(new THREE.SphereGeometry(0.12, 14, 10), matEggWhite);
        cream.scale.set(1.1, 0.35, 1.1);
        addPiece(cream, Math.cos(a) * r, 0.165, Math.sin(a) * r, i + 4);
      }
      for (let i = 0; i < 24; i++) {
        const a = rng() * Math.PI * 2;
        const r = 0.12 + rng() * 0.98;
        const nut = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), matPineNut);
        nut.scale.set(1.6, 0.65, 0.8);
        addPiece(nut, Math.cos(a) * r, 0.175, Math.sin(a) * r, i + 7, rng() * 6);
      }
    }
  }

  /* 5. Лёгкий пар от горячей пиццы из печи */
  const steamGroup = new THREE.Group();
  const steamTex = makeSteamTexture();
  const steamSprites = [];
  for (let i = 0; i < 9; i++) {
    const smat = new THREE.SpriteMaterial({ map: steamTex, transparent: true, opacity: 0, depthWrite: false });
    const sp = new THREE.Sprite(smat);
    const a = (i / 9) * Math.PI * 2;
    const r = 0.22 + (i % 3) * 0.36;
    sp.position.set(Math.cos(a) * r, 0.35 + (i % 4) * 0.28, Math.sin(a) * r);
    sp.scale.set(0.75, 0.75, 1);
    sp.userData = { baseAngle: a, baseR: r, phase: i * 0.72 };
    steamGroup.add(sp);
    steamSprites.push(sp);
  }
  pizzaRoot.add(steamGroup);

  /* Состояние 3D-студии */
  const state = {
    recipe: "sorrento",
    tier: "40",
    stage: 5, // 1..5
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

    // Текстура теста: сырая на шагах 1-4, румяная печёная на шаге 5
    doughMat.map = state.stage >= 5 ? bakedDoughTex : rawDoughTex;
    doughMat.needsUpdate = true;
    cheeseMat.color.setHex(state.stage >= 5 ? 0xf6e3b4 : 0xfbf5e6);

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
    if (state.stage >= 4) {
      state.stageProgress = 0;
    }
    syncUI();
  }

  function setTier(tierKey) {
    if (!TIER_SCALE[tierKey]) return;
    state.tier = tierKey;
    syncUI();
  }

  function setCameraPreset(mode) {
    if (mode === "top") {
      camera.position.set(0, 5.4, 0.85);
    } else {
      camera.position.set(0, 3.9, 4.45);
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
      addBtn.textContent = `Добавить ${rec.name.replace("Пицца ", "")} ${tierData.cm} см за ${tierData.price} \u20BD`;
    }
    syncAutoRotateBtn();
  }

  /* Привязка кнопок интерфейса */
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

  // Добавление прямо из 3D-печи в реальную корзину сайта!
  const addFrom3dBtn = document.getElementById("iso-pick-pizza-btn");
  if (addFrom3dBtn) {
    addFrom3dBtn.addEventListener("click", () => {
      const rec = RECIPES[state.recipe];
      if (typeof window.YAPONO_ADD_PIZZA === "function") {
        window.YAPONO_ADD_PIZZA(rec.id, state.tier);
      }
    });
  }

  /* Адаптивный ресайз и экономия батареи вне экрана */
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

  /* Главный цикл анимации */
  let lastTime = performance.now();
  function animate(now) {
    requestAnimationFrame(animate);
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;

    if (!state.inView) return;

    // Плавный прогресс текущего этапа приготовления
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

    const p = 1 - Math.pow(1 - state.stageProgress, 3); // ease-out cubic

    // Масштаб пиццы по выбранному диаметру 30-50 см
    const targetScale = TIER_SCALE[state.tier] || 1;
    state.currentScale += (targetScale - state.currentScale) * Math.min(1, dt * 8);
    pizzaRoot.scale.setScalar(state.currentScale);

    // 1. Тесто
    doughGroup.visible = true;
    const doughScale = state.stage === 1 ? 0.55 + 0.45 * p : 1;
    doughGroup.scale.set(doughScale, 0.7 + 0.3 * doughScale, doughScale);

    // 2. Соус
    sauceMesh.visible = state.stage >= 2;
    const sauceScale = state.stage === 2 ? Math.max(0.02, p) : 1;
    sauceMesh.scale.set(sauceScale, 1, sauceScale);

    // 3. Моцарелла
    cheeseGroup.visible = state.stage >= 3;
    const chBaseS = state.stage === 3 ? Math.max(0.02, p) : 1;
    cheeseBase.scale.set(chBaseS, 1, chBaseS);
    cheesePuddles.forEach((pd) => {
      if (state.stage === 3) {
        const lp = Math.max(0, Math.min(1, (state.stageProgress - pd.userData.delay) * 2.2));
        const e = 1 - Math.pow(1 - lp, 3);
        pd.position.y = pd.userData.targetY + (1 - e) * 1.15;
        pd.scale.set(1.2 * e, 0.22 * e, 1.0 * e);
      } else {
        pd.position.y = pd.userData.targetY;
        pd.scale.set(1.2, 0.22, 1.0);
      }
    });

    // 4. Начинка (плавное падение ингредиентов на сыр)
    toppingsGroup.visible = state.stage >= 4;
    if (toppingsGroup.visible) {
      toppingItems.forEach((item) => {
        if (state.stage === 4) {
          const lp = Math.max(0, Math.min(1, (state.stageProgress - item.userData.delay) * 2.4));
          const e = 1 - Math.pow(1 - lp, 3);
          item.position.y = item.userData.targetY + (1 - e) * 1.45;
          item.visible = lp > 0.01;
        } else {
          item.position.y = item.userData.targetY;
          item.visible = true;
        }
      });
    }

    // 5. Печь 340 °C: тёплое пламя и пар
    const heat = state.stage >= 5 ? (state.stage === 5 ? p : 1) : 0;
    ovenGlow.intensity = heat * (2.6 + Math.sin(now * 0.005) * 0.35);

    steamGroup.visible = state.stage >= 5 && !reducedMotion;
    if (steamGroup.visible) {
      const tSec = now * 0.00055;
      steamSprites.forEach((sp) => {
        const cycle = (tSec + sp.userData.phase) % 1;
        sp.position.y = 0.24 + cycle * 1.35;
        sp.position.x = Math.cos(sp.userData.baseAngle + cycle * 0.9) * sp.userData.baseR;
        sp.position.z = Math.sin(sp.userData.baseAngle + cycle * 0.9) * sp.userData.baseR;
        const fade = Math.sin(cycle * Math.PI);
        sp.material.opacity = fade * 0.34 * heat;
        const sz = 0.55 + cycle * 0.65;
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
