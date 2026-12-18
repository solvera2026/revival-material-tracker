// Liquids in pounds (launch Monday, Jan 4, 2027).
// Crews weigh liquids on the shop scale (0.1 lb). Every part of a kit (base and activator) is its own inventory item,
// and every base color with its own density (1100SL) is its own item too.
// Sealed containers count as label size x density, so they are never weighed. Opened containers are weighed.
// Densities are editable: the app takes them from the "Densities" tab of the Revival Material Tracker sheet
// when it can (Luke weighs one gallon of each on Jan 3) and falls back to the SDS values below.

export const POUNDS_FROM = "2027-01-04";
// The scale reads to 0.1 lb; a return within this many pounds of what's expected needs no explanation.
export const LB_TOLERANCE = 2;

// lb per gallon at 68F, from the current Simiron SDS files (Dec 2026).
export const DEFAULT_DENSITIES = {
  POLYUREA_ISO: 9.43,        // Polyurea Basecoat Part A (ISO)
  POLYUREA_POLYOL: 8.73,     // Polyurea Basecoat Polyol Base (every color)
  PA_HS_BASE: 8.51,          // Polyaspartic HS Base (slow, medium, fast and extra slow)
  PA_HS_ACT: 9.6,            // Polyaspartic HS Activator
  HWU_BASE: 9.6,             // High Wear Urethane Clear Satin Base
  HWU_ACT: 8.8,              // High Wear Urethane Clear Satin Activator
  MVB_BASE: 9.26,
  MVB_ACT: 8.35,             // SDS gives only 1.0 g/cm3; Luke's weighed gallon should replace this
  FC1150_BASE: 10.6,         // 2016 SDS, still Simiron's current file; check against Luke's weighed gallon
  FC1150_ACT: 8.43,
  SL1100_BASE_CLEAR: 9.6,
  SL1100_BASE_LIGHT_GRAY: 10.6,
  SL1100_BASE_HAZE_GRAY: 10.6,
  SL1100_ACT: 8.43,
  SL1100_FAST_ACT: 8.43,
};

// HWU comes as a premeasured 1-gal kit. Simiron's data sheet gives the kit by weight: 6.45 lb base + 1.08 lb activator
// (it also lists 3.0 lb of a Part C, which isn't on the density list and isn't tracked here). Volumes per kit:
const HWU_BASE_GAL = 6.45 / 9.6;
const HWU_ACT_GAL = 1.08 / 8.8;

const C = (gal, label) => ({ gal, label });
const BASE_COLOR_NAMES = { GRAY: "Gray", TAN: "Tan", CLEAR: "Clear" };

/** Inventory items weighed in pounds. containers = sealed sizes crews load (label gallons). */
export const LB_ITEMS = {
  // Revival usually buys polyurea as 15-gal kits (5-gal pails), so the load plan uses pails; the 1.5-gal kit cans stay countable.
  POLYUREA_ISO: { name: "Polyurea Part A (ISO)", densityKey: "POLYUREA_ISO", preferLargest: true, containers: [C(5, "5-gal pail"), C(0.5, "1/2-gal can")] },
  ...Object.fromEntries(Object.entries(BASE_COLOR_NAMES).map(([id, n]) => [`POLYUREA_POLYOL_${id}`,
    { name: `Polyurea Polyol Base - ${n}`, densityKey: "POLYUREA_POLYOL", preferLargest: true, containers: [C(5, "5-gal pail"), C(1, "1-gal can")] }])),
  ...Object.fromEntries(Object.entries(BASE_COLOR_NAMES).map(([id, n]) => [`FC1150_BASE_${id}`,
    { name: `1150FC Base - ${n}`, densityKey: "FC1150_BASE", containers: [C(2, "2-gal pail")] }])),
  FC1150_ACT: { name: "1150FC Activator", densityKey: "FC1150_ACT", containers: [C(1, "1-gal can")] },
  MVB_BASE: { name: "MVB Base", densityKey: "MVB_BASE", containers: [C(2, "2-gal pail")] },
  MVB_ACT: { name: "MVB Activator", densityKey: "MVB_ACT", containers: [C(1, "1-gal can")] },
  SL1100_BASE_CLEAR: { name: "1100SL Base - Clear", densityKey: "SL1100_BASE_CLEAR", containers: [C(2, "2-gal pail")] },
  SL1100_BASE_LIGHT_GRAY: { name: "1100SL Base - Light Gray", densityKey: "SL1100_BASE_LIGHT_GRAY", containers: [C(2, "2-gal pail")] },
  SL1100_BASE_HAZE_GRAY: { name: "1100SL Base - Haze Gray", densityKey: "SL1100_BASE_HAZE_GRAY", containers: [C(2, "2-gal pail")] },
  SL1100_ACT: { name: "1100SL Activator", densityKey: "SL1100_ACT", containers: [C(1, "1-gal can")] },
  SL1100_FAST_ACT: { name: "1100SL Fast Activator", densityKey: "SL1100_FAST_ACT", containers: [C(1, "1-gal can")] },
  // Each speed is its own item so inventory shows the mix of speeds on the shelf; all four share one density.
  PA_HS_BASE: { name: "Polyaspartic HS Base (pick the speed above)", densityKey: "PA_HS_BASE", containers: [C(5, "5-gal pail")] },
  ...Object.fromEntries([["SLOW", "Slow"], ["MEDIUM", "Medium"], ["FAST", "Fast"], ["XSLOW", "Extra Slow"]].map(([id, n]) => [`PA_HS_BASE_${id}`,
    { name: `Polyaspartic HS Base - ${n}`, densityKey: "PA_HS_BASE", containers: [C(5, "5-gal pail")] }])),
  PA_HS_ACT: { name: "Polyaspartic HS Activator", densityKey: "PA_HS_ACT", containers: [C(5, "5-gal pail")] },
  HWU_BASE: { name: "High Wear Urethane Base", densityKey: "HWU_BASE", containers: [C(HWU_BASE_GAL, "kit base can")] },
  HWU_ACT: { name: "High Wear Urethane Activator", densityKey: "HWU_ACT", containers: [C(HWU_ACT_GAL, "kit activator can")] },
};

