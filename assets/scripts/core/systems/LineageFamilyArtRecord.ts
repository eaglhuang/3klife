// @spec-source → 家族傳承雙層規格書.md (doc_spec_1495) §4A.1–4A.2；拆卡 PROG-2-11328
/**
 * LineageFamilyArtRecord — 家學奧義的紀錄與存放（純邏輯，不依賴 cc，不接畫面）。
 *
 * - 親生子出生時，把 resolveInheritedFamilyArt 的結果寫入 LineageSaveSlice.familyArt（一孩子一筆，不重抽）。
 * - 開蒙禮完成時把該筆 activated 設為 true（生效）。
 * - 孤兒、再育體沒有家學奧義，grant 為 null 時不寫入。
 * - 所有函式都回傳新物件，不改動傳入的存檔分區；舊檔缺鍵時先經 normalizeLineageSlice 補空表。
 * - 數值來自 assets/resources/data/lineage-family-art-rules.json，由 loadFamilyArtRules 讀入並 fail-fast 驗證。
 */

import { normalizeLineageSlice, type FamilyArtRecord, type LineageSaveSlice } from '../shared-base/SharedBaseTypes';
import type { FamilyArtGrant } from './LineageCompatAndArtModel';

export interface FamilyArtRules {
    readonly maxCount: 1;
    readonly tier: 1;
    readonly sharedMul: number;
}

/** 讀取家學奧義規則；缺欄位或數值不合規一律拋錯（fail-fast）。 */
export function loadFamilyArtRules(raw: unknown): FamilyArtRules {
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
        throw new Error('FamilyArtRules: 設定必須是物件');
    }
    const innate = (raw as Record<string, unknown>).innateArt as Record<string, unknown> | undefined;
    if (!innate || typeof innate !== 'object') {
        throw new Error('FamilyArtRules: 缺少 innateArt');
    }
    if (innate.maxCount !== 1) {
        throw new Error('FamilyArtRules: innateArt.maxCount 必須為 1（規格 §4A.2 數量固定 1）');
    }
    if (innate.tier !== 1) {
        throw new Error('FamilyArtRules: innateArt.tier 必須為 1（孩子一律低階開始）');
    }
    const mul = innate.sharedMul;
    if (typeof mul !== 'number' || !Number.isFinite(mul) || mul <= 0) {
        throw new Error('FamilyArtRules: innateArt.sharedMul 必須是正數');
    }
    return { maxCount: 1, tier: 1, sharedMul: mul };
}

export interface RecordBirthFamilyArtParams {
    childId: string;
    /** 出生年份（存檔記錄用，揭曉時機以此為準） */
    year: number;
    /** resolveInheritedFamilyArt 的結果；孤兒、再育體傳 null */
    grant: FamilyArtGrant | null;
}

/**
 * 親生子出生時寫入家學奧義紀錄。
 * - grant 為 null、或該孩子已有紀錄（防重抽）時，原樣回傳正規化後的分區。
 */
export function recordBirthFamilyArt(slice: unknown, params: RecordBirthFamilyArtParams): LineageSaveSlice {
    const base = normalizeLineageSlice(slice);
    if (!params.grant || base.familyArt[params.childId]) {
        return base;
    }
    const record: FamilyArtRecord = {
        childId: params.childId,
        artId: params.grant.artId,
        tier: 1,
        fromParentIds: [...params.grant.fromParentIds],
        grantedYear: params.year,
        activated: false,
    };
    return { ...base, familyArt: { ...base.familyArt, [params.childId]: record } };
}

/** 開蒙禮完成時讓家學奧義生效。無紀錄或已生效時原樣回傳。 */
export function activateFamilyArt(slice: unknown, childId: string): LineageSaveSlice {
    const base = normalizeLineageSlice(slice);
    const rec = base.familyArt[childId];
    if (!rec || rec.activated) {
        return base;
    }
    return { ...base, familyArt: { ...base.familyArt, [childId]: { ...rec, activated: true } } };
}

/** 查詢某孩子的家學奧義紀錄（無則 undefined；孤兒、再育體恆為 undefined）。 */
export function queryFamilyArt(slice: unknown, childId: string): FamilyArtRecord | undefined {
    return normalizeLineageSlice(slice).familyArt[childId];
}
