// @spec-source → 學府手機版「勁敵期中／期末比試結果」頁（裁定要做）
/**
 * AcademyRivalPage — 直式時在修業畫面上面演一次勁敵比試結果：分數滾動 → 勝負大字與對手一句話 → 繼續。
 *
 * 只顯示引擎算好的結果，不算分、不發獎、不寫存檔。橫屏、旗標關：不開（show 回 null），呼叫端照原流程。
 * show 回傳的 Promise：玩家按「繼續」＝true；中途被收掉（轉橫屏、關修業畫面）＝false。
 *
 * Unity 對照：結算前插播的過場 Panel，用 coroutine 等它關閉。
 */
import { Node, Tween, tween, view } from 'cc';
import { academyRivalScreen, type AcademyRivalPageInput } from './AcademyRivalLayout';
import { ACADEMY_MOBILE_UI_ON } from './AcademyMobileTypes';
import { UxPage, type UxPageSize } from './UxPage';

export interface AcademyRivalPageDeps {
    lookup(key: string): string;
    /** 即 services().i18n.onLocaleChanged：回傳取消訂閱 */
    onLocaleChanged?(handler: () => void): () => void;
}

export type AcademyRivalPageLike = Pick<UxPage, 'node' | 'show' | 'hide' | 'render'>;
export type AcademyRivalPageFactory = (parent: Node, draw: (s: UxPageSize) => ReturnType<typeof academyRivalScreen>, onAction: (a: string) => void) => AcademyRivalPageLike;
/** 滾動時鐘：ms 內以 0→1 呼叫 onTick；回傳停止函式 */
export type AcademyRivalClock = (ms: number, onTick: (progress: number) => void) => () => void;

export const ACADEMY_RIVAL_ROLL_MS = 1600;

const uxPage: AcademyRivalPageFactory = (parent, draw, onAction) => new UxPage(parent, 'AcademyRivalPage', draw, onAction);

const tweenClock: AcademyRivalClock = (ms, onTick) => {
    const clock = { t: 0 };
    tween(clock).to(ms / 1000, { t: 1 }, { onUpdate: () => onTick(clock.t) }).call(() => onTick(1)).start();
    return () => { Tween.stopAllByTarget(clock); };
};

export class AcademyRivalPage {
    private _close: ((continued: boolean) => void) | null = null;

    constructor(
        private readonly _enabled: boolean = ACADEMY_MOBILE_UI_ON,
        private readonly _factory: AcademyRivalPageFactory = uxPage,
        private readonly _clock: AcademyRivalClock = tweenClock,
    ) {}

    public get open(): boolean {
        return this._close !== null;
    }

    private _portrait(): boolean {
        const size = view.getVisibleSize();
        return this._enabled && size.height > size.width;
    }

    public show(parent: Node, input: AcademyRivalPageInput, deps: AcademyRivalPageDeps): Promise<boolean> | null {
        this.close();
        if (!this._portrait()) return null;
        let progress = 0;
        let stop: (() => void) | null = null;
        const stopClock = (): void => { stop?.(); stop = null; };
        let done: (continued: boolean) => void = () => undefined;
        const result = new Promise<boolean>((resolve) => { done = resolve; });
        const page = this._factory(parent, (s) => academyRivalScreen(s.width, s.height, input, progress, (k) => deps.lookup(k), s.insets), (action) => {
            if (action !== 'next' || this._close !== close) return;
            if (progress < 1) { stopClock(); progress = 1; page.render(); return; }
            close(true);
        });
        let off: (() => void) | null = null;
        const close = (continued: boolean): void => {
            if (this._close !== close) return;
            this._close = null;
            stopClock();
            off?.();
            if (page.node.isValid !== false) { page.hide(); page.node.destroy(); }
            done(continued);
        };
        this._close = close;
        page.node.on?.(Node.EventType.SIZE_CHANGED, () => { if (!this._portrait()) close(false); });
        page.node.on?.(Node.EventType.NODE_DESTROYED, () => { close(false); });
        off = deps.onLocaleChanged?.(() => {
            if (page.node.isValid === false) close(false);
            else page.render();
        }) ?? null;
        page.show();
        page.render();
        this._raise(page.node);
        stop = this._clock(ACADEMY_RIVAL_ROLL_MS, (t) => {
            if (this._close !== close || progress >= 1) return;
            if (page.node.isValid === false) { close(false); return; }
            progress = Math.min(1, t);
            page.render();
        });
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
