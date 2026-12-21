import { writeFileSync } from "node:fs";
import { join } from "node:path";
import * as k from "../../../../config/plugins/anatomy/skills/anatomy/kit/iso-kit.mjs";

const PROJ = "C:/Users/Admin/.gemini/antigravity/scratch/yapono-italyano-elista";
const WIDTH = 640;
const HEIGHT = 390;

const PLATE = { x: -152, y: -74, w: 304, d: 148, r: 8 };
const PLATE_H = 11;
const FOOT_H = 5;

const OVEN = { x: -138, y: -48, w: 88, d: 92, r: 5 };
const OVEN_H = 54;

const BAG = { x: 62, y: -44, w: 76, d: 84, r: 6 };
const BAG_H = 42;

const POST = [-36, -48];
const POST_TOP = 92;
const DIAL = [-36, -48];
const DIAL_R = 17;
const DIAL_Z = 92;
const DIAL_H = 8;
const DIAL_TOP = DIAL_Z + DIAL_H;

const P = k.fitProjection(
  [
    ...k.boxCorners(PLATE, -PLATE_H - FOOT_H, 0),
    ...k.boxCorners(OVEN, 0, OVEN_H + 14),
    ...k.boxCorners(BAG, 0, BAG_H + 10),
    [DIAL[0], DIAL[1], DIAL_TOP + 4]
  ],
  WIDTH,
  HEIGHT,
  { pad: 24, azimuth: 41 }
);

const at = (pt) => k.iso(pt, P);
const S = (paths, style) => k.solidSvg(paths, style);
const L = (d, style) => k.lineSvg(d, style);
const D = (pts, style) => k.dotsSvg(pts, style);
const byDepth = (pts) =>
  [...pts].sort((a, b) => k.depthOf([a[0], a[1], 0], P) - k.depthOf([b[0], b[1], 0], P));

function benchPlate() {
  const out = [`<path class="iso-halo" d="${k.haloOf(PLATE, -PLATE_H - FOOT_H, PLATE_H, P)}"/>`];
  for (const [x, y] of byDepth(k.corners(PLATE, 22))) {
    out.push(S(k.cylinder(x, y, 7.5, -PLATE_H - FOOT_H, 1.8, P, 24), { tone: "lo" }));
    out.push(S(k.cylinder(x, y, 5.6, -PLATE_H - FOOT_H + 1.8, FOOT_H - 1.8, P, 24), { tone: "mid" }));
  }
  out.push(S(k.slabOf(PLATE, -PLATE_H, PLATE_H, P, 8, 1.5), { tone: "lo" }));
  out.push(L(k.planOutline(k.insetPlan(PLATE, 5), 0, P), { tone: "faint" }));

  const screws = k.corners(PLATE, 11);
  out.push(L(screws.map(([x, y]) => k.ring(x, y, 2.2, 0, P, 16)).join(""), { tone: "lo" }));
  out.push(D(screws.map(([x, y]) => at([x, y, 0])), { size: 0.55 }));

  // Front calibration ruler strip (30 - 50 cm scale)
  const strip = { x: -124, y: PLATE.y + PLATE.d - 16, w: 248, d: 8, r: 1.2 };
  out.push(S(k.slabOf(strip, 0, 0.8, P, 3), { tone: "mid", crease: "none" }));
  const ticks = k.topTicks(strip.x + 6, strip.x + strip.w - 6, 4.6, 5, strip.y + 1, 0.8, [2.2, 4.0], P);
  out.push(L(ticks.minor, { tone: "lo" }), L(ticks.major, { tone: "hi" }));
  out.push(D([at([strip.x + 3, strip.y + 4, 0.8]), at([strip.x + strip.w - 3, strip.y + 4, 0.8])], { size: 0.45 }));

  // Twin steel transfer rails from oven mouth to thermal bag
  for (const ry of [-22, 20]) {
    out.push(S(k.slabOf({ x: -52, y: ry, w: 112, d: 4.5, r: 1 }, 0, 3.2, P, 3, 0.4), { tone: "mid" }));
    out.push(D([-44, -12, 20, 52].map((rx) => at([rx, ry + 2.25, 3.2])), { size: 0.4 }));
  }
  return out.join("");
}

