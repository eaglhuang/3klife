// @spec-source → QSOC-01 第 9.5 節（首訪任務進度提示）；PROG-2-10229、PROG-2-10256
/**
 * StreetFirstVisitHud — 市井大街首訪任務的最小畫面掛點
 *
 *  - 左上一條小標「已找到 n/3　要找：某某、某某」（只在尋找中顯示）；
 *  - 中上方提示字：排隊顯示（每句 TOAST_SECONDS 秒），帶路台詞、找到台詞、完成與送禮解鎖都走這裡；
 *  - 帶路演出：家臣節點沿各站座標線性位移（tick 由呼叫端每幀餵 dt，不做逐幀動畫）。
 * 文字全走 i18n（t 由外部注入）；位置用畫面比例（layout 傳入目前畫面寬高），不寫死螢幕尺寸。
 */
import { Color, Node, Vec3 } from 'cc';
import type { StreetFirstVisit, StreetFirstVisitConfig } from '../StreetFirstVisit';
import { DEFAULT_STREET_FIRST_VISIT_CONFIG, escortProgress } from '../StreetFirstVisit';
import { fitLabel, makeBox, makeLabel, newUiNode, placeBox } from './LifeUiKit';
import type { Translate } from './LifePanelView';
import { uiUnitH } from '../LifePortraitLayout';
import { chipClearOfPlates, firstVisitChipCopy, progressChipLayout } from '../LifeStreetFigure';
import type { ChipRect } from '../LifeStreetFigure';
import { unitsPerCss } from '../StreetPanelLayout';

const TOAST_SECONDS = 3;
/** 未找到者一項的地點寫法（新鍵，見 i18n-requests/PROG-first-visit-count.json） */
const TARGET_WHERE_KEY = 'life.street_first.target_where';
/** 放不下完整名單時的縮寫：還差 n 人／第一位…等 n 人（新鍵，同上） */
const REMAINING_KEY = 'life.street_first.remaining';
const MORE_KEY = 'life.street_first.more_than';
/** 頭像欄與小標的最小間距（CSS px，不足 8 設計單位時取 8） */
const RAIL_GAP_CSS = 8;

export class StreetFirstVisitHud {
    private readonly _root: Node;
    private readonly _chip: Node;
    private readonly _progress;
    private readonly _toast;
    private readonly _toastBack: Node;
    private readonly _queue: string[] = [];
    private _toastLeft = 0;
    private _escortNode: Node | null = null;
    private _escortPoints: Vec3[] = [];
    private _escortElapsed = 0;
    private _onEscortDone: (() => void) | null = null;
    private _w = 0;
    private _h = 0;
    private _lines: string[][] = [[]];
    private _plates: ChipRect[] = [];
    /** 店內左側頭像欄的上緣（畫面中心為原點的 y）；大街沒有欄就回傳 undefined；每次排版時重新問 */
    private _railTop: () => number | undefined = () => undefined;

    public constructor(
        parent: Node,
        private readonly _visit: StreetFirstVisit,
        private readonly _t: Translate,
        private readonly _config: StreetFirstVisitConfig = DEFAULT_STREET_FIRST_VISIT_CONFIG,
    ) {
        this._root = newUiNode('StreetFirstVisitHud', parent);
        this._chip = makeBox(this._root, 'ProgressChip', new Color(30, 24, 16, 215));
        this._progress = makeLabel(this._chip, 'Progress', 26, new Color(255, 240, 200, 255), 'left');
        this._toastBack = makeBox(this._root, 'ToastBack', new Color(30, 24, 16, 215));
        this._toast = makeLabel(this._toastBack, 'Toast', 30, new Color(255, 224, 140, 255), 'center');
        this._chip.active = false;
        this._toastBack.active = false;
    }

    /** 設定頭像欄頂的來源（店內才有欄）：小標底緣要與它隔 ≥8 */
    public setRailSource(fn: () => number | undefined): void {
        this._railTop = fn;
        this._applyChip();
    }

    /** 版面變動時呼叫（以畫面中心為原點、寬高 w×h）：進度小標放左上、提示字放中上 */
    public layout(w: number, h: number, plates: readonly ChipRect[] = this._plates): void {
        this._w = w;
        this._h = h;
        this._plates = plates.slice();
        this._applyChip();
        const u = uiUnitH(w, h);
        const tw = Math.min(w * 0.7, 1100);
        const th = Math.max(56, u * 0.07);
        placeBox(this._toastBack, -tw / 2, h / 2 - u * 0.16, tw, th);
        placeBox(this._toast.node, 0, 0, tw, th);
        fitLabel(this._toast, tw, th, 16);
    }

