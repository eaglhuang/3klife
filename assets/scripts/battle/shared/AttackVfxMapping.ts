// PROG-2-9353：兵種 → 攻擊特效種類。純函式、不依賴引擎，供單元測試。
// PROG-2-9400：依兵種分開——槍兵直線刺光、盾兵衝擊圈、步兵弧形刀光、弓弩飛箭＋命中小爆、騎兵塵土加衝擊。
import { AttackStyle, attackStyleFor } from './AttackStyle';
import { attackShotsFor, AttackShotSpec } from './AttackShotStyle';

/** 特效種類：arrow 另走飛箭演出；其餘皆為畫面層閃光，貼圖沒載好時退回 effectId 的粒子刀光。 */
export type AttackVfxKind = 'slash' | 'arrow' | 'thrust' | 'bash' | 'charge';

/**
 * 刀光用已有 prefab 且會被 prewarmVfxPools 預熱的斬擊方塊（PROG-2-9353：trail_slash_* 沒有 prefab，播不出來）。
 * PROG-2-9361：原本用的 p3d_cfxr_slash_ray 粒子是拉伸模式但長度與速度倍率都是 0，等於沒有面積、線上看不到，改用設定正常的這一個。
 */
export const ATTACK_SLASH_EFFECT_ID = 'p3d_mep_charge_slash';

/** 箭矢貼圖路徑（vfx_core bundle 內，對應登錄表 proj_arrow 的 texPath）。 */
export const ATTACK_ARROW_TEXTURE_PATH = 'textures/projectile/tex_proj_arrow_v2';

/**
 * 箭矢演出的大小與飛行時間（PROG-2-9364）。
 * 原本 64×16、0.25 秒：在 1920 寬的戰場上箭太小、飛太快，玩家幾乎看不到弓兵有射箭。
 * 飛箭只是畫面演出、流程不等它飛完，拉長飛行時間不會拖慢回合。
 */
export const ATTACK_ARROW_SHOT = { width: 96, height: 24, flightSec: 0.35 } as const;

export interface AttackVfx {
  kind: AttackVfxKind;
  /** 粒子特效 id：arrow 為箭矢；其餘為貼圖未就緒時的後備刀光。 */
  effectId: string;
  style: AttackStyle;
  /** 畫面層閃光清單（弓兵為命中小爆，箭矢本體不在內）。 */
  shots: readonly AttackShotSpec[];
}

const KIND_BY_STYLE: Readonly<Record<AttackStyle, AttackVfxKind>> = {
  thrust: 'thrust', shield: 'bash', slash: 'slash', bow: 'arrow', charge: 'charge', generic: 'slash',
};

/** 依兵種選特效；弓兵（含連弩手，底兵種皆為 archer）射箭，未知兵種與武將回通用刀光，避免漏播。 */
export function attackVfxFor(troopType: string | null | undefined): AttackVfx {
  const style = attackStyleFor(troopType);
  const kind = KIND_BY_STYLE[style];
  return { kind, effectId: kind === 'arrow' ? 'proj_arrow' : ATTACK_SLASH_EFFECT_ID, style, shots: attackShotsFor(style, troopType) };
}

/**
 * 命中形狀的資料欄位（attack-vfx.json 兵種區段）。弓兵釘入震顫、騎兵放射塵；刀劍、長槍沿用既有形狀，不填。
 * 缺欄位或數值不合理時用 HIT_SHAPE_DEFAULTS，不因此漏播。
 */
export interface HitShapeData {
  impactShakePx?: unknown;
  impactShakeSec?: unknown;
  radialDustPuffs?: unknown;
  radialDustLenPx?: unknown;
}

export const HIT_SHAPE_DEFAULTS = { shakePx: 0, shakeSec: 0.14, radialDustPuffs: 0, radialDustLenPx: 56 } as const;

/** 暴擊命中時形狀放大的倍數（以一般命中為 1）。 */
export const CRIT_SIZE_MUL = 1.2;

export interface HitShape {
  kind: AttackVfxKind;
  /** 釘入震顫的最大位移（畫面像素）；0 為不震。 */
  shakePx: number;
  shakeSec: number;
  /** 放射塵團數（騎兵撞擊）；0 為不放。 */
  radialDustPuffs: number;
  radialDustLenPx: number;
  /** 形狀放大倍數：一般 1，暴擊 CRIT_SIZE_MUL。 */
  sizeMul: number;
  crit: boolean;
}

function finiteOr(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : fallback;
}

/** 依兵種與是否暴擊決定命中形狀；資料缺欄位時逐項用預設。 */
export function hitShapeFor(troopType: string | null | undefined, crit: boolean, data?: HitShapeData | null): HitShape {
  return {
    kind: attackVfxFor(troopType).kind,
    shakePx: finiteOr(data?.impactShakePx, HIT_SHAPE_DEFAULTS.shakePx),
    shakeSec: finiteOr(data?.impactShakeSec, HIT_SHAPE_DEFAULTS.shakeSec),
    radialDustPuffs: Math.floor(finiteOr(data?.radialDustPuffs, HIT_SHAPE_DEFAULTS.radialDustPuffs)),
    radialDustLenPx: finiteOr(data?.radialDustLenPx, HIT_SHAPE_DEFAULTS.radialDustLenPx),
    sizeMul: crit ? CRIT_SIZE_MUL : 1,
    crit,
  };
}

/**
 * 弓箭釘入後的震顫位移（畫面像素）。elapsedSec 為釘入後經過的秒數，震幅隨時間遞減，超過 shakeSec 即停。
 * seed 讓不同支箭的震向不同。
 */
export function impactShakeOffset(elapsedSec: number, shakePx: number, shakeSec: number, seed: number): { x: number; y: number } {
  if (!(shakePx > 0) || !(shakeSec > 0) || !(elapsedSec >= 0) || elapsedSec > shakeSec) return { x: 0, y: 0 };
  const k = 1 - elapsedSec / shakeSec;
  return { x: Math.sin(elapsedSec * 90 + seed) * shakePx * k, y: Math.cos(elapsedSec * 70 + seed) * shakePx * k * 0.5 };
}
