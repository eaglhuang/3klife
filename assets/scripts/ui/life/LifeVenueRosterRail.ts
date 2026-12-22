/**
 * LifeVenueRosterRail — 大街與店內「方形大頭照欄」的排版與捲動（純函式，不依賴 cc）
 *
 * 沒有全身圖的武將放這裡：橫式直排在左側，直式橫排在上方；同時最多 6 位，放不下或超過就捲動。
 * 一格是「方形大頭照＋下緣名字條」，名字疊在照片下緣，照片才能大到手機好按。
 * 座標與 LifeProtoScene 相同：畫面中心為原點、y 向上；矩形以左下角定位。
 */
export const ROSTER_RAIL_MAX = 6;

export interface RosterRailView {
    readonly w: number;
    readonly h: number;
    readonly portrait: boolean;
    /** 欄的上緣距畫面頂端（佔畫面高）；不給用預設 */
    readonly topFrac?: number;
    /** 橫式：欄的下緣距畫面底端（佔畫面高）；不給用預設 */
    readonly bottomFrac?: number;
}

export interface RailRect { readonly x: number; readonly y: number; readonly w: number; readonly h: number }

export interface RosterRailLayout {
    /** 看得到的格，依序（橫式由上往下、直式由左往右） */
    readonly slots: readonly RailRect[];
    /** 捲動箭頭；全部放得下時為 null */
    readonly prev: RailRect | null;
    readonly next: RailRect | null;
    /** 照片邊長 */
    readonly face: number;
    /** 名字條高（在照片下緣內側） */
    readonly nameH: number;
    /** 拖動一格要移動多少 */
    readonly step: number;
}

/** 橫式預設：上面讓開頂列與尋人提示，下面讓開事件卡 */
const LAND = { top: 0.2, bottom: 0.175, left: 0.012, faceMin: 0.115, faceMax: 0.15, gap: 0.012, arrow: 0.05 };
/** 直式預設：讓開頂列與尋人提示；以畫面寬計（faceMaxH 以畫面高計，較矮的手機才不會壓到店招） */
const PORT = { top: 0.195, side: 0.02, faceMax: 0.125, faceMaxH: 0.056, gap: 0.012, arrow: 0.07 };

export function rosterRailLayout(count: number, view: RosterRailView): RosterRailLayout {
    return view.portrait ? portraitLayout(count, view) : landscapeLayout(count, view);
}

function landscapeLayout(count: number, view: RosterRailView): RosterRailLayout {
    const { w, h } = view;
    const topY = h / 2 - (view.topFrac ?? LAND.top) * h;
    const room = topY - (-h / 2 + (view.bottomFrac ?? LAND.bottom) * h);
    const gap = LAND.gap * h;
    const fits = (space: number): number => Math.max(1, Math.min(ROSTER_RAIL_MAX, Math.floor((space + gap) / (LAND.faceMin * h + gap))));
    const overflow = count > fits(room);
    const arrow = overflow ? LAND.arrow * h : 0;
    const space = room - (arrow + (overflow ? gap : 0)) * 2;
    const visible = Math.min(count, fits(space));
    const face = visible > 0 ? Math.min(LAND.faceMax * h, (space - gap * (visible - 1)) / visible) : 0;
    const x = -w / 2 + LAND.left * w;
    const first = topY - (overflow ? arrow + gap : 0);
    const slots = Array.from({ length: visible }, (_, i) => ({ x, y: first - face - i * (face + gap), w: face, h: face }));
    const last = slots[slots.length - 1];
    return {
        slots,
        prev: overflow ? { x, y: topY - arrow, w: face, h: arrow } : null,
        next: overflow ? { x, y: last.y - gap - arrow, w: face, h: arrow } : null,
        face, nameH: face * 0.27, step: face + gap,
    };
}

function portraitLayout(count: number, view: RosterRailView): RosterRailLayout {
    const { w, h } = view;
    const topY = h / 2 - (view.topFrac ?? PORT.top) * h;
    const gap = PORT.gap * w;
    const overflow = count > ROSTER_RAIL_MAX;
    const arrow = overflow ? PORT.arrow * w : 0;
    const visible = Math.min(count, ROSTER_RAIL_MAX);
    const lead = overflow ? arrow + gap : 0;
    const space = w * (1 - PORT.side * 2) - lead * 2;
    const face = Math.min(PORT.faceMax * w, PORT.faceMaxH * h, (space - gap * (ROSTER_RAIL_MAX - 1)) / ROSTER_RAIL_MAX);
    const left = -w / 2 + PORT.side * w;
    const y = topY - face;
    const slots = Array.from({ length: visible }, (_, i) => ({ x: left + lead + i * (face + gap), y, w: face, h: face }));
    const last = slots[slots.length - 1];
    return {
        slots,
        prev: overflow ? { x: left, y, w: arrow, h: face } : null,
        next: overflow ? { x: last.x + face + gap, y, w: arrow, h: face } : null,
        face, nameH: face * 0.27, step: face + gap,
    };
}

/**
 * 一格一格捲動，並分辨「點」與「拖」：手指移動超過 1/4 格就算拖，放開不算點人。
 * 內容往手指方向走：橫式往上推、直式往左推＝看後面的人。
 */
export class RosterRailScroll {
    private _offset = 0;
    private maxOffset = 0;
    private step = 1;
    private start: { pos: number; offset: number } | null = null;
    private dragged = false;

    public get offset(): number { return this._offset; }
    public get canPrev(): boolean { return this._offset > 0; }
    public get canNext(): boolean { return this._offset < this.maxOffset; }

    /** 人數或版面變了：保留目前位置，超出範圍才拉回 */
    public setRange(count: number, visible: number, step: number): void {
        this.maxOffset = Math.max(0, count - visible);
        this.step = Math.max(1, step);
        this._offset = Math.min(this._offset, this.maxOffset);
    }

    public reset(): void { this._offset = 0; this.cancel(); }

    public scrollBy(delta: number): boolean { return this.moveTo(this._offset + delta); }

    /** pos：沿捲動方向的座標，越大＝越往後推（橫式用 y，直式用 -x） */
    public begin(pos: number): void { this.start = { pos, offset: this._offset }; this.dragged = false; }

    /** 回傳是否換了位置（要重畫） */
    public move(pos: number): boolean {
        if (!this.start) return false;
        const d = pos - this.start.pos;
        if (Math.abs(d) > this.step / 4) this.dragged = true;
        return this.moveTo(this.start.offset + Math.round(d / this.step));
    }

    /** 回傳這次算不算點擊 */
    public end(): boolean {
        const tap = this.start !== null && !this.dragged;
        this.cancel();
        return tap;
    }

    public cancel(): void { this.start = null; this.dragged = false; }

    private moveTo(offset: number): boolean {
        const next = Math.max(0, Math.min(this.maxOffset, offset));
        if (next === this._offset) return false;
        this._offset = next;
        return true;
    }
}
