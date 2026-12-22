/**
 * SeasonWorldNews — 沒播季末演出的季（直式、或關掉自動演出），把天下大事整理成幾句話給季末小報（PROG-2-12692）。
 *
 * 純邏輯，不依賴 cc。挑哪幾則沿用演出的頭條規則（selectHeadlines），句子沿用演出的說明（buildParade），
 * 所以直式和橫式看到的是同一批事、同一種說法。只留最近一季，不寫存檔。
 */
import { buildParade, type ParadeInput } from './SeasonParade';
import { selectHeadlines, type HeadlineConfig } from './SeasonShowHeadlines';

/** 依頭條規則挑出本季大事的句子；沒有夠大的事回空陣列 */
export function worldNewsLines(cfg: HeadlineConfig, input: ParadeInput, tribeCamps: Readonly<Record<string, string>>): string[] {
    const texts = new Map(buildParade(input, tribeCamps).items.map((it): [string, string] => [it.eventId, it.text]));
    return selectHeadlines(cfg, { graded: input.events.slice() })
        .map((h) => texts.get(h.id) ?? '')
        .filter((line, i, all) => line !== '' && all.indexOf(line) === i);
}

let latest: { readonly saveId: string; readonly seasonIndex: number; readonly lines: readonly string[] } | null = null;

export function setSeasonWorldNews(saveId: string, seasonIndex: number, lines: readonly string[]): void {
    latest = { saveId, seasonIndex, lines };
}

/** 取某份存檔、某一季（剛結束那季的 0 起算季序）的大事；對不上就是空的，不會拿到別季或別份存檔的 */
export function peekSeasonWorldNews(saveId: string, seasonIndex: number): readonly string[] {
    return latest && latest.saveId === saveId && latest.seasonIndex === seasonIndex ? latest.lines : [];
}