function stoneOven() {
  const out = [];
  // Stone hearth plinth
  out.push(S(k.slabOf(OVEN, 0, 14, P, 6, 1.0), { tone: "mid" }));
  // Baking deck floor extending slightly
  out.push(S(k.slabOf({ x: OVEN.x + 6, y: OVEN.y + 8, w: OVEN.w + 4, d: OVEN.d - 16, r: 3 }, 14, 3, P, 4, 0.4), { tone: "hi" }));
  // Main insulated upper chamber
  const upper = k.insetPlan(OVEN, 1.5);
  out.push(S(k.slabOf(upper, 17, OVEN_H - 17, P, 6, 1.2), { tone: "mid" }));
  out.push(L(k.planOutline(k.insetPlan(upper, 4), OVEN_H, P), { tone: "lo" }));

  // Chimney flue & damper cap on oven roof
  const flue = [OVEN.x + 28, OVEN.y + 26];
  out.push(S(k.cylinder(flue[0], flue[1], 9, OVEN_H, 11, P, 28), { tone: "mid" }));
  out.push(S(k.cylinder(flue[0], flue[1], 11.5, OVEN_H + 11, 2.5, P, 28, 0.5), { tone: "hi" }));
  out.push(L(k.ring(flue[0], flue[1], 6, OVEN_H + 13.5, P, 20), { tone: "lo" }));

  // Front thermostat control pods with knurled dials
  for (const ky of [-26, 24]) {
    const kx = OVEN.x + OVEN.w - 14;
    out.push(S(k.cylinder(kx, ky, 5.2, OVEN_H, 4.2, P, 24), { tone: "hi" }));
    out.push(L(k.knurl(kx, ky, 5.2, OVEN_H, OVEN_H + 4.2, 24, P), { tone: "lo" }));
    out.push(L(k.lineOnTop([kx, ky], [kx + 4.8, ky], OVEN_H + 4.2, P), { tone: "hi" }));
  }

  // Engraved plate on oven roof
  const badge = { x: OVEN.x + 14, y: OVEN.y + 54, w: 46, d: 22, r: 2 };
  out.push(S(k.slabOf(badge, OVEN_H, 1.2, P, 3), { tone: "hi", crease: "none" }));
  out.push(k.faceTextSvg(k.topMatrix([badge.x + 23, badge.y + 13], OVEN_H + 1.2, P, "x"), "340 C", { size: 5.2, tone: "hi", anchor: "middle" }));
  return out.join("");
}

function gaugeTower() {
  const out = [];
  const base = { x: POST[0] - 11, y: POST[1] - 11, w: 22, d: 22, r: 3 };
  out.push(S(k.slabOf(base, 0, 8, P, 4, 0.6), { tone: "mid" }));
  out.push(D(k.corners(base, 4).map(([x, y]) => at([x, y, 8])), { size: 0.42 }));
  out.push(S(k.cylinder(POST[0], POST[1], 3.4, 8, POST_TOP - 8, P, 22), { tone: "mid", crease: "none" }));
  out.push(L([32, 58, 78].map((z) => k.sideArc(POST[0], POST[1], 3.4, z, P, 14)).join(""), { tone: "faint" }));

  // Weight & thermal dial head
  out.push(S(k.cylinder(DIAL[0], DIAL[1], DIAL_R, DIAL_Z, DIAL_H, P, 48, 0.8), { tone: "hi", crease: "lo" }));
  out.push(L(k.knurl(DIAL[0], DIAL[1], DIAL_R, DIAL_TOP - 3, DIAL_TOP, 64, P, 0.3), { tone: "lo" }));
  out.push(L(k.ring(DIAL[0], DIAL[1], DIAL_R - 2.2, DIAL_TOP, P, 48), { tone: "lo" }));
  const rTicks = k.radialTicks(DIAL[0], DIAL[1], DIAL_R - 2.8, 40, 5, DIAL_TOP, [1.3, 2.8], P);
  out.push(L(rTicks.minor, { tone: "lo" }), L(rTicks.major, { tone: "mid" }));
  out.push(L(k.ring(DIAL[0], DIAL[1], 1.6, DIAL_TOP, P, 16), { tone: "hi" }));
  out.push(k.faceTextSvg(k.topMatrix([DIAL[0], DIAL[1] + 8], DIAL_TOP, P, "x"), "KG", { size: 3.4, tone: "lo", anchor: "middle" }));
  return out.join("");
}

function peelCarriage(radius) {
  const out = [];
  const tray = { x: -34, y: -30, w: 68, d: 60, r: 5 };
  out.push(S(k.slabOf(tray, 3.4, 3.6, P, 4, 0.5), { tone: "mid" }));
  out.push(L(k.planOutline(k.insetPlan(tray, 3.2), 7.0, P), { tone: "faint" }));
  // Handle pointing front-left
  out.push(S(k.slabOf({ x: -10, y: 30, w: 12, d: 18, r: 2.5 }, 4.2, 2.6, P, 3, 0.4), { tone: "mid" }));
  out.push(D([at([-4, 43, 6.8])], { size: 0.5 }));

  // Pizza crust + inner topping crown (lit subject!)
  out.push(S(k.cylinder(0, 0, radius, 7.0, 4.2, P, 48, 0.9), { tone: "hi", lit: true }));
  out.push(L(k.ring(0, 0, radius - 3.2, 11.2, P, 40), { tone: "mid" }));
  // 8 slice cuts
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 4;
    const rIn = radius - 3.6;
    out.push(
      L(
        k.lineOnTop(
          [-Math.cos(a) * rIn, -Math.sin(a) * rIn],
          [Math.cos(a) * rIn, Math.sin(a) * rIn],
          11.25,
          P
        ),
        { tone: "lo" }
      )
    );
  }
  // Garnish medallions
  const toppings = [
    [radius * 0.42, 0],
    [-radius * 0.42, 0],
    [0, radius * 0.42],
    [0, -radius * 0.42],
    [radius * 0.28, radius * 0.28],
    [-radius * 0.28, -radius * 0.28]
  ];
  out.push(D(toppings.map(([tx, ty]) => at([tx, ty, 11.3])), { size: 0.85, tone: "hi" }));
  return out.join("");
}

