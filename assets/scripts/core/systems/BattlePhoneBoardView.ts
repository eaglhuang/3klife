// @spec-source → 手機戰場版面規格-1222「直拿鏡頭與拖曳」
/**
 * BattlePhoneBoardView — 手機直拿時戰場那一塊的鏡頭換算（純函式，不依賴 cc）
 *
 * 想法：先想像一張 16:9 的完整戰場畫面（鏡頭與底圖都照橫拿的樣子），等比縮放後擺在直拿螢幕上，
 * 左右拖曳只是移動這張畫面的左緣（pan，手機 px，≤ 0）。棋盤與底圖用同一個 pan 與縮放，格線才貼得上磚線。
 *
 * 座標：nx、ny 是完整畫面的 0～1（左上為原點）；px 是手機螢幕像素（左上為原點）。
 *
 * Unity 對照：Camera.rect 大於螢幕、左右平移；背景材質同步改 Tiling／Offset。
 */
import { BG_DESIGN_ASPECT, type BoardViewTransform } from './BattleBoardView';
import type { PhoneRect } from './BattlePhoneLayout';

export interface PhoneBoardExtent {
    /** 棋盤外角的上下範圍 */
    top: number;
    bottom: number;
    /** 我方部署格的左右範圍：開局一定要全看得到 */
    deployLeft: number;
    deployRight: number;
}

export interface PhoneBoardGeometry {
    screenW: number;
    screenH: number;
    /** 完整畫面縮放後的大小與上緣位置 */
    imageW: number;
    imageH: number;
    imageTop: number;
    /** pan 的範圍；0 為最左 */
    panMin: number;
    panMax: number;
    /** 開局與「回到我方」的位置 */
    home: number;
}

/** 棋盤最遠格上方留給人物頭頂的高度、最近格下方的空隙 */
const HEAD_ROOM = 40;
const FOOT_ROOM = 8;
/** 部署格離螢幕左右邊至少留的空 */
const DEPLOY_MARGIN = 8;

export const PHONE_EDGE_ZONE = 48;
export const PHONE_EDGE_DELAY_SEC = 0.15;
export const PHONE_EDGE_SPEED_MIN = 120;
export const PHONE_EDGE_SPEED_MAX = 480;
export const PHONE_CAMERA_MOVE_SEC = 0.25;

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

export function phoneBoardGeometry(e: PhoneBoardExtent, screenW: number, screenH: number, board: PhoneRect): PhoneBoardGeometry | null {
    const span = e.bottom - e.top;
    const deploy = e.deployRight - e.deployLeft;
    if (!(span > 0.01) || !(deploy > 0) || !(screenW > 0) || !(screenH > 0)) return null;
    const room = Math.max(1, board.h - HEAD_ROOM - FOOT_ROOM);
    const byHeight = room / span;
    const byDeploy = (screenW - DEPLOY_MARGIN * 2) / (deploy * BG_DESIGN_ASPECT);
    // 完整畫面不能比螢幕窄，否則左右會露邊
    const imageH = Math.max(screenW / BG_DESIGN_ASPECT, Math.min(byHeight, byDeploy));
    const imageW = imageH * BG_DESIGN_ASPECT;
    const imageTop = board.y + HEAD_ROOM + (room - span * imageH) / 2 - e.top * imageH;
    const panMin = Math.min(0, screenW - imageW);
    const mid = ((e.deployLeft + e.deployRight) / 2) * imageW;
    return { screenW, screenH, imageW, imageH, imageTop, panMin, panMax: 0, home: clamp(screenW / 2 - mid, panMin, 0) };
}

export function clampPhonePan(g: PhoneBoardGeometry, pan: number): number {
    return Number.isFinite(pan) ? clamp(pan, g.panMin, g.panMax) : g.home;
}

/** 主相機視口與底圖 tilingOffset；底圖的板子在直拿時寬於螢幕，要先換回板子自己的座標 */
export function phoneBoardTransform(g: PhoneBoardGeometry, pan: number): BoardViewTransform {
    const vw = g.imageW / g.screenW;
    const vh = g.imageH / g.screenH;
    const vx = pan / g.screenW;
    const top = g.imageTop / g.screenH;
    /** 螢幕寬佔底圖板子寬的比例 */
    const p = g.screenW / g.screenH / BG_DESIGN_ASPECT;
    return {
        identity: false,
        scale: vh,
        offsetY: top,
        viewport: { x: vx, y: 1 - top - vh, width: vw, height: vh },
        tilingOffset: [1 / vh, 1 / vh, (0.5 - 0.5 / p - vx) / vw, -top / vh],
    };
}

export function phoneScreenX(g: PhoneBoardGeometry, pan: number, nx: number): number { return pan + nx * g.imageW; }

