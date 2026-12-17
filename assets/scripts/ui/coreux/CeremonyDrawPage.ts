// @spec-source → 典禮抽籤頁新版型（PROG-2-12462）
/**
 * CeremonyDrawPage — 抽籤頁。按「抽一支」向宿主要一支籤，先進 pop（籤條從筒裡跳出來），過一下進 lot（翻成大籤）。
 * 目前 UxPainter 沒有補間，兩階段是兩張靜態畫面；要更滑順時由宿主在 pop→lot 之間放動畫。
 * 開關預設關、不接線。
 */
import type { Node } from 'cc';
import { ceremonyDrawView, type DrawStage } from './CeremonyDrawModel';
import { ceremonyDrawScreen } from './CeremonyDrawLayout';
import { ceremonyDrawText } from './CeremonyDrawText';
import type { YearEndLot } from './YearEndModel';
import { UxPage } from './UxPage';
import type { UxLookup } from './UxText';

export const DRAW_POP_MS = 700;

export interface CeremonyDrawHandlers {
    /** 抽一支；沒有籤回 null（頁面不動） */
    onDraw(): YearEndLot | null;
    canDraw(): boolean;
    /** 一年最多抽幾支（照現有典禮規則；年終典禮是 1）；用完按鈕改成「收下」 */
    maxDraws(): number;
    /** 按「收下」 */
    onKeep(): void;
    /** 正式圖到了沒；沒給就全用色塊 */
    art?(): Partial<Record<'tube' | 'stick' | 'paper', boolean>>;
    onBack(): void;
}

export class CeremonyDrawPage {
    private readonly _page: UxPage;
    private readonly _t;
    private _stage: DrawStage = 'idle';
    private _lot: YearEndLot | null = null;
    private _drawn = 0;
    private _timer: ReturnType<typeof setTimeout> | null = null;

    constructor(parent: Node, private readonly _h: CeremonyDrawHandlers, lookup?: UxLookup) {
        this._t = ceremonyDrawText(lookup);
        this._page = new UxPage(parent, 'CeremonyDrawPage', ({ width, height, insets }) =>
            ceremonyDrawScreen(width, height, ceremonyDrawView({ stage: this._stage, lot: this._lot, canDraw: this._h.canDraw(), drawn: this._drawn, maxDraws: this._h.maxDraws(), art: this._h.art?.() }, this._t), this._t, insets), (a) => this.act(a));
    }

    public get node(): Node { return this._page.node; }
    public open(): void { this._stage = 'idle'; this._lot = null; this._drawn = 0; this._page.show(); this._page.render(); }
    public close(): void { this._clear(); this._page.hide(); }

    public act(action: string): void {
        if (action === 'back') { this._h.onBack(); return; }
        if (action === 'keep') { if (this._stage === 'lot') this._h.onKeep(); return; }
        if (action === 'again' && this._drawn >= this._h.maxDraws()) return;
        if ((action !== 'draw' && action !== 'again') || this._stage === 'pop' || !this._h.canDraw()) return;
        const lot = this._h.onDraw();
        if (!lot) return;
        this._lot = lot;
        this._drawn++;
        this._stage = 'pop';
        this._page.render();
        this._clear();
        this._timer = setTimeout(() => { this._timer = null; this._stage = 'lot'; this._page.render(); }, DRAW_POP_MS);
    }

    private _clear(): void { if (this._timer !== null) { clearTimeout(this._timer); this._timer = null; } }
}
