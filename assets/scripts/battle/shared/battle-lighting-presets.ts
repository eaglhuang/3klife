/**
 * 戰場 Q 版共用光影：16 組季節×日夜預設表（version 1）、預設間 lerp、依戰場時間與季節取樣的純函式、
 * 以及對 battle-lighting-presets.schema.json 的 JSON Schema 驗證器。
 *
 * 不依賴 cc，可在 Node 直接跑（tests/BattleLightingPresets.test.ts）。
 * 數值與 BattleLightingMath.ts 的 TABLE（規格 §5.3 初始建議值）相同；測試會逐欄比對兩份表，避免兩邊飄掉。
 * 數值仍是初始建議值，待 Cocos 實機調整。
 *
 * 顏色：表內用 `#RRGGBB`（JSON 友善），hexToRgb 轉成 0～1，直接乘在 sRGB 數值上（與規格虛擬碼一致）。
 */

export type Season = 'spring' | 'summer' | 'autumn' | 'winter';
export type TimeOfDay = 'dawn' | 'noon' | 'dusk' | 'night';
export type Rgb = readonly [number, number, number];

export const SEASONS: readonly Season[] = ['spring', 'summer', 'autumn', 'winter'];
/** 順序即一個日夜循環內的先後：清晨 → 正午 → 黃昏 → 夜晚 → （回到清晨）。 */
export const TIMES_OF_DAY: readonly TimeOfDay[] = ['dawn', 'noon', 'dusk', 'night'];

/** 執行期使用的預設（顏色已轉成 0～1）。 */
export interface LightingPresetV1 {
  ambientTint: Rgb;
  brightness: number;
  contrast: number;
  saturation: number;
  /** -1＝畫面左亮、+1＝右亮。 */
  lightDirX: number;
  lightStrengthH: number;
  vertStrength: number;
  rimColor: Rgb;
  rimStrength: number;
  shadowStrength: number;
}

/** 表內一列（JSON 形狀，顏色為 `#RRGGBB`）。 */
export interface LightingPresetRowV1 {
  season: Season;
  time: TimeOfDay;
  ambientTint: string;
  brightness: number;
  contrast: number;
  saturation: number;
  lightDirX: number;
  lightStrengthH: number;
  vertStrength: number;
  rimColor: string;
  rimStrength: number;
  shadowStrength: number;
}

export interface LightingPresetTableV1 {
  version: 1;
  presets: LightingPresetRowV1[];
}

