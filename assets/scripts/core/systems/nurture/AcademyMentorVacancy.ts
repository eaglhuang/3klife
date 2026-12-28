/**
 * 學府先生空位推算（純函式，不依賴 cc，本檔尚未接線）。
 *
 * 規則（總PM 裁定）：
 *   1. 先生名單來源：學府 gimmickStatePayload.mentors，每位含 generalId、name、bond、specialty。
 *   2. 空位：武將先生（有 generalId）的 generalId 在目前武將名冊查不到 → 該位子為空位。
 *      涵蓋死亡與離開；不做其他 hook。
 *      呼叫端注意：GameSession 內死亡武將（status 'dead'）仍留在名冊陣列，
 *      被俘（captivity）、出征、借調的武將也仍在名冊內。因此呼叫端的 isGeneralInRoster
 *      必須對 status 'dead' 回 false，其餘狀態一律視為在名冊內（不列空位）。
 *   3. 教官卡排除：uid 以 "mentor-supcard-" 開頭者是教官卡先生，永不列空位。
 *      支援卡（supportCards／cardId）不在 mentors 內，本函式不處理。
 *   4. 讀不到資料（mentors 非陣列、缺欄位、名冊查詢丟錯）一律當作沒有空位，不報錯。
 *
 * 回傳的是 mentors 陣列內的位子編號（index），依陣列順序排列。
 * 「一次只跳一位」的排隊不在本檔處理，沿用 AcademyReplacementFlow.ts 既有邏輯。
 *
 * 型別說明：AcademyCourseStation.ts 內的 RawMentorSlot 未匯出，故在此定義最小介面，
 * 只含本函式用到的欄位（generalId、uid），不 import 其內部型別。
 *
 * Unity 對照：像一個只讀的巡檢腳本，逐格掃先生座位，名冊查無人的座位標記為空位。
 */

/** 先生座位的最小介面：本函式只讀 generalId 與 uid（教官卡前綴判斷）。 */
export interface AcademyMentorSeatLike {
    generalId?: unknown;
    uid?: unknown;
    /** 顯示名（選填，本模組不讀取） */
    name?: string;
}

/** 教官卡先生 uid 前綴（與 SupportCardMentorBridge.ts 的 SUPPORT_MENTOR_UID_PREFIX 同值；不 import 以免拉入 cc 相依） */
export const ACADEMY_SUPPORT_MENTOR_UID_PREFIX = 'mentor-supcard-' as const;

function defaultSupportCardUidOf(mentor: AcademyMentorSeatLike): unknown {
    return mentor.uid;
}

/**
 * 推算空位座位。
 * @param mentors 學府先生名單（gimmickStatePayload.mentors）；非陣列視為空名單
 * @param isGeneralInRoster 武將是否仍在目前名冊內（呼叫端負責：死亡視為不在名冊）
 * @param supportCardUidOf 取得該座位 uid 的方式，預設讀 mentor.uid
 * @returns 空位的座位編號（mentors 的 index），依序排列；沒有則回空陣列
 */
export function computeMentorVacancies(
    mentors: readonly AcademyMentorSeatLike[] | unknown,
    isGeneralInRoster: (id: string) => boolean,
    supportCardUidOf: (mentor: AcademyMentorSeatLike) => unknown = defaultSupportCardUidOf,
): number[] {
    if (!Array.isArray(mentors)) return [];
    const vacancies: number[] = [];
    for (let seat = 0; seat < mentors.length; seat++) {
        const mentor = mentors[seat] as AcademyMentorSeatLike | null | undefined;
        if (!mentor || typeof mentor !== 'object') continue;
        const uid = safeCall(() => supportCardUidOf(mentor));
        if (typeof uid === 'string' && uid.startsWith(ACADEMY_SUPPORT_MENTOR_UID_PREFIX)) continue;
        if (typeof mentor.generalId !== 'string') continue;
        const inRoster = safeCall(() => isGeneralInRoster(mentor.generalId as string));
        // 名冊查詢丟錯時不判為空位（讀不到當作沒有）
        if (inRoster === undefined) continue;
        if (!inRoster) vacancies.push(seat);
    }
    return vacancies;
}

/** 呼叫外部回呼；丟錯時回 undefined，由呼叫端視為「沒有資料」 */
function safeCall<T>(fn: () => T): T | undefined {
    try {
        return fn();
    } catch {
        return undefined;
    }
}
