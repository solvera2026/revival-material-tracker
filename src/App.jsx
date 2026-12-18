import { useEffect, useMemo, useRef, useState } from "react";
import { parseAddons, addonSqft, addonSummary, withExtraTopcoat, SQFT_PER_STEP, SQFT_PER_STAIRCASE, VERTICAL_DEFAULT_IN } from "./addons.js";
import {
  POUNDS_FROM, LB_TOLERANCE, LB_ITEMS, LB_PRODUCTS, SL1100_COLORS, SL1100_ACTIVATORS, PA_SPEEDS, buildPoundLines, containerPlan, containerLb,
  weighInLb, sealedSummary, density as densityOf, lb, round1, isTestVersion, poundsActive, testLoadouts, saveTestLoadouts,
} from "./pounds.js";

const PRIMARY = "#111111";
const ACCENT = "#fdd105";
const DARK = "#1a1a1a";
const BASE_RED = "#b91c1c";
const BLUE = "#1a5276";
const BROWN = "#784212";
const PURPLE = "#5b21b6";
const GREEN = "#166534";
const BG = "#f0f0f0";

// ---------- Materials (Revival pricing model "Job Cost" columns Y-AA; PolyTitan kit sizes) ----------
// Every material line is tracked in the unit inventory is counted in: gallons for polyurea/polyaspartic, kits for 3-gal kits.
const MATERIALS = {
  POLYUREA: { name: "Polyurea Basecoat", category: "Base Coat", coverage: 200, unit: "gal", step: 0.25, kitGallons: 15, ratio: "2:1", safety: 3, color: BASE_RED },
  FC1150: { name: "1150FC Basecoat", category: "Base Coat", coverage: 125, unit: "kit", kitGallons: 3, ratio: "2:1", safety: 1, color: BASE_RED },
  MVB: { name: "MVB Moisture Barrier", category: "Moisture Barrier", coverage: 125, unit: "kit", kitGallons: 3, ratio: "2:1", safety: 1, color: PURPLE },
  EPOXY_BASE: { id: "EPOXY_BASE", name: "1100SL Epoxy Basecoat", category: "Base Coat", coverage: 150, unit: "kit", kitGallons: 3, ratio: "2:1", safety: 1, color: BASE_RED },
  POLYASPARTIC: { id: "POLYASPARTIC", name: "Polyaspartic Topcoat", category: "Topcoat", coverage: 125, unit: "gal", step: 0.25, kitGallons: 10, ratio: "1:1", safety: 4, color: BLUE },
  HWU_TOP: { id: "HWU_TOP", name: "High-Wear Urethane Topcoat", category: "Topcoat", coverage: 600, unit: "gal", step: 1, kitGallons: 1, ratio: "single", safety: 1, color: BLUE },
  EPS_971: { id: "EPS_971", name: "971 EPS Epoxy Siloxane", category: "Clear Coat", coverage: 300, unit: "gal", step: 1, kitGallons: 1, ratio: "single", safety: 1, color: BLUE },
};

// Polyurea and 1150FC come in Gray, Tan and Clear; each color is its own inventory item.
// Blended is half Gray and half Tan, so it loads (and comes off inventory) as two lines.
// Black is Clear with black tint, so it comes off inventory as Clear.
const BASE_COLORS = [
  { id: "GRAY", label: "Gray" },
  { id: "TAN", label: "Tan" },
  { id: "BLENDED", label: "Blended (half Gray, half Tan)", parts: [["GRAY", "Gray", 0.5], ["TAN", "Tan", 0.5]] },
  { id: "BLACK", label: "Black (Clear + black tint)", parts: [["CLEAR", "Clear (black tint)", 1]] },
  { id: "CLEAR", label: "Clear" },
];

// Revival base coat key: which base goes under each flake color. The crew can still change it.
const BASE_FOR_FLAKE = {
  // Classic
  Wombat: "GRAY", Domino: "GRAY", "Stoney Creek": "GRAY", "Tidal Wave": "GRAY", Nightfall: "GRAY", Gravel: "GRAY", Keystone: "GRAY",
  "Silver Creek": "GRAY", Coyote: "GRAY", Orbit: "GRAY", Basalt: "GRAY", "Lanai Gray": "GRAY", Garnet: "GRAY", Granite: "GRAY",
  Shoreline: "TAN", Chestnut: "TAN", Outback: "TAN",
  Carbon: "BLACK",
  Creekbed: "BLENDED", "Mt. Everest": "BLENDED", "Cabin Fever": "BLENDED", Antler: "BLENDED",
  // Natural Stone
  Shale: "GRAY", Slate: "GRAY", Turquoise: "GRAY", Husky: "GRAY", Anchorage: "GRAY", Claystone: "TAN", Armadillo: "TAN",
};

const FLAKE_TYPES = [
  { id: "CLASSIC", label: 'Classic 1/4" Flake', coverage: 250, hasColor: true },
  { id: "NATURAL_STONE", label: "Natural Stone Flake", coverage: 175, hasColor: true },
  { id: "QUARTZ", label: "Quartz", coverage: 50, hasColor: false },
];

// Colors from the Revival "2026 Flake & Chemical Sheet DSM" (On Hand - Flakes)
const CLASSIC_COLORS = ["Antler", "Basalt", "Cabin Fever", "Carbon", "Chestnut", "Coyote", "Creekbed", "Domino", "Garnet", "Granite", "Gravel", "Keystone", "Lanai Gray", "Mt. Everest", "Nightfall", "Orbit", "Outback", "Shoreline", "Silver Creek", "Stoney Creek", "Tidal Wave", "Wombat"];
const NATURAL_STONE_COLORS = ["Anchorage", "Armadillo", "Claystone", "Husky", "Shale", "Slate", "Turquoise"];
// Torginol (manufacturer) names, for ordering. The key stays the material ID so inventory history doesn't change.
const TORGINOL_NAMES = { "Mt. Everest": "Mount Everest Match", "Silver Creek": "Silvercreek Match", "Stoney Creek": "Stony Creek" };
const colorLabel = (c) => TORGINOL_NAMES[c] || c;
/** Finds the app color for a name from the forecast ("Mount Everest Match", "Stony Creek", "Shale"). */
function findFlakeColor(name) {
  const n = String(name || "").trim().toLowerCase();
  if (!n) return null;
  for (const [typeId, list] of [["CLASSIC", CLASSIC_COLORS], ["NATURAL_STONE", NATURAL_STONE_COLORS]]) {
    const hit = list.find((c) => c.toLowerCase() === n || colorLabel(c).toLowerCase() === n);
    if (hit) return { typeId, color: hit };
  }
  return null;
}
const OTHER_COLOR = "Other (write it in the notes)";

const FLAKE_SAFETY_BOXES = 0.25;

// Each system is its coats in order. "base" coats take the base color; "flake" is the broadcast.
const SYSTEMS = [
  { id: "polyurea_flake", label: "Polyurea Base + Flake + Polyaspartic", coats: ["POLYUREA", "flake", "POLYASPARTIC"] },
  { id: "mvb_polyurea_flake", label: "MVB + Polyurea + Flake + Polyaspartic", coats: ["MVB", "POLYUREA", "flake", "POLYASPARTIC"] },
  { id: "fc1150_flake", label: "1150FC Base + Flake + Polyaspartic", coats: ["FC1150", "flake", "POLYASPARTIC"] },
  { id: "full_poly", label: "Full Polyaspartic (Base + Flake + Top)", coats: ["POLYASPARTIC_BASE", "flake", "POLYASPARTIC"] },
  { id: "hwu", label: "1100SL Epoxy Base + High-Wear Urethane", coats: ["EPOXY_BASE", "HWU_TOP"] },
  { id: "grind_clear", label: "Grind & Clear (971 EPS)", coats: ["EPS_971"] },
];

const DEFAULT_ROSTER = [
  "Andrew Vance", "Benjamin Wyatt", "Hunter Schueler", "Izajah Martinez", "Jordan Dunesbery",
  "Joshua Fisher", "Kaleb McCollum", "Keegan DeYoung", "Luke Miller", "Mike Hunter", "Oscar Martinez",
];