/** 16 組預設表。對應 battle-lighting-presets.schema.json。 */
export const LIGHTING_PRESET_TABLE_V1: LightingPresetTableV1 = {
  version: 1,
  presets: [
    { season: 'spring', time: 'dawn', ambientTint: '#F2F6E4', brightness: 0.95, contrast: 1.00, saturation: 1.00, lightDirX: -0.80, lightStrengthH: 0.12, vertStrength: 0.15, rimColor: '#FFE2B0', rimStrength: 0.50, shadowStrength: 0.40 },
    { season: 'spring', time: 'noon', ambientTint: '#F6FFE8', brightness: 1.05, contrast: 1.05, saturation: 1.05, lightDirX: -0.30, lightStrengthH: 0.10, vertStrength: 0.30, rimColor: '#FFE9C4', rimStrength: 0.40, shadowStrength: 0.55 },
    { season: 'spring', time: 'dusk', ambientTint: '#FFE7C8', brightness: 0.90, contrast: 1.00, saturation: 1.00, lightDirX: -0.85, lightStrengthH: 0.14, vertStrength: 0.15, rimColor: '#FFC080', rimStrength: 0.55, shadowStrength: 0.45 },
    { season: 'spring', time: 'night', ambientTint: '#7F8FC0', brightness: 0.60, contrast: 0.95, saturation: 0.75, lightDirX: -0.40, lightStrengthH: 0.06, vertStrength: 0.08, rimColor: '#9DB4FF', rimStrength: 0.60, shadowStrength: 0.30 },
    { season: 'summer', time: 'dawn', ambientTint: '#FFF1D6', brightness: 0.98, contrast: 1.02, saturation: 1.05, lightDirX: -0.80, lightStrengthH: 0.12, vertStrength: 0.18, rimColor: '#FFE0A8', rimStrength: 0.50, shadowStrength: 0.45 },
    { season: 'summer', time: 'noon', ambientTint: '#FFFFF2', brightness: 1.10, contrast: 1.10, saturation: 1.10, lightDirX: -0.25, lightStrengthH: 0.10, vertStrength: 0.35, rimColor: '#FFF0CC', rimStrength: 0.35, shadowStrength: 0.60 },
    { season: 'summer', time: 'dusk', ambientTint: '#FFD9B0', brightness: 0.92, contrast: 1.05, saturation: 1.05, lightDirX: -0.85, lightStrengthH: 0.15, vertStrength: 0.18, rimColor: '#FFB070', rimStrength: 0.60, shadowStrength: 0.50 },
    { season: 'summer', time: 'night', ambientTint: '#8090C8', brightness: 0.65, contrast: 0.98, saturation: 0.80, lightDirX: -0.40, lightStrengthH: 0.06, vertStrength: 0.08, rimColor: '#A5BBFF', rimStrength: 0.60, shadowStrength: 0.30 },
    { season: 'autumn', time: 'dawn', ambientTint: '#F8EDD8', brightness: 0.93, contrast: 1.00, saturation: 0.95, lightDirX: -0.80, lightStrengthH: 0.12, vertStrength: 0.15, rimColor: '#FFDCA8', rimStrength: 0.50, shadowStrength: 0.45 },
    { season: 'autumn', time: 'noon', ambientTint: '#FFF4DC', brightness: 1.02, contrast: 1.05, saturation: 1.00, lightDirX: -0.30, lightStrengthH: 0.10, vertStrength: 0.28, rimColor: '#FFE4B8', rimStrength: 0.40, shadowStrength: 0.55 },
    { season: 'autumn', time: 'dusk', ambientTint: '#FFCF9A', brightness: 0.88, contrast: 1.05, saturation: 1.00, lightDirX: -0.90, lightStrengthH: 0.16, vertStrength: 0.15, rimColor: '#FFA860', rimStrength: 0.65, shadowStrength: 0.50 },
    { season: 'autumn', time: 'night', ambientTint: '#7A88B8', brightness: 0.58, contrast: 0.95, saturation: 0.70, lightDirX: -0.40, lightStrengthH: 0.06, vertStrength: 0.08, rimColor: '#9AB0F0', rimStrength: 0.60, shadowStrength: 0.30 },
    { season: 'winter', time: 'dawn', ambientTint: '#E6EEF8', brightness: 0.92, contrast: 0.98, saturation: 0.80, lightDirX: -0.80, lightStrengthH: 0.10, vertStrength: 0.12, rimColor: '#F0E4D0', rimStrength: 0.40, shadowStrength: 0.40 },
    { season: 'winter', time: 'noon', ambientTint: '#EEF4FF', brightness: 1.00, contrast: 1.00, saturation: 0.80, lightDirX: -0.30, lightStrengthH: 0.08, vertStrength: 0.22, rimColor: '#FFF2DC', rimStrength: 0.35, shadowStrength: 0.50 },
    { season: 'winter', time: 'dusk', ambientTint: '#F2DCD0', brightness: 0.85, contrast: 1.00, saturation: 0.78, lightDirX: -0.85, lightStrengthH: 0.12, vertStrength: 0.12, rimColor: '#FFC8A0', rimStrength: 0.50, shadowStrength: 0.42 },
    { season: 'winter', time: 'night', ambientTint: '#6C7CB0', brightness: 0.55, contrast: 0.92, saturation: 0.60, lightDirX: -0.40, lightStrengthH: 0.05, vertStrength: 0.06, rimColor: '#A8C0FF', rimStrength: 0.65, shadowStrength: 0.28 },
  ],
};

