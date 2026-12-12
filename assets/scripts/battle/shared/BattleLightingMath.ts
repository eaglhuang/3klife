/**
 * 戰場 Q 版共用光影（spine-battle-lighting.effect）的純邏輯：預設表、lerp、單位參考點打包、bounds 合併、
 * 以及與 shader 相同的漸層數學（給單元測試與工具對照用）。不依賴 cc，可在 Node 測試直接跑。
 *
 * 規格：docs/battle-chibi-q-lighting-shader-spec.md（grok/battle-q-lighting-spec-r1 @ b7dc859f）§2、§5、§6。
 * 說明：docs/battle-q-lighting-shader.md（接法、合批方案、pma/multiply 結論）。
 *
 * 合批方案（摘要）：Skeleton.enableBatch 下所有骨架共用一份材質合批，Cocos 合批只比對材質 hash（不含 uniform 值），
 * 所以逐實例 uniform（規格 u_boundsMin/u_boundsMax）不但會打破合批，還可能被合進同一批而吃到別人的 bounds。
 * 改為把「單位參考點（bounds 底部中心）＋高度等級＋閃白強度」打包進節點世界 z（enableBatch 時頂點 z = 節點世界 z），
 * vertex shader 解碼；全域季節參數仍是 uniform。
 */

export type Season = 'spring' | 'summer' | 'autumn' | 'winter';
export type TimeOfDay = 'dawn' | 'noon' | 'dusk' | 'night';
export type Rgb = readonly [number, number, number];

/** 對應規格 §2.3 全域 uniform；顏色 0～1 線性值（直接乘在 sRGB 數值上，與規格虛擬碼一致）。 */
export interface LightingPreset {
  ambientTint: Rgb;
  brightness: number;
  contrast: number;
  saturation: number;
  /** -1＝畫面左亮、+1＝右亮；絕對值越大水平漸層越明顯（見 horizontalTerm）。 */
  lightDirX: number;
  lightStrengthH: number;
  vertStrength: number;
  rimColor: Rgb;
  rimStrength: number;
  shadowStrength: number;
}

export const SEASONS: readonly Season[] = ['spring', 'summer', 'autumn', 'winter'];
export const TIMES_OF_DAY: readonly TimeOfDay[] = ['dawn', 'noon', 'dusk', 'night'];

/** `#RRGGBB` → 0～1。 */
export function hexToRgb(hex: string): Rgb {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) throw new Error(`bad hex color: ${hex}`);
  const v = parseInt(m[1], 16);
  return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
}

type Row = [Season, TimeOfDay, string, number, number, number, number, number, number, string, number, number];
// 規格 §5.3 原表照抄（初始建議值，待實機調整）。欄位：季、時段、環境色、亮度、對比、飽和度、lightDirX、光強度、上亮下暗、亮邊色、亮邊強度、陰影深淺
const TABLE: readonly Row[] = [
  ['spring', 'dawn', '#F2F6E4', 0.95, 1.00, 1.00, -0.80, 0.12, 0.15, '#FFE2B0', 0.50, 0.40],
  ['spring', 'noon', '#F6FFE8', 1.05, 1.05, 1.05, -0.30, 0.10, 0.30, '#FFE9C4', 0.40, 0.55],
  ['spring', 'dusk', '#FFE7C8', 0.90, 1.00, 1.00, -0.85, 0.14, 0.15, '#FFC080', 0.55, 0.45],
  ['spring', 'night', '#7F8FC0', 0.60, 0.95, 0.75, -0.40, 0.06, 0.08, '#9DB4FF', 0.60, 0.30],
  ['summer', 'dawn', '#FFF1D6', 0.98, 1.02, 1.05, -0.80, 0.12, 0.18, '#FFE0A8', 0.50, 0.45],
  ['summer', 'noon', '#FFFFF2', 1.10, 1.10, 1.10, -0.25, 0.10, 0.35, '#FFF0CC', 0.35, 0.60],
  ['summer', 'dusk', '#FFD9B0', 0.92, 1.05, 1.05, -0.85, 0.15, 0.18, '#FFB070', 0.60, 0.50],
  ['summer', 'night', '#8090C8', 0.65, 0.98, 0.80, -0.40, 0.06, 0.08, '#A5BBFF', 0.60, 0.30],
  ['autumn', 'dawn', '#F8EDD8', 0.93, 1.00, 0.95, -0.80, 0.12, 0.15, '#FFDCA8', 0.50, 0.45],
  ['autumn', 'noon', '#FFF4DC', 1.02, 1.05, 1.00, -0.30, 0.10, 0.28, '#FFE4B8', 0.40, 0.55],
  ['autumn', 'dusk', '#FFCF9A', 0.88, 1.05, 1.00, -0.90, 0.16, 0.15, '#FFA860', 0.65, 0.50],
  ['autumn', 'night', '#7A88B8', 0.58, 0.95, 0.70, -0.40, 0.06, 0.08, '#9AB0F0', 0.60, 0.30],
  ['winter', 'dawn', '#E6EEF8', 0.92, 0.98, 0.80, -0.80, 0.10, 0.12, '#F0E4D0', 0.40, 0.40],
  ['winter', 'noon', '#EEF4FF', 1.00, 1.00, 0.80, -0.30, 0.08, 0.22, '#FFF2DC', 0.35, 0.50],
  ['winter', 'dusk', '#F2DCD0', 0.85, 1.00, 0.78, -0.85, 0.12, 0.12, '#FFC8A0', 0.50, 0.42],
  ['winter', 'night', '#6C7CB0', 0.55, 0.92, 0.60, -0.40, 0.05, 0.06, '#A8C0FF', 0.65, 0.28],
];