// ---------- helpers ----------
function roundUpTo(value, step) {
  if (!value || !step) return 0;
  return Math.ceil((Number(value) - 1e-9) / step) * step;
}
function qty(value, decimals = 2) {
  const n = Number(value || 0);
  if (Math.abs(n - Math.round(n)) < 0.000001) return String(Math.round(n));
  return n.toFixed(decimals).replace(/0+$/, "").replace(/\.$/, "");
}
function safeNumber(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}
function plural(unit, n) {
  if (Number(n) === 1) return unit;
  return unit === "box" ? "boxes" : `${unit}s`;
}
function todayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function quantitiesDiffer(a, b) {
  return Math.abs(safeNumber(a) - safeNumber(b)) > 0.000001;
}
function returnExplanationNeeded(lines, lineQuantities, weighIns, densities) {
  return lines.some((line) => {
    if (line.unit === "lb" && LB_ITEMS[line.materialId]) {
      const w = (weighIns || {})[line.lineKey];
      if (!w || w.partial === "") return false;
      const expectedBack = Math.max(0, line.actualQty - line.expectedUse);
      return Math.abs(weighInLb(densities, line.materialId, w) - expectedBack) > LB_TOLERANCE;
    }
    return quantitiesDiffer(lineQuantities[line.lineKey], line.safetyQty);
  });
}
function splitRatio(total, ratio) {
  if (ratio === "1:1") return { partA: total / 2, partB: total / 2 };
  if (ratio === "single") return { partA: total, partB: 0 };
  return { partA: total * (2 / 3), partB: total / 3 };
}
function slug(text) {
  return String(text).toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_|_$/g, "");
}
function flakeColorsFor(flakeTypeId) {
  if (flakeTypeId === "NATURAL_STONE") return NATURAL_STONE_COLORS;
  if (flakeTypeId === "CLASSIC") return CLASSIC_COLORS;
  return [];
}

/** One material line per product. Full polyaspartic uses polyaspartic twice, so both coats become one line. */
function buildMaterialLines(system, opts, squareFeet) {
  const sf = safeNumber(squareFeet);
  if (!system || sf <= 0) return [];
  const gallonsByKey = {};
  const order = [];
  const add = (key, gallons) => {
    if (!(key in gallonsByKey)) { gallonsByKey[key] = 0; order.push(key); }
    gallonsByKey[key] += gallons;
  };
  for (const coat of system.coats) {
    if (coat === "flake") { add("flake", 0); continue; }
    const key = coat === "POLYASPARTIC_BASE" ? "POLYASPARTIC" : coat;
    add(key, sf / MATERIALS[key].coverage);
  }

  const baseColor = BASE_COLORS.find((c) => c.id === opts.baseColorId) || BASE_COLORS[0];
  const coatsOfPoly = system.coats.filter((c) => c === "POLYASPARTIC" || c === "POLYASPARTIC_BASE").length;
  const lines = [];
  for (const key of order) {
    if (key === "flake") {
      const type = FLAKE_TYPES.find((t) => t.id === opts.flakeTypeId) || FLAKE_TYPES[0];
      const colorName = type.hasColor ? (opts.flakeColor || flakeColorsFor(type.id)[0]) : "";
      const isOther = colorName === OTHER_COLOR;
      const materialId = type.hasColor ? `FLAKE_${type.id}_${isOther ? "OTHER" : slug(colorName)}` : "QUARTZ";
      const materialName = type.hasColor ? `${isOther ? "Other" : colorLabel(colorName)} ${type.id === "NATURAL_STONE" ? "Natural Stone Flake" : "Flake"}` : "Quartz";
      const calculated = sf / type.coverage;
      const expected = roundUpTo(calculated, 0.25);
      lines.push({
        lineKey: "flake", category: type.id === "QUARTZ" ? "Quartz" : "Flake", materialId, materialName,
        unit: "box", step: 0.25, color: BROWN,
        expectedUse: expected, safetyQty: FLAKE_SAFETY_BOXES, recommendedLoad: roundUpTo(expected + FLAKE_SAFETY_BOXES, 0.25),
        detail: `${type.label}, ${qty(calculated)} calculated boxes at ${type.coverage} SF/box`,
      });
      continue;
    }
    const m = MATERIALS[key];
    const gallons = gallonsByKey[key];
    const takesColor = key === "POLYUREA" || key === "FC1150";
    // a blended base is two inventory items. It's mixed 1 Gray : 1 Tan : 1 activator (part B), so each color line carries
    // half the mixed gallons (its part A plus half the activator) and half the safety margin.
    const shares = !takesColor ? [[null, null, 1]] : baseColor.parts || [[baseColor.id, baseColor.label, 1]];
    shares.forEach(([colorId, colorName, share], i) => {
      const g = gallons * share;
      const materialId = takesColor ? `${key}_${colorId}` : (m.id || key);
      const materialName = takesColor ? `${m.name} - ${colorName}` : m.name;
      const lineKey = i === 0 ? key : `${key}_${colorId}`;
      const parts = splitRatio(g, m.ratio);
      const blended = shares.length > 1 && m.ratio === "2:1";
      const ab = blended ? `This line: ${qty(gallons / 3)} gal ${colorName} + ${qty(gallons / 6)} gal activator`
        : parts.partB > 0 ? `${qty(parts.partA)} gal A + ${qty(parts.partB)} gal B` : `${qty(g)} gal`;
      const coatsNote = key === "POLYASPARTIC" && coatsOfPoly > 1 ? ` (${coatsOfPoly} coats)` : "";
      const blendNote = blended ? `. Whole blend, 1:1:1: ${qty(gallons / 3)} gal Gray + ${qty(gallons / 3)} gal Tan + ${qty(gallons / 3)} gal activator`
        : shares.length > 1 ? `; ${Math.round(share * 100)}% of the blended base` : baseColor.id === "BLACK" && takesColor ? "; add black tint" : "";
      const safety = shares.length > 1 ? (m.unit === "kit" ? Math.ceil(m.safety * share - 1e-9) : roundUpTo(m.safety * share, m.step)) : m.safety;
      if (m.unit === "kit") {
        const expectedKits = Math.ceil(g / m.kitGallons - 1e-9);
        lines.push({
          lineKey, category: m.category, materialId, materialName, unit: "kit", step: 1, color: m.color,
          expectedUse: expectedKits, safetyQty: safety, recommendedLoad: expectedKits + safety,
          detail: `${ab} mixed, ${m.kitGallons}-gal kits (${qty(m.coverage * m.kitGallons)} SF/kit at ${m.coverage} SF/gal)${blendNote}`,
        });
      } else {
        const expected = roundUpTo(g, m.step);
        lines.push({
          lineKey, category: coatsNote ? "Base + Topcoat" : m.category, materialId, materialName: materialName + coatsNote, unit: "gal", step: m.step, color: m.color,
          expectedUse: expected, safetyQty: safety, recommendedLoad: roundUpTo(expected + safety, m.step),
          detail: `${ab} at ${m.coverage} SF/gal${coatsNote}, ${m.kitGallons}-gal kits${blendNote}`,
        });
      }
    });
  }
  return lines;
}

/**
 * Pounds version (from Jan 4, 2027): every liquid is split into its weighed parts (base and activator, each color its
 * own item). Flake, quartz and 971 EPS stay as they were. The extra topcoat is added to the same product.
 */
function buildLinesInPounds(system, opts, squareFeet, extraKey, densities) {
  const sf = safeNumber(squareFeet);
  if (!system || sf <= 0) return [];
  const gallonLines = buildMaterialLines(system, opts, sf);
  const units = {};
  const order = [];
  const add = (key, u) => { if (!(key in units)) { units[key] = 0; order.push(key); } units[key] += u; };
  system.coats.forEach((coat) => {
    if (coat === "flake") { order.push("flake"); return; }
    const key = coat === "POLYASPARTIC_BASE" ? "POLYASPARTIC" : coat;
    add(key, sf / MATERIALS[key].coverage);
  });
  const extra = EXTRA_TOPCOATS[extraKey];
  if (extra) add(extra.materialId, sf / extra.coverage);
  const baseColor = BASE_COLORS.find((c) => c.id === opts.baseColorId) || BASE_COLORS[0];
  const baseShares = baseColor.parts ? baseColor.parts.map(([id, , share]) => [id, share]) : [[baseColor.id, 1]];
  const coatsOfPoly = system.coats.filter((c) => c === "POLYASPARTIC" || c === "POLYASPARTIC_BASE").length;
  const noteOf = (key) => [
    key === "POLYASPARTIC" && coatsOfPoly > 1 ? `, ${coatsOfPoly} coats` : "",
    extra && extra.materialId === key ? ", includes the extra coat" : "",
    (key === "POLYUREA" || key === "FC1150") && baseColor.id === "BLACK" ? "; add black tint" : "",
  ].join("");
  const out = [];
  order.forEach((key) => {
    if (LB_PRODUCTS[key]) {
      out.push(...buildPoundLines([key], units, opts, densities, baseShares, (k) => MATERIALS[k].category, (k) => MATERIALS[k].color, noteOf));
    } else {
      // flake / quartz / 971 EPS: same as the gallon version
      const g = gallonLines.find((l) => (key === "flake" ? l.lineKey === "flake" : l.lineKey === key));
      if (g) out.push(g);
    }
  });
  return out;
}

