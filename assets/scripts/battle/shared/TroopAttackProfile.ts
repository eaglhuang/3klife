// PROG-2-11072：小兵攻擊檔案（資料驅動）。純函式、不依賴引擎，供單元測試。
// 解決「步／工／醫／水／陷陣共用 attack_slash、連弩手沿用弓兵、大戟士只有刺擊、騎兵系外觀相同」：
// 不新增 Spine 素材，改由資料決定每個兵種（或虎符模板）播哪一個既有分動作、多快、何時命中、出手音、連發節奏。
// 資料檔 data/troop-attack-profiles.json；讀不到時用本檔 DEFAULT_TROOP_ATTACK_CONFIG（測試保證兩者一致）。
import { ATTACK_SPINE_CLIP, AttackStyle, attackStyleFor } from './AttackStyle';
import { ATTACK_IMPACT_SEC } from './AttackShotStyle';
import { attackSfxFor } from './AttackSfxMapping';
import type { MoveDustSpec } from './MoveFeedback';

export interface Rgb { r: number; g: number; b: number }

/** 一種攻擊變體：沿用既有風格的特效與命中火花，但換動作、速度、命中秒與出手音。 */
export interface AttackProfile {
  /** 特效／命中火花用的風格（AttackStyle）。 */
  style: AttackStyle;
  /** Spine 分動作名；null 沿用該風格的預設分動作。 */
  clip: string | null;
  /** 動畫倍率（動作長度／倍率不得超過交鋒動作長度）。 */
  timeScale: number;
  /** 出手後幾秒命中（受擊、跳字、受擊音都等這一刻）。 */
  impactSec: number;
  /** 出手音鍵（BATTLE_AUDIO_CUE 的值）；null 沿用兵種預設。 */
  sfxCue: string | null;
  /** 出手音量倍率。 */
  sfxVolume: number;
  /** 首發之後的連發偏移秒數（連弩：每隔一小段再射一支＋再響一聲）。 */
  volleys: number[];
}

/** 大戟士揮擊／刺擊交替規則。 */
export interface HalberdRules {
  sweep: string;
  thrust: string;
  /** 目標是這些兵種時偏好刺擊（戟尖破騎、破盾縫）。 */
  thrustVs: string[];
  /** 目標是這些兵種時偏好橫掃（輕裝一掃一片）。 */
  sweepVs: string[];
  /** 同一招最多連續幾次，超過就換另一招。 */
  maxStreak: number;
}

/** 騎兵系外觀：染色（相乘，我方才套用）與揚塵粗細、顏色（兩端之間隨機取）。 */
export interface CavalryLook {
  tint?: Rgb;
  dustScale: number;
  dustLight?: Rgb;
  dustDark?: Rgb;
}

export interface TroopAttackConfig {
  profiles: Record<string, AttackProfile>;
  byTroop: Record<string, string>;
  byTemplate: Record<string, { troop: string; variant: string }>;
  halberd: HalberdRules;
  cavalryLooks: Record<string, CavalryLook>;
}

