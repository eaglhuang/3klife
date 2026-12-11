// @spec-source → 結業後傳承入口畫面稿 76-legacy-entry（academy-flow-1209）；開蒙 KaimengRiteService；家學奧義 LineageFamilyArtRecord；結業因子 AcademyGraduationFactors
/**
 * AcademyLineageEntryView — 結業後傳承入口的純資料模型（純邏輯，不依賴 cc）。
 *
 * 讀學府快照（結業因子）與傳承存檔（開蒙紀錄、家學奧義），整理成入口的三塊摘要與按鈕可否點：
 * 已完成開蒙、因子寫回、家學奧義。不寫存檔，寫入動作由呼叫端透過既有函式執行。
 * 文案一律給 i18n key（ui.academy.lineageentry.*），由畫面層翻譯。
 */
import { SHARED_BASE_SAVE_KEYS } from '../../shared-base/SharedBaseTypes';
import type { ISaveSlicePort } from '../../shared-base/SharedBasePorts';
import type { FamilyArtRecord, LineageKaimengRecord } from '../../shared-base/SharedBaseTypes';
import { queryKaimengRecord } from '../../services/KaimengRiteService';
import { queryFamilyArt } from '../LineageFamilyArtRecord';
import type { AcademyStateSnapshot } from './AcademyTypes';
import type { AcademyFactorRecord } from './AcademyGraduationFactors';

export type AcademyLineageKaimengState = 'locked' | 'ready' | 'done';
export type AcademyLineageFactorState = 'none' | 'rolled' | 'written';
export type AcademyLineageFamilyArtState = 'none' | 'inherited' | 'active';

export interface AcademyLineageKaimengView {
    readonly state: AcademyLineageKaimengState;
    /** 已開蒙時的學年（開蒙紀錄的 year）；未開蒙為 null */
    readonly year: number | null;
    /** 入口按鈕可否點（結業後且尚未開蒙） */
    readonly enabled: boolean;
    readonly labelKey: string;
}

export interface AcademyLineageFactorItemView {
    readonly color: AcademyFactorRecord['color'];
    readonly key: string;
    readonly stars: number;
}

export interface AcademyLineageFactorView {
    readonly state: AcademyLineageFactorState;
    readonly count: number;
    readonly items: readonly AcademyLineageFactorItemView[];
    /** 因子寫回按鈕可否點（結業後、有因子、尚未寫回） */
    readonly enabled: boolean;
    readonly labelKey: string;
}

export interface AcademyLineageFamilyArtView {
    readonly state: AcademyLineageFamilyArtState;
    /** 家學奧義 id；沒有為 null */
    readonly artId: string | null;
    /** 是否已啟用（activated） */
    readonly activated: boolean;
    /** 啟用按鈕可否點（有奧義、尚未啟用） */
    readonly enabled: boolean;
    readonly labelKey: string;
}

export interface AcademyLineageEntryViewModel {
    readonly titleKey: 'ui.academy.lineageentry.title';
    readonly childId: string;
    /** 學府是否已結業；未結業整個入口只剩提示 */
    readonly graduated: boolean;
    /** 進入傳承頁的按鈕可否點（＝已結業） */
    readonly enterEnabled: boolean;
    readonly enterLabelKey: 'ui.academy.lineageentry.btn.enter';
    readonly kaimeng: AcademyLineageKaimengView;
    readonly factors: AcademyLineageFactorView;
    readonly familyArt: AcademyLineageFamilyArtView;
}

export interface AcademyLineageEntryOptions {
    /**
     * 因子是否已寫回傳承名冊。目前傳承系統沒有公開的「因子寫回」查詢函式，
     * 由呼叫端依寫回結果傳入；缺值視為尚未寫回。
     */
    readonly factorsWritten?: boolean;
}

function buildKaimengView(graduated: boolean, record: LineageKaimengRecord | undefined): AcademyLineageKaimengView {
    if (record) {
        return { state: 'done', year: record.year, enabled: false, labelKey: 'ui.academy.lineageentry.kaimeng.done' };
    }
    if (!graduated) {
        return { state: 'locked', year: null, enabled: false, labelKey: 'ui.academy.lineageentry.kaimeng.locked' };
    }
    return { state: 'ready', year: null, enabled: true, labelKey: 'ui.academy.lineageentry.kaimeng.ready' };
}

function buildFactorView(
    graduated: boolean,
    factors: readonly AcademyFactorRecord[],
    written: boolean,
): AcademyLineageFactorView {
    const items = factors.map((f) => ({ color: f.color, key: f.key, stars: f.stars }));
    const count = items.length;
    let state: AcademyLineageFactorState;
    if (count === 0) state = 'none';
    else if (written) state = 'written';
    else state = 'rolled';
    const enabled = graduated && state === 'rolled';
    const labelKey = state === 'written'
        ? 'ui.academy.lineageentry.factor.written'
        : state === 'rolled'
            ? 'ui.academy.lineageentry.factor.rolled'
            : 'ui.academy.lineageentry.factor.none';
    return { state, count, items, enabled, labelKey };
}

function buildFamilyArtView(graduated: boolean, art: FamilyArtRecord | undefined): AcademyLineageFamilyArtView {
    if (!art) {
        return {
            state: 'none',
            artId: null,
            activated: false,
            enabled: false,
            labelKey: 'ui.academy.lineageentry.familyArt.none',
        };
    }
    if (art.activated) {
        return {
            state: 'active',
            artId: art.artId,
            activated: true,
            enabled: false,
            labelKey: 'ui.academy.lineageentry.familyArt.active',
        };
    }
    return {
        state: 'inherited',
        artId: art.artId,
        activated: false,
        enabled: graduated,
        labelKey: 'ui.academy.lineageentry.familyArt.inherited',
    };
}

/**
 * 由結業快照與傳承存檔建立結業後傳承入口資料。純函式，只讀，不寫存檔。
 * 傳承存檔透過 ISaveSlicePort 讀取（與 queryKaimengRecord 同一個入口），
 * 家學奧義走 queryFamilyArt 的 lineage 分區。
 */
export function buildAcademyLineageEntryViewModel(
    snapshot: Readonly<AcademyStateSnapshot>,
    saveSlice: ISaveSlicePort,
    options: AcademyLineageEntryOptions = {},
): AcademyLineageEntryViewModel {
    const graduated = snapshot.graduated === true;
    const childId = snapshot.childId;
    const lineageSlice = saveSlice.read(SHARED_BASE_SAVE_KEYS.lineage);
    const kaimengRecord = queryKaimengRecord(saveSlice, childId);
    const familyArt = queryFamilyArt(lineageSlice, childId);
    const factors = snapshot.graduatedFactors ?? [];
    return {
        titleKey: 'ui.academy.lineageentry.title',
        childId,
        graduated,
        enterEnabled: graduated,
        enterLabelKey: 'ui.academy.lineageentry.btn.enter',
        kaimeng: buildKaimengView(graduated, kaimengRecord),
        factors: buildFactorView(graduated, factors, options.factorsWritten === true),
        familyArt: buildFamilyArtView(graduated, familyArt),
    };
}
