// @spec-source → 生活技能打工／聽書結算提示（以 applyLifeSkillPractice 實際回傳為準）
/**
 * LifePracticeHint — 打工、聽書結算的經驗提示（純函式，不 import cc；文字由呼叫端傳入的翻譯函式給）。
 * 經驗以 applyLifeSkillPractice 的實際回傳為準：gained 可能因清貧打折或接近上限而變少，不用 rule.exp。
 * 規則：加到經驗（ok 且 gained>0）→「經驗 +N」；次數用完 → 「本季練習次數已滿」（不寫經驗）；
 * 滿級 → 「已達等級上限」；其他沒加到（技能不存在等）→「這次沒有加到經驗」。
 */

export interface PracticeOutcomeLike {
    readonly ok: boolean;
    readonly reason?: string;
    readonly gained: number;
    readonly capped?: boolean;
}

/** 翻譯函式：key 有翻譯就用翻譯，否則用備用中文 zh（同場景 tOrZh） */
export type PracticeTr = (key: string, zh: string) => string;

export interface PracticeExpHint {
    /** 真的加到經驗（ok 且 gained>0）；聽書只有這時才扣該季次數 */
    readonly counted: boolean;
    /** 提示文字，一定非空 */
    readonly text: string;
}

export function practiceExpHint(out: PracticeOutcomeLike, tr: PracticeTr): PracticeExpHint {
    if (out.ok && out.gained > 0) {
        return { counted: true, text: tr('life.work.exp_gain', '經驗 +{0}').replace('{0}', String(out.gained)) };
    }
    if (out.reason === 'quotaExhausted') return { counted: false, text: tr('life.work.quota_full', '本季練習次數已滿') };
    if (out.capped) return { counted: false, text: tr('life.practice.result.capped', '已達等級上限') };
    return { counted: false, text: tr('life.work.no_exp', '這次沒有加到經驗') };
}

/** 打工提示：金幣照給、行動點照扣，所以金幣句一定寫；經驗結果接在後面。 */
export function workshopToast(gold: number, hint: PracticeExpHint, tr: PracticeTr): string {
    const head = tr('life.workshop.done_gold', '打工完成：金 +{0}').replace('{0}', String(gold));
    return `${head}・${hint.text}`;
}

/** 聽書：只有加到經驗才把該季次數 +1（先入帳、成功才計數）。 */
export function listenCountsAfter(soFar: number, hint: PracticeExpHint): number {
    return hint.counted ? soFar + 1 : soFar;
}

/** 聽書提示：加到經驗用既有「聽完書，說書說唱經驗 +N」；沒加到就顯示原因。 */
export function listenToast(gained: number, hint: PracticeExpHint, tr: PracticeTr): string {
    if (!hint.counted) return hint.text;
    return tr('life.storyteller.listen.done', '聽完書，說書說唱經驗 +{0}').replace('{0}', String(gained));
}