export const SL1100_COLORS = [
  { id: "CLEAR", label: "Clear" },
  { id: "LIGHT_GRAY", label: "Light Gray" },
  { id: "HAZE_GRAY", label: "Haze Gray" },
];
export const PA_SPEEDS = [
  { id: "XSLOW", label: "Extra Slow" },
  { id: "SLOW", label: "Slow" },
  { id: "MEDIUM", label: "Medium" },
  { id: "FAST", label: "Fast" },
];
export const SL1100_ACTIVATORS = [
  { id: "SL1100_ACT", label: "Standard activator" },
  { id: "SL1100_FAST_ACT", label: "Fast activator" },
];

/**
 * How each product in the app splits into weighed parts. perUnitGal = gallons of the part per unit of the product
 * (a mixed gallon, or one HWU kit). safetyUnits = the safety margin in the same units. base: true takes the base color.
 */
export const LB_PRODUCTS = {
  POLYUREA: { safetyUnits: 3, parts: [{ role: "Base", perUnitGal: 2 / 3, base: "POLYUREA_POLYOL" }, { role: "Activator", perUnitGal: 1 / 3, item: "POLYUREA_ISO" }] },
  FC1150: { safetyUnits: 3, parts: [{ role: "Base", perUnitGal: 2 / 3, base: "FC1150_BASE" }, { role: "Activator", perUnitGal: 1 / 3, item: "FC1150_ACT" }] },
  MVB: { safetyUnits: 3, parts: [{ role: "Base", perUnitGal: 2 / 3, item: "MVB_BASE" }, { role: "Activator", perUnitGal: 1 / 3, item: "MVB_ACT" }] },
  EPOXY_BASE: { safetyUnits: 3, parts: [{ role: "Base", perUnitGal: 2 / 3, sl1100: "base" }, { role: "Activator", perUnitGal: 1 / 3, sl1100: "activator" }] },
  POLYASPARTIC: { safetyUnits: 4, parts: [{ role: "Base", perUnitGal: 1 / 2, paSpeed: true }, { role: "Activator", perUnitGal: 1 / 2, item: "PA_HS_ACT" }] },
  HWU_TOP: { safetyUnits: 1, unitLabel: "kit", parts: [{ role: "Base", perUnitGal: HWU_BASE_GAL, item: "HWU_BASE" }, { role: "Activator", perUnitGal: HWU_ACT_GAL, item: "HWU_ACT" }] },
};

export function density(densities, itemId) {
  const item = LB_ITEMS[itemId];
  const key = item ? item.densityKey : itemId;
  const d = Number((densities || {})[key]);
  return d > 0 ? d : DEFAULT_DENSITIES[key] || 0;
}

export function containerLb(densities, itemId, container) {
  return container.gal * density(densities, itemId);
}

export const roundUp1 = (n) => Math.ceil(Number(n) * 10 - 1e-6) / 10;
export const round1 = (n) => Math.round(Number(n) * 10) / 10;
export const lb = (n) => round1(n).toFixed(1);

