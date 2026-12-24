// @spec-source → 奧義系統.md §轉生解鎖規則；WBS ULT-03（PROG-2-1059）
/**
 * UltimateSlotUnlock — 依轉生次數解鎖奧義欄位（純邏輯，不依賴 cc）
 *
 * 規則：奧義欄位的 unlockReincarnation 小於等於武將轉數即解鎖（1 轉開奧義 1，5 轉全開）。
 * 轉數缺欄位的舊武將視為 1 轉（沿用 normalizeRebirthCount）。
 * 另外，存檔 isUnlocked 為 true 的欄位也算解鎖：學府結業會提前送下一招專屬奧義（使用者 2026-12-22 裁定）。
 * 轉數只增不減，所以既有存檔的 isUnlocked 不會比轉數多開，不需要新欄位。
 *
 * Unity 對照：像 Inspector 上的解鎖旗標，轉數變動時重新計算一次，寫回武將的槽位清單。
 */
import type { GeneralUltimateSlotConfig } from '../models/GeneralUnit';
import { normalizeRebirthCount } from './Rebirth';

export type UltimateUnlockSlot = Pick<GeneralUltimateSlotConfig, 'unlockReincarnation' | 'isUnlocked'>;

export function isUltimateSlotUnlocked(slot: UltimateUnlockSlot, rebirthCount: number | undefined): boolean {
    return slot.isUnlocked === true || slot.unlockReincarnation <= normalizeRebirthCount(rebirthCount);
}

/** 回傳新的槽位清單，每格帶 isUnlocked；提前送的欄位保留解鎖；不修改輸入 */
export function withUltimateUnlockState(slots: readonly GeneralUltimateSlotConfig[], rebirthCount: number | undefined): GeneralUltimateSlotConfig[] {
    return slots.map((slot) => ({ ...slot, isUnlocked: isUltimateSlotUnlocked(slot, rebirthCount) }));
}

export interface ExclusiveUltimateGrant {
    /** 新的槽位清單；kind 為 none 時內容不變 */
    slots: GeneralUltimateSlotConfig[];
    /** unlock：送出下一招；level：已全開，改升 1 級；none：沒送（ultimateId 有值＝全開了但沒有升級有用的招；null＝沒有專屬奧義） */
    kind: 'unlock' | 'level' | 'none';
    ultimateId: string | null;
    /** 送出或升級後的等級；none 為 0 */
    level: number;
}

const levelOfUnlocked = (slot: GeneralUltimateSlotConfig): number =>
    typeof slot.ultLevel === 'number' && Number.isFinite(slot.ultLevel) && slot.ultLevel >= 1 ? Math.floor(slot.ultLevel) : 1;

/**
 * 學府送專屬奧義（使用者 2026-12-22 裁定）：送欄位順序最前面、還沒開的一招，馬上能用；
 * 全開了（或只有一招而且已開）就把等級最低的一招升 1 級，同級取欄位最前面的。
 * 有給 levelHasEffect 時只升「升級真的會變強」的招；一招都沒有就不升，由呼叫端改給別的獎勵（總PM 2026-12-22）。
 * 每呼叫一次就送一次，同一次結業不可重複呼叫，由呼叫端負責。
 */
export function grantNextExclusiveUltimate(
    slots: readonly GeneralUltimateSlotConfig[] | undefined,
    rebirthCount: number | undefined,
    levelHasEffect: (ultimateId: string) => boolean = () => true,
): ExclusiveUltimateGrant {
    const all = [...(slots ?? [])];
    const exclusive = all.filter((slot) => slot.isExclusive && !!slot.ultimateId).sort((a, b) => a.slot - b.slot);
    if (exclusive.length === 0) return { slots: all, kind: 'none', ultimateId: null, level: 0 };
    const locked = exclusive.find((slot) => !isUltimateSlotUnlocked(slot, rebirthCount));
    const upgradable = locked ? [] : exclusive.filter((slot) => levelHasEffect(slot.ultimateId));
    if (!locked && upgradable.length === 0) return { slots: all, kind: 'none', ultimateId: exclusive[0].ultimateId, level: levelOfUnlocked(exclusive[0]) };
    const target = locked ?? upgradable.reduce((best, slot) => (levelOfUnlocked(slot) < levelOfUnlocked(best) ? slot : best));
    const level = locked ? 1 : levelOfUnlocked(target) + 1;
    return {
        slots: all.map((slot) => (slot === target ? { ...slot, isUnlocked: true, ultLevel: level } : slot)),
        kind: locked ? 'unlock' : 'level',
        ultimateId: target.ultimateId,
        level,
    };
}

/**
 * 孩子傳承來的奧義併進奧義欄位，給戰場、出征提示、武將詳情讀（使用者 2026-12-22 裁定：傳承的奧義要能用）。
 * 接在自己的欄位後面、直接算解鎖；同一招自己已有就不重複。只在讀取時合併，不寫回存檔。
 */
export function withInheritedUltimates(
    slots: readonly GeneralUltimateSlotConfig[] | undefined,
    inherited: readonly { ultimateId: string; level?: number }[] | undefined,
): GeneralUltimateSlotConfig[] {
    const merged = [...(slots ?? [])];
    for (const entry of inherited ?? []) {
        if (!entry?.ultimateId) continue;
        const own = merged.findIndex((slot) => slot.ultimateId === entry.ultimateId);
        if (own >= 0) {
            if (merged[own].isUnlocked !== true) merged[own] = { ...merged[own], isUnlocked: true };
            continue;
        }
        const slot = merged.reduce((max, s) => Math.max(max, s.slot), 0) + 1;
        merged.push({ slot, ultimateId: entry.ultimateId, unlockReincarnation: 1, isUnlocked: true, ultLevel: entry.level ?? 1 });
    }
    return merged;
}