function rowToPreset(r: Row): LightingPreset {
  return {
    ambientTint: hexToRgb(r[2]), brightness: r[3], contrast: r[4], saturation: r[5], lightDirX: r[6],
    lightStrengthH: r[7], vertStrength: r[8], rimColor: hexToRgb(r[9]), rimStrength: r[10], shadowStrength: r[11],
  };
}

/** 16 組預設（4 季 × 清晨/正午/黃昏/夜晚），鍵為 `${season}/${time}`。 */
export const LIGHTING_PRESETS: Readonly<Record<string, LightingPreset>> = Object.freeze(
  TABLE.reduce<Record<string, LightingPreset>>((acc, r) => { acc[`${r[0]}/${r[1]}`] = Object.freeze(rowToPreset(r)); return acc; }, {}),
);

export function getLightingPreset(season: Season, time: TimeOfDay): LightingPreset {
  const p = LIGHTING_PRESETS[`${season}/${time}`];
  if (!p) throw new Error(`unknown lighting preset ${season}/${time}`);
  return p;
}

/**
 * 與生活場景日夜系統（shared/presentation/lighting/LightingTable.ts 的 LightingPhaseId：dawn/day/dusk/night）對接：
 * 'day' 視為正午，其餘同名。季節字串兩邊相同。
 */
export function timeOfDayFromPhase(phase: 'dawn' | 'day' | 'dusk' | 'night'): TimeOfDay {
  return phase === 'day' ? 'noon' : phase;
}

/** 中性預設：完全不改色（材質剛建好、尚未設定季節時用）。 */
export const NEUTRAL_PRESET: LightingPreset = Object.freeze({
  ambientTint: [1, 1, 1] as Rgb, brightness: 1, contrast: 1, saturation: 1, lightDirX: 0, lightStrengthH: 0,
  vertStrength: 0, rimColor: [1, 1, 1] as Rgb, rimStrength: 0, shadowStrength: 0.5,
});

// a·(1-t) + b·t：兩端點精確等於 a、b（過渡結束不殘留浮點誤差）
const lerp = (a: number, b: number, t: number): number => a * (1 - t) + b * t;
const lerpRgb = (a: Rgb, b: Rgb, t: number): Rgb => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

/** 逐欄位線性內插（規格 §5.4：數值直接 lerp、顏色在 RGB 空間 lerp）；t 夾在 0～1。 */
export function lerpPreset(a: LightingPreset, b: LightingPreset, t: number): LightingPreset {
  const k = Math.min(1, Math.max(0, t));
  return {
    ambientTint: lerpRgb(a.ambientTint, b.ambientTint, k), brightness: lerp(a.brightness, b.brightness, k),
    contrast: lerp(a.contrast, b.contrast, k), saturation: lerp(a.saturation, b.saturation, k),
    lightDirX: lerp(a.lightDirX, b.lightDirX, k), lightStrengthH: lerp(a.lightStrengthH, b.lightStrengthH, k),
    vertStrength: lerp(a.vertStrength, b.vertStrength, k), rimColor: lerpRgb(a.rimColor, b.rimColor, k),
    rimStrength: lerp(a.rimStrength, b.rimStrength, k), shadowStrength: lerp(a.shadowStrength, b.shadowStrength, k),
  };
}

/** smoothstep 緩動（過渡頭尾不突兀）；linear 時原樣。 */
export type TransitionEase = 'linear' | 'smooth';
export function easeT(t: number, ease: TransitionEase): number {
  const k = Math.min(1, Math.max(0, t));
  return ease === 'smooth' ? k * k * (3 - 2 * k) : k;
}