/** 要看到 nx 這個位置時的 pan；已在畫面內回 null（不動鏡頭） */
export function phonePanToShow(g: PhoneBoardGeometry, pan: number, nx: number, margin = 40): number | null {
    const x = phoneScreenX(g, pan, nx);
    if (x >= margin && x <= g.screenW - margin) return null;
    const next = clampPhonePan(g, g.screenW / 2 - nx * g.imageW);
    return Math.abs(next - pan) < 1 ? null : next;
}

export interface ClashUnit { lane: number; depth: number; own: boolean }

/**
 * 交戰處：同一路上離得最近的一對敵我（同距離取較靠我方的）；沒有同路的就取最前面的敵軍與我軍。
 * 場上沒有敵軍時回 null（不用帶鏡頭）。depth 0 是我方底線。
 */
export function findClashCells(units: ReadonlyArray<ClashUnit>): ClashUnit[] | null {
    let best: { gap: number; cells: ClashUnit[] } | null = null;
    let foeFront: ClashUnit | null = null;
    let ownFront: ClashUnit | null = null;
    for (const u of units) {
        if (u.own) { if (!ownFront || u.depth > ownFront.depth) ownFront = u; continue; }
        if (!foeFront || u.depth < foeFront.depth) foeFront = u;
        for (const o of units) {
            if (!o.own || o.lane !== u.lane) continue;
            const gap = Math.abs(u.depth - o.depth);
            if (!best || gap < best.gap || (gap === best.gap && o.depth < best.cells[0].depth)) best = { gap, cells: [o, u] };
        }
    }
    if (best) return best.cells;
    return foeFront ? (ownFront ? [ownFront, foeFront] : [foeFront]) : null;
}

/** 讓這幾個位置（nx）都看得到的 pan；都已在畫面內回 null。放不下時以最後一個（敵軍）為準 */
export function phonePanToShowAll(g: PhoneBoardGeometry, pan: number, nxs: ReadonlyArray<number>, margin = 40): number | null {
    if (nxs.length === 0 || nxs.every((nx) => phonePanToShow(g, pan, nx, margin) === null)) return null;
    const left = Math.min(...nxs.slice());
    const right = Math.max(...nxs.slice());
    if ((right - left) * g.imageW > g.screenW - margin * 2) return phonePanToShow(g, pan, nxs[nxs.length - 1], margin);
    return phonePanToShow(g, pan, (left + right) / 2, g.screenW / 2 - 0.5);
}

/**
 * 拖兵卡到戰場左右邊緣的捲動速度（px／秒，正值＝畫面往右移、看左邊）。
 * 不在戰場範圍或不在邊緣回 0；越靠邊越快。
 */
export function phoneEdgeScrollSpeed(board: PhoneRect, x: number, y: number): number {
    if (y < board.y || y > board.y + board.h) return 0;
    const left = x - board.x;
    const right = board.x + board.w - x;
    const near = Math.min(left, right);
    if (near >= PHONE_EDGE_ZONE) return 0;
    const t = 1 - Math.max(0, near) / PHONE_EDGE_ZONE;
    const speed = PHONE_EDGE_SPEED_MIN + (PHONE_EDGE_SPEED_MAX - PHONE_EDGE_SPEED_MIN) * t;
    return left <= right ? speed : -speed;
}

/** 緩入緩出，t 為 0～1 */
export function phoneCameraEase(t: number): number {
    const k = clamp(t, 0, 1);
    return k * k * (3 - 2 * k);
}

/**
 * 行動中自動移鏡頭的規則：同一段同一路只移一次；玩家自己拖過，這一輪就不再移、也不拉回。
 */
export class PhoneCameraFollow {
    private readonly lanes = new Set<number>();
    private touched = false;
    private saved: number | null = null;
    private acting = false;

    /** 每幀回報目前是不是行動中、哪一方的段落；行動剛結束且玩家沒自己拖過才回傳，back 是移鏡頭前的位置（沒移過就 null） */
    public phase(acting: boolean, segmentChanged: boolean): { back: number | null } | null {
        if (acting !== this.acting || segmentChanged) this.lanes.clear();
        const ended = this.acting && !acting;
        this.acting = acting;
        if (!ended) return null;
        const result = this.touched ? null : { back: this.saved };
        this.saved = null;
        this.touched = false;
        return result;
    }

    public userMoved(): void {
        this.saved = null;
        if (this.acting) this.touched = true;
    }

    /** 能不能為這一路移鏡頭；可以的話記下玩家原本看的位置 */
    public take(lane: number, pan: number): boolean {
        if (!this.acting || this.touched || this.lanes.has(lane)) return false;
        this.lanes.add(lane);
        this.saved ??= pan;
        return true;
    }
}
