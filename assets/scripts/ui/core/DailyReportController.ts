// @spec-source → 三國日報（PROG-2-1170／1173）、晨報 doc_spec_0015 §F-1（PROG-2-1174）；PROG-2-1192（登入面板）
/**
 * DailyReportController — 登入面板：三國日報與晨報（純邏輯，不依賴 cc）。
 *
 * 職責：
 *   - 登入讀檔後擷取未讀日報（標題＋各則）與未讀晨報（開場＋各則），兩者都沒有時回 null
 *   - 輸出扁平 FlowView，key 與 daily-report-main 版面節點 id 一一對應
 *
 * 面板內容擷取後不再隨會話狀態變動；已讀由日報頁在真的畫出來時才標（各列帶 index 指回原本那一則）。
 * 暫定：分區標題、按鈕文案、空分區提示待企劃定版。
 * Unity 對照：Presenter。
 */
import { type DailyNewsState } from '../../core/systems/DailyNewsEngine';
import {
    MORNING_REPORT_OPENING, MORNING_REPORT_OPENING_KEY, morningReportLines, type MorningReportState,
} from '../../core/systems/MorningReport';
import { newsFaceOf, newsLineText, newsSpeakerFrameColor, resolveNewsSpeaker, type NewsFaceSpec, type NewsSpeaker, type NewsSpeakerLookup } from '../../core/systems/NewsEmotionFace';
import { journalSummaryText } from './JournalTexts';
import { dailyReportDateText, dailyReportText, type DailyReportTextLookup } from './DailyReportTexts';

/** 面板每區最多列數（日報 DAILY_NEWS_COUNT.max、晨報 MORNING_REPORT_SLOTS.highTier 皆為 3） */
export const DAILY_REPORT_MAX_LINES = 3;

export interface DailyReportFlowView {
    texts: Record<string, string>;
    actives: Record<string, boolean>;
    enabled: Record<string, boolean>;
}

/** 日報一列：說話者（武將或市民）、情緒表情、框色與句子（不再帶括號情緒詞） */
export interface DailyNewsRowView {
    /** 在 DailyNewsState.news 裡的位置，標已讀用 */
    readonly index: number;
    readonly speaker: NewsSpeaker;
    readonly face: NewsFaceSpec;
    readonly frameColor: { r: number; g: number; b: number };
    readonly text: string;
}

/** 未讀日報各則（PROG-2-1501）：行為、結果各自查譯文，缺譯文退回 zh-TW；情緒改成表情，句子由 newsLineText 統一標點。 */
function unreadNewsRows(news: Readonly<DailyNewsState>, lookup: DailyReportTextLookup | undefined, speakerLookup: NewsSpeakerLookup | undefined): DailyNewsRowView[] {
    return news.news.map((n, index) => ({ n, index })).filter(({ n }) => !n.read).map(({ n, index }) => {
        const action = journalSummaryText(lookup, { summary: n.action, summaryKey: n.actionKey, summaryArgs: n.actionArgs });
        const result = journalSummaryText(lookup, { summary: n.result, summaryKey: n.resultKey, summaryArgs: n.resultArgs });
        const speaker = resolveNewsSpeaker(n.character, speakerLookup);
        return { index, speaker, face: newsFaceOf(n.emotion, n.type), frameColor: newsSpeakerFrameColor(speaker), text: newsLineText(n.character, action, result) };
    });
}

/** 未讀晨報的開場與各則文字（PROG-2-1500）：依查表取譯文，缺譯文退回 zh-TW；已讀或沒有條目時為空。 */
function morningPanelLines(morning: Readonly<MorningReportState>, lookup: DailyReportTextLookup | undefined): { opening: string; items: string[] } {
    if (morningReportLines(morning).length === 0) return { opening: '', items: [] };
    return {
        opening: journalSummaryText(lookup, { summary: MORNING_REPORT_OPENING, summaryKey: MORNING_REPORT_OPENING_KEY }),
        items: morning.items.map((item) => journalSummaryText(lookup, item)),
    };
}

export class DailyReportController {
    private constructor(
        private readonly _newsTitle: string,
        private readonly _news: readonly DailyNewsRowView[],
        private readonly _morningOpening: string,
        private readonly _morning: readonly string[],
        private readonly _revengeAvailable: boolean,
        private readonly _lookup: DailyReportTextLookup | undefined,
    ) {}

    /** 日報各列的頭像與表情資料，給畫面層畫 Q 頭（沒有資料的列不顯示） */
    public get newsRows(): readonly DailyNewsRowView[] {
        return this._news;
    }

    /**
     * 擷取未讀內容；日報與晨報都沒有未讀時回 null（不開面板）。
     * revengeAvailable：日報有復仇且有可取回的缺糧（RET-05）；lookup：面板文字查表（RET-06），未提供時用 zh-TW 預設。
     */
    public static capture(news: Readonly<DailyNewsState>, morning: Readonly<MorningReportState>, date: Date, revengeAvailable = false, lookup?: DailyReportTextLookup, speakerLookup?: NewsSpeakerLookup): DailyReportController | null {
        // 日報各則逐條查表（PROG-2-1501）；標題由查表組出，不用核心的 zh-TW 標題行
        const newsLines = unreadNewsRows(news, lookup, speakerLookup);
        const morningPanel = morningPanelLines(morning, lookup);
        if (newsLines.length === 0 && morningPanel.items.length === 0) return null;
        const newsTitle = dailyReportText(lookup, 'UI_DAILY_NEWS_TITLE', dailyReportDateText(date));
        return new DailyReportController(newsTitle, newsLines, morningPanel.opening, morningPanel.items, revengeAvailable, lookup);
    }

    /** 復仇取回後不再顯示按鈕（RET-05） */
    public withoutRevenge(): DailyReportController {
        return new DailyReportController(this._newsTitle, this._news, this._morningOpening, this._morning, false, this._lookup);
    }

    public get hasNews(): boolean {
        return this._news.length > 0;
    }

    public get hasMorningReport(): boolean {
        return this._morning.length > 0;
    }

    public getFlowView(): DailyReportFlowView {
        const texts: Record<string, string> = {
            reportTitle: this.hasNews ? this._newsTitle : dailyReportText(this._lookup, 'UI_DAILY_REPORT_MORNING_TITLE'),
            newsHeader: dailyReportText(this._lookup, 'UI_DAILY_REPORT_NEWS_HEADER'),
            morningHeader: this._morningOpening || dailyReportText(this._lookup, 'UI_DAILY_REPORT_MORNING_TITLE'),
            btnOpenJournalHubLabel: dailyReportText(this._lookup, 'UI_DAILY_REPORT_OPEN_HUB'),
            btnRevengeLabel: dailyReportText(this._lookup, 'UI_DAILY_REPORT_REVENGE'),
            btnCloseLabel: dailyReportText(this._lookup, 'UI_DAILY_REPORT_CLOSE'),
        };
        const actives: Record<string, boolean> = {
            newsHeader: this.hasNews,
            morningHeader: this.hasMorningReport,
            btnRevenge: this._revengeAvailable,
        };
        for (let i = 0; i < DAILY_REPORT_MAX_LINES; i++) {
            texts[`newsLine${i}`] = this._news[i]?.text ?? '';
            actives[`newsLine${i}`] = this._news[i] !== undefined;
            actives[`newsRow${i}`] = this._news[i] !== undefined;
            texts[`morningLine${i}`] = this._morning[i] ?? '';
            actives[`morningLine${i}`] = this._morning[i] !== undefined;
        }
        return { texts, actives, enabled: { btnOpenJournalHub: true, btnRevenge: true, btnClose: true } };
    }
}
