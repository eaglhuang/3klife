// @spec-source → QA 略過戰鬥（總 PM 12/17 核准；只給 QA，預設關）
/**
 * QaSkipBattle — QA 略過戰鬥的網址開關（純邏輯，不依賴 cc）。
 *
 * 只有網址帶 ?qa=skipbattle 時才生效；沒帶、帶別的值，一律關（正式遊玩不受影響）。
 * 生效時，戰場「自動」鈕第二次按下（自動代打中再按＝跳過演出）改走這條路：直接以「勝」結束戰鬥，
 * 不計極速決戰次數、不扣軍令狀，之後結算照常發出 BattleEnded，走到戰後俘虜頁。
 * 不改戰鬥規則、不改結算計算；只跳過計次與可用條件檢查。
 */

export const QA_SKIP_BATTLE_PARAM = 'qa';
export const QA_SKIP_BATTLE_VALUE = 'skipbattle';

/** 網址是否要求 QA 略過戰鬥；只接受完整值 skipbattle */
export function isQaSkipBattleRequested(search: string | null | undefined): boolean {
    if (!search) return false;
    try {
        return new URLSearchParams(search).get(QA_SKIP_BATTLE_PARAM) === QA_SKIP_BATTLE_VALUE;
    } catch {
        return false;
    }
}

/** 略過時送出的結果：一律勝。沿用既有 BattleEnded 的 cause 'auto'（結算說明走極速決戰那一句） */
export const QA_SKIP_BATTLE_RESULT = Object.freeze({ result: 'player-win' as const, cause: 'auto' as const });