/** `#RRGGBB` → 0～1。格式錯誤丟例外。 */
export function hexToRgb(hex: string): Rgb {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) throw new Error(`bad hex color: ${hex}`);
  const v = parseInt(m[1], 16);
  return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
}

function rowToPreset(r: LightingPresetRowV1): LightingPresetV1 {
  return {
    ambientTint: hexToRgb(r.ambientTint), brightness: r.brightness, contrast: r.contrast, saturation: r.saturation,
    lightDirX: r.lightDirX, lightStrengthH: r.lightStrengthH, vertStrength: r.vertStrength,
    rimColor: hexToRgb(r.rimColor), rimStrength: r.rimStrength, shadowStrength: r.shadowStrength,
  };
}

/** 鍵為 `${season}/${time}`。只在模組載入時建一次。 */
const PRESET_MAP: Readonly<Record<string, LightingPresetV1>> = Object.freeze(
  LIGHTING_PRESET_TABLE_V1.presets.reduce<Record<string, LightingPresetV1>>((acc, r) => {
    acc[`${r.season}/${r.time}`] = Object.freeze(rowToPreset(r)) as LightingPresetV1;
    return acc;
  }, {}),
);

/** 依季節與時段取預設。未知組合丟例外（呼叫端傳入的字串未經型別檢查時才會發生）。 */
export function selectLightingPreset(season: Season, time: TimeOfDay): LightingPresetV1 {
  const p = PRESET_MAP[`${season}/${time}`];
  if (!p) throw new Error(`unknown lighting preset ${season}/${time}`);
  return p;
}

// ─────────────────────────────────────────────────────────────────────────────
//  lerp
// ─────────────────────────────────────────────────────────────────────────────

// a·(1-t) + b·t：t=0、t=1 時精確等於 a、b（不殘留浮點誤差）
const lerpNum = (a: number, b: number, t: number): number => a * (1 - t) + b * t;
const lerpRgb = (a: Rgb, b: Rgb, t: number): Rgb => [lerpNum(a[0], b[0], t), lerpNum(a[1], b[1], t), lerpNum(a[2], b[2], t)];

/** 逐欄位線性內插（數值直接 lerp，顏色在 RGB 空間 lerp）。t 夾在 0～1，回傳新物件，不改輸入。 */
export function lerpLightingPreset(a: LightingPresetV1, b: LightingPresetV1, t: number): LightingPresetV1 {
  const k = Number.isFinite(t) ? Math.min(1, Math.max(0, t)) : 0;
  return {
    ambientTint: lerpRgb(a.ambientTint, b.ambientTint, k),
    brightness: lerpNum(a.brightness, b.brightness, k),
    contrast: lerpNum(a.contrast, b.contrast, k),
    saturation: lerpNum(a.saturation, b.saturation, k),
    lightDirX: lerpNum(a.lightDirX, b.lightDirX, k),
    lightStrengthH: lerpNum(a.lightStrengthH, b.lightStrengthH, k),
    vertStrength: lerpNum(a.vertStrength, b.vertStrength, k),
    rimColor: lerpRgb(a.rimColor, b.rimColor, k),
    rimStrength: lerpNum(a.rimStrength, b.rimStrength, k),
    shadowStrength: lerpNum(a.shadowStrength, b.shadowStrength, k),
  };
}

/** smoothstep 緩動：t 夾在 0～1，t=0→0、t=1→1。 */
export function easeSmooth(t: number): number {
  const k = Number.isFinite(t) ? Math.min(1, Math.max(0, t)) : 0;
  return k * k * (3 - 2 * k);
}