    /** 進度文字與可見性依任務狀態刷新（找到一位、換店、換時段時呼叫）；nameOf＝目標 id → 顯示名；placeOf＝目標 id → 可能地點（店名或「大街上」） */
    public refresh(nameOf: (id: string) => string = (id) => id, placeOf?: (id: string) => string): void {
        const searching = this._visit.phase === 'searching';
        this._chip.active = searching;
        if (!searching) return;
        const p = this._visit.progressText();
        const found = this._t(p.key, ...p.args);
        const s = this._visit.state;
        const left = s.targetIds.filter((id) => !s.foundIds.includes(id)).map((id) => this._entryOf(id, nameOf, placeOf));
        const copy = firstVisitChipCopy(found, left, {
            targets: (joined) => this._t(this._config.i18n.targets, joined),
            remaining: (n) => this._tx(REMAINING_KEY, '還差 {0} 人', String(n)),
            more: (first, n) => this._tx(MORE_KEY, '{0}…等 {1} 人', first, String(n)),
        });
        this._lines = copy.lines;
        this._applyChip();
    }

    /** 未找到者的一項：「名字（地點）」；翻譯鍵 life.street_first.target_where 缺時用繁中後備字 */
    private _entryOf(id: string, nameOf: (id: string) => string, placeOf?: (id: string) => string): string {
        const name = nameOf(id);
        if (!placeOf) return name;
        const where = placeOf(id);
        const text = this._t(TARGET_WHERE_KEY, name, where);
        return text && text !== TARGET_WHERE_KEY ? text : `${name}（${where}）`;
    }

    /** 翻譯鍵缺時用繁中後備字（{0}、{1} 依序代入） */
    private _tx(key: string, fallback: string, ...args: string[]): string {
        const text = this._t(key, ...args);
        if (text && text !== key) return text;
        return fallback.replace(/\{(\d+)\}/g, (_, i) => args[Number(i)] ?? '');
    }

    /** 店名牌在畫面上的框變了（鏡頭平移）：任務條跟著避開 */
    public setPlateRects(plates: readonly ChipRect[]): void {
        this._plates = plates.slice();
        this._applyChip();
    }

    /** 進度小標的字級、換行與底框：依目前畫面寬高（純算在 LifeStreetFigure.progressChipLayout） */
    private _applyChip(): void {
        if (this._w <= 0) {
            this._progress.string = this._lines.map((l) => l.join('　')).join('\n');
            return;
        }
        const rail = this._railTop();
        const gap = Math.max(8, RAIL_GAP_CSS * unitsPerCss(this._w, this._h));
        const bottomLimitFromTop = rail === undefined ? undefined : (this._h / 2 - rail) - gap;
        const L = progressChipLayout(this._lines, this._w, this._h, { bottomLimitFromTop });
        this._progress.fontSize = L.fontSize;
        this._progress.lineHeight = L.lineHeight;
        this._progress.string = L.text;
        const at = chipClearOfPlates(
            { x: -this._w / 2 + this._w * 0.015, y: this._h / 2 - L.topFrac * this._h - L.chipH, w: L.chipW, h: L.chipH },
            this._plates,
        );
        placeBox(this._chip, at.x, at.y, at.w, at.h);
        placeBox(this._progress.node, 0, 0, L.chipW, L.chipH);
        fitLabel(this._progress, L.chipW, L.chipH, 12);
    }

    /** 排隊顯示一句提示字（每句 TOAST_SECONDS 秒） */
    public showLine(text: string): void {
        this._queue.push(text);
        if (this._toastLeft <= 0) this._nextLine();
    }

    /** 完成提示（同時收起進度） */
    public showComplete(): void {
        this.showLine(this._t(this._config.i18n.complete));
        this._chip.active = false;
    }

    /** 目前正在顯示的提示字（驗收用）；沒有回空字串 */
    public get toastText(): string { return this._toastBack.active ? this._toast.string : ''; }

    /** 開始帶路：guide 沿 points（對應 config.escort.stops 的各站座標）移動，走完呼叫 onDone */
    public startEscort(guide: Node, points: Vec3[], onDone: () => void): void {
        this._escortNode = guide;
        this._escortPoints = points;
        this._escortElapsed = 0;
        this._onEscortDone = onDone;
        if (points.length > 0) guide.setPosition(points[0]);
    }

    public tick(dt: number): void {
        if (this._toastLeft > 0) {
            this._toastLeft -= dt;
            if (this._toastLeft <= 0) this._nextLine();
        }
        const guide = this._escortNode;
        if (!guide) return;
        this._escortElapsed += dt;
        const e = escortProgress(this._escortElapsed, this._config);
        const pts = this._escortPoints;
        if (pts.length > 0) {
            const a = pts[Math.min(e.stopIndex, pts.length - 1)];
            const b = pts[Math.min(e.stopIndex + 1, pts.length - 1)];
            guide.setPosition(a.x + (b.x - a.x) * e.t, a.y + (b.y - a.y) * e.t, a.z);
        }
        if (e.finished) {
            this._escortNode = null;
            const done = this._onEscortDone;
            this._onEscortDone = null;
            if (done) done();
        }
    }

    private _nextLine(): void {
        const next = this._queue.shift();
        if (next === undefined) {
            this._toastBack.active = false;
            this._toastLeft = 0;
            return;
        }
        this._toast.string = next;
        this._toastBack.active = true;
        this._toastLeft = TOAST_SECONDS;
    }
}