function thermalBag() {
  const out = [];
  // Insulated thermal delivery bag body
  out.push(S(k.slabOf(BAG, 0, 28, P, 6, 1.2), { tone: "mid" }));
  // Bamboo roll box peeking on side dock shelf
  const rollTray = { x: BAG.x + 8, y: BAG.y + 10, w: BAG.w - 16, d: BAG.d - 20, r: 3 };
  out.push(S(k.slabOf(rollTray, 28, 5, P, 4, 0.5), { tone: "hi" }));
  // Padded insulated top lid
  const lid = { x: BAG.x - 1, y: BAG.y - 1, w: BAG.w + 2, d: BAG.d + 2, r: 6 };
  out.push(S(k.slabOf(lid, 33, BAG_H - 33, P, 6, 1.4), { tone: "hi" }));
  out.push(L(k.planOutline(k.insetPlan(lid, 5), BAG_H, P), { tone: "lo" }));

  // Two front latch buckles
  for (const ly of [BAG.y + 20, BAG.y + BAG.d - 26]) {
    out.push(S(k.slabOf({ x: BAG.x - 2.4, y: ly, w: 3, d: 8, r: 1 }, 24, 12, P, 2, 0.3), { tone: "hi" }));
  }
  // Top strap handle
  out.push(S(k.slabOf({ x: BAG.x + 24, y: BAG.y + 24, w: 28, d: 36, r: 3 }, BAG_H, 2.4, P, 4, 0.4), { tone: "mid" }));
  out.push(k.faceTextSvg(k.topMatrix([BAG.x + 38, BAG.y + 43], BAG_H + 2.5, P, "x"), "02:00", { size: 4.8, tone: "hi", anchor: "middle" }));
  return out.join("");
}

const needlePath = (turn) => {
  const angle = turn * Math.PI * 2;
  return k.lineOnTop(
    [DIAL[0] - Math.sin(angle) * 3, DIAL[1] + Math.cos(angle) * 3],
    [DIAL[0] + Math.sin(angle) * (DIAL_R - 3.6), DIAL[1] - Math.cos(angle) * (DIAL_R - 3.6)],
    DIAL_TOP + 0.25,
    P
  );
};

// Prebuild 4 pizza diameters (30, 35, 40, 50 cm -> world radii 16, 19.5, 23, 27.5) and 4 needle paths
const TIERS = [
  { key: "30", radius: 16, shiftX: -14, turn: 0.18 },
  { key: "35", radius: 19.5, shiftX: -5, turn: 0.34 },
  { key: "40", radius: 23, shiftX: 5, turn: 0.54 },
  { key: "50", radius: 27, shiftX: 15, turn: 0.82 }
];

const carriagesSvg = TIERS.map(
  (t, idx) =>
    `<g data-iso-tier="${t.key}" transform="${k.translateAlong(P, [t.shiftX, 0, 0])}"${idx === 2 ? "" : ' style="display:none"'}>${peelCarriage(t.radius)}</g>`
).join("");

const needles = Object.fromEntries(TIERS.map((t) => [t.key, needlePath(t.turn)]));
const shifts = Object.fromEntries(TIERS.map((t) => [t.key, k.translateAlong(P, [t.shiftX, 0, 0])]));

const svg = k.figureSvg({
  width: WIDTH,
  height: HEIGHT,
  label:
    "Интерактивная изометрическая схема кухни Японо-Итальяно: каменная печь 340 градусов слева, калибровочная линейка диаметров пиццы от 30 до 50 сантиметров с весовым индикатором от 500 до 1500 граммов в центре и термосумка ночной доставки до 02:00 справа.",
  body: [
    benchPlate(),
    stoneOven(),
    gaugeTower(),
    `<g data-part="peel-stage">${carriagesSvg}</g>`,
    thermalBag(),
    `<path data-part="iso-needle" class="iso-line" data-tone="lit" data-free="start" d="${needles["40"]}"/>`
  ]
});

const jsPayload = `/* Сгенерировано через Anatomy iso-kit.mjs */
window.YAPONO_ISO = {
  svg: ${JSON.stringify(svg)},
  needles: ${JSON.stringify(needles)},
  shifts: ${JSON.stringify(shifts)}
};
`;

writeFileSync(join(PROJ, "iso-oven.js"), jsPayload, "utf8");
console.log("Wrote iso-oven.js, length:", jsPayload.length);