function emptyWeighIn() {
  return { sealed: {}, partial: "", firstWeigh: false };
}

// ---------- small components ----------
// Extra topcoat from the work order: same coverage as the normal topcoat of that product.
const EXTRA_TOPCOATS = {
  HWU: { materialId: "HWU_TOP", materialName: "High-Wear Urethane Topcoat", coverage: 600, step: 1, safety: 1, color: BLUE },
  POLYASPARTIC: { materialId: "POLYASPARTIC", materialName: "Polyaspartic Topcoat", coverage: 125, step: 0.25, safety: 1, color: BLUE },
};
const EMPTY_ADDONS = { verticalFt: "", verticalIn: String(VERTICAL_DEFAULT_IN), steps: "", staircases: "", extraTopcoat: "" };
function addonsFromNotes(notes) {
  const a = parseAddons(notes);
  return {
    addons: { verticalFt: a.verticalFt ? String(a.verticalFt) : "", verticalIn: String(a.verticalIn), steps: a.steps ? String(a.steps) : "",
      staircases: a.staircases ? String(a.staircases) : "", extraTopcoat: a.extraTopcoat },
    note: a.mention || (a.verticalFt || a.steps || a.staircases || a.extraTopcoat ? "Filled in from the work order. Change it if the job is different." : ""),
  };
}

function AddonsFields({ value, onChange, note, floorSf }) {
  const set = (key) => (event) => onChange({ ...value, [key]: event.target.value });
  const extra = addonSqft(value).total;
  const box = (key, label) => (
    <div>
      <div className="miniLabel">{label}</div>
      <input className="textInput" type="number" inputMode="decimal" min="0" placeholder="0" value={value[key]} onChange={set(key)} />
    </div>
  );
  return (
    <div className="field">
      <Label>Add-ons</Label>
      {note && <div className="addonNote">{note}</div>}
      <div className="addonGrid">
        {box("verticalFt", "Verticals (linear ft)")}
        {box("verticalIn", "Vertical height (inches)")}
        {box("steps", "Stair steps")}
        {box("staircases", "Full staircases")}
      </div>
      <div className="selectWrap">
        <select value={value.extraTopcoat} onChange={set("extraTopcoat")}>
          <option value="">No extra topcoat</option>
          <option value="HWU">Extra topcoat: High-Wear Urethane</option>
          <option value="POLYASPARTIC">Extra topcoat: Polyaspartic</option>
        </select>
        <span className="chevron">v</span>
      </div>
      <div className="fieldHint">
        {extra > 0
          ? `Adds ${Math.round(extra)} sq ft (verticals: length x height; ${SQFT_PER_STEP} sq ft per step, ${SQFT_PER_STAIRCASE} per full staircase). Materials below cover ${Math.round(floorSf + extra)} sq ft.`
          : "From the work order: verticals, stairs and an extra topcoat. Leave blank if there are none."}
      </div>
    </div>
  );
}

function Label({ children }) {
  return <label className="label">{children}</label>;
}
function SelectField({ label, value, onChange, children }) {
  return (
    <div className="field">
      <Label>{label}</Label>
      <div className="selectWrap">
        <select value={value} onChange={(event) => onChange(event.target.value)}>{children}</select>
        <span className="chevron">v</span>
      </div>
    </div>
  );
}
function TextField({ label, value, onChange, placeholder, required, list, type }) {
  return (
    <div className="field">
      <Label>{label}{required ? " *" : ""}</Label>
      <input className="textInput" type={type || "text"} value={value} list={list} placeholder={placeholder || ""} onChange={(event) => onChange(event.target.value)} />
    </div>
  );
}

/** Tap names to mark who is on the job. The lead is always included. */
function CrewPicker({ label, roster, lead, selected, onToggle, solo, onSolo }) {
  return (
    <div className="field">
      <Label>{label} *</Label>
      <div className="chips">
        <button type="button" className={`chip solo ${solo ? "on" : ""}`} onClick={onSolo}>
          {solo ? "✓ " : ""}Just me (nobody else)
        </button>
        {roster.filter((name) => name !== lead).map((name) => (
          <button type="button" key={name} className={`chip ${selected.includes(name) ? "on" : ""}`} onClick={() => onToggle(name)}>
            {selected.includes(name) ? "✓ " : ""}{name}
          </button>
        ))}
      </div>
      <div className="fieldHint">Required. Tap everyone working this job with {lead || "the lead"}, or "Just me" if nobody else is on it. This is how labor gets counted for the job.</div>
    </div>
  );
}

function MaterialCard({ line, value, onChange }) {
  return (
    <div className="materialCard" style={{ borderColor: line.color }}>
      <div className="materialTitleRow">
        <div>
          <div className="materialCategory">{line.category}</div>
          <div className="materialName">{line.materialName}</div>
          <div className="materialDetail">{line.detail}</div>
        </div>
        <div className="materialLoad" style={{ color: line.color }}>
          <div className="materialLoadNum">{qty(line.recommendedLoad)}</div>
          <div className="materialLoadUnit">load {plural(line.unit, line.recommendedLoad)}</div>
        </div>
      </div>
      <div className="useVsLoad">
        <div className="metricBox"><div className="metricLabel">Should use</div><div className="metricValue">{qty(line.expectedUse)} {plural(line.unit, line.expectedUse)}</div></div>
        <div className="metricBox safety"><div className="metricLabel">Safety margin</div><div className="metricValue">{qty(line.safetyQty)} {plural(line.unit, line.safetyQty)}</div></div>
      </div>
      <div className="qtyInputWrap">
        <div className="qtyInputLabel">Actual loaded</div>
        <input className="qtyInput" type="number" inputMode="decimal" min="0" step={line.step} value={value ?? ""} onChange={(event) => onChange(line.lineKey, event.target.value)} />
        <div className="qtyUnit">{plural(line.unit, value)}</div>
      </div>
    </div>
  );
}

/** Sealed containers (counted) plus an opened container (weighed) for one part, in pounds. */
function WeighInFields({ itemId, densities, value, onChange, prelaunchQuestion }) {
  const item = LB_ITEMS[itemId];
  const w = value || emptyWeighIn();
  const setCount = (label, n) => onChange({ ...w, sealed: { ...w.sealed, [label]: Math.max(0, n) } });
  return (
    <div className="weighIn">
      {item.containers.map((c) => {
        const n = Number(w.sealed[c.label]) || 0;
        return (
          <div className="sealedRow" key={c.label}>
            <div className="sealedLabel">Sealed {c.label}<span>{lb(containerLb(densities, itemId, c))} lb each, don't weigh</span></div>
            <div className="stepper">
              <button type="button" onClick={() => setCount(c.label, n - 1)} aria-label={`One less ${c.label}`}>-</button>
              <div className="stepperNum">{n}</div>
              <button type="button" onClick={() => setCount(c.label, n + 1)} aria-label={`One more ${c.label}`}>+</button>
            </div>
          </div>
        );
      })}
      <div className="qtyInputWrap">
        <div className="qtyInputLabel">Opened container on the scale<span className="subHint">Tare with an empty pail of the same size first. 0 if none.</span></div>
        <input className="qtyInput" type="number" inputMode="decimal" min="0" step="0.1" placeholder="0" value={w.partial}
          onChange={(event) => onChange({ ...w, partial: event.target.value })} />
        <div className="qtyUnit">lb</div>
      </div>
      {prelaunchQuestion && Number(w.partial) > 0 && (
        <label className="checkRow">
          <input type="checkbox" checked={!!w.firstWeigh} onChange={(event) => onChange({ ...w, firstWeigh: event.target.checked })} />
          <span>This container was opened before {formatShortDate(POUNDS_FROM)} and this is the first time it's been weighed</span>
        </label>
      )}
      <div className="weighTotal">Total: <strong>{lb(weighInLb(densities, itemId, w))} lb</strong></div>
    </div>
  );
}

