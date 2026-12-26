// @spec-source → 生活圈聊天頁與送禮小窗草圖-1226（去做一件直接開對方喜歡的技能練習）
import { giftTagsOfSkills, giftTasteOf, type GiftReceiverTaste } from '../../core/systems/GiftWorkAffection';

/**
 * 在可練的技能裡挑對方最喜歡的一項：喜好標籤優先（2 分）、愛好其次（1 分）；厭惡的不挑。
 * 同分取清單前面的；都沒有對應回 null（呼叫端開練習總頁）。
 */
export function pickGiftPracticeSkill(
    generalId: string,
    skillIds: readonly string[],
    tasteOf: (id: string, skills: readonly string[]) => GiftReceiverTaste = giftTasteOf,
): string | null {
    let best: string | null = null;
    let bestScore = 0;
    for (const skill of skillIds) {
        const taste = tasteOf(generalId, [skill]);
        const tags = giftTagsOfSkills([skill]);
        if (tags.some((t) => taste.dislikes.includes(t))) continue;
        const score = (tags.some((t) => taste.likes.includes(t)) ? 2 : 0) + (taste.hobby ? 1 : 0);
        if (score > bestScore) { best = skill; bestScore = score; }
    }
    return best;
}
