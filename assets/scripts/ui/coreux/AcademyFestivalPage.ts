// @spec-source → 學府手機版「風華祭大賽結果」頁
/**
 * AcademyFestivalPage — 直式時演一次風華祭排名賽：登場 → 四回合分數滾動 → 8 人名次 → 第一名勝利舞台。
 *
 * 呼叫入口：AcademyFlowController 在第 31 回合按確認時或事後補演時（看完回 true，流程才發獎）。
 * 本頁只顯示算好的結果，不發獎、不寫存檔。橫屏、旗標關、resultOnly、演到一半轉橫屏：改簡單結果頁。
 * show 的 Promise：看完（或跳過到名次後收起）＝true；中途被收掉（關畫面、節點銷毀）＝false。
 *
 * Unity 對照：結算前插播的過場 Panel，用 coroutine 等它關閉。
 */
import { Node, Tween, tween, view } from 'cc';
import { academyFestivalResultScreen, academyFestivalScreen, type AcademyFestivalPageInput, type AcademyFestivalPhase } from './AcademyFestivalLayout';
import { ACADEMY_MOBILE_UI_ON } from './AcademyMobileTypes';
import { UxPage, type UxPageSize } from './UxPage';

/** 完整演出的獨立開關：關掉只剩簡單結果頁 */
export const ACADEMY_FESTIVAL_PAGE_ON = true;

export interface AcademyFestivalPageDeps {
    lookup(key: string): string;
    nameOf?(id: string): string;
    /** 即 services().i18n.onLocaleChanged：回傳取消訂閱 */
    onLocaleChanged?(handler: () => void): () => void;
}

export type AcademyFestivalPageLike = Pick<UxPage, 'node' | 'show' | 'hide' | 'render'>;
export type AcademyFestivalPageFactory = (parent: Node, draw: (s: UxPageSize) => ReturnType<typeof academyFestivalScreen>, onAction: (a: string) => void) => AcademyFestivalPageLike;
/** 動畫時鐘：ms 內以 0→1 呼叫 onTick；回傳停止函式 */
export type AcademyFestivalClock = (ms: number, onTick: (progress: number) => void) => () => void;

export const ACADEMY_FESTIVAL_PHASE_MS: Readonly<Record<AcademyFestivalPhase, number>> = {
    intro: 1400, rounds: 6000, ranking: 1400, stage: 1500,
};

const uxPage: AcademyFestivalPageFactory = (parent, draw, onAction) => new UxPage(parent, 'AcademyFestivalPage', draw, onAction);

const tweenClock: AcademyFestivalClock = (ms, onTick) => {
    const clock = { t: 0 };
    tween(clock).to(ms / 1000, { t: 1 }, { onUpdate: () => onTick(clock.t) }).call(() => onTick(1)).start();
    return () => { Tween.stopAllByTarget(clock); };
};

export class AcademyFestivalPage {
    private _close: ((finished: boolean) => void) | null = null;

    constructor(
        private readonly _enabled: boolean = ACADEMY_MOBILE_UI_ON && ACADEMY_FESTIVAL_PAGE_ON,
        private readonly _factory: AcademyFestivalPageFactory = uxPage,
        private readonly _clock: AcademyFestivalClock = tweenClock,
    ) {}

    public get open(): boolean {
        return this._close !== null;
    }

    public show(parent: Node, input: AcademyFestivalPageInput, deps: AcademyFestivalPageDeps): Promise<boolean> | null {
        this.close();
        const visible = view.getVisibleSize();
        // 簡單頁一旦切過去就不切回完整演出
        let simple = !this._enabled || input.resultOnly === true || visible.height <= visible.width;
        let phase: AcademyFestivalPhase = 'intro';
        let progress = 0;
        let stop: (() => void) | null = null;
        const stopClock = (): void => { stop?.(); stop = null; };
        let done: (finished: boolean) => void = () => undefined;
        const result = new Promise<boolean>((resolve) => { done = resolve; });
        const texts = { lookup: (k: string) => deps.lookup(k), ...(deps.nameOf ? { nameOf: (id: string) => deps.nameOf!(id) } : {}) };
        const draw = (s: UxPageSize): ReturnType<typeof academyFestivalScreen> => {
            if (!simple && s.height <= s.width) { simple = true; stopClock(); }
            return simple
                ? academyFestivalResultScreen(s.width, s.height, input, texts, s.insets)
                : academyFestivalScreen(s.width, s.height, input, phase, progress, texts, s.insets);
        };
        const page = this._factory(parent, draw, (action) => {
            if (this._close !== close) return;
            if (simple) { if (action === 'next') close(true); return; }
            if (action === 'skip') {
                if (phase === 'intro' || phase === 'rounds') enter('ranking');
                else close(true);
                return;
            }
            if (action !== 'next') return;
            // 動畫中先演完；演完再按才換段
            if (progress < 1) { stopClock(); progress = 1; page.render(); return; }
            if (phase === 'intro') enter('rounds');
            else if (phase === 'rounds') enter('ranking');
            else if (phase === 'ranking' && input.result.reward.winStage) enter('stage');
            else close(true);
        });
        let off: (() => void) | null = null;
        const close = (finished: boolean): void => {
            if (this._close !== close) return;
            this._close = null;
            stopClock();
            off?.();
            if (page.node.isValid !== false) { page.hide(); page.node.destroy(); }
            done(finished);
        };
        const enter = (next: AcademyFestivalPhase): void => {
            stopClock();
            phase = next;
            progress = 0;
            page.render();
            let live = true;
            const cancel = this._clock(ACADEMY_FESTIVAL_PHASE_MS[next], (t) => {
                if (!live || this._close !== close || progress >= 1) return;
                if (page.node.isValid === false) { close(false); return; }
                progress = Math.min(1, t);
                page.render();
            });
            stop = () => { live = false; cancel(); };
        };
        this._close = close;
        page.node.on?.(Node.EventType.NODE_DESTROYED, () => { close(false); });
        off = deps.onLocaleChanged?.(() => {
            if (page.node.isValid === false) close(false);
            else page.render();
        }) ?? null;
        page.show();
        this._raise(page.node);
        if (simple) page.render();
        else enter('intro');
        return result;
    }

    private _raise(node: Node): void {
        const parent = node.parent;
        if (!parent) return;
        node.setSiblingIndex(parent.children.length - 1);
        parent.getChildByName('ToastContainer')?.setSiblingIndex(parent.children.length - 1);
    }

    /** 外部收掉（關修業畫面）：Promise 回 false */
    public close(): void {
        this._close?.(false);
    }
}
