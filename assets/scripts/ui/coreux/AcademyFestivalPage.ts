// @spec-source → 學府手機版「風華祭大賽結果」頁
/**
 * AcademyFestivalPage — 直式時演一次風華祭排名賽：登場 → 四回合分數滾動 → 8 人名次 → 前三名頒獎舞台（進場後循環待機，點任何地方即收起）。
 *
 * 呼叫入口：AcademyFlowController 在第 31 回合按確認時或事後補演時（看完回 true，流程才發獎）。
 * 本頁只顯示算好的結果，不發獎、不寫存檔。從舞台收起會呼叫 input.onStageReward；其他收法由流程開統一領獎畫面。開場就是橫屏、旗標關、resultOnly：簡單結果頁。演到一半轉橫屏停在原段落，只重排版面。
 * show 的 Promise：看完（或跳過到名次後收起）＝true；中途被收掉（關畫面、節點銷毀）＝false。
 *
 * Unity 對照：結算前插播的過場 Panel，用 coroutine 等它關閉。
 */
import { Node, Tween, tween, view } from 'cc';
import { academyFestivalResultScreen, academyFestivalScreen, type AcademyFestivalPageInput, type AcademyFestivalPhase } from './AcademyFestivalLayout';
import { ACADEMY_MOBILE_UI_ON } from './AcademyMobileTypes';
import { getBigImageCache } from '../../core/bigimage/BigImageLoaderCc';
import { ACADEMY_FESTIVAL_STAGE_MS, academyFestivalHasStage } from './AcademyFestivalStageLayout';
import { loadReduceMotionPref } from '../../core/systems/BattleSettingsView';
import { uxPortraitColumn } from './UxDraw';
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
    intro: 1400, rounds: 6000, ranking: 1400, stage: ACADEMY_FESTIVAL_STAGE_MS,
};
/** 舞台待機一輪的長度；每輪重畫 ACADEMY_FESTIVAL_IDLE_STEPS 次（約 30fps） */
export const ACADEMY_FESTIVAL_IDLE_MS = 8000;
const ACADEMY_FESTIVAL_IDLE_STEPS = 240;

const uxPage: AcademyFestivalPageFactory = (parent, draw, onAction) => new UxPage(parent, 'AcademyFestivalPage', draw, onAction);

const tweenClock: AcademyFestivalClock = (ms, onTick) => {
    const clock = { t: 0 };
    tween(clock).to(ms / 1000, { t: 1 }, { onUpdate: () => onTick(clock.t) }).call(() => onTick(1)).start();
    return () => { Tween.stopAllByTarget(clock); };
};

/** 月下舞台貼圖（約 9MB）只在舞台上用：離開舞台就從快取放掉 */
export const ACADEMY_FESTIVAL_STAGE_ART = 'life/festival-stage/';
const releaseStageArt = (): void => getBigImageCache().purge(ACADEMY_FESTIVAL_STAGE_ART);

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
        // 開場是橫向→簡單頁，之後轉直式才開演；直式（含方形過渡首繪）→完整演出，開演後不再退回簡單頁
        let simple = !this._enabled || input.resultOnly === true || visible.height < visible.width;
        let phase: AcademyFestivalPhase = 'intro';
        let progress = 0;
        let idle = 0;
        let stop: (() => void) | null = null;
        const stopClock = (): void => { stop?.(); stop = null; };
        let done: (finished: boolean) => void = () => undefined;
        const result = new Promise<boolean>((resolve) => { done = resolve; });
        const texts = { lookup: (k: string) => deps.lookup(k), ...(deps.nameOf ? { nameOf: (id: string) => deps.nameOf!(id) } : {}) };
        const draw = (s: UxPageSize): ReturnType<typeof academyFestivalScreen> => {
            // 只有還停在簡單頁、轉成直式時才開演；演過的段落不重播
            if (simple && this._enabled && input.resultOnly !== true && s.height >= s.width) { simple = false; startPhase('intro'); }
            // 簡單頁：上一張舞台圖在重畫時放手，下一次重畫清掉快取
            if (simple) releaseStageArt();
            return simple
                ? academyFestivalResultScreen(s.width, s.height, input, texts, s.insets)
                : uxPortraitColumn(s.width, s.height, s.insets, (width, height, insets) => academyFestivalScreen(width, height, input, phase, progress, texts, insets, idle));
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
            if (progress < 1) { stopClock(); progress = 1; page.render(); startIdle(); return; }
            if (phase === 'intro') enter('rounds');
            else if (phase === 'rounds') enter('ranking');
            else if (phase === 'ranking' && academyFestivalHasStage(input.result.rank)) enter('stage');
            else close(true);
        });
        let off: (() => void) | null = null;
        const close = (finished: boolean): void => {
            if (this._close !== close) return;
            this._close = null;
            stopClock();
            off?.();
            if (finished && !simple && phase === 'stage') input.onStageReward?.();
            if (page.node.isValid !== false) { page.hide(); page.node.destroy(); }
            releaseStageArt();
            done(finished);
        };
        /** 舞台演完後花瓣、燈籠、同伴繼續動；開了「減少動態」就停在定格 */
        const startIdle = (): void => {
            if (phase !== 'stage' || this._close !== close || loadReduceMotionPref()) return;
            let live = true;
            const cancel = this._clock(ACADEMY_FESTIVAL_IDLE_MS, (t) => {
                if (!live || this._close !== close) return;
                if (page.node.isValid === false) { close(false); return; }
                if (t >= 1) { live = false; idle = 0; startIdle(); return; }
                const step = Math.floor(t * ACADEMY_FESTIVAL_IDLE_STEPS) / ACADEMY_FESTIVAL_IDLE_STEPS;
                if (step === idle) return;
                idle = step;
                page.render();
            });
            stop = () => { live = false; cancel(); };
        };
        /** 只換段、開計時器，不重畫（給 draw 內部用，避免重入） */
        const startPhase = (next: AcademyFestivalPhase): void => {
            stopClock();
            phase = next;
            progress = 0;
            idle = 0;
            let live = true;
            const cancel = this._clock(ACADEMY_FESTIVAL_PHASE_MS[next], (t) => {
                if (!live || this._close !== close || progress >= 1) return;
                if (page.node.isValid === false) { close(false); return; }
                progress = Math.min(1, t);
                page.render();
                // 下一拍再接待機，避免在時鐘自己的回呼裡換時鐘
                if (progress >= 1) { live = false; startIdle(); }
            });
            stop = () => { live = false; cancel(); };
        };
        const enter = (next: AcademyFestivalPhase): void => {
            startPhase(next);
            page.render();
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
