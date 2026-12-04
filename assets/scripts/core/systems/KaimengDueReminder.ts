// @spec-source → 家族傳承雙層規格書.md (doc_spec_1495) §6.2 入學前開蒙禮、§6.2 代安排；PROG-2-10661 補充需求（到齡提醒、引導官資料欄位）
/**
 * KaimengDueReminder — 開蒙到齡提醒的純邏輯（不依賴 cc）。
 *
 * - 到齡不自動開蒙：列出所有到齡且尚未開蒙的子嗣，由玩家逐一進入開蒙或交給引導官代辦。
 * - 引導官名字走 data/guide-officer.json 的 guideName 欄位，不寫死在程式或畫面。
 */
import guideOfficerRaw from '../../../resources/data/guide-officer.json';

/** 到齡年齡（與 executeKaimengRitual 的 TOO_YOUNG 判定一致）；再育體免年齡下限。 */
export const KAIMENG_DUE_AGE = 5;

export interface GuideOfficerConfig {
    readonly version: number;
    readonly provisional: boolean;
    readonly guideName: string;
}

export function parseGuideOfficerConfig(raw: unknown): GuideOfficerConfig {
    if (!raw || typeof raw !== 'object') throw new Error('guide-officer: 設定必須是物件');
    const r = raw as Record<string, unknown>;
    if (typeof r.guideName !== 'string' || r.guideName.trim().length === 0) {
        throw new Error('guide-officer: guideName 必須是非空字串');
    }
    return { version: typeof r.version === 'number' ? r.version : 1, provisional: r.provisional === true, guideName: r.guideName.trim() };
}

export const GUIDE_OFFICER: GuideOfficerConfig = parseGuideOfficerConfig(guideOfficerRaw);

/** 引導官名字（玩家可見文字一律經此取得）。 */
export function guideOfficerName(): string {
    return GUIDE_OFFICER.guideName;
}

export interface KaimengDueCandidate {
    childId: string;
    name: string;
    age: number;
    isRebornBody?: boolean;
}

/** 到齡且尚未開蒙的子嗣，保持呼叫端給的順序。 */
export function kaimengDueChildren(
    children: readonly KaimengDueCandidate[],
    isDone: (childId: string) => boolean,
): KaimengDueCandidate[] {
    return children.filter((c) => (c.isRebornBody === true || c.age >= KAIMENG_DUE_AGE) && !isDone(c.childId));
}