function formatShortDate(iso) {
  const [y, m, d] = String(iso).split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function LbMaterialCard({ line, densities, value, onChange }) {
  return (
    <div className="materialCard" style={{ borderColor: line.color }}>
      <div className="materialTitleRow">
        <div>
          <div className="materialCategory">{line.category}</div>
          <div className="materialName">{line.materialName}</div>
          <div className="materialDetail">{line.detail}</div>
        </div>
        <div className="materialLoad" style={{ color: line.color }}>
          <div className="materialLoadNum lbNum">{lb(line.recommendedLoad)}</div>
          <div className="materialLoadUnit">load lb</div>
        </div>
      </div>
      <div className="useVsLoad">
        <div className="metricBox"><div className="metricLabel">Should use</div><div className="metricValue">{lb(line.expectedUse)} lb</div></div>
        <div className="metricBox safety"><div className="metricLabel">Safety margin</div><div className="metricValue">{lb(line.safetyQty)} lb</div></div>
      </div>
      <div className="qtyInputLabel loadedHeading">What's going on the trailer</div>
      <WeighInFields itemId={line.materialId} densities={densities} value={value} onChange={(w) => onChange(line.lineKey, w)} prelaunchQuestion />
    </div>
  );
}

function LbReturnCard({ line, densities, value, onChange }) {
  const returned = weighInLb(densities, line.materialId, value);
  const expectedReturn = round1(Math.max(0, line.actualQty - line.expectedUse));
  return (
    <div className="materialCard returnCard" style={{ borderColor: line.color }}>
      <div className="materialTitleRow">
        <div>
          <div className="materialCategory">{line.category}</div>
          <div className="materialName">{line.materialName}</div>
          <div className="materialDetail">Count the sealed containers that came back and weigh any opened one. Enter 0 if nothing came back.</div>
        </div>
        <div className="materialLoad" style={{ color: line.color }}>
          <div className="materialLoadNum lbNum">{lb(line.actualQty)}</div>
          <div className="materialLoadUnit">loaded lb</div>
        </div>
      </div>
      <div className="returnMetrics">
        <span>Should use: <strong>{lb(line.expectedUse)} lb</strong></span>
        <span>Expected back: <strong>{lb(expectedReturn)} lb</strong> (within {LB_TOLERANCE} lb is on target)</span>
        {value && value.partial !== "" && <span>Used on the job: <strong>{lb(line.actualQty - returned)} lb</strong></span>}
      </div>
      <WeighInFields itemId={line.materialId} densities={densities} value={value} onChange={(w) => onChange(line.lineKey, w)} />
    </div>
  );
}

function getMaterialColor(category) {
  const c = String(category || "").toLowerCase();
  if (c.includes("moisture")) return PURPLE;
  if (c.includes("base")) return BASE_RED;
  if (c.includes("flake") || c.includes("quartz")) return BROWN;
  return BLUE;
}
function normalizeReturnLines(job) {
  if (!job || !Array.isArray(job.lines)) return [];
  return job.lines.map((line, index) => ({
    lineKey: `return_${index}_${line.materialId || "material"}`,
    category: line.category || "Material",
    materialId: line.materialId || "",
    materialName: line.materialName || "Material",
    unit: line.unit || "unit",
    expectedUse: safeNumber(line.expectedUse),
    safetyQty: safeNumber(line.safetyQty),
    recommendedLoad: safeNumber(line.recommendedLoad),
    actualQty: safeNumber(line.actualQty || line.recommendedLoad),
    step: String(line.unit).toLowerCase() === "lb" ? 0.1 : String(line.unit).toLowerCase() === "kit" || line.materialId === "HWU_TOP" || line.materialId === "EPS_971" ? 1 : 0.25,
    color: getMaterialColor(line.category),
  }));
}

function ReturnMaterialCard({ line, value, onChange }) {
  return (
    <div className="materialCard returnCard" style={{ borderColor: line.color }}>
      <div className="materialTitleRow">
        <div>
          <div className="materialCategory">{line.category}</div>
          <div className="materialName">{line.materialName}</div>
          <div className="materialDetail">Enter what came back to the shop. Use 0 if none returned.</div>
        </div>
        <div className="materialLoad" style={{ color: line.color }}>
          <div className="materialLoadNum">{qty(line.actualQty)}</div>
          <div className="materialLoadUnit">loaded {plural(line.unit, line.actualQty)}</div>
        </div>
      </div>
      <div className="returnMetrics">
        <span>Should use: <strong>{qty(line.expectedUse)} {plural(line.unit, line.expectedUse)}</strong></span>
        <span>Expected return: <strong>{qty(line.safetyQty)} {plural(line.unit, line.safetyQty)}</strong></span>
      </div>
      <div className="qtyInputWrap returnQtyInputWrap">
        <div className="qtyInputLabel">Returned to shop</div>
        <input className="qtyInput" type="number" inputMode="decimal" min="0" step={line.step} value={value ?? ""} placeholder="0" onChange={(event) => onChange(line.lineKey, event.target.value)} />
        <div className="qtyUnit">{plural(line.unit, value)}</div>
      </div>
    </div>
  );
}

// ---------- app ----------
export default function App() {
  const [mode, setMode] = useState("LOADOUT");
  const [systemId, setSystemId] = useState(SYSTEMS[0].id);
  const [baseColorId, setBaseColorId] = useState(BASE_FOR_FLAKE[CLASSIC_COLORS[0]] || "GRAY");
  const [flakeTypeId, setFlakeTypeId] = useState("CLASSIC");
  const [flakeColor, setFlakeColor] = useState(CLASSIC_COLORS[0]);
  const [squareFeet, setSquareFeet] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [crewLead, setCrewLead] = useState("");
  const [crewMembers, setCrewMembers] = useState([]);
  const [workingSolo, setWorkingSolo] = useState(false);
  const [workDate, setWorkDate] = useState(todayIso());
  const [signature, setSignature] = useState("");
  const [notes, setNotes] = useState("");
  const [lineQuantities, setLineQuantities] = useState({});
  const [status, setStatus] = useState({ type: "", text: "" });
  const [submitting, setSubmitting] = useState(false);
  const [roster, setRoster] = useState(DEFAULT_ROSTER);
  const [openJobs, setOpenJobs] = useState([]);
  const [scheduledJobs, setScheduledJobs] = useState([]);
  const [scheduledLoaded, setScheduledLoaded] = useState(false);
  const [selectedScheduledJob, setSelectedScheduledJob] = useState(null);
  const [selectedReturnJob, setSelectedReturnJob] = useState(null);
  const [addons, setAddons] = useState(EMPTY_ADDONS);
  const [addonNote, setAddonNote] = useState("");
  const lastDefaultsKey = useRef("");
  const [densities, setDensities] = useState({});
  const [sl1100ColorId, setSl1100ColorId] = useState("CLEAR");
  const [sl1100ActivatorId, setSl1100ActivatorId] = useState("SL1100_ACT");
  const [paSpeedId, setPaSpeedId] = useState("");
  const [weighIns, setWeighIns] = useState({});
  const testMode = isTestVersion();
  const lbMode = poundsActive(todayIso());

  const system = SYSTEMS.find((item) => item.id === systemId) || SYSTEMS[0];
  const hasFlake = system.coats.includes("flake");
  const takesBaseColor = system.coats.includes("POLYUREA") || system.coats.includes("FC1150");
  const flakeType = FLAKE_TYPES.find((t) => t.id === flakeTypeId) || FLAKE_TYPES[0];
  const sf = safeNumber(squareFeet || 0);
  // verticals and stairs add sq ft to every coat; an extra topcoat adds that product over the whole area
  const coatedSf = sf > 0 ? sf + addonSqft(addons).total : 0;
  const takesSl1100 = system.coats.includes("EPOXY_BASE");
  const takesPolyaspartic = system.coats.some((c) => c === "POLYASPARTIC" || c === "POLYASPARTIC_BASE") || addons.extraTopcoat === "POLYASPARTIC";
  const lines = useMemo(
    () => lbMode
      ? buildLinesInPounds(system, { baseColorId, flakeTypeId, flakeColor, sl1100ColorId, sl1100ActivatorId, paSpeedId }, coatedSf, addons.extraTopcoat, densities)
      : withExtraTopcoat(buildMaterialLines(system, { baseColorId, flakeTypeId, flakeColor }, coatedSf), EXTRA_TOPCOATS[addons.extraTopcoat], coatedSf, roundUpTo, qty),
    [lbMode, system, baseColorId, flakeTypeId, flakeColor, sl1100ColorId, sl1100ActivatorId, paSpeedId, coatedSf, addons.extraTopcoat, densities]
  );
  const returnLines = useMemo(() => normalizeReturnLines(selectedReturnJob), [selectedReturnJob]);
  const needsReturnExplanation = mode === "RETURN" && selectedReturnJob ? returnExplanationNeeded(returnLines, lineQuantities, weighIns, densities) : false;
  const isLbLine = (line) => line.unit === "lb" && !!LB_ITEMS[line.materialId];
  const otherFlake = hasFlake && flakeType.hasColor && flakeColor === OTHER_COLOR;

  // loadout defaults: load the recommended quantity
  useEffect(() => {
    if (mode !== "LOADOUT") return;
    const key = `${systemId}|${baseColorId}|${flakeTypeId}|${flakeColor}|${coatedSf}|${addons.extraTopcoat}|${sl1100ColorId}|${sl1100ActivatorId}|${paSpeedId}|${JSON.stringify(densities)}`;
    if (key === lastDefaultsKey.current) return;
    lastDefaultsKey.current = key;
    const defaults = {};
    const weighDefaults = {};
    lines.forEach((line) => {
      defaults[line.lineKey] = line.recommendedLoad;
      // pounds: start with the sealed containers that cover the recommended load; opened containers are typed in
      if (isLbLine(line)) weighDefaults[line.lineKey] = { sealed: { ...line.plan }, partial: "", firstWeigh: false };
    });
    setLineQuantities(defaults);
    setWeighIns(weighDefaults);
  }, [mode, systemId, baseColorId, flakeTypeId, flakeColor, sl1100ColorId, sl1100ActivatorId, paSpeedId, coatedSf, addons.extraTopcoat, densities, lines]);

  // densities from the tracker sheet's Densities tab (Luke's weighed gallons); the SDS values are the fallback
  useEffect(() => {
    if (!lbMode) return;
    let ignore = false;
    fetch("/.netlify/functions/material-api?action=densities")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((data) => { if (!ignore && data && data.densities && typeof data.densities === "object") setDensities(data.densities); })
      .catch(() => {});
    return () => { ignore = true; };
  }, [lbMode]);

  // crew roster (names exactly as in Gusto)
  useEffect(() => {
    let ignore = false;
    fetch("/.netlify/functions/material-api?action=roster")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((data) => { if (!ignore && Array.isArray(data.roster) && data.roster.length) setRoster(data.roster); })
      .catch(() => {});
    return () => { ignore = true; };
  }, []);

  // scheduled jobs from the Revival Crew Schedule
  useEffect(() => {
    if (mode !== "LOADOUT") return;
    let ignore = false;
    fetch("/.netlify/functions/material-api?action=scheduledJobs")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((data) => { if (!ignore && Array.isArray(data.jobs)) { setScheduledJobs(data.jobs); setScheduledLoaded(true); } })
      .catch(() => { if (!ignore) { setScheduledJobs([]); setScheduledLoaded(false); } });
    return () => { ignore = true; };
  }, [mode]);

  // open loadouts for returns
  useEffect(() => {
    if (mode !== "RETURN") return;
    if (testMode) { setOpenJobs(testLoadouts()); return; }
    let ignore = false;
    fetch("/.netlify/functions/material-api?action=openJobs")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((data) => { if (!ignore && Array.isArray(data.jobs)) setOpenJobs(data.jobs); })
      .catch(() => { if (!ignore) setOpenJobs([]); });
    return () => { ignore = true; };
  }, [mode]);

  function applyScheduledJob(value) {
    setCustomerName(value);
    const typed = String(value).trim().toLowerCase();
    const match = scheduledJobs.find((job) => job.label.toLowerCase() === typed || job.customer.toLowerCase() === typed);
    setSelectedScheduledJob(match || null);
    if (match) {
      setCustomerName(match.customer);
      if (match.crewLead && roster.includes(match.crewLead)) setCrewLead(match.crewLead);
      // sold sq ft, flake and base coat from the work order / QuickBooks (via the Flake & Chemical sheet forecast).
      // Under 50 sq ft is a placeholder (minimum-price jobs), so the crew enters it.
      if (Number(match.soldSquareFeet) >= 50) setSquareFeet(String(Math.round(Number(match.soldSquareFeet))));
      const fc = findFlakeColor(match.flakeColor);
      if (fc) { setFlakeTypeId(fc.typeId); setFlakeColor(fc.color); if (BASE_FOR_FLAKE[fc.color]) setBaseColorId(BASE_FOR_FLAKE[fc.color]); }
      const wo = String(match.baseCoat || "").toLowerCase().trim();
      const base = wo && BASE_COLORS.find((b) => b.id.toLowerCase() === wo || b.label.toLowerCase() === wo || b.label.toLowerCase().startsWith(wo + " "));
      if (base) setBaseColorId(base.id);
      const a = addonsFromNotes(match.crewNotes);
      setAddons(a.addons);
      setAddonNote(a.note);
    }
  }

  function chooseFlakeType(id) {
    setFlakeTypeId(id);
    const colors = flakeColorsFor(id);
    if (colors.length && !colors.includes(flakeColor)) chooseFlakeColor(colors[0]);
  }

  function chooseFlakeColor(color) {
    setFlakeColor(color);
    if (BASE_FOR_FLAKE[color]) setBaseColorId(BASE_FOR_FLAKE[color]);
  }

  function chooseSolo() {
    setWorkingSolo((current) => !current);
    setCrewMembers([]);
  }

  function toggleMember(name) {
    setWorkingSolo(false);
    setCrewMembers((current) => (current.includes(name) ? current.filter((n) => n !== name) : [...current, name]));
  }

  function chooseLead(name) {
    setCrewLead(name);
    setCrewMembers((current) => current.filter((n) => n !== name));
  }

  function switchMode(nextMode) {
    setMode(nextMode);
    setStatus({ type: "", text: "" });
    setLineQuantities({});
    setSignature("");
    setNotes("");
    setWorkDate(todayIso());
    setCustomerName("");
    setSelectedReturnJob(null);
    setSelectedScheduledJob(null);
    setWorkingSolo(false);
    setAddons(EMPTY_ADDONS);
    setAddonNote("");
    setWeighIns({});
    lastDefaultsKey.current = "";
  }

  function handleQtyChange(lineKey, value) {
    setLineQuantities((current) => ({ ...current, [lineKey]: value }));
  }

  function handleWeighIn(lineKey, value) {
    setWeighIns((current) => ({ ...current, [lineKey]: value }));
  }

  function applyOpenJob(value) {
    setCustomerName(value);
    const typed = String(value).toLowerCase();
    const match = openJobs.find((job) => String(job.jobName || job.jobId).toLowerCase() === typed || String(job.jobId).toLowerCase() === typed);
    setSelectedReturnJob(match || null);
    setStatus({ type: "", text: "" });
    if (!match) { setLineQuantities({}); return; }
    setCrewLead(match.crewLead || "");
    const loadedCrew = String(match.crewMembers || "").split(",").map((s) => s.trim()).filter(Boolean);
    setCrewMembers(loadedCrew);
    setWorkingSolo(loadedCrew.length === 0);
    const defaults = {};
    const weighDefaults = {};
    normalizeReturnLines(match).forEach((line) => { defaults[line.lineKey] = ""; weighDefaults[line.lineKey] = emptyWeighIn(); });
    setLineQuantities(defaults);
    setWeighIns(weighDefaults);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setStatus({ type: "", text: "" });
    const isReturn = mode === "RETURN";
    const submissionLines = isReturn ? returnLines : lines;

    if (!isReturn) {
      if (lbMode && takesPolyaspartic && !paSpeedId) {
        setStatus({ type: "error", text: "Pick the polyaspartic speed you're loading." });
        return;
      }
      if (lbMode && lines.some((line) => isLbLine(line) && weighInLb(densities, line.materialId, weighIns[line.lineKey]) <= 0)) {
        setStatus({ type: "error", text: "Every liquid needs something on the trailer: sealed containers, an opened container's weight, or both." });
        return;
      }
      if (!customerName.trim() || !crewLead || !signature.trim() || sf <= 0 || !workDate || submissionLines.length === 0) {
        setStatus({ type: "error", text: "Pick the job, crew lead, work date, square footage, and sign before submitting." });
        return;
      }
      if (crewMembers.length === 0 && !workingSolo) {
        setStatus({ type: "error", text: `Tap everyone on the job with ${crewLead}, or tap "Just me" if nobody else is on it.` });
        return;
      }
      if (otherFlake && !notes.trim()) {
        setStatus({ type: "error", text: "Write the flake color in the notes." });
        return;
      }
    } else {
      if (!selectedReturnJob || !signature.trim() || !crewLead || !workDate || submissionLines.length === 0) {
        setStatus({ type: "error", text: "Select the loaded job, confirm who was on the job, enter returned quantities, and sign." });
        return;
      }
      if (crewMembers.length === 0 && !workingSolo) {
        setStatus({ type: "error", text: `Confirm who was on the job today with ${crewLead}, or tap "Just me".` });
        return;
      }
      const missing = submissionLines.some((line) => isLbLine(line)
        ? !weighIns[line.lineKey] || weighIns[line.lineKey].partial === ""
        : lineQuantities[line.lineKey] === undefined || lineQuantities[line.lineKey] === "");
      if (missing) {
        setStatus({ type: "error", text: "Enter what came back for each material. For pounds, fill the opened-container box (0 if none)." });
        return;
      }
      if (returnExplanationNeeded(submissionLines, lineQuantities, weighIns, densities) && !notes.trim()) {
        setStatus({ type: "error", text: "Add an explanation when the returned amount is above or below the expected return." });
        return;
      }
    }

    const payload = {
      action: isReturn ? "submitReturn" : "submitLoadout",
      // Job ID = DripJobs project ID when picked from the crew schedule (exact match in every report)
      jobId: isReturn ? selectedReturnJob.jobId : (selectedScheduledJob ? selectedScheduledJob.projectId : customerName.trim()),
      jobName: isReturn ? (selectedReturnJob.jobName || selectedReturnJob.jobId) : customerName.trim(),
      crewLead,
      crewMembers: crewMembers.join(", "),
      workDate,
      systemId: isReturn ? (selectedReturnJob.systemId || "") : system.id,
      systemName: isReturn ? (selectedReturnJob.systemName || "") : system.label,
      squareFeet: isReturn ? safeNumber(selectedReturnJob.squareFeet) : sf,
      flakeId: isReturn ? (selectedReturnJob.flakeId || "") : (hasFlake ? flakeType.id : ""),
      signature: signature.trim(),
      notes: notes.trim(),
      addons: isReturn ? "" : addonSummary(addons),
      coatedSquareFeet: isReturn ? "" : coatedSf,
      units: lbMode ? "lb" : "gal",
      lines: submissionLines.map((line) => {
        const base = {
          materialId: line.materialId,
          materialName: line.materialName,
          category: line.category,
          unit: line.unit,
          expectedUse: Number(line.expectedUse || 0),
          safetyQty: Number(line.safetyQty || 0),
          recommendedLoad: Number(line.recommendedLoad || 0),
          actualQty: isReturn ? 0 : Number(lineQuantities[line.lineKey] || 0),
          returnQty: isReturn ? Number(lineQuantities[line.lineKey] || 0) : 0,
        };
        if (!isLbLine(line)) return base;
        const w = weighIns[line.lineKey] || emptyWeighIn();
        const total = weighInLb(densities, line.materialId, w);
        const d = densityOf(densities, line.materialId);
        return {
          ...base,
          actualQty: isReturn ? 0 : total,
          returnQty: isReturn ? total : 0,
          sealedContainers: sealedSummary(line.materialId, w),
          partialLb: round1(Number(w.partial) || 0),
          prelaunchPartialLb: !isReturn && w.firstWeigh ? round1(Number(w.partial) || 0) : 0,
          density: d,
          gallonsEquiv: d ? Math.round((total / d) * 100) / 100 : 0,
        };
      }),
    };

    if (testMode) {
      // Test version: keep the loadout on this phone so Return can use it. Nothing goes to the tracker sheet.
      const stored = testLoadouts();
      if (!isReturn) {
        const jobId = `TEST-${payload.jobId}`;
        const entry = { jobId, jobName: `${payload.jobName} (test)`, crewLead, crewMembers: payload.crewMembers, workDate,
          systemId: payload.systemId, systemName: payload.systemName, squareFeet: payload.squareFeet, flakeId: payload.flakeId,
          lines: payload.lines, timestamp: new Date().toLocaleString() };
        saveTestLoadouts([entry].concat(stored.filter((j) => j.jobId !== jobId)));
        setStatus({ type: "success", text: "Test loadout saved on this phone only. Switch to Return materials to finish the test." });
      } else {
        saveTestLoadouts(stored.filter((j) => j.jobId !== selectedReturnJob.jobId));
        const summary = payload.lines.map((l, i) => {
          const loaded = Number(submissionLines[i].actualQty || 0);
          const used = loaded - l.returnQty;
          const waste = used - l.expectedUse;
          return `${l.materialName}: used ${lb(used)} ${l.unit} vs ${lb(l.expectedUse)} expected (${waste >= 0 ? "+" : ""}${lb(waste)})`;
        }).join("\n");
        setOpenJobs((current) => current.filter((job) => job.jobId !== selectedReturnJob.jobId));
        setSelectedReturnJob(null);
        setCustomerName("");
        setLineQuantities({});
        setWeighIns({});
        setStatus({ type: "success", text: `Test return done (not saved to the sheet).\n${summary}` });
      }
      setSignature("");
      setNotes("");
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/.netlify/functions/material-api", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.ok === false) throw new Error(data.error || "Submission failed");
      setStatus({ type: "success", text: `${isReturn ? "Return" : "Loadout"} sign-off saved.` });
      setSignature("");
      setNotes("");
      if (!isReturn) setSelectedScheduledJob(null);
      if (isReturn) {
        const returnedJobId = selectedReturnJob.jobId;
        setOpenJobs((current) => current.filter((job) => job.jobId !== returnedJobId));
        setSelectedReturnJob(null);
        setCustomerName("");
        setLineQuantities({});
        setWeighIns({});
      }
    } catch (error) {
      setStatus({ type: "error", text: error.message || "Could not submit. Check connection and try again." });
    } finally {
      setSubmitting(false);
    }
  }

  const crewSection = (
    <>
      <SelectField label={mode === "LOADOUT" ? "Crew lead *" : "Crew lead"} value={crewLead} onChange={chooseLead}>
        <option value="">Pick the crew lead</option>
        {roster.map((name) => <option key={name} value={name}>{name}</option>)}
      </SelectField>
      {crewLead && (
        <CrewPicker
          label={mode === "LOADOUT" ? "Who's on the job" : "Who was on the job today"}
          roster={roster}
          lead={crewLead}
          selected={crewMembers}
          onToggle={toggleMember}
          solo={workingSolo}
          onSolo={chooseSolo}
        />
      )}
      <TextField label={mode === "LOADOUT" ? "Work date" : "Last day on the job"} type="date" value={workDate} onChange={setWorkDate} required />
    </>
  );

  return (
    <div className="page">
      <style>{styles}</style>
      <header className="header">
        <img className="headerLogo" src="/revival-logo.png" alt="Revival Concrete Coatings" />
      </header>
      <div className="titleBar">
        <h1>Material Loadout</h1>
        <div className="headerText">Load, return, and sign off materials and crew.</div>
      </div>
      <div className="accentBar" />
      {testMode && (
        <div className="testBanner">
          TEST VERSION, liquids in pounds. Loadouts and returns stay on this phone and are not saved to the tracker sheet.
          Densities: {Object.keys(densities).length ? "from the Densities tab" : "Simiron SDS values (Densities tab not set up yet)"}.
        </div>
      )}

      <main className="main">
        <div className="modeToggle" role="tablist" aria-label="Mode">
          <button type="button" className={mode === "LOADOUT" ? "active" : ""} onClick={() => switchMode("LOADOUT")}>Load trailer</button>
          <button type="button" className={mode === "RETURN" ? "active" : ""} onClick={() => switchMode("RETURN")}>Return materials</button>
        </div>

        <form onSubmit={handleSubmit}>
          {mode === "LOADOUT" ? (
            <>
              <TextField label="Customer" value={customerName} onChange={applyScheduledJob} placeholder="Start typing, then pick the job" required list="scheduled-jobs" />
              <datalist id="scheduled-jobs">
                {scheduledJobs.map((job) => <option key={job.projectId} value={job.label}>{job.crew || "No crew assigned"}</option>)}
              </datalist>
              {selectedScheduledJob ? (
                <div className="fieldHint jobMatch">Matched to the scheduled job{selectedScheduledJob.crew ? ` (${selectedScheduledJob.crew})` : ""}, {selectedScheduledJob.dates}.</div>
              ) : scheduledLoaded && customerName.trim().length > 2 ? (
                <div className="fieldHint jobNoMatch">Not on the crew schedule. Pick the job from the list, or check the spelling against the work order.</div>
              ) : null}

              {crewSection}

              <SelectField label="System" value={systemId} onChange={setSystemId}>
                {SYSTEMS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
              </SelectField>

              {takesBaseColor && (
                <div>
                  <SelectField label="Base color" value={baseColorId} onChange={setBaseColorId}>
                    {BASE_COLORS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
                  </SelectField>
                  {hasFlake && flakeType.hasColor && !BASE_FOR_FLAKE[flakeColor] && (
                    <div className="fieldHint baseKeyHint">{flakeColor === OTHER_COLOR ? "Pick the base coat from the work order." : `${colorLabel(flakeColor)} isn't on the base coat key. Check the work order for the base color.`}</div>
                  )}
                  {hasFlake && flakeType.hasColor && BASE_FOR_FLAKE[flakeColor] && (
                    <div className="fieldHint baseKeyHint">
                      {BASE_FOR_FLAKE[flakeColor] === baseColorId
                        ? `Base coat key: ${colorLabel(flakeColor)} goes on ${BASE_COLORS.find((b) => b.id === baseColorId).label}.`
                        : `Base coat key says ${BASE_COLORS.find((b) => b.id === BASE_FOR_FLAKE[flakeColor]).label} for ${colorLabel(flakeColor)}. Only change it if the work order says so.`}
                    </div>
                  )}
                </div>
              )}

              {lbMode && takesPolyaspartic && (
                <div>
                  <SelectField label="Polyaspartic speed *" value={paSpeedId} onChange={setPaSpeedId}>
                    <option value="">Pick the speed</option>
                    {PA_SPEEDS.map((sp) => <option key={sp.id} value={sp.id}>{sp.label}</option>)}
                  </SelectField>
                  <div className="fieldHint baseKeyHint">Each speed is its own inventory item, so we can see which speeds are on the shelf before the weather turns.</div>
                </div>
              )}

              {lbMode && takesSl1100 && (
                <>
                  <SelectField label="1100SL base color" value={sl1100ColorId} onChange={setSl1100ColorId}>
                    {SL1100_COLORS.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                  </SelectField>
                  <SelectField label="1100SL activator" value={sl1100ActivatorId} onChange={setSl1100ActivatorId}>
                    {SL1100_ACTIVATORS.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
                  </SelectField>
                </>
              )}

              {hasFlake && (
                <>
                  <SelectField label="Flake or quartz" value={flakeTypeId} onChange={chooseFlakeType}>
                    {FLAKE_TYPES.map((item) => <option key={item.id} value={item.id}>{item.label} - {item.coverage} SF/box</option>)}
                  </SelectField>
                  {flakeType.hasColor && (
                    <SelectField label="Flake color" value={flakeColor} onChange={chooseFlakeColor}>
                      {[...flakeColorsFor(flakeTypeId), OTHER_COLOR].map((c) => <option key={c} value={c}>{colorLabel(c)}</option>)}
                    </SelectField>
                  )}
                </>
              )}

              <div className="field">
                <Label>Square footage *</Label>
                <input type="number" inputMode="numeric" min="1" className={`sfInput ${sf > 0 ? "hasValue" : ""}`} placeholder="0" value={squareFeet} onChange={(event) => setSquareFeet(event.target.value)} />
                <div className="sfUnit">{Number(selectedScheduledJob?.soldSquareFeet) >= 50 ? `Sold: ${Math.round(Number(selectedScheduledJob.soldSquareFeet))} sq ft (filled in from the job; change it if the job is different)` : "Square feet (from the work order)"}</div>
              </div>

              <AddonsFields value={addons} onChange={setAddons} note={addonNote} floorSf={sf} />

              {sf > 0 ? (
                <section className="results">
                  <div className="resultsLabel">Use vs. load on trailer</div>
                  {lbMode && <div className="fieldHint lbHint">Liquids are in pounds. Count sealed containers (never weigh them). Weigh an opened container and type the pounds.</div>}
                  {lines.map((line) => isLbLine(line)
                    ? <LbMaterialCard key={line.lineKey} line={line} densities={densities} value={weighIns[line.lineKey]} onChange={handleWeighIn} />
                    : <MaterialCard key={line.lineKey} line={line} value={lineQuantities[line.lineKey]} onChange={handleQtyChange} />)}
                </section>
              ) : (
                <div className="emptyBox">Enter square footage to calculate materials.</div>
              )}

              <div className="field">
                <Label>{otherFlake ? "Notes *" : "Notes"}</Label>
                <textarea className="notes" value={notes} onChange={(event) => setNotes(event.target.value)} placeholder={otherFlake ? "Write the flake color here." : "Optional"} />
              </div>
            </>
          ) : (
            <>
              <TextField label="Customer" value={customerName} onChange={applyOpenJob} placeholder="Start typing or select the loaded job" required list="open-jobs" />
              <datalist id="open-jobs">
                {openJobs.map((job) => <option key={job.jobId} value={job.jobName || job.jobId}>{job.systemName || "Open job"}</option>)}
              </datalist>
              {!selectedReturnJob ? (
                <div className="emptyBox">Select an open loadout, then enter what came back to the shop.</div>
              ) : (
                <>
                  <div className="returnSummary">
                    <div className="returnSummaryTitle">Loaded job found</div>
                    <div className="returnSummaryGrid">
                      <div><strong>System:</strong> {selectedReturnJob.systemName || "Not listed"}</div>
                      <div><strong>Square feet:</strong> {qty(selectedReturnJob.squareFeet)}</div>
                      <div><strong>Loaded:</strong> {selectedReturnJob.workDate || selectedReturnJob.timestamp}</div>
                    </div>
                  </div>
                  {crewSection}
                  <section className="results">
                    <div className="resultsLabel">Return quantities</div>
                    {returnLines.map((line) => isLbLine(line)
                      ? <LbReturnCard key={line.lineKey} line={line} densities={densities} value={weighIns[line.lineKey]} onChange={handleWeighIn} />
                      : <ReturnMaterialCard key={line.lineKey} line={line} value={lineQuantities[line.lineKey]} onChange={handleQtyChange} />)}
                  </section>
                  <div className="field">
                    <Label>{needsReturnExplanation ? "Usage explanation *" : "Usage explanation"}</Label>
                    <textarea className="notes" value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Required if returned amount is above or below expected return. Example: extra coat, spill, shortage, change order, or material not used." />
                    <div className="fieldHint">{returnLines.some(isLbLine) ? `Pounds: explain when what came back is more than ${LB_TOLERANCE} lb off the expected amount.` : "Expected return is the safety margin. Explain any over-use or under-use."}</div>
                  </div>
                </>
              )}
            </>
          )}

          {(mode === "LOADOUT" || selectedReturnJob) && (
            <TextField label="Signature" value={signature} onChange={setSignature} placeholder="Type full name" required />
          )}

          {status.text && <div className={`status ${status.type}`}>{status.text}</div>}

          {(mode === "LOADOUT" || selectedReturnJob) && (
            <button className="submitButton" type="submit" disabled={submitting}>
              {submitting ? "Saving..." : mode === "LOADOUT" ? "Sign loadout" : "Sign return"}
            </button>
          )}
        </form>
      </main>

      <footer className="footer">Revival material calculator - field use only</footer>
    </div>
  );
}

const styles = `
@import url('https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@700;800;900&family=Barlow:wght@400;500;600&display=swap');
* { box-sizing: border-box; }
body { margin: 0; background: ${BG}; font-family: 'Barlow', sans-serif; color: ${DARK}; }
button, input, select, textarea { font: inherit; }
.page { max-width: 480px; min-height: 100vh; margin: 0 auto; background: ${BG}; }
.header { background: #fff; padding: 18px 20px 14px; text-align: center; }
.headerLogo { width: 100%; max-width: 260px; height: auto; display: block; margin: 0 auto; }
.titleBar { background: ${PRIMARY}; color: #fff; padding: 14px 20px 16px; }
h1 { font-family: 'Barlow Condensed', sans-serif; font-size: 30px; line-height: 1; margin: 0 0 4px; font-weight: 900; text-transform: uppercase; letter-spacing: 1px; color: ${ACCENT}; }
.headerText { font-size: 13px; opacity: .86; }
.accentBar { height: 5px; background: ${ACCENT}; }
.main { padding: 18px 16px 24px; }
.modeToggle { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; background: #fff; padding: 6px; border-radius: 14px; border: 1px solid #ddd; margin-bottom: 16px; }
.modeToggle button { border: 0; border-radius: 10px; padding: 12px 8px; background: transparent; color: #777; font-family: 'Barlow Condensed', sans-serif; font-weight: 800; text-transform: uppercase; letter-spacing: 1px; }
.modeToggle button.active { background: ${DARK}; color: ${ACCENT}; }
.field { margin-bottom: 14px; }
.label { display: block; font-family: 'Barlow Condensed', sans-serif; font-size: 10px; font-weight: 700; letter-spacing: 2px; text-transform: uppercase; color: #888; margin-bottom: 6px; }
.fieldHint { color: #888; font-size: 12px; margin-top: 6px; line-height: 1.35; }
.baseKeyHint { margin-top: -8px; margin-bottom: 14px; }
.jobMatch { color: ${GREEN}; font-weight: 700; margin-top: -8px; margin-bottom: 14px; }
.jobNoMatch { color: #b45309; font-weight: 700; margin-top: -8px; margin-bottom: 14px; }
.selectWrap { position: relative; }
.chevron { position: absolute; right: 14px; top: 50%; transform: translateY(-50%); color: #aaa; pointer-events: none; font-family: 'Barlow Condensed', sans-serif; font-weight: 900; }
select, .textInput, .notes { width: 100%; border: 2px solid #e0e0e0; border-radius: 10px; background: #fff; color: ${DARK}; padding: 13px 14px; outline: none; }
select { appearance: none; padding-right: 42px; }
select:focus, .textInput:focus, .notes:focus { border-color: ${PRIMARY}; }
.notes { min-height: 80px; resize: vertical; }
.chips { display: flex; flex-wrap: wrap; gap: 8px; }
.chip { border: 2px solid #ddd; background: #fff; color: #555; border-radius: 999px; padding: 9px 13px; font-weight: 600; font-size: 14px; }
.chip.on { border-color: ${PRIMARY}; background: ${PRIMARY}; color: ${ACCENT}; }
.chip.solo { border-style: dashed; }
.chip.solo.on { border-style: solid; }
.sfInput { width: 100%; padding: 16px; text-align: center; font-family: 'Barlow Condensed', sans-serif; font-size: 56px; font-weight: 900; border: 3px solid #e0e0e0; border-radius: 10px; background: #fff; color: #bbb; outline: none; }
.sfInput.hasValue { border-color: ${PRIMARY}; color: ${DARK}; }
.sfUnit { text-align: center; margin-top: 4px; font-family: 'Barlow Condensed', sans-serif; font-size: 10px; font-weight: 700; letter-spacing: 2px; text-transform: uppercase; color: #bbb; }
.resultsLabel { font-family: 'Barlow Condensed', sans-serif; font-size: 10px; font-weight: 800; color: #888; letter-spacing: 2px; text-transform: uppercase; margin: 2px 0 10px; }
.materialCard { background: #fff; border: 3px solid; border-radius: 14px; padding: 14px; margin-bottom: 12px; box-shadow: 0 1px 0 rgba(0,0,0,.04); }
.materialTitleRow { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; }
.materialCategory { font-family: 'Barlow Condensed', sans-serif; font-size: 10px; font-weight: 800; color: #888; letter-spacing: 2px; text-transform: uppercase; }
.materialName { font-weight: 700; font-size: 16px; margin-top: 2px; }
.materialDetail { color: #999; font-size: 12px; margin-top: 2px; }
.materialLoad { text-align: right; min-width: 78px; }
.materialLoadNum { font-family: 'Barlow Condensed', sans-serif; font-size: 46px; line-height: .9; font-weight: 900; }
.materialLoadUnit { font-family: 'Barlow Condensed', sans-serif; font-size: 12px; font-weight: 800; text-transform: uppercase; }
.useVsLoad { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 12px; }
.metricBox { background: #f6f6f6; border-radius: 10px; padding: 10px; }
.metricBox.safety { background: #fff7db; }
.metricLabel { color: #888; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: .8px; }
.metricValue { font-family: 'Barlow Condensed', sans-serif; font-size: 22px; font-weight: 900; margin-top: 2px; }
.qtyInputWrap { margin-top: 12px; display: grid; grid-template-columns: 1fr 95px 44px; gap: 8px; align-items: center; }
.qtyInputLabel { color: #777; font-size: 13px; font-weight: 700; }
.qtyInput { width: 100%; border: 2px solid #ddd; border-radius: 10px; padding: 10px; text-align: center; font-family: 'Barlow Condensed', sans-serif; font-size: 24px; font-weight: 900; }
.qtyUnit { font-family: 'Barlow Condensed', sans-serif; font-size: 13px; font-weight: 800; color: #777; text-transform: uppercase; }
.addonGrid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 8px; }
.miniLabel { font-size: 12px; font-weight: 600; color: #666; margin-bottom: 4px; }
.addonNote { background: #fef3c7; color: #92400e; border-radius: 8px; padding: 8px 10px; font-size: 13px; margin-bottom: 8px; line-height: 1.35; }
.emptyBox { background: #fff; border: 2px dashed #ddd; color: #aaa; border-radius: 14px; padding: 28px 16px; text-align: center; margin-bottom: 16px; font-weight: 700; }
.returnSummary { background: #fff; border: 1px solid #ddd; border-radius: 14px; padding: 13px 14px; margin-bottom: 14px; }
.returnSummaryTitle { font-family: 'Barlow Condensed', sans-serif; font-size: 14px; font-weight: 900; letter-spacing: 1px; text-transform: uppercase; color: ${DARK}; margin-bottom: 6px; }
.returnSummaryGrid { display: grid; gap: 4px; font-size: 12px; color: #666; }
.returnMetrics { display: grid; gap: 4px; margin-top: 10px; padding: 10px; background: #f6f6f6; border-radius: 10px; font-size: 12px; color: #666; }
.returnQtyInputWrap { grid-template-columns: 1fr 110px 44px; }
.testBanner { background: #fef3c7; color: #92400e; padding: 10px 16px; font-size: 13px; font-weight: 700; line-height: 1.35; }
.lbHint { margin: -4px 0 10px; color: #555; }
.lbNum { font-size: 38px; }
.loadedHeading { margin-top: 12px; }
.weighIn { margin-top: 8px; display: grid; gap: 8px; }
.sealedRow { display: flex; justify-content: space-between; align-items: center; gap: 8px; background: #f6f6f6; border-radius: 10px; padding: 8px 10px; }
.sealedLabel { font-weight: 700; font-size: 14px; }
.sealedLabel span, .subHint { display: block; font-weight: 500; font-size: 11px; color: #888; }
.stepper { display: grid; grid-template-columns: 40px 44px 40px; align-items: center; }
.stepper button { height: 40px; border: 2px solid #ddd; background: #fff; border-radius: 10px; font-size: 22px; font-weight: 800; color: ${DARK}; }
.stepperNum { text-align: center; font-family: 'Barlow Condensed', sans-serif; font-size: 24px; font-weight: 900; }
.checkRow { display: flex; gap: 8px; align-items: flex-start; font-size: 13px; color: #92400e; background: #fef3c7; border-radius: 8px; padding: 8px 10px; }
.checkRow input { margin-top: 2px; width: 18px; height: 18px; }
.weighTotal { text-align: right; font-size: 14px; color: #555; }
.status { white-space: pre-line; border-radius: 10px; padding: 12px 14px; margin-bottom: 12px; font-weight: 700; }
.status.success { background: #dcfce7; color: ${GREEN}; border: 1px solid #86efac; }
.status.error { background: #fee2e2; color: #991b1b; border: 1px solid #fecaca; }
.submitButton { width: 100%; border: 0; background: ${ACCENT}; color: ${DARK}; border-radius: 12px; padding: 15px 18px; font-family: 'Barlow Condensed', sans-serif; font-size: 18px; font-weight: 900; text-transform: uppercase; letter-spacing: 1.5px; }
.submitButton:disabled { opacity: .55; }
.footer { background: ${DARK}; color: rgba(255,255,255,.42); text-align: center; padding: 16px 20px; font-family: 'Barlow Condensed', sans-serif; font-size: 10px; font-weight: 800; letter-spacing: 1.5px; text-transform: uppercase; }
input[type=number]::-webkit-outer-spin-button, input[type=number]::-webkit-inner-spin-button { -webkit-appearance: none; }
input[type=number] { -moz-appearance: textfield; }
`;
