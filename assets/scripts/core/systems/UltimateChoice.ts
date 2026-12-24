// @spec-source → 奧義系統.md §轉生解鎖規則；出征編制奧義提示與戰場一致（PROG-2-12588）
/**
 * UltimateChoice — 戰場「可選奧義」的選招規則（純函式，不依賴 cc）
 *
 * 戰場（BattleSceneLoader.buildUltimateSkills）與出征編制提示共用這一份，避免兩邊各寫一套而不一致：
 * 1. 已解鎖的奧義槽（依 slot 排序）；每格的招式 = 奧義定義的 battleSkillId，沒有就用主技能；兩者都沒有的格略過。
 * 2. 解鎖後一格都不剩：退回主技能（battlePrimarySkillId ?? skillId）。
 * 3. 連主技能都沒有：通用奧義。
 */
import { isUltimateSlotUnlocked } from './UltimateSlotUnlock';

export interface UltimateChoiceSlot {
    slot: number;
    ultimateId: string;
    unlockReincarnation: number;
    /** 學府提前送的奧義為 true */
    isUnlocked?: boolean;
    /** 子嗣繼承來的奧義（inheritedUltimates）為 true；與主技能「兩招都能放」（見 INHERITED_ULTIMATE_SHARES_SP） */
    inherited?: boolean;
}

export interface UltimateChoiceGeneral {
    ultimateSlots?: readonly UltimateChoiceSlot[];
    rebirthCount?: number;
    battlePrimarySkillId?: string | null;
    skillId?: string | null;
}

/**
 * 繼承奧義是否與主技能共用一條 SP。
 * - false（現行採用）：繼承奧義施放時不扣 SP（額外一招），主技能照常耗 SP，主技能施放頻率不變。
 * - true：與其他招共用 SP，放任一招就歸零（舊行為，供試算比較）。
 */
export const INHERITED_ULTIMATE_SHARES_SP = false;

export interface UltimateChoice {
    /** 戰場實際施放的招式 id（battleSkillId 或主技能或通用奧義） */
    skillId: string;
    /** 來自哪個奧義槽；後備招為 null */
    ultimateId: string | null;
    /** slot：奧義槽；primary：主技能後備；generic：通用奧義後備；primary-extra：有繼承奧義時另外給的主技能 */
    source: 'slot' | 'primary' | 'generic' | 'primary-extra';
    /** 這招是繼承奧義（source 為 slot 時才可能為 true） */
    inherited?: boolean;
}

/** 這一招施放時是否扣 SP（繼承奧義依 INHERITED_ULTIMATE_SHARES_SP；其餘一律扣） */
export function choiceSpendsSp(choice: Pick<UltimateChoice, 'inherited'>, sharesSp: boolean = INHERITED_ULTIMATE_SHARES_SP): boolean {
    return !choice.inherited || sharesSp;
}

export function resolveUltimateChoices(
    general: UltimateChoiceGeneral,
    defs: ReadonlyMap<string, { battleSkillId?: string | null }>,
    genericSkillId: string,
): UltimateChoice[] {
    const primary = general.battlePrimarySkillId ?? general.skillId ?? null;
    const fromSlots: UltimateChoice[] = [];
    const unlocked = [...(general.ultimateSlots ?? [])]
        .filter((slot) => isUltimateSlotUnlocked(slot, general.rebirthCount))
        .sort((left, right) => left.slot - right.slot);
    for (const slot of unlocked) {
        const skillId = defs.get(slot.ultimateId)?.battleSkillId ?? primary;
        if (!skillId) continue;
        fromSlots.push(slot.inherited ? { skillId, ultimateId: slot.ultimateId, source: 'slot', inherited: true } : { skillId, ultimateId: slot.ultimateId, source: 'slot' });
    }
    if (fromSlots.length > 0) {
        // 有繼承奧義且有主技能：主技能另外給一招（排在最後），兩招都能放
        const hasInherited = unlocked.some((slot) => slot.inherited);
        if (hasInherited && primary) fromSlots.push({ skillId: primary, ultimateId: null, source: 'primary-extra' });
        return fromSlots;
    }
    if (primary) return [{ skillId: primary, ultimateId: null, source: 'primary' }];
    return [{ skillId: genericSkillId, ultimateId: null, source: 'generic' }];
}
