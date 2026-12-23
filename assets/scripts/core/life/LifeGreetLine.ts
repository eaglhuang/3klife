/**
 * LifeGreetLine.ts — 大街點人打招呼的台詞挑選（純邏輯，不依賴 cc，不呼叫網路、不自己寫台詞）
 *
 * 心情（greetMoodOf）：
 *   喝醉胡話（drunk）＞ 剛吵架不爽（angry，吵架未和好）＞ 高好感熱情（warm）＞ 低好感冷淡（cold）＞ 普通（neutral）。
 * 挑句順序（pickGreetText）：
 *   1. 心情專屬句（只有已翻譯才用；neutral 不用）
 *   2. 最近往事提起句（recallLine）
 *   3. 好感段招呼句（affinityLine，來自已翻譯的 affinity-lines greet）
 *   4. 都沒有 → null，呼叫端退回原本的 nextChatLine
 * 硬規則：句子不是空字串、不能是 i18n key（以 life. 開頭）；不合格的一律視為沒有。
 */

export type GreetMood = 'warm' | 'cold' | 'angry' | 'drunk' | 'neutral';

/** 好感（−100～100）：≥ 此值熱情 */
export const GREET_WARM_MIN = 60;
/** 好感（−100～100）：≤ 此值冷淡 */
export const GREET_COLD_MAX = -20;

export interface GreetMoodInput {
    /** 玩家與這位武將的好感（−100～100） */
    friendship: number;
    /** 吵架後還沒和好（兩人之間）；由存檔接續判斷 */
    quarrelPending: boolean;
    /** 剛喝醉（近期 drink／drunk 事件） */
    drunk: boolean;
}

export function greetMoodOf(input: GreetMoodInput): GreetMood {
    if (input.drunk) return 'drunk';
    if (input.quarrelPending) return 'angry';
    if (!Number.isFinite(input.friendship)) return 'neutral';
    if (input.friendship >= GREET_WARM_MIN) return 'warm';
    if (input.friendship <= GREET_COLD_MAX) return 'cold';
    return 'neutral';
}

/** 心情專屬句的 i18n key（只是查譯文用；缺譯就沒有，不會露出 key） */
export function greetMoodKeyOf(mood: GreetMood): string | null {
    return mood === 'neutral' ? null : `life.greet_mood.${mood}`;
}

/** 句子能不能用：要是非空字串、去頭尾後不是 key。 */
export function usableGreetText(raw: string | null | undefined): string | null {
    if (typeof raw !== 'string') return null;
    const text = raw.trim();
    if (text.length === 0 || text.startsWith('life.')) return null;
    return text;
}

export interface GreetLineSources {
    /** 心情專屬譯文；沒有就回 null */
    moodLine(mood: GreetMood): string | null;
    /** 最近往事提起句；沒有就回 null */
    recallLine(): string | null;
    /** 好感段招呼句（已翻譯）；沒有就回 null */
    affinityLine(): string | null;
}

/** 依心情與來源挑一句；全部沒有就回 null（呼叫端退回原句）。 */
export function pickGreetText(mood: GreetMood, src: GreetLineSources): string | null {
    if (mood !== 'neutral') {
        const mine = usableGreetText(src.moodLine(mood));
        if (mine) return mine;
    }
    const recalled = usableGreetText(src.recallLine());
    if (recalled) return recalled;
    return usableGreetText(src.affinityLine());
}