/**
 * 兩組預設之間的時間過渡（純狀態機，控制器每幀 step）。duration ≤ 0 立即到位。
 * 過渡中途再呼叫 start，從「目前畫面上的值」出發，不會跳色。
 */
export class LightingTransition {
  private from: LightingPreset;
  private to: LightingPreset;
  private elapsed = 0;
  private duration = 0;
  private ease: TransitionEase = 'smooth';
  private cur: LightingPreset;

  constructor(initial: LightingPreset = NEUTRAL_PRESET) {
    this.from = initial; this.to = initial; this.cur = initial;
  }

  get current(): LightingPreset { return this.cur; }
  get target(): LightingPreset { return this.to; }
  get active(): boolean { return this.elapsed < this.duration; }
  /** 0～1 進度（未在過渡中為 1）。 */
  get progress(): number { return this.duration > 0 ? Math.min(1, this.elapsed / this.duration) : 1; }

  start(to: LightingPreset, durationSec: number, ease: TransitionEase = 'smooth'): void {
    this.from = this.cur;
    this.to = to;
    this.elapsed = 0;
    this.duration = Math.max(0, durationSec);
    this.ease = ease;
    if (this.duration === 0) this.cur = to;
  }

  /** 前進 dt 秒；回傳值是否有變（控制器據此決定要不要寫材質）。 */
  step(dt: number): boolean {
    if (!this.active) return false;
    this.elapsed = Math.min(this.duration, this.elapsed + Math.max(0, dt));
    this.cur = this.elapsed >= this.duration ? this.to : lerpPreset(this.from, this.to, easeT(this.elapsed / this.duration, this.ease));
    return true;
  }
}

// ───────────────────────── uniform 打包（與 effect 的 uniform block 一一對應） ─────────────────────────

/** 陰影片作者畫的基準深淺；shadowStrength / SHADOW_REF 即陰影片 alpha 倍率（0～2）。 */
export const SHADOW_REF = 0.5;

export type Vec4 = [number, number, number, number];
export interface LightingUniforms {
  /** rgb 環境色、a 亮度 */
  u_ambient: Vec4;
  /** 對比、飽和度、lightDirX、光強度 */
  u_grade: Vec4;
  /** 上亮下暗、陰影深淺、陰影基準、陰影片旗標（由控制器逐材質實例覆寫：multiply 實例為 1） */
  u_shade: Vec4;
  /** rgb 亮邊色、a 亮邊強度 */
  u_rim: Vec4;
}

export function presetToUniforms(p: LightingPreset, plate = false): LightingUniforms {
  return {
    u_ambient: [p.ambientTint[0], p.ambientTint[1], p.ambientTint[2], p.brightness],
    u_grade: [p.contrast, p.saturation, p.lightDirX, p.lightStrengthH],
    u_shade: [p.vertStrength, p.shadowStrength, SHADOW_REF, plate ? 1 : 0],
    u_rim: [p.rimColor[0], p.rimColor[1], p.rimColor[2], p.rimStrength],
  };
}

// ───────────────────────── bounds 與單位參考點 ─────────────────────────

export interface Bounds { minX: number; minY: number; maxX: number; maxY: number }

/**
 * 骨架本地 bounds（setup pose，原點＝腳點）經節點位置與縮放換成世界 bounds。
 * scaleX < 0（翻面）時左右對調，所以 min 永遠 ≤ max。
 */
export function localToWorldBounds(local: Bounds, pos: { x: number; y: number }, scale: { x: number; y: number }): Bounds {
  const x1 = pos.x + local.minX * scale.x, x2 = pos.x + local.maxX * scale.x;
  const y1 = pos.y + local.minY * scale.y, y2 = pos.y + local.maxY * scale.y;
  return { minX: Math.min(x1, x2), minY: Math.min(y1, y2), maxX: Math.max(x1, x2), maxY: Math.max(y1, y2) };
}

/** 騎手＋馬（或任意多個骨架）合併成一個 bounds（規格 §6：視為一個整體算漸層）。 */
export function mergeBounds(...list: ReadonlyArray<Bounds | null | undefined>): Bounds | null {
  let out: Bounds | null = null;
  for (const b of list) {
    if (!b) continue;
    out = out ? { minX: Math.min(out.minX, b.minX), minY: Math.min(out.minY, b.minY), maxX: Math.max(out.maxX, b.maxX), maxY: Math.max(out.maxY, b.maxY) }
      : { minX: b.minX, minY: b.minY, maxX: b.maxX, maxY: b.maxY };
  }
  return out;
}

