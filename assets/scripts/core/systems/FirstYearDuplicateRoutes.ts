/**
 * FirstYearDuplicateRoutes — 第一年抽到重複武將時自動選路線（PROG-2-12391；使用者 12/16 裁決）。純邏輯，不依賴 cc。
 *
 * - 還能升星就投入升星；已滿 ★5 沿用既有的復生規則。第二年起才開三選一彈窗。
 * - 同一批抽到同一位好幾張時，逐張往下算，滿星之後的那幾張才改走復生，不會投進去卻沒效果。
 * - 不改重複卡價值、升星張數與復生規則，只是替玩家按下既有的選項。
 */
import { addTemplateCard } from './BloodlineFeatStages';

export interface DuplicateStarProgress { stars: number; cards: number; need: number }
export interface AutoDuplicateChoice { id: string; route: 'starUp' | 'rebirth' }

export function autoDuplicateRoutes(
    owned: readonly { id: string }[],
    progressOf: (id: string) => DuplicateStarProgress | null,
): AutoDuplicateChoice[] {
    const now = new Map<string, { stars: number; cards: number } | null>();
    return owned.map(({ id }) => {
        if (!now.has(id)) now.set(id, progressOf(id));
        const at = now.get(id) ?? null;
        const next = at ? addTemplateCard(at.stars, at.cards) : null;
        // 已滿星時 addTemplateCard 原樣退回，代表這張卡投進去沒有作用
        if (!at || !next || (!next.raised && next.cards === at.cards)) return { id, route: 'rebirth' };
        now.set(id, next);
        return { id, route: 'starUp' };
    });
}

/** 翻譯 ID 與缺譯時的繁中保底（申請檔 i18n-requests/PROG-2-12391-auto-star-up.json） */
export const AUTO_DUPLICATE_TEXT_ZH_TW = {
    'ui.gacha.dup.auto_star_up': '{0}重複，{1} 星升到 {2} 星',
    'ui.gacha.dup.auto_card': '{0}重複，同名卡 {1}／{2}，集滿升星',
    'ui.gacha.dup.auto_rebirth': '{0}重複，已滿 5 星，改走復生',
    'ui.gacha.dup.auto_summary': '{0} 位重複武將已自動處理：{1}',
} as const;

/** 一位武將一行告知；progress 是處理完之後的進度，before 是處理前的星級 */
export function autoDuplicateLines(
    choices: readonly AutoDuplicateChoice[],
    nameOf: (id: string) => string,
    starsBefore: (id: string) => number | null,
    progressAfter: (id: string) => DuplicateStarProgress | null,
    t: (key: string, ...args: string[]) => string,
): string[] {
    const say = (key: keyof typeof AUTO_DUPLICATE_TEXT_ZH_TW, ...args: string[]): string => {
        const text = t(key, ...args);
        if (text && text !== key) return text;
        return AUTO_DUPLICATE_TEXT_ZH_TW[key].replace(/\{(\d+)\}/g, (_, i: string) => args[Number(i)] ?? '');
    };
    const lines: string[] = [];
    for (const id of Array.from(new Set(choices.map((choice) => choice.id)))) {
        const routes = choices.filter((choice) => choice.id === id).map((choice) => choice.route);
        if (routes.includes('starUp')) {
            const after = progressAfter(id);
            const stars = after?.stars ?? 5; // 升完查不到進度＝剛好滿 ★5
            if (!after || stars > (starsBefore(id) ?? stars)) lines.push(say('ui.gacha.dup.auto_star_up', nameOf(id), String(starsBefore(id) ?? stars - 1), String(stars)));
            else lines.push(say('ui.gacha.dup.auto_card', nameOf(id), String(after.cards), String(after.need)));
        }
        if (routes.includes('rebirth')) lines.push(say('ui.gacha.dup.auto_rebirth', nameOf(id)));
    }
    return lines;
}

/** 結果頁只有一行位置：兩位以內逐位寫；更多位時濃縮成「顏良 1→2 星、張苞 1／2」 */
export function autoDuplicateNotice(
    choices: readonly AutoDuplicateChoice[],
    nameOf: (id: string) => string,
    starsBefore: (id: string) => number | null,
    progressAfter: (id: string) => DuplicateStarProgress | null,
    t: (key: string, ...args: string[]) => string,
): string {
    const lines = autoDuplicateLines(choices, nameOf, starsBefore, progressAfter, t);
    if (lines.length <= 2) return lines.join('　');
    const ids = Array.from(new Set(choices.map((choice) => choice.id)));
    const brief = ids.map((id) => {
        const after = progressAfter(id);
        const raised = !after || after.stars > (starsBefore(id) ?? after.stars);
        return !raised ? `${nameOf(id)} ${after.cards}／${after.need}`
            : starsBefore(id) === null ? `${nameOf(id)} 復生` : `${nameOf(id)} ${starsBefore(id)}→${after?.stars ?? 5} 星`;
    }).join('、');
    const key = 'ui.gacha.dup.auto_summary';
    const text = t(key, String(ids.length), brief);
    return text && text !== key ? text : AUTO_DUPLICATE_TEXT_ZH_TW[key].replace('{0}', String(ids.length)).replace('{1}', brief);
}
