// @spec-source → 學府培育事件台詞庫規格書（doc_spec_1602）第 9 節「外出相遇台詞」
/**
 * AcademyEncounterNarration — 外出相遇結果 → 相遇情境台詞（純邏輯，不依賴 cc）。
 *
 * 輸入：引擎寫入快照的 lastOutingEncounter（#3744）、相遇武將性格、可選的上一句 lineId。
 * 流程：從紀錄的 titleKey（或 lineKey）解析地點 → 結果（bondCandidate 為真＝bond，否則 met）
 *   → selectAcademyLine 取 encounter 情境台詞（#3766）→ 組出可供畫面使用的敘事資料。
 * 沒有相遇、地點無法解析、或台詞庫缺句時回 null。
 *
 * 不重複：呼叫端把上一次結果的 lineId 當 lastLineId 傳回，同鍵多句時會避開它。
 * 本檔不改引擎、選句器、台詞庫、i18n，也不接畫面；接線端自行決定何時呼叫。
 */
import type { AcademyLineBank } from './AcademyLineBank';
import {
    selectAcademyLine,
    type AcademyEncounterPlace,
    type AcademyLineSelectOptions,
} from './AcademyLineSelector';
import type { AcademyOutingEncounterRecord } from '../systems/nurture/AcademyTypes';
import { canonicalOutingPlaceId } from '../systems/nurture/AcademyOutingPlaces';
import encounterRulesJson from '../../../resources/data/academy-outing-encounter.json';
import { isLineBlockedFor } from '../systems/AdultGate';

export interface AcademyEncounterNarrationInput {
    /** 引擎寫入快照的相遇紀錄（可為 null／undefined 表示沒有相遇） */
    lastOutingEncounter?: AcademyOutingEncounterRecord | null;
    /** 相遇武將的性格（對照表封閉集合外會退回預設性格） */
    personality: string;
    /** 上一次回傳的 lineId；同鍵多句時避開它 */
    lastLineId?: string | null;
}

export interface AcademyEncounterNarration {
    /** 句子編號（`<鍵>:<句序>`）；下次呼叫時當 lastLineId 傳回 */
    lineId: string;
    /** 取到的台詞文字（非空） */
    text: string;
    /** 相遇武將的 generalId */
    speakerId: string;
    /** 地點的 placeKey（ui.academy.outing.place.<地點>） */
    placeKey: string;
    /** 本次好感增量（取自紀錄） */
    favorDelta: number;
    /** 是否為結緣候選（取自紀錄） */
    bondCandidate: boolean;
}

interface EncounterPlaceRule {
    placeKey: string;
}

const PLACE_RULES = (encounterRulesJson as unknown as { places: Record<string, EncounterPlaceRule> }).places;
const ENCOUNTER_PLACES: ReadonlySet<string> = new Set(Object.keys(PLACE_RULES));

/**
 * 從 titleKey／lineKey（ui.academy.encounter.<地點>.…）解析相遇地點；認不得回 null。
 * 舊存檔的舊地點 id（河畔 river→山丘、寺廟 temple→庭園）經 canonicalOutingPlaceId 別名轉成四去處之一。
 */
export function academyEncounterPlaceOf(record: Pick<AcademyOutingEncounterRecord, 'titleKey' | 'lineKey'>): AcademyEncounterPlace | null {
    for (const key of [record.titleKey, record.lineKey]) {
        const match = /^ui\.academy\.encounter\.([a-z]+)\./.exec(key ?? '');
        if (!match) continue;
        const place = canonicalOutingPlaceId(match[1]);
        if (place && ENCOUNTER_PLACES.has(place)) return place as AcademyEncounterPlace;
    }
    return null;
}

/**
 * 相遇結果 → 相遇情境台詞。
 * 沒有相遇（紀錄為 null／undefined、generalId 為空）、地點無法解析、或台詞庫缺句 → 回 null。
 */
export function buildAcademyEncounterNarration(
    bank: Pick<AcademyLineBank, 'pickByContext'>,
    input: AcademyEncounterNarrationInput,
    opts: Pick<AcademyLineSelectOptions, 'locale' | 'map'> = {},
): AcademyEncounterNarration | null {
    const record = input.lastOutingEncounter;
    if (!record || !record.generalId) return null;
    const place = academyEncounterPlaceOf(record);
    if (!place) return null;

    const selection = selectAcademyLine(
        bank,
        { kind: 'encounter', place, bond: record.bondCandidate === true },
        input.personality,
        { ...opts, lastLineId: input.lastLineId ?? null },
    );
    if (selection.source === 'none' || !selection.lineId || selection.text.length === 0 || isLineBlockedFor(record.generalId, selection.text)) return null;

    return {
        lineId: selection.lineId,
        text: selection.text,
        speakerId: record.generalId,
        placeKey: PLACE_RULES[place].placeKey,
        favorDelta: record.favorDelta,
        bondCandidate: record.bondCandidate === true,
    };
}