/** 單位參考：bounds 底部中心（世界座標）＋寬高。shader 以此算 0～1 的相對位置。 */
export interface UnitRef { x: number; y: number; width: number; height: number }

export function refFromBounds(b: Bounds): UnitRef {
  return { x: (b.minX + b.maxX) / 2, y: b.minY, width: b.maxX - b.minX, height: b.maxY - b.minY };
}

/** 騎乘：騎手與馬兩個骨架（各自世界 bounds）合併後的共同參考；兩個骨架都寫同一個 ref，漸層才連續。 */
export function mountedUnitRef(rider: Bounds | null, horse: Bounds | null): UnitRef | null {
  const m = mergeBounds(rider, horse);
  return m ? refFromBounds(m) : null;
}

// ───────────────────────── 節點 z 打包（enableBatch 合批不拆） ─────────────────────────
//
// 23 bit 整數 packed = flash(5) | size(2)<<5 | qx(8)<<7 | qy(8)<<15，z = -(1 + packed / 2^23)。
// [1,2) 區間 float32 間距剛好 2^-23，所以 packed 在 CPU→頂點緩衝（Float32Array）→GPU highp 全程無損。
// z ≥ 0 為舊格式：z 即閃白強度（spine-hit-flash 相容），shader 關掉漸層只做全域調色。

export const Z_FLASH_BITS = 5;
export const Z_SIZE_BITS = 2;
export const Z_X_BITS = 8;
export const Z_Y_BITS = 8;
const FLASH_MAX = (1 << Z_FLASH_BITS) - 1; // 31
const SIZE_MAX = (1 << Z_SIZE_BITS) - 1;   // 3
const X_MAX = (1 << Z_X_BITS) - 1;         // 255
const Y_MAX = (1 << Z_Y_BITS) - 1;         // 255
const TWO_POW_23 = 8388608;

/** 參考點量化格：戰場 overlay 世界座標的可用範圍（通常＝棋盤外擴一點）。step = 範圍 / 255。 */
export interface RefGrid { originX: number; originY: number; stepX: number; stepY: number }

export function makeRefGrid(minX: number, minY: number, maxX: number, maxY: number): RefGrid {
  return { originX: minX, originY: minY, stepX: Math.max(1e-3, (maxX - minX) / X_MAX), stepY: Math.max(1e-3, (maxY - minY) / Y_MAX) };
}

/** 高度等級倍率：base × (4/3)^(idx-1) → 0.75, 1, 1.333, 1.778（shader 同式）。 */
export function sizeClassScale(idx: number): number { return Math.pow(4 / 3, idx - 1); }

/** 依實際高度挑最接近的等級（對數距離）。 */
export function sizeClassFor(heightPx: number, baseHeightPx: number): number {
  if (!(heightPx > 0) || !(baseHeightPx > 0)) return 1;
  let best = 1, bestErr = Infinity;
  for (let i = 0; i <= SIZE_MAX; i += 1) {
    const err = Math.abs(Math.log(heightPx / (baseHeightPx * sizeClassScale(i))));
    if (err < bestErr) { bestErr = err; best = i; }
  }
  return best;
}

export interface PackedRef { flashQ: number; sizeIdx: number; qx: number; qy: number }

const clampInt = (v: number, max: number): number => Math.min(max, Math.max(0, Math.round(v)));

export function quantizeRef(flash: number, ref: UnitRef, grid: RefGrid, baseHeightPx: number): PackedRef {
  return {
    flashQ: clampInt((Number.isFinite(flash) ? flash : 0) * FLASH_MAX, FLASH_MAX),
    sizeIdx: sizeClassFor(ref.height, baseHeightPx),
    qx: clampInt((ref.x - grid.originX) / grid.stepX, X_MAX),
    qy: clampInt((ref.y - grid.originY) / grid.stepY, Y_MAX),
  };
}

/**
 * 節點 z：有 ref 時打包，沒有時回傳舊格式（z = 閃白強度 0～1）。
 * 前提（與既有閃白相同）：單位節點的祖先 z = 0、scale.z = 1、只繞 z 軸旋轉，否則頂點 z ≠ 節點 z。
 */
export function encodeUnitZ(flash: number, ref: UnitRef | null, grid: RefGrid | null, baseHeightPx: number): number {
  if (!ref || !grid) return Math.min(1, Math.max(0, Number.isFinite(flash) ? flash : 0));
  const q = quantizeRef(flash, ref, grid, baseHeightPx);
  const packed = q.flashQ | (q.sizeIdx << Z_FLASH_BITS) | (q.qx << (Z_FLASH_BITS + Z_SIZE_BITS)) | (q.qy << (Z_FLASH_BITS + Z_SIZE_BITS + Z_X_BITS));
  return -(1 + packed / TWO_POW_23);
}

