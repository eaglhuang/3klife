// @spec-source → 日報與派人出去新畫面（PROG-2-12399）
/**
 * DailyDispatchPage — 日報頁與派遣頁：先看消息，再「先挑事、再挑人」派出去。
 * 資料與動作全由 host 提供，不碰 GameSession；宿主決定何時開、派成功後存檔與提示。
 * Unity 對照：像一個 RuntimePanel，Presenter 是宿主傳進來的回呼。
 */
import type { Node } from 'cc';
import { mountReadingPage, type ReadingPageHandle } from '../reading/ReadingPage';
import { dailyReading } from './DailyReading';
import type { DispatchState } from '../../core/systems/DispatchJobs';
import { DISPATCH_PEOPLE_PER_PAGE, dispatchScreen } from './DailyDispatchLayout';
import { dailyView, dispatchGoLabel, dispatchJobViews, dispatchPersonViews, type DailyReportSource, type DispatchCandidate } from './DailyDispatchModel';
import { dailyDispatchText, type DailyDispatchT } from './DailyDispatchText';
import { uxFrame, type UxFrame, type UxItem } from './UxDraw';
import { UxPage, type UxPageSize } from './UxPage';
import type { UxLookup } from './UxText';

export interface DailyDispatchHost {
    /** 今天的日報；沒有就回 null */
    report: () => DailyReportSource | null;
    dispatchState: () => DispatchState;
    nameOf: (generalId: string) => string;
    /** 這件任務可派的人，分數高的在前（用 rankDispatchCandidates） */
    candidates: (jobId: string) => DispatchCandidate[];
    /** 派出去；回傳是否成功（提示與存檔由宿主做） */
    dispatch: (jobId: string, generalId: string) => boolean;
    /** 復仇取回；做完 report() 的 btnRevenge 應為 false */
    claimRevenge: () => void;
    /** 日報真的畫出來了：news＝這一頁的消息位置，night＝有晨報 */
    seen?: (news: readonly number[], night: boolean) => void;
    /** 進派遣頁前結算到期的派遣 */
    settle?: () => void;
    now?: () => number;
    lookup?: UxLookup;
    bringToFront?: (node: Node) => void;
    onClosed?: () => void;
}

export class DailyDispatchPage {
    public readonly node: Node;
    private readonly _page: UxPage;
    private readonly _t: DailyDispatchT;
    private _step: 'daily' | 'dispatch' = 'daily';
    /** 直接進派遣頁的，返回時關掉，不繞去日報 */
    private _direct = false;
    private _jobId = '';
    private _people: DispatchCandidate[] = [];
    private _personId = '';
    private _peoplePage = 0;
    private _newsPage = 0;
    private _reading: ReadingPageHandle | null = null;

    constructor(parent: Node, private readonly _host: DailyDispatchHost, name = 'DailyDispatchPage') {
        this._t = dailyDispatchText(_host.lookup);
        this._page = new UxPage(parent, name, (size) => this._draw(size), (action) => { this._act(action); });
        this.node = this._page.node;
    }

    public get isOpen(): boolean { return this.node.active; }

    public openDaily(): void {
        this._direct = false;
        this._step = 'daily';
        this._newsPage = 0;
        this._show();
        this._markSeen();
    }

    private _markSeen(): void {
        const view = dailyView(this._host.report(), this._newsPage);
        this._host.seen?.(view.shown, view.night.length > 0);
    }

    public openDispatch(): void {
        this._direct = true;
        this._enterDispatch();
        this._show();
    }

    public close(): void {
        if (!this.isOpen) return;
        this._closeReading();
        this._page.hide();
        this._host.onClosed?.();
    }

    private _show(): void {
        this._page.show();
        this._host.bringToFront?.(this.node);
        this._page.render();
    }

    private _enterDispatch(): void {
        this._host.settle?.();
        this._step = 'dispatch';
        this._pickJob('');
    }

    private _pickJob(jobId: string): void {
        this._jobId = jobId;
        this._people = jobId ? this._host.candidates(jobId) : [];
        this._personId = this._people[0]?.id ?? '';
        this._peoplePage = 0;
    }

    private _draw({ width, height, insets }: UxPageSize): { frame: UxFrame; items: UxItem[] } {
        const t = this._t;
        if (this._step === 'daily') {
            // 第一頁是共用閱讀頁，舊畫法這一步不畫東西
            this._drawReading();
            return { frame: uxFrame(width, height, insets), items: [] };
        }
        this._closeReading();
        const who = this._people.find((c) => c.id === this._personId);
        return dispatchScreen(width, height, {
            back: this._direct ? t('life.panel.backToLobby') : t('ui.dispatch.back'),
            jobs: dispatchJobViews(this._host.dispatchState(), this._host.nameOf, this._host.now?.() ?? Date.now(), t),
            jobId: this._jobId, people: dispatchPersonViews(this._people, t), personId: this._personId, page: this._peoplePage,
            go: who ? dispatchGoLabel(this._jobId, who, t) : null,
        }, t, insets);
    }

    private _drawReading(): void {
        if (this._reading) { this._reading.refresh(); return; }
        this._reading = mountReadingPage(this.node, {
            key: 'dailyDispatch',
            title: () => this._t('UI_DAILY_REPORT_NEWS_HEADER'),
            data: () => dailyReading(dailyView(this._host.report(), this._newsPage), this._t),
            onAction: (action) => this._act(action),
        });
    }

    private _closeReading(): void {
        this._reading?.destroy();
        this._reading = null;
    }

    private _act(action: string): void {
        const at = action.indexOf(':');
        const verb = at < 0 ? action : action.slice(0, at);
        const arg = at < 0 ? '' : action.slice(at + 1);
        switch (verb) {
            case 'back':
                if (this._step === 'daily' || this._direct) { this.close(); return; }
                this._step = 'daily';
                break;
            case 'jobs': this._enterDispatch(); break;
            case 'news': this._newsPage = dailyView(this._host.report(), this._newsPage + Number(arg)).page; this._markSeen(); break;
            case 'revenge': this._host.claimRevenge(); break;
            case 'job': this._pickJob(arg); break;
            case 'who': this._personId = arg; break;
            case 'page': this._turnPeople(Number(arg)); break;
            case 'go':
                if (!this._jobId || !this._personId) return;
                // 沒派成（例如剛好被別處派走）就重抓人選，讓玩家再挑
                this._pickJob(this._host.dispatch(this._jobId, this._personId) ? '' : this._jobId);
                break;
            default: return;
        }
        this._page.render();
    }

    private _turnPeople(step: number): void {
        const last = Math.max(0, Math.ceil(this._people.length / DISPATCH_PEOPLE_PER_PAGE) - 1);
        this._peoplePage = Math.min(Math.max(0, this._peoplePage + step), last);
    }
}
