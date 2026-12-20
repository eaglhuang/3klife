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
