/**
 * EndCard — 專屬玩法結束小卡的文字鍵（不依賴 cc）
 *
 * 結束小卡 = 成品圖示（技能插圖）＋一句評語（好／普通／失手各一句）＋拿到什麼（成品、熟練度）。
 * 評語鍵：有專屬句的技能用 life.endcard.<skillId>.<tier>；其餘用 life.endcard.default.<tier>。
 * 文字暫定，之後由台詞代理換成正式句；中文備援在 SkillPlayZhFallback.ts。
 */
import type { PlayResult } from './SkillPlayTypes';

export type EndCardTier = 'good' | 'ok' | 'fail';

/** 先有專屬評語的五項（釣魚、煮食、打鐵、書法、擊鼓） */
export const ENDCARD_SKILLS: readonly string[] = ['fishing', 'cooking_brew', 'smithing', 'calligraphy', 'drumming'];

/** 成功 → 好、平手 → 普通、失敗 → 失手 */
export function endCardTier(outcome: PlayResult['outcome'] | string): EndCardTier {
    if (outcome === 'success') return 'good';
    if (outcome === 'draw') return 'ok';
    return 'fail';
}

/** 這局結束小卡要查的評語鍵 */
export function endCardKeyOf(skillId: string | null | undefined, outcome: PlayResult['outcome'] | string): string {
    const tier = endCardTier(outcome);
    const id = skillId ?? '';
    return ENDCARD_SKILLS.includes(id) ? `life.endcard.${id}.${tier}` : `life.endcard.default.${tier}`;
}

/** 結算卡「離下一級還差多少」的鍵與中文備援（四語由翻譯管理員補入前讀取端顯示備援） */
export const TO_NEXT_EXP_KEY = 'life.practice.result.toNextExp';
export const TO_NEXT_EXP_FALLBACK = '再 {0} 經驗升 Lv {1}';

/** 結算卡版面（佔面板寬高的比例）：評語一行放寬，避免被縮成幾乎看不到的小字 */
export const RESULT_QUIP_BOX = { fx: 0.40, fy: 0.40, fw: 0.58, fh: 0.12 } as const;
/** 評語左側兩列（提示、成品）收窄，讓出評語的位置 */
export const RESULT_LEFT_COL_WIDTH = 0.33;

/** 「再 N 經驗升 Lv X」：tr 依鍵查譯文（查不到用備援），並把 {0}、{1} 換成傳入的值 */
export function toNextExpText(nextLevel: number, toNext: number, tr: (key: string, fallback: string, ...args: string[]) => string): string {
    return tr(TO_NEXT_EXP_KEY, TO_NEXT_EXP_FALLBACK, String(toNext), String(nextLevel));
}