export const DEFAULT_TROOP_ATTACK_CONFIG: TroopAttackConfig = {
  profiles: {
    engineer_smash: { style: 'shield', clip: 'attack_shield', timeScale: 0.9, impactSec: 0.39, sfxCue: 'unit-attack-hammer', sfxVolume: 1.1, volleys: [] },
    medic_poke: { style: 'thrust', clip: 'attack_spear', timeScale: 1.25, impactSec: 0.32, sfxCue: 'unit-attack-staff', sfxVolume: 0.85, volleys: [] },
    navy_sweep: { style: 'slash', clip: 'attack_slash', timeScale: 1, impactSec: 0.42, sfxCue: 'unit-attack-oar', sfxVolume: 1, volleys: [] },
    elite_infantry_cleave: { style: 'slash', clip: 'attack_slash', timeScale: 1.15, impactSec: 0.37, sfxCue: 'unit-attack-common', sfxVolume: 1.15, volleys: [] },
    halberd_sweep: { style: 'slash', clip: 'attack_slash', timeScale: 1, impactSec: 0.42, sfxCue: 'unit-attack-halberd', sfxVolume: 1.1, volleys: [] },
    halberd_thrust: { style: 'thrust', clip: 'attack_spear', timeScale: 1, impactSec: 0.4, sfxCue: 'unit-attack-thrust', sfxVolume: 1.1, volleys: [] },
    crossbow_burst: { style: 'bow', clip: 'attack_bow', timeScale: 1.5, impactSec: 0.35, sfxCue: 'unit-attack-crossbow', sfxVolume: 0.9, volleys: [0.13, 0.26] },
  },
  byTroop: { engineer: 'engineer_smash', medic: 'medic_poke', navy: 'navy_sweep' },
  byTemplate: {
    'tiger-tally-xian-zhen': { troop: 'infantry', variant: 'elite_infantry_cleave' },
    'tiger-tally-infantry-wall': { troop: 'infantry', variant: 'elite_infantry_cleave' },
    'tiger-tally-shield-line': { troop: 'shield', variant: 'halberd' },
    'tiger-tally-archer-volley': { troop: 'archer', variant: 'crossbow_burst' },
  },
  halberd: { sweep: 'halberd_sweep', thrust: 'halberd_thrust', thrustVs: ['cavalry', 'shield'], sweepVs: ['archer', 'medic', 'engineer', 'navy'], maxStreak: 2 },
  cavalryLooks: {
    'tiger-tally-cavalry-shock': { tint: { r: 205, g: 205, b: 228 }, dustScale: 1.25, dustLight: { r: 168, g: 148, b: 118 }, dustDark: { r: 118, g: 100, b: 78 } },
    'tiger-tally-bai-ma': { dustScale: 0.85, dustLight: { r: 236, g: 232, b: 222 }, dustDark: { r: 200, g: 194, b: 180 } },
  },
};

