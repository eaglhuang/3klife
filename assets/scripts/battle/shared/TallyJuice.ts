// @spec-source → 虎符卡外框 7 階（PROG-2-10881）、戰法 SSR/UR 閃現（PROG-2-1861）；本檔為虎符爽感（只動演出，不動數值）
/**
 * TallyJuice — 虎符爽感的純決策（不依賴 cc，可直接單元測試）。
 *
 * - 部署爆發：虎符部隊落地時，依卡面外框階（白→彩）決定爆發色與大小、光芒數；階越高越大、光芒越多。
 * - R／SR 戰法閃現：比 SSR／UR 小、短的同款閃現；SSR／UR 的時序與大小維持原樣（tacticFlashStyleOf 預設不變）。
 *
 * 外框色取自 resources/ui-spec/tiger-tally-card-theme.json 的 frameTiers.tint；外框階規則取自 frameTierRules。
 * Unity 對照：像一張 ScriptableObject 查表（frame preset → VFX 參數），演出端只吃參數。
 */
import themeJson from '../../../resources/ui-spec/tiger-tally-card-theme.json';
import type { TallyTier } from '../../core/systems/TallyCardStyle';
import { tallyTierOfQuality } from '../../core/systems/TallyCardStyle';
import { resolveTallyFrameTier, tallyFrameTierRank, type TallyFrameTierId, type TallyFrameTierRules } from '../../core/systems/TallyFrameTier';
import type { TacticFlashTiming, TacticFlashView } from '../../shared/interfaces/IBattleUIComponents';
import type { Rgb } from './BattleJuice';
import { TACTIC_FLASH_TIMING, tallyTacticOf } from './TacticVfxHooks';

interface TallyThemeSubset {
    frameTiers: Record<TallyFrameTierId, { tint: readonly number[] }>;
    frameTierRules: TallyFrameTierRules;
}
const THEME = themeJson as unknown as TallyThemeSubset;

/** 部署爆發參數（BattleJuiceFx.playBurst 的 style） */
export interface TallyDeployBurst {
    tint: Rgb;
    /** 爆發整體大小倍率（白 0.8 → 彩 1.4） */
    scale: number;
    /** 光芒數（白 6 → 彩 18） */
    rays: number;
}

/** 外框階 → 部署爆發參數。階序 1（白）～7（彩）；大小與光芒數逐階遞增。 */
export function tallyDeployBurstOf(frame: TallyFrameTierId): TallyDeployBurst {
    const rank = Math.max(1, tallyFrameTierRank(frame));
    const t = THEME.frameTiers[frame]?.tint ?? [255, 255, 255, 255];
    return {
        tint: [t[0], t[1], t[2]],
        scale: 0.8 + 0.1 * (rank - 1),
        rays: 6 + 2 * (rank - 1),
    };
}

/** 卡面品階＋星級 → 外框階（規則表在主題資料）。 */
export function tallyFrameOfCard(tier: TallyTier, star: number): TallyFrameTierId {
    return resolveTallyFrameTier(THEME.frameTierRules, tier, star);
}

/** 持有卡品質字串（TigerTallyQuality）→ 部署爆發；查不到品質回 null（不出爆發）。 */
export function tallyDeployBurstOfQuality(quality: string | null | undefined, star: number): TallyDeployBurst | null {
    const tier = tallyTierOfQuality(quality);
    if (!tier) return null;
    return tallyDeployBurstOf(tallyFrameOfCard(tier, star));
}

/** R／SR 戰法閃現的時序（比 SSR／UR 短約一半）。 */
export const TALLY_SMALL_FLASH_TIMING: TacticFlashTiming = { slideIn: 0.12, hold: 0.45, fadeOut: 0.2 };
/** R／SR 戰法閃現的版面倍率（立繪框、文字、暗帶高度）。 */
export const TALLY_SMALL_FLASH_SCALE = 0.6;

export interface TacticFlashStyle {
    timing: TacticFlashTiming;
    scale: number;
}

/** 依品質取閃現風格：R／SR 小而短；SSR／UR（與其他）維持原本的時序與大小（不動）。 */
export function tacticFlashStyleOf(quality: string): TacticFlashStyle {
    if (quality === 'R' || quality === 'SR') return { timing: TALLY_SMALL_FLASH_TIMING, scale: TALLY_SMALL_FLASH_SCALE };
    return { timing: TACTIC_FLASH_TIMING, scale: 1 };
}

/**
 * R／SR 戰法的小閃現資料（只給 R／SR；SSR／UR 仍由 tacticFlashOf 負責，不改它的回傳，
 * 因為 planSkillCast 用它決定要不要出招式名橫幅與蓄力時序）。查不到虎符或品質不是 R／SR 就回 null。
 */
export function tacticSmallFlashOf(battleSkillId: string, side: TacticFlashView['side']): TacticFlashView | null {
    const row = tallyTacticOf(battleSkillId);
    if (!row || (row.quality !== 'R' && row.quality !== 'SR')) return null;
    return { side, quality: row.quality, caption: row.tallyName };
}
