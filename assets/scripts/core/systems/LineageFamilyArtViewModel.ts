// @spec-source → 家族傳承雙層規格書.md (doc_spec_1495) §4A.1–4A.2 家學奧義、§12 傳承頁（PROG-2-11364）
/**
 * LineageFamilyArtViewModel — 傳承頁「家學格」的資料層 ViewModel（純邏輯，不依賴 cc，不碰 UI 節點）
 *
 * 輸入為後代名單與家學奧義紀錄（LineageSaveSlice.familyArt）的讀取結果，輸出每位後代的顯示列：
 * 是否已覺醒、來源祖先、覺醒回合。沒有紀錄的後代一律顯示「尚未覺醒」。
 * 所有文字只輸出 i18n key 與參數（LineageText），由 UI 端以四語系字典翻譯，本檔不寫死任何顯示字串。
 * 覺醒回合由呼叫端以 awakenYearByChildId 提供（紀錄本身只存出生年 grantedYear，未存開蒙生效年）；
 * 缺值時顯示「覺醒回合未記錄」，不以出生年冒充。
 */

import { queryFamilyArt } from './LineageFamilyArtRecord';
import type { FamilyArtRecord } from '../shared-base/SharedBaseTypes';
import type { LineageText } from './LineageRecordViewModel';

export const FAMILY_ART_KEY_PREFIX = 'ui.lineage.family_art';

/** 傳承頁後代名單的一位人物（由呼叫端從存檔與人物資料組出）。 */
export interface FamilyArtDescendantInput {
    childId: string;
    name: string;
}

export interface LineageFamilyArtInput {
    /** 後代名單（順序即顯示順序）。 */
    descendants: readonly FamilyArtDescendantInput[];
    /** LineageSaveSlice.familyArt 的存檔分區；舊檔可為 undefined。 */
    slice: unknown;
    /** 人物 id → 顯示名（來源祖先用）；查不到時退回 id。 */
    personNames?: Readonly<Record<string, string>>;
    /** 家學奧義 artId → 顯示名；查不到時顯示「未知奧義」。 */
    artNames?: Readonly<Record<string, string>>;
    /** childId → 開蒙生效的回合（年）；未提供或缺值時顯示「未記錄」。 */
    awakenYearByChildId?: Readonly<Record<string, number>>;
}

export interface FamilyArtSourceAncestor {
    id: string;
    name: string;
}

export interface LineageFamilyArtRow {
    childId: string;
    childName: string;
    /** 是否已覺醒（紀錄存在且已生效）。 */
    awakened: boolean;
    /** 狀態文字：已覺醒或尚未覺醒。 */
    status: LineageText;
    /** 家學奧義名稱；無紀錄為 null。 */
    artName: LineageText | null;
    /** 來源祖先（持有此奧義的父母）；無紀錄為空陣列。 */
    sources: readonly FamilyArtSourceAncestor[];
    /** 來源文字（例：來源：張遼、蔡琰）；無紀錄為「來源未記錄」。 */
    sourceText: LineageText;
    /** 覺醒回合文字；尚未覺醒或未記錄時給對應 key。 */
    awakenTurn: LineageText;
}

export interface LineageFamilyArtViewModel {
    title: LineageText;
    /** 無後代時顯示的空狀態文字；有後代為 null。 */
    emptyText: LineageText | null;
    rows: readonly LineageFamilyArtRow[];
}

function nameOf(id: string, names: Readonly<Record<string, string>> | undefined): string {
    const n = names?.[id];
    return typeof n === 'string' && n.length > 0 ? n : id;
}

function sourcesOf(rec: FamilyArtRecord, names: Readonly<Record<string, string>> | undefined): FamilyArtSourceAncestor[] {
    return rec.fromParentIds.map((id) => ({ id, name: nameOf(id, names) }));
}

function buildRow(
    descendant: FamilyArtDescendantInput,
    input: LineageFamilyArtInput,
): LineageFamilyArtRow {
    const rec = queryFamilyArt(input.slice, descendant.childId);
    const base = {
        childId: descendant.childId,
        childName: descendant.name,
    };
    if (!rec) {
        return {
            ...base,
            awakened: false,
            status: { key: `${FAMILY_ART_KEY_PREFIX}.pending` },
            artName: null,
            sources: [],
            sourceText: { key: `${FAMILY_ART_KEY_PREFIX}.source_unknown` },
            awakenTurn: { key: `${FAMILY_ART_KEY_PREFIX}.turn_none` },
        };
    }

    const sources = sourcesOf(rec, input.personNames);
    const sourceText: LineageText =
        sources.length > 0
            ? { key: `${FAMILY_ART_KEY_PREFIX}.source`, params: { names: sources.map((s) => s.name).join('、') } }
            : { key: `${FAMILY_ART_KEY_PREFIX}.source_unknown` };
    const artDisplay = input.artNames?.[rec.artId];
    const artName: LineageText =
        typeof artDisplay === 'string' && artDisplay.length > 0
            ? { key: `${FAMILY_ART_KEY_PREFIX}.art_name`, params: { name: artDisplay } }
            : { key: `${FAMILY_ART_KEY_PREFIX}.art_unknown` };

    const awakenYear = input.awakenYearByChildId?.[descendant.childId];
    const awakened = rec.activated;
    let awakenTurn: LineageText;
    if (!awakened) {
        awakenTurn = { key: `${FAMILY_ART_KEY_PREFIX}.turn_none` };
    } else if (typeof awakenYear === 'number' && Number.isFinite(awakenYear)) {
        awakenTurn = { key: `${FAMILY_ART_KEY_PREFIX}.turn`, params: { year: Math.floor(awakenYear) } };
    } else {
        awakenTurn = { key: `${FAMILY_ART_KEY_PREFIX}.turn_unrecorded` };
    }

    return {
        ...base,
        awakened,
        status: { key: awakened ? `${FAMILY_ART_KEY_PREFIX}.awakened` : `${FAMILY_ART_KEY_PREFIX}.pending` },
        artName,
        sources,
        sourceText,
        awakenTurn,
    };
}

/** 由後代名單與家學奧義存檔，組出傳承頁「家學格」的顯示結構。 */
export function buildLineageFamilyArtViewModel(input: Readonly<LineageFamilyArtInput>): LineageFamilyArtViewModel {
    const rows = input.descendants.map((d) => buildRow(d, input));
    return {
        title: { key: `${FAMILY_ART_KEY_PREFIX}.title` },
        emptyText: rows.length === 0 ? { key: `${FAMILY_ART_KEY_PREFIX}.empty` } : null,
        rows,
    };
}