const STYLES: ReadonlyArray<AttackStyle> = ['thrust', 'shield', 'slash', 'bow', 'charge', 'generic'];
const num = (v: unknown, fallback: number, min: number, max: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
const strList = (v: unknown, fallback: string[]): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : fallback;
const rgb = (v: unknown): Rgb | undefined => {
  const o = v as Partial<Rgb> | null | undefined;
  if (!o || typeof o !== 'object') return undefined;
  const c = (x: unknown): number | null => (typeof x === 'number' && Number.isFinite(x) ? Math.min(255, Math.max(0, Math.round(x))) : null);
  const r = c(o.r), g = c(o.g), b = c(o.b);
  return r === null || g === null || b === null ? undefined : { r, g, b };
};

/**
 * 驗證並解析資料檔；格式不符的項目略過（或逐欄退回預設），整份讀不懂回預設。
 * 倍率夾在 0.5～2、時間夾在 0～3 秒，免得資料手誤讓動畫快轉或命中永遠不來。
 */
export function parseTroopAttackConfig(raw: unknown): TroopAttackConfig {
  const src = raw as Record<string, unknown> | null;
  if (!src || typeof src !== 'object') return DEFAULT_TROOP_ATTACK_CONFIG;
  const profiles: Record<string, AttackProfile> = {};
  for (const [id, p] of Object.entries((src.profiles ?? {}) as Record<string, Record<string, unknown>>)) {
    if (!p || !STYLES.includes(p.style as AttackStyle)) continue;
    const volleys = Array.isArray(p.volleys) ? p.volleys.filter((x): x is number => typeof x === 'number' && Number.isFinite(x) && x > 0 && x <= 3) : [];
    profiles[id] = {
      style: p.style as AttackStyle, clip: typeof p.clip === 'string' && p.clip ? p.clip : null,
      timeScale: num(p.timeScale, 1, 0.5, 2), impactSec: num(p.impactSec, ATTACK_IMPACT_SEC[p.style as AttackStyle], 0, 3),
      sfxCue: typeof p.sfxCue === 'string' && p.sfxCue ? p.sfxCue : null, sfxVolume: num(p.sfxVolume, 1, 0.1, 2), volleys,
    };
  }
  const byTroop: Record<string, string> = {};
  for (const [troop, id] of Object.entries((src.byTroop ?? {}) as Record<string, unknown>)) if (typeof id === 'string') byTroop[troop] = id;
  const byTemplate: Record<string, { troop: string; variant: string }> = {};
  for (const [tpl, v] of Object.entries((src.byTemplate ?? {}) as Record<string, { troop?: unknown; variant?: unknown }>)) {
    if (v && typeof v.troop === 'string' && typeof v.variant === 'string') byTemplate[tpl] = { troop: v.troop, variant: v.variant };
  }
  const h = (src.halberd ?? {}) as Record<string, unknown>;
  const d = DEFAULT_TROOP_ATTACK_CONFIG.halberd;
  const halberd: HalberdRules = {
    sweep: typeof h.sweep === 'string' ? h.sweep : d.sweep, thrust: typeof h.thrust === 'string' ? h.thrust : d.thrust,
    thrustVs: strList(h.thrustVs, d.thrustVs), sweepVs: strList(h.sweepVs, d.sweepVs), maxStreak: Math.round(num(h.maxStreak, d.maxStreak, 1, 9)),
  };
  const cavalryLooks: Record<string, CavalryLook> = {};
  for (const [tpl, l] of Object.entries((src.cavalryLooks ?? {}) as Record<string, Record<string, unknown>>)) {
    if (!l || typeof l !== 'object') continue;
    const look: CavalryLook = { dustScale: num(l.dustScale, 1, 0.3, 3) };
    const tint = rgb(l.tint), light = rgb(l.dustLight), dark = rgb(l.dustDark);
    if (tint) look.tint = tint;
    if (light) look.dustLight = light;
    if (dark) look.dustDark = dark;
    cavalryLooks[tpl] = look;
  }
  return { profiles, byTroop, byTemplate, halberd, cavalryLooks };
}

let activeConfig: TroopAttackConfig = DEFAULT_TROOP_ATTACK_CONFIG;
/** 目前生效的設定（資料檔讀到之前是預設）。 */
export function troopAttackConfig(): TroopAttackConfig { return activeConfig; }
/** 套用（或換掉）設定；傳 null 還原預設。 */
export function setTroopAttackConfig(raw: unknown): void { activeConfig = raw === null ? DEFAULT_TROOP_ATTACK_CONFIG : parseTroopAttackConfig(raw); }

// ── 大戟士：揮擊／刺擊交替 ──────────────────────────────────────

export type HalberdMove = 'sweep' | 'thrust';
export interface HalberdState { last: HalberdMove | null; streak: number }
export const HALBERD_INITIAL_STATE: HalberdState = { last: null, streak: 0 };

/**
 * 選這一下用揮擊還是刺擊（純函式，不改傳入的狀態，回傳新狀態）。
 * 規則：沒有目標偏好就交替（第一下橫掃）；目標偏好刺（騎兵、盾）或偏好掃（弓、醫、工、水）時照偏好，
 * 但同一招連續不超過 maxStreak 次，超過就換另一招，免得看起來像單一動作。
 */
export function nextHalberdMove(state: HalberdState, targetTroop: string | null | undefined, rules: HalberdRules = activeConfig.halberd): { move: HalberdMove; state: HalberdState } {
  const other = (m: HalberdMove): HalberdMove => (m === 'sweep' ? 'thrust' : 'sweep');
  let move: HalberdMove;
  if (targetTroop && rules.thrustVs.includes(targetTroop)) move = 'thrust';
  else if (targetTroop && rules.sweepVs.includes(targetTroop)) move = 'sweep';
  else move = state.last === null ? 'sweep' : other(state.last);
  if (state.last === move && state.streak >= rules.maxStreak) move = other(move);
  return { move, state: { last: move, streak: state.last === move ? state.streak + 1 : 1 } };
}

// ── 攻擊計畫 ────────────────────────────────────────────────

/** 一次出手要演的內容：動畫、特效風格、命中秒、出手音、連發。 */
export interface AttackPlan {
  /** 變體 id；沿用兵種預設時為空字串。 */
  variant: string;
  style: AttackStyle;
  /** Spine 分動作名；null 走通用攻擊動作。 */
  clip: string | null;
  timeScale: number;
  impactSec: number;
  sfxCue: string;
  sfxVolume: number;
  volleys: readonly number[];
  /** 大戟士這一下的招式；其餘為 null。 */
  halberdMove: HalberdMove | null;
}

/** 風格 → 代表兵種（特效／音效以兵種字串查表，變體換風格時用它借表）。 */
const STYLE_TROOP: Readonly<Record<AttackStyle, string>> = { thrust: 'pikeman', shield: 'shield', slash: 'infantry', bow: 'archer', charge: 'cavalry', generic: 'general' };
export function troopTypeForStyle(style: AttackStyle): string { return STYLE_TROOP[style]; }

/** 兵種（與虎符模板）對應的變體 id；沒有專屬變體回 null。模板專屬優先，底兵種要相符。 */
export function attackVariantFor(troopType: string | null | undefined, tallyTemplateId?: string | null, cfg: TroopAttackConfig = activeConfig): string | null {
  const tpl = tallyTemplateId ? cfg.byTemplate[tallyTemplateId] : undefined;
  if (tpl && tpl.troop === troopType) return tpl.variant;
  return (troopType && cfg.byTroop[troopType]) || null;
}

function planOf(variant: string, p: AttackProfile, halberdMove: HalberdMove | null): AttackPlan {
  return { variant, style: p.style, clip: p.clip, timeScale: p.timeScale, impactSec: p.impactSec, sfxCue: p.sfxCue ?? attackSfxFor(troopTypeForStyle(p.style)), sfxVolume: p.sfxVolume, volleys: p.volleys, halberdMove };
}

/** 沒有專屬變體時的計畫：與舊行為完全相同（風格預設動作、命中秒、出手音）。 */
export function defaultAttackPlan(troopType: string | null | undefined): AttackPlan {
  const style = attackStyleFor(troopType);
  return { variant: '', style, clip: ATTACK_SPINE_CLIP[style], timeScale: 1, impactSec: ATTACK_IMPACT_SEC[style], sfxCue: attackSfxFor(troopType), sfxVolume: 1, volleys: [], halberdMove: null };
}

/** 無狀態版：依兵種與模板給計畫；大戟士用 move 指定招式（沒給就橫掃）。 */
export function resolveAttackPlan(troopType: string | null | undefined, tallyTemplateId?: string | null, halberdMove?: HalberdMove | null, cfg: TroopAttackConfig = activeConfig): AttackPlan {
  const variant = attackVariantFor(troopType, tallyTemplateId, cfg);
  if (!variant) return defaultAttackPlan(troopType);
  if (variant === 'halberd') {
    const move = halberdMove ?? 'sweep';
    const id = cfg.halberd[move];
    const p = cfg.profiles[id];
    return p ? planOf(id, p, move) : defaultAttackPlan(troopType);
  }
  const p = cfg.profiles[variant];
  return p ? planOf(variant, p, null) : defaultAttackPlan(troopType);
}

/**
 * 有狀態的出手規劃：每個攻擊者各記一份大戟士招式狀態。
 * 一次出手只能呼叫 plan 一次（會推進交替狀態），之後把同一份計畫交給動畫、特效、音效、命中計時。
 */
export class AttackPlanner {
  private readonly halberd = new Map<string, HalberdState>();

  public plan(attackerId: string, troopType: string | null | undefined, tallyTemplateId?: string | null, targetTroop?: string | null, cfg: TroopAttackConfig = activeConfig): AttackPlan {
    if (attackVariantFor(troopType, tallyTemplateId, cfg) !== 'halberd') return resolveAttackPlan(troopType, tallyTemplateId, null, cfg);
    const next = nextHalberdMove(this.halberd.get(attackerId) ?? HALBERD_INITIAL_STATE, targetTroop, cfg.halberd);
    this.halberd.set(attackerId, next.state);
    return resolveAttackPlan(troopType, tallyTemplateId, next.move, cfg);
  }

  public forget(attackerId: string): void { this.halberd.delete(attackerId); }
  public reset(): void { this.halberd.clear(); }
}

// ── 騎兵系外觀 ──────────────────────────────────────────────

/** 虎符模板對應的騎兵外觀；沒有回 null（沿用一般騎兵）。 */
export function cavalryLookFor(tallyTemplateId: string | null | undefined, cfg: TroopAttackConfig = activeConfig): CavalryLook | null {
  return (tallyTemplateId && cfg.cavalryLooks[tallyTemplateId]) || null;
}

/**
 * 騎兵系揚塵：在基準揚塵（兵種＋地形決定）上乘粗細、換塵色；沒有外觀或不是塵（水花、無塵）原樣回傳。
 * 回傳新物件，不改傳入的規格。
 */
export function cavalryDustSpec(base: MoveDustSpec, look: CavalryLook | null): MoveDustSpec {
  if (!look || base.kind !== 'dust') return base;
  return { ...base, scale: base.scale * look.dustScale, ...(look.dustLight ? { colorLight: look.dustLight } : {}), ...(look.dustDark ? { colorDark: look.dustDark } : {}) };
}