// ─────────────────────────────────────────────────────────────────────────────
//  依戰場時間取樣
// ─────────────────────────────────────────────────────────────────────────────

/** 一個日夜循環的秒數（預設 240 秒，每段 60 秒）。 */
export const DEFAULT_CYCLE_SEC = 240;
/** 每段末尾用來過渡到下一段的比例（預設 0.2＝每段最後 20% 時間 lerp）。 */
export const DEFAULT_BLEND_FRAC = 0.2;

export interface TimeOfDaySample {
  time: TimeOfDay;
  /** 在該段內的進度 0～1（段首 0，段尾趨近 1）。 */
  segmentProgress: number;
}

/**
 * 戰場時間 → 日夜段。循環取模，負數與 NaN 視為 0。
 * 四段等長：[0,¼) 清晨、[¼,½) 正午、[½,¾) 黃昏、[¾,1) 夜晚。
 */
export function timeOfDayAt(battleSec: number, cycleSec: number = DEFAULT_CYCLE_SEC): TimeOfDaySample {
  const cycle = cycleSec > 0 ? cycleSec : DEFAULT_CYCLE_SEC;
  const s = Number.isFinite(battleSec) ? battleSec : 0;
  const phase = ((s % cycle) + cycle) % cycle / cycle; // 0 ≤ phase < 1
  const idx = Math.min(TIMES_OF_DAY.length - 1, Math.floor(phase * TIMES_OF_DAY.length));
  const segStart = idx / TIMES_OF_DAY.length;
  const segProgress = (phase - segStart) * TIMES_OF_DAY.length;
  return { time: TIMES_OF_DAY[idx], segmentProgress: Math.min(1, Math.max(0, segProgress)) };
}

/**
 * 依季節與戰場時間取樣光影：段內前 (1-blendFrac) 為該段預設；段尾 blendFrac 內以 smoothstep 過渡到下一段。
 * 段尾在 progress=1 時正好等於下一段預設，所以循環首尾（夜→清晨）連續、段與段之間不跳色。
 */
export function sampleLighting(
  season: Season,
  battleSec: number,
  cycleSec: number = DEFAULT_CYCLE_SEC,
  blendFrac: number = DEFAULT_BLEND_FRAC,
): LightingPresetV1 {
  const bf = Number.isFinite(blendFrac) ? Math.min(1, Math.max(0, blendFrac)) : DEFAULT_BLEND_FRAC;
  const { time, segmentProgress } = timeOfDayAt(battleSec, cycleSec);
  const idx = TIMES_OF_DAY.indexOf(time);
  const cur = selectLightingPreset(season, time);
  const blendStart = 1 - bf;
  if (bf <= 0 || segmentProgress < blendStart) return cur;
  const next = selectLightingPreset(season, TIMES_OF_DAY[(idx + 1) % TIMES_OF_DAY.length]);
  const u = bf > 0 ? (segmentProgress - blendStart) / bf : 1;
  return lerpLightingPreset(cur, next, easeSmooth(u));
}

// ─────────────────────────────────────────────────────────────────────────────
//  JSON Schema 驗證（子集：$ref(#/…)、type、const、enum、pattern、minimum、maximum、required、
//  properties、additionalProperties:false、items、minItems、maxItems）
// ─────────────────────────────────────────────────────────────────────────────

/** 任何 JSON Schema 物件（以 unknown 承接，避免綁定第三方型別）。 */
export type JsonSchemaNode = { readonly [key: string]: unknown };

