// @spec-source → 學府培育心情季事件與期中達標規格書 第 8 節「外出遇到其他武將」；結緣好感欄沿用 FemaleSystemState.giftAffection；門檻沿用 data/family-config.json bondAffinityToMarry（PROG-2-11475）
/**
 * AcademyEncounterBond — 學府外出相遇結果 → 結緣系統的候選與好感寫入指令（純函式，不依賴 cc）
 *
 * 相遇模組只回傳「結緣候選旗標」（門檻 60），真正能不能結緣由結緣系統決定（門檻 bondAffinityToMarry，目前 70）。
 * 這裡把相遇結果轉成兩樣純資料：
 *   1. candidates：結緣候選清單（同一對武將、同一季只列一次，取第一筆相遇）。
 *   2. favorWrites：好感寫入指令，每筆相遇一條，套用方式是既有的 giftToFemale(state, generalId, giftValue)。
 *
 * 不直接改結緣模組、不改其簽名；輸出全是 JSON 可序列化的平面物件。
 * Unity 對照：像一個只回傳資料的 Converter，不碰任何 Manager 的狀態。
 */
import type { FamilyConfigV1 } from '../../../shared/family/FamilyConfig';
import type { AcademyOutingEncounterResult } from './AcademyOutingEncounter';

/** 一次學府外出的相遇紀錄（呼叫端在每次外出結算後組好） */
export interface AcademyEncounterBondRecord {
    /** 外出的學府武將（同學）id */
    readonly pupilId: string;
    /** 出遊發生的回合 */
    readonly turn: number;
    /** 季序（與相遇模組的 seasonIndex 一致） */
    readonly seasonIndex: number;
    /** 相遇模組的判定結果 */
    readonly result: AcademyOutingEncounterResult;
}

/** 結緣候選：相遇後好感已達結緣系統的成婚門檻 */
export interface AcademyBondCandidate {
    readonly source: 'academy-outing';
    readonly pupilId: string;
    readonly generalId: string;
    readonly seasonIndex: number;
    readonly turn: number;
    /** 增量後好感（0~100） */
    readonly favor: number;
}

/** 好感寫入指令：交給 giftToFemale(state, generalId, giftValue) 套用，夾限由該函式負責 */
export interface AcademyBondFavorWrite {
    readonly generalId: string;
    readonly giftValue: number;
}

export interface AcademyEncounterBondPlan {
    readonly candidates: AcademyBondCandidate[];
    readonly favorWrites: AcademyBondFavorWrite[];
    /** 與 favorWrites 一一對應的冪等鍵；呼叫端套用後存起來，下次呼叫當 appliedKeys 傳入即不重寫 */
    readonly writeKeys: string[];
}

/** 只需要成婚門檻這一個欄位，方便測試時傳入假設定 */
export type AcademyBondThresholdConfig = Pick<FamilyConfigV1, 'bondAffinityToMarry'>;

/** 同一對（學府武將、武將）、同一季、同一回合的相遇只算一筆好感寫入 */
function writeKeyOf(record: AcademyEncounterBondRecord, generalId: string): string {
    return `${record.seasonIndex}|${record.pupilId}|${generalId}|${record.turn}`;
}

function candidateKey(pupilId: string, generalId: string, seasonIndex: number): string {
    return `${seasonIndex}|${pupilId}|${generalId}`;
}

/**
 * 把一批相遇紀錄轉成結緣候選與好感寫入指令。
 * - 未相遇、或沒有武將 id 的紀錄，兩邊都不產生輸出。
 * - 每筆相遇都產生一條好感寫入（好感是真的增加了）；同一筆相遇（同對、同季、同回合）重複或已在 appliedKeys 內者只寫一次。
 * - 候選要同時滿足：相遇模組的結緣候選旗標為真，且增量後好感 >= bondAffinityToMarry。
 * - 同一學府武將與同一武將、同一季只列一次候選，保留輸入順序中第一筆。
 * - 輸出依季、學府武將 id、武將 id 排序，與輸入順序無關；不修改傳入的任何物件。
 */
export function planAcademyEncounterBond(
    records: readonly AcademyEncounterBondRecord[],
    config: AcademyBondThresholdConfig,
    /** 先前已套用過的 writeKeys；命中者不再產生好感寫入（候選照算） */
    appliedKeys: readonly string[] = [],
): AcademyEncounterBondPlan {
    const threshold = config.bondAffinityToMarry;
    const favorWrites: AcademyBondFavorWrite[] = [];
    const writeKeys: string[] = [];
    const written = new Set<string>(appliedKeys);
    const seen = new Map<string, AcademyBondCandidate>();

    for (const record of records) {
        const { result } = record;
        if (!result.encountered || result.generalId === null) continue;
        if (!Number.isFinite(result.favorDelta)) continue;

        const writeKey = writeKeyOf(record, result.generalId);
        if (!written.has(writeKey)) {
            written.add(writeKey);
            favorWrites.push({ generalId: result.generalId, giftValue: result.favorDelta });
            writeKeys.push(writeKey);
        }

        const qualifies = result.bondCandidate && Number.isFinite(result.newFavor) && result.newFavor >= threshold;
        if (!qualifies) continue;

        const key = candidateKey(record.pupilId, result.generalId, record.seasonIndex);
        if (seen.has(key)) continue;
        seen.set(key, {
            source: 'academy-outing',
            pupilId: record.pupilId,
            generalId: result.generalId,
            seasonIndex: record.seasonIndex,
            turn: record.turn,
            favor: result.newFavor,
        });
    }

    const candidates = Array.from(seen.values()).sort(
        (a, b) =>
            a.seasonIndex - b.seasonIndex ||
            (a.pupilId < b.pupilId ? -1 : a.pupilId > b.pupilId ? 1 : 0) ||
            (a.generalId < b.generalId ? -1 : a.generalId > b.generalId ? 1 : 0) ||
            a.turn - b.turn,
    );

    return { candidates, favorWrites, writeKeys };
}