/** 解碼後的頂點參數（與 effect vertex shader 的 decode 逐行對應；測試用來證明兩邊一致）。 */
export interface DecodedZ { flash: number; hasRef: boolean; refX: number; refY: number; height: number; width: number }

export function decodeUnitZ(z: number, grid: RefGrid, baseHeightPx: number, baseWidthPx: number): DecodedZ {
  const zf = Math.fround(z); // 頂點緩衝是 Float32Array
  if (zf >= 0) return { flash: Math.min(1, zf), hasRef: false, refX: 0, refY: 0, height: 1, width: 1 };
  const packed = Math.floor((-zf - 1) * TWO_POW_23 + 0.5);
  const flashQ = packed % 32;
  let rest = Math.floor(packed / 32);
  const sizeIdx = rest % 4; rest = Math.floor(rest / 4);
  const qx = rest % 256; const qy = Math.floor(rest / 256);
  const s = sizeClassScale(sizeIdx);
  return { flash: flashQ / FLASH_MAX, hasRef: true, refX: grid.originX + qx * grid.stepX, refY: grid.originY + qy * grid.stepY, height: baseHeightPx * s, width: baseWidthPx * s };
}

// ───────────────────────── 漸層數學（shader 同式） ─────────────────────────

/**
 * 水平項：s = 2·(x - refX)/W 夾在 -1～1（畫面左 = -1）；gH = lightDirX · s · 光強度。
 * lightDirX < 0 → 左側為正（左亮），與規格 §2.3「-1＝左亮」一致，且 |lightDirX| 調整斜度。
 * （規格 §2.4 虛擬碼的 step 寫法在 lightDirX < 0 時反而是右亮，見說明文件「建議回填規格」。）
 */
export function horizontalTerm(worldX: number, refX: number, width: number, p: Pick<LightingPreset, 'lightDirX' | 'lightStrengthH'>): number {
  const s = Math.min(1, Math.max(-1, 2 * (worldX - refX) / Math.max(width, 1e-4)));
  return p.lightDirX * s * p.lightStrengthH;
}

/** 垂直項：ry = (y - refY)/H 夾在 0～1；gV = (ry - 0.5)·2·上亮下暗。 */
export function verticalTerm(worldY: number, refY: number, height: number, p: Pick<LightingPreset, 'vertStrength'>): number {
  const ry = Math.min(1, Math.max(0, (worldY - refY) / Math.max(height, 1e-4)));
  return (ry - 0.5) * 2 * p.vertStrength;
}

/** 某世界座標點的光照倍率（1 為中性）。只吃世界座標與 ref，與骨架 scaleX 無關 → 翻面不顛倒。 */
export function lightFactorAt(worldX: number, worldY: number, ref: UnitRef, p: LightingPreset): number {
  return 1 + horizontalTerm(worldX, ref.x, ref.width, p) + verticalTerm(worldY, ref.y, ref.height, p);
}

/** 全域調色（環境色 → 亮度 → 對比 → 飽和度），與 shader 相同順序；輸入輸出皆 straight 0～1。 */
export function gradeColor(rgb: Rgb, light: number, p: LightingPreset): Rgb {
  let r = rgb[0] * light * p.ambientTint[0] * p.brightness;
  let g = rgb[1] * light * p.ambientTint[1] * p.brightness;
  let b = rgb[2] * light * p.ambientTint[2] * p.brightness;
  r = (r - 0.5) * p.contrast + 0.5; g = (g - 0.5) * p.contrast + 0.5; b = (b - 0.5) * p.contrast + 0.5;
  const l = 0.299 * r + 0.587 * g + 0.114 * b;
  const c = (v: number): number => Math.min(1, Math.max(0, l + (v - l) * p.saturation));
  return [c(r), c(g), c(b)];
}

/**
 * Multiply 陰影片的混合結果（Cocos spine-4.2：src = DST_COLOR、dst = ONE_MINUS_SRC_ALPHA，與 pma 開關無關）。
 * out = src.rgb·dst + dst·(1 - src.a)。srcRgbOut 是 shader 實際輸出的 rgb（premultiplied 或 straight）。
 */
export function multiplyBlend(srcRgbOut: number, srcA: number, dst: number): number {
  return srcRgbOut * dst + dst * (1 - srcA);
}
