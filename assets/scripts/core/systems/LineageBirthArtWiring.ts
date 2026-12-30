// @spec-source → 家族傳承雙層規格書.md (doc_spec_1495) §4A.1–4A.2；拆卡 PROG-2-11349（接線）
/**
 * LineageBirthArtWiring — 季推進時本季出生的親生子，寫入家學奧義紀錄（不依賴 cc，不接畫面）。
 *
 * - 只處理母親本季待產結束的子嗣（與 GameSession 誕生贈禮同一篩選），年齡 ≤ 1。
 * - 孤兒、再育體（沒有父或母 id）不寫入。
 * - 亂數種子由孩子 id＋父母 id 派生，同一孩子每次結果相同；已有紀錄時由 recordBirthFamilyArt 擋下，不重抽。
 * - 父母的已會奧義池目前沒有資料來源，暫傳空池，由主屬性對照補位（規格 §4A.2 空池補位）。
 */

import { normalizeLineageSlice, type LineageSaveSlice } from '../shared-base/SharedBaseTypes';
import { createSeededRng } from '../economy/GeneralTradeDecision';
import { loadDefaultArtConfig, type GeneralStats } from './LineageDefaultArt';
import { resolveInheritedFamilyArt } from './LineageInheritedArt';
import { recordBirthFamilyArt } from './LineageFamilyArtRecord';
import defaultArtRaw from '../../../resources/data/family-default-art.json';

/** 本檔需要的武將欄位（GeneralConfig 的子集；缺值視為未知）。 */
export interface BirthArtCandidate {
    id: string;
    age?: number;
    fatherId?: string | null;
    motherId?: string | null;
    str?: number;
    int?: number;
    lea?: number;
    pol?: number;
    cha?: number;
    luk?: number;
}

const defaultArtConfig = loadDefaultArtConfig(defaultArtRaw);

/**
 * 寫入本季出生親生子的家學奧義紀錄，回傳新的 lineage 分區（不改動傳入物件）。
 * @param bornMotherIds 本季待產結束的母親 id（與 advanceBreedingSeason 的 pregnancyEnded 相同）
 * @param year 出生年份（存檔記錄用）
 */
export function recordNewbornFamilyArts(
    slice: unknown,
    roster: readonly BirthArtCandidate[],
    bornMotherIds: readonly string[],
    year: number,
): LineageSaveSlice {
    let next = normalizeLineageSlice(slice);
    if (bornMotherIds.length === 0) return next;

    const byId = new Map(roster.map((g) => [g.id, g] as const));
    const statsOf = (generalId: string): GeneralStats | undefined => {
        const g = byId.get(generalId);
        if (!g) return undefined;
        return { str: g.str, int: g.int, lea: g.lea, pol: g.pol, cha: g.cha, luk: g.luk };
    };
    const newborns = roster.filter((g) => bornMotherIds.includes(g.motherId ?? '') && (g.age ?? 0) <= 1);
    for (const baby of newborns) {
        const fatherId = baby.fatherId ?? null;
        const motherId = baby.motherId ?? null;
        if (!fatherId && !motherId) continue;
        const grant = resolveInheritedFamilyArt({
            origin: 'biological',
            fatherId,
            motherId,
            defaultArtConfig,
            statsOf,
            rng: createSeededRng(`${baby.id}|${fatherId ?? ''}|${motherId ?? ''}`),
        });
        next = recordBirthFamilyArt(next, { childId: baby.id, year, grant });
    }
    return next;
}
