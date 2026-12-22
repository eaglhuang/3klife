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
}

export interface UltimateChoiceGeneral {
    ultimateSlots?: readonly UltimateChoiceSlot[];
    rebirthCount?: number;
    battlePrimarySkillId?: string | null;
    skillId?: string | null;
}

export interface UltimateChoice {
    /** 戰場實際施放的招式 id（battleSkillId 或主技能或通用奧義） */
    skillId: string;
    /** 來自哪個奧義槽；後備招為 null */
    ultimateId: string | null;
    /** slot：奧義槽；primary：主技能後備；generic：通用奧義後備 */
    source: 'slot' | 'primary' | 'generic';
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
        fromSlots.push({ skillId, ultimateId: slot.ultimateId, source: 'slot' });
    }
    if (fromSlots.length > 0) return fromSlots;
    if (primary) return [{ skillId: primary, ultimateId: null, source: 'primary' }];
    return [{ skillId: genericSkillId, ultimateId: null, source: 'generic' }];
}
