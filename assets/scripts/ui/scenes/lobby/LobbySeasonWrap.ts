// @spec-source → docs/prototypes/cloud/換季合一頁-接口設計.md §4、§6
/**
 * LobbySeasonWrap — 大廳的換季合一頁：收件、排隊開頁、收下。
 * 開關關著時 enabled=false，所有方法什麼都不做，大廳照舊出原本的窗。
 */
import { SEASON_WRAP_PAGE_ENABLED } from '../../../core/systems/SeasonWrap';
import { fillSeasonWrap, seasonWrapOf, seasonWrapSummaryLines, type SeasonWrapSettle } from '../../../core/systems/SeasonWrapFill';
import type { SeasonWrapUiState } from '../../season-wrap/SeasonWrapPage';

export type SeasonWrapDomesticCue = NonNullable<SeasonWrapSettle['domestic']>[number];

/** 換季結算結果裡本頁用得到的欄位 */
export interface SeasonWrapAdvanceResult {
    readonly advance: { readonly previous: { readonly currentYear: number }; readonly current: { readonly totalSeasonsElapsed: number; readonly currentYear: number } };
    readonly seasonIncome?: { readonly gold: number; readonly food: number; readonly troops: number };
    readonly hallMissionReport?: { readonly settled: number; readonly succeeded: number; readonly cards: NonNullable<SeasonWrapSettle['hall']>['cards'] };
    readonly quarterlyReports?: readonly unknown[];
    readonly yearReport?: SeasonWrapSettle['annual'];
}

export function seasonWrapSettleOf(
    payload: SeasonWrapAdvanceResult,
    extra: Pick<SeasonWrapSettle, 'arrears' | 'sheet' | 'headlines' | 'highlights'>,
): SeasonWrapSettle {
    const { previous, current } = payload.advance;
    const income = payload.seasonIncome;
    return {
        ...extra,
        season: current.totalSeasonsElapsed,
        year: current.currentYear,
        yearChanged: current.currentYear !== previous.currentYear,
        income: income ? { gold: income.gold, grain: income.food, troops: income.troops } : null,
        hall: payload.hallMissionReport ?? null,
        chronicle: (payload.quarterlyReports?.length ?? 0) > 0,
        annual: payload.yearReport ?? null,
    };
}

export interface SeasonWrapPageHandle { destroy(): void }

export interface LobbySeasonWrapPorts {
    /** 清單掛在這個物件上 */
    session(): object;
    /** 回傳 true 代表現在不能開、已記下稍後再開 */
    hold(open: () => void): boolean;
    seasonLabel(): string;
    /** 本季摘要寄信箱（同季同 id，不會重複）；重開網頁後清單沒了，從信箱看 */
    file(season: number, lines: readonly (readonly string[])[]): void;
    mount(view: { state: SeasonWrapUiState; onAccept(): void }): SeasonWrapPageHandle;
}

/** 展開、捲動位置跟著 session：大廳重載補開時接得回來 */
const uiStates = new WeakMap<object, SeasonWrapUiState>();
function uiStateOf(session: object): SeasonWrapUiState {
    let found = uiStates.get(session);
    if (!found) uiStates.set(session, found = { toggled: new Set(), scroll: { left: 0, right: 0 }, counted: false });
    return found;
}

export class LobbySeasonWrap {
    private _page: SeasonWrapPageHandle | null = null;
    private _waiting = false;
    private _domestic: SeasonWrapDomesticCue[] = [];
    private _after: (() => void) | null = null;

    constructor(private readonly _ports: LobbySeasonWrapPorts, public readonly enabled: boolean = SEASON_WRAP_PAGE_ENABLED) {}

    /** 有還沒收下的內容（會開一頁） */
    public get hasPage(): boolean { return this.enabled && seasonWrapOf(this._ports.session()).canOpen; }

    public get isOpen(): boolean { return this._page !== null; }

    /** 開著或排隊中：其他自動窗要讓路 */
    public get showing(): boolean { return this._page !== null || this._waiting; }

    /** 換季當下的內政成果；回傳 true 代表收進清單，不必另外跳卡 */
    public takeDomestic(cues: readonly SeasonWrapDomesticCue[]): boolean {
        if (!this.enabled) return false;
        this._domestic.push(...cues);
        return true;
    }

    /** 一季結算完交件（快轉逐季呼叫） */
    public collect(settle: SeasonWrapSettle): void {
        if (!this.enabled) return;
        const wrap = seasonWrapOf(this._ports.session());
        const full = { ...settle, domestic: [...this._domestic, ...(settle.domestic ?? [])] };
        fillSeasonWrap(wrap, full);
        this._domestic = [];
        wrap.ready();
        const lines = seasonWrapSummaryLines(full);
        if (lines.length) this._ports.file(settle.season, lines);
    }

    /**
     * 有東西就開頁（或排隊）並回傳 true，收下後呼叫 after；沒東西回傳 false，呼叫端自己往下走。
     * 轉手機重載大廳後再呼叫一次即可補開。
     */
    public show(after: () => void = () => undefined): boolean {
        if (!this.enabled) return false;
        const wrap = seasonWrapOf(this._ports.session());
        if (!wrap.canOpen) return false;
        this._after = after;
        this._open();
        return true;
    }

    /** 場景要離開：只收畫面，清單留著下次補開 */
    public dispose(): void {
        this._after = null;
        this._waiting = false;
        this._page?.destroy();
        this._page = null;
    }

    private _open(): void {
        if (this._page) return;
        this._waiting = this._ports.hold(() => this._open());
        if (this._waiting || !seasonWrapOf(this._ports.session()).canOpen) return;
        this._page = this._ports.mount({ state: uiStateOf(this._ports.session()), onAccept: () => this._accept() });
    }

    private _accept(): void {
        const page = this._page;
        if (!page) return;
        this._page = null;
        page.destroy();
        seasonWrapOf(this._ports.session()).accept();
        uiStates.delete(this._ports.session());
        const after = this._after;
        this._after = null;
        after?.();
    }
}