/** Fewest sealed containers that cover `needLb` (largest first, then the smallest size for what's left). */
export function containerPlan(densities, itemId, needLb) {
  const item = LB_ITEMS[itemId];
  const sizes = [...item.containers].sort((a, b) => b.gal - a.gal);
  if (item.preferLargest) {
    const counts = Object.fromEntries(sizes.map((c) => [c.label, 0]));
    counts[sizes[0].label] = Math.max(0, Math.ceil((needLb - 0.15) / containerLb(densities, itemId, sizes[0])));
    return counts;
  }
  const counts = {};
  let left = needLb;
  sizes.forEach((c, i) => {
    const each = containerLb(densities, itemId, c);
    // 0.15 lb of slack so a rounded-up target doesn't call for one more container
    const n = i === sizes.length - 1 ? Math.max(0, Math.ceil((left - 0.15) / each)) : Math.floor((left + 0.15) / each);
    counts[c.label] = n;
    left -= n * each;
  });
  // one big pail beats a pile of small cans when the small ones would weigh as much
  if (sizes.length > 1) {
    const big = sizes[0], small = sizes[sizes.length - 1];
    if (counts[small.label] * small.gal >= big.gal) { counts[big.label] += 1; counts[small.label] = 0; }
  }
  return counts;
}

/** Total pounds from a weigh-in: sealed counts by container label, plus an opened container's weighed pounds. */
export function weighInLb(densities, itemId, w) {
  const item = LB_ITEMS[itemId];
  if (!item || !w) return 0;
  const sealed = item.containers.reduce((sum, c) => sum + (Number((w.sealed || {})[c.label]) || 0) * containerLb(densities, itemId, c), 0);
  return round1(sealed + (Number(w.partial) || 0));
}

export function sealedSummary(itemId, w) {
  const item = LB_ITEMS[itemId];
  if (!item || !w) return "";
  return item.containers.filter((c) => Number((w.sealed || {})[c.label]) > 0).map((c) => `${w.sealed[c.label]} x ${c.label}`).join(", ");
}

function itemFor(part, opts, colorId) {
  if (part.item) return part.item;
  if (part.paSpeed) return opts.paSpeedId ? `PA_HS_BASE_${opts.paSpeedId}` : "PA_HS_BASE";
  if (part.base) return `${part.base}_${colorId}`;
  if (part.sl1100 === "base") return `SL1100_BASE_${opts.sl1100ColorId || "CLEAR"}`;
  return opts.sl1100ActivatorId || "SL1100_ACT";
}

/**
 * Material lines in pounds. units = { POLYUREA: mixed gallons, HWU_TOP: kits, ... } for the job (extra topcoat included).
 * baseShares = [[colorId, share]] for products that take the base color (blended = Gray 0.5 + Tan 0.5).
 */
export function buildPoundLines(order, units, opts, densities, baseShares, categoryOf, colorOf, noteOf) {
  const lines = [];
  order.forEach((key) => {
    const product = LB_PRODUCTS[key];
    const u = units[key] || 0;
    if (!product || !(u > 0)) return;
    product.parts.forEach((part) => {
      const shares = part.base ? baseShares : [[null, 1]];
      shares.forEach(([colorId, share]) => {
        const itemId = itemFor(part, opts, colorId);
        const item = LB_ITEMS[itemId];
        const d = density(densities, itemId);
        const gal = u * part.perUnitGal * share;
        const expected = roundUp1(gal * d);
        const safety = roundUp1(product.safetyUnits * part.perUnitGal * share * d);
        const recommended = round1(expected + safety);
        const plan = containerPlan(densities, itemId, recommended);
        const planText = item.containers.filter((c) => plan[c.label] > 0)
          .map((c) => `${plan[c.label]} x ${c.label} (${lb(containerLb(densities, itemId, c))} lb each)`).join(" + ");
        lines.push({
          lineKey: `${key}_${itemId}`, category: `${categoryOf(key)} - ${part.role}`, materialId: itemId, materialName: item.name,
          unit: "lb", step: 0.1, color: colorOf(key), density: d,
          expectedUse: expected, safetyQty: safety, recommendedLoad: recommended, plan,
          detail: `${gal.toFixed(2)} gal x ${d} lb/gal${share < 1 ? ` (${Math.round(share * 100)}% of the blended base)` : ""}${noteOf(key)}. Load ${planText || "nothing"}.`,
        });
      });
    });
  });
  return lines;
}

/** Test version: deploy previews and branch deploys (hostname has "--"), or ?test=1. Nothing is sent to the sheet. */
export function isTestVersion() {
  if (typeof window === "undefined") return false;
  return window.location.hostname.includes("--") || new URLSearchParams(window.location.search).has("test");
}

export function poundsActive(todayIso) {
  return isTestVersion() || String(todayIso) >= POUNDS_FROM;
}

const TEST_KEY = "revival-lb-test-loadouts";
export function testLoadouts() {
  try { return JSON.parse(window.localStorage.getItem(TEST_KEY) || "[]"); } catch (e) { return []; }
}
export function saveTestLoadouts(list) {
  try { window.localStorage.setItem(TEST_KEY, JSON.stringify(list)); } catch (e) { /* private browsing */ }
}