function resolveRef(root: JsonSchemaNode, ref: string): JsonSchemaNode | undefined {
  if (!ref.startsWith('#/')) return undefined;
  let cur: unknown = root;
  for (const part of ref.slice(2).split('/')) {
    if (cur === null || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return cur !== null && typeof cur === 'object' ? (cur as JsonSchemaNode) : undefined;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function typeOk(type: string, v: unknown): boolean {
  switch (type) {
    case 'object': return isPlainObject(v);
    case 'array': return Array.isArray(v);
    case 'string': return typeof v === 'string';
    case 'number': return typeof v === 'number' && Number.isFinite(v);
    case 'integer': return typeof v === 'number' && Number.isInteger(v);
    case 'boolean': return typeof v === 'boolean';
    case 'null': return v === null;
    default: return false;
  }
}

function checkNode(root: JsonSchemaNode, schema: JsonSchemaNode, value: unknown, path: string, errs: string[]): void {
  if (typeof schema.$ref === 'string') {
    const target = resolveRef(root, schema.$ref);
    if (!target) { errs.push(`${path}: unresolvable $ref ${schema.$ref}`); return; }
    checkNode(root, target, value, path, errs);
  }
  if ('const' in schema && value !== schema.const) errs.push(`${path}: must equal ${JSON.stringify(schema.const)}`);
  if (Array.isArray(schema.enum) && !schema.enum.includes(value as never)) {
    errs.push(`${path}: ${JSON.stringify(value)} not in enum`);
  }
  if (typeof schema.type === 'string' && !typeOk(schema.type, value)) {
    errs.push(`${path}: expected ${schema.type}, got ${JSON.stringify(value)}`);
    return; // 型別錯就不再往下檢查結構
  }
  if (typeof value === 'number') {
    if (typeof schema.minimum === 'number' && value < schema.minimum) errs.push(`${path}: ${value} < minimum ${schema.minimum}`);
    if (typeof schema.maximum === 'number' && value > schema.maximum) errs.push(`${path}: ${value} > maximum ${schema.maximum}`);
  }
  if (typeof value === 'string' && typeof schema.pattern === 'string') {
    if (!new RegExp(schema.pattern).test(value)) errs.push(`${path}: ${JSON.stringify(value)} does not match ${schema.pattern}`);
  }
  if (Array.isArray(value)) {
    if (typeof schema.minItems === 'number' && value.length < schema.minItems) errs.push(`${path}: fewer than ${schema.minItems} items`);
    if (typeof schema.maxItems === 'number' && value.length > schema.maxItems) errs.push(`${path}: more than ${schema.maxItems} items`);
    if (isPlainObject(schema.items)) {
      value.forEach((item, i) => checkNode(root, schema.items as JsonSchemaNode, item, `${path}[${i}]`, errs));
    }
  }
  if (isPlainObject(value)) {
    const props = isPlainObject(schema.properties) ? schema.properties as Record<string, JsonSchemaNode> : {};
    if (Array.isArray(schema.required)) {
      for (const k of schema.required as string[]) {
        if (!(k in value)) errs.push(`${path}: missing required "${k}"`);
      }
    }
    for (const k of Object.keys(value)) {
      if (k in props) checkNode(root, props[k], value[k], `${path}.${k}`, errs);
      else if (schema.additionalProperties === false) errs.push(`${path}: unknown key "${k}"`);
    }
  }
}

/**
 * 以 JSON Schema（子集）檢查資料，再加上語意檢查：16 列、季×時段各一次、version=1。
 * 回傳錯誤字串陣列；空陣列＝通過。
 */
export function validateLightingPresetTable(data: unknown, schema: JsonSchemaNode): string[] {
  const errs: string[] = [];
  checkNode(schema, schema, data, '$', errs);
  if (!isPlainObject(data) || !Array.isArray(data.presets)) return errs;
  const seen = new Set<string>();
  for (const row of data.presets as unknown[]) {
    if (!isPlainObject(row)) continue;
    const key = `${String(row.season)}/${String(row.time)}`;
    if (seen.has(key)) errs.push(`duplicate preset ${key}`);
    seen.add(key);
  }
  for (const s of SEASONS) for (const t of TIMES_OF_DAY) {
    if (!seen.has(`${s}/${t}`)) errs.push(`missing preset ${s}/${t}`);
  }
  return errs;
}
