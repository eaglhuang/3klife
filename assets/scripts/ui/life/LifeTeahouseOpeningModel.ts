// @spec-source → 新手開場規格書 §19（茶館開場：阿米、店家、茶客）；PROG-2-11948
/**
 * LifeTeahouseOpeningModel — 生活圈茶館開場的台詞腳本與「只演一次」規則（純邏輯，不依賴 cc）
 *
 * 台詞取自 data/dialogue/lines-1210-teahouse.json（kind × 個性 × 四語系）。
 * 播完把 life.first_visit_hint.v1 標成已看過，避免緊接著又跳 4 步首訪提示（雙首訪提示）。
 */
import { skipFirstVisitHint } from './LifeFirstVisitHint';
import type { FirstVisitHintState } from './LifeFirstVisitHint';

export type OpeningSpeaker = 'amei' | 'shopkeeper' | 'patron';

export interface OpeningLine {
    speaker: OpeningSpeaker;
    text: string;
}

type LineVariant = Record<string, string>;
export interface TeahouseLinesFile {
    personalities: string[];
    lines: Record<string, Record<string, LineVariant[]>>;
}

/** 開場順序：阿米先出場，再來店家、茶客 */
const ORDER: ReadonlyArray<{ speaker: OpeningSpeaker; kind: string }> = [
    { speaker: 'amei', kind: 'teahouse.amei' },
    { speaker: 'shopkeeper', kind: 'teahouse.shopkeeper' },
    { speaker: 'patron', kind: 'teahouse.patron' },
];

/** 組出開場腳本：每個角色挑一句（個性由 rnd 決定，語系缺字退回 zh-TW）；缺資料的角色略過 */
export function buildTeahouseOpening(file: TeahouseLinesFile, locale: string, rnd: () => number): OpeningLine[] {
    const out: OpeningLine[] = [];
    for (const { speaker, kind } of ORDER) {
        const byPersonality = file.lines[kind];
        if (!byPersonality) continue;
        const personality = file.personalities[Math.floor(rnd() * file.personalities.length) % file.personalities.length];
        const variants = byPersonality[personality] ?? Object.values(byPersonality)[0] ?? [];
        if (variants.length === 0) continue;
        const v = variants[Math.floor(rnd() * variants.length) % variants.length];
        const text = v[locale] ?? v['zh-TW'];
        if (text) out.push({ speaker, text });
    }
    return out;
}

/** 首訪提示還沒看過才演開場 */
export function shouldPlayTeahouseOpening(hint: FirstVisitHintState): boolean {
    return !hint.seen;
}

/** 開場播完（或略過）後的首訪提示狀態：標為已看過 */
export function finishTeahouseOpening(hint: FirstVisitHintState): FirstVisitHintState {
    return skipFirstVisitHint(hint);
}
