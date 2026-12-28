// @spec-source → 孩子 7、11、15 歲三個樣子（使用者 12/27 定案）
/**
 * ChildLook — 由名冊年齡推出孩子該用哪一個樣子（純邏輯，不依賴 cc；不加存檔欄位）。
 * 圖的檔名與尺寸見 docs/reports/child-look-art-spec.md。
 */
import { FIRST_YEAR_ENTRUSTED_CHILD } from './FirstYearFlow';
import { CHILD_LOOK_DIR } from './GeneralArtPaths';

export type ChildLookStage = 7 | 11 | 15;

/** 7～10 歲＝7、11～14＝11、15 以上＝15；未滿 7 或沒有年齡＝null（照現有圖） */
export function childLookStage(age: number | null | undefined): ChildLookStage | null {
    if (typeof age !== 'number' || !Number.isFinite(age) || age < 7) return null;
    return age >= 15 ? 15 : age >= 11 ? 11 : 7;
}

export interface ChildLookSubject {
    readonly id: string;
    readonly gender?: string | null;
    readonly age?: number | null;
}

/** 依序嘗試的圖路徑：本人專用 → 男童／女童共用。只給「家裡的孩子」呼叫；全部載不到時呼叫端照舊用現有圖 */
export function childLookPaths(child: ChildLookSubject): string[] {
    const stage = childLookStage(child.age);
    if (stage === null) return [];
    const female = child.gender === '女' || child.gender === 'female';
    const shared = `${CHILD_LOOK_DIR}/child_${female ? 'f' : 'm'}_${stage}`;
    return child.id === FIRST_YEAR_ENTRUSTED_CHILD.id
        ? [`${CHILD_LOOK_DIR}/${female ? 'zu_qing' : 'zu_nian'}_${stage}`, shared]
        : [shared];
}

/** 這個名冊 id 該先試的孩子圖：只認親生孩子與託付的孩子（收養的名將有本人圖，不蓋掉）；不是就空陣列 */
export function familyChildLookPaths(id: string, roster: ReadonlyArray<ChildLookSubject>, familyKind: string | undefined): string[] {
    if (familyKind !== 'biological' && id !== FIRST_YEAR_ENTRUSTED_CHILD.id) return [];
    const child = roster.find((g) => g.id === id);
    return child ? childLookPaths(child) : [];
}

/** 換樣子小劇情的卡片 id（劇情紀錄鍵＝seasonStoryId(這個)） */
export const CHILD_LOOK_CARD_IDS = { 11: 'child_look_11', 15: 'child_look_15' } as const;

/**
 * 該出哪一張換樣子卡：已跨過、還沒看過的最早那張；沒有回 null。
 * 每季重新由年齡推，這一季被別的卡擠掉，下一季還會在。
 */
export function pendingChildLookCard(age: number | null | undefined, seen: (cardId: string) => boolean): 11 | 15 | null {
    const stage = childLookStage(age);
    if (stage === null || stage === 7) return null;
    if (!seen(CHILD_LOOK_CARD_IDS[11])) return 11;
    return stage === 15 && !seen(CHILD_LOOK_CARD_IDS[15]) ? 15 : null;
}
