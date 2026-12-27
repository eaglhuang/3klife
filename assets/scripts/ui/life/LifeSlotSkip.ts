/**
 * LifeSlotSkip — 生活圈大街「跳過時段」純邏輯（不依賴 cc）。
 *
 * - 能否跳過：劇情頁、店內小玩法、練習、彈窗、抓著人、奇遇進行中都不可。
 * - 下一時段：第 7 段之後回第 1 段（與 LifeClock.slotOfSeq 一致）。
 * - 計時：時段計時與市集計時分開。跳過只把時段計時歸零並讓「市集序號」少算一次，市集計時照走；
 *   市集交易次數與亂數種子因此與不跳過時完全相同（市集有自己的序號 marketSeq，只跟真實 90 秒走，不用 slotSeq）。
 * - 防連點：確認後短暫冷卻，冷卻內再確認不算。
 * - 跳過鈕位置：避開時段徽章、府庫條、欠薪、頂欄、頭像欄、底部按鈕列，觸控邊長 >= 44 CSS px（短邊 / 390）。
 */
import { SLOTS_PER_DAY, SLOT_REAL_SECONDS } from '../../core/life/LifeClock';
import type { Rect } from './LifeLayoutMetrics';
import { ROSTER_RAIL_MAX, rosterRailLayout } from './LifeVenueRosterRail';
import { streetTopBarH, uiUnitH } from './LifePortraitLayout';
import { bigHeadTagPx, longStreetFeetBand, longStreetWorldWidth } from './LifeStreetStyle';
import { unitOf } from './LifeFindButtonLayout';
import { MAIL_ENVELOPE_PORTRAIT_U } from './LifeMailEnvelopeLayout';

/** 確認跳過後的冷卻（真實秒）：連點只算一次 */
export const SLOT_SKIP_COOLDOWN_SEC = 0.8;

/** 下一個時段（1～7）；第 7 段之後回第 1 段 */
export function nextSlotNo(slot: number): number {
    const s = Math.floor(slot);
    return ((((s % SLOTS_PER_DAY) + SLOTS_PER_DAY) % SLOTS_PER_DAY) + 1);
}

export interface SlotSkipState {
    /** 場景建好、是玩家的生活圈、時鐘自動推進開著 */
    ready: boolean;
    /** 劇情頁、說話、結親、街頭聊天、婚宴 */
    storyOpen: boolean;
    /** 店內小玩法 */
    shopGameOpen: boolean;
    /** 技能練習 */
    practiceOpen: boolean;
    /** 其他面板、彈窗（找人、作品、地圖、店門頁、掛單等） */
    panelOpen: boolean;
    /** 抓著人或正在抓取手勢 */
    grabbing: boolean;
    /** 街頭奇遇進行中 */
    encounterBusy: boolean;
    /** 首訪尋人引導中 */
    firstVisitActive: boolean;
    /** 確認頁已開 */
    confirmOpen: boolean;
    /** 生活劇場自己正在演：只擋跳過鈕，不可拿來判斷「有沒有在看」 */
    performing?: boolean;
}

export type SlotSkipBlock = 'notReady' | 'story' | 'shopGame' | 'practice' | 'panel' | 'grab' | 'encounter' | 'firstVisit' | 'confirm';

/** 不可跳過的原因；可以跳過回 null */
export function slotSkipBlockReason(s: SlotSkipState): SlotSkipBlock | null {
    if (!s.ready) return 'notReady';
    if (s.confirmOpen) return 'confirm';
    if (s.storyOpen || s.performing) return 'story';
    if (s.shopGameOpen) return 'shopGame';
    if (s.practiceOpen) return 'practice';
    if (s.panelOpen) return 'panel';
    if (s.grabbing) return 'grab';
    if (s.encounterBusy) return 'encounter';
    if (s.firstVisitActive) return 'firstVisit';
    return null;
}

export function canSkipSlot(s: SlotSkipState): boolean {
    return slotSkipBlockReason(s) === null;
}

/** 劇場的時間走不走（玩家看著街上）：和跳過鈕同一套條件，但不含劇場自己正在演——含了就會自己把自己凍住 */
export function canWatchStory(s: SlotSkipState): boolean {
    return canSkipSlot({ ...s, performing: false });
}

export interface PacerTick {
    /** 這一幀要換段（不含市集） */
    advance: boolean;
    /** 這一幀要跑市集結算 */
    market: boolean;
}

/**
 * 時段計時與市集計時。不跳過時兩者同步滿 90 秒，行為與舊版一支 autoAcc 完全相同。
 */
export class SlotPacer {
    public slotAcc = 0;
    public marketAcc = 0;
    /** 累計跳過次數（統計用） */
    public skipped = 0;
    /** 市集自己的序號：只在市集結算時 +1，不看 slotSeq；不跳過時與 slotSeq 同步，亂數種子因此不受跳過影響 */
    public marketSeq = 0;
    private cooldown = 0;

    public constructor(private readonly period: number = SLOT_REAL_SECONDS) {}

    /** slotPaused：確認頁開著時只暫停時段計時，市集計時照走 */
    public tick(dt: number, slotPaused = false): PacerTick {
        if (this.cooldown > 0) this.cooldown = Math.max(0, this.cooldown - dt);
        if (!slotPaused) this.slotAcc += dt;
        this.marketAcc += dt;
        const out: PacerTick = { advance: false, market: false };
        if (this.slotAcc >= this.period) { out.advance = true; this.slotAcc = 0; }
        if (this.marketAcc >= this.period) { out.market = true; this.marketAcc = 0; }
        return out;
    }

    /** 確認跳過：冷卻內回 false；否則時段計時歸零、跳過次數 +1，市集計時不動 */
    public confirmSkip(): boolean {
        if (this.cooldown > 0) return false;
        this.cooldown = SLOT_SKIP_COOLDOWN_SEC;
        this.slotAcc = 0;
        this.skipped++;
        return true;
    }

    public get coolingDown(): boolean { return this.cooldown > 0; }

    /** 市集結算前呼叫：序號 +1 並回傳（不跳過時等於換段後的 slotSeq） */
    public nextMarketSeq(): number { return ++this.marketSeq; }

    /** 手動換段（除錯鈕）：與舊版相同，兩個計時一起歸零；市集序號照常 +1 */
    public resetBoth(): void { this.slotAcc = 0; this.marketAcc = 0; }

    /** 起始、換季、跳到指定時段：slotSeq 被直接改寫，市集序號對齊它 */
    public resetAll(slotSeq: number): void { this.resetBoth(); this.skipped = 0; this.marketSeq = slotSeq; }

    public resetSlot(): void { this.slotAcc = 0; }
}

// ───────────────────────── 跳過鈕位置 ─────────────────────────

export const SLOT_SKIP_MIN_CSS = 44;

/** 1 CSS px 換成畫布單位 */
export function cssUnit(viewW: number, viewH: number): number {
    return Math.max(1, Math.min(viewW, viewH)) / 390;
}

export interface SkipPlaceInput {
    viewW: number;
    viewH: number;
    /** 時段徽章（即使隱藏也當作佔位，府庫條貼在它下面） */
    badge: Rect;
    bar: Rect;
    arrears: Rect | null;
    /** 其他不可蓋的矩形（頂欄、頭像欄、底部按鈕列、返回鈕、提示條…），原點左下 */
    blocked: readonly Rect[];
    /** 街上用：右下角的常用鈕（原點左下）；有給就把跳過鈕疊在它上方，不蓋上面的店招牌 */
    above?: Rect | null;
    /** 疊在 above 上方的固定間距（同右側直排其他鈕）；不給用預設 */
    aboveGap?: number;
}

const hit = (a: Rect, b: Rect): boolean => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0.5 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 0.5;

/** 跳過鈕的觸控大小（畫布單位）：高 48、寬 80 CSS px，皆 >= 44 */
export function slotSkipButtonSize(viewW: number, viewH: number): { w: number; h: number } {
    const u = cssUnit(viewW, viewH);
    return { w: 80 * u, h: 48 * u };
}

/** 依序試：府庫條下方靠右、府庫條（含欠薪）左側、再往下逐步找；全擠不下回 null（鈕收起） */
export function placeSlotSkipButton(input: SkipPlaceInput): Rect | null {
    const { viewW, viewH, badge, bar, arrears, blocked } = input;
    const u = cssUnit(viewW, viewH);
    const { w, h } = slotSkipButtonSize(viewW, viewH);
    const gap = Math.max(4, 6 * u);
    const obstacles: Rect[] = [badge, bar, ...(arrears ? [arrears] : []), ...blocked];
    const right = bar.x + bar.w;
    const inView = (r: Rect): boolean => r.x >= 0 && r.y >= 0 && r.x + r.w <= viewW + 0.5 && r.y + r.h <= viewH + 0.5;
    const ok = (r: Rect): boolean => inView(r) && !obstacles.some((o) => hit(r, o));
    const cands: Rect[] = [];
    const above = input.above;
    if (above) {
        // 直拿大街：右欄只用到人物名牌下緣；放不下就改放右欄左邊（原點左下）
        const portrait = viewH > viewW;
        const limit = portrait
            ? viewH / 2 + longStreetFeetBand(longStreetWorldWidth(viewW, viewH), viewH, bigHeadTagPx(viewW, viewH), true).bottom - bigHeadTagPx(viewW, viewH)
            : viewH;
        for (let y = above.y + above.h + (input.aboveGap ?? gap); y < viewH / 2 && y + h <= limit; y += h * 0.25) cands.push({ x: above.x + above.w - w, y, w, h });
        if (portrait) {
            const x = above.x + above.w - MAIL_ENVELOPE_PORTRAIT_U * unitOf(viewW, viewH) - gap - w;
            for (let y = limit - h; y > above.y; y -= h * 0.25) cands.push({ x, y, w, h });
        }
    }
    cands.push({ x: right - w, y: bar.y - gap - h, w, h });
    cands.push({ x: (arrears ? arrears.x : bar.x) - gap - w, y: bar.y + bar.h / 2 - h / 2, w, h });
    for (let y = bar.y - gap - h - h * 0.25; y > 0; y -= h * 0.25) cands.push({ x: right - w, y, w, h });
    for (const c of cands) if (ok(c)) return c;
    return null;
}

/** 觸控點（UI 座標，原點左下）換成 UxFrame 邏輯座標（原點左上、除以 scale） */
export function uiPointToLayout(px: number, py: number, viewW: number, viewH: number, scale: number): { x: number; y: number } {
    return { x: px / scale, y: (viewH - py) / scale };
}

/** 點是否落在面板外（取消用） */
export function tapOutsideRect(pt: { x: number; y: number }, r: { x: number; y: number; w: number; h: number }): boolean {
    return pt.x < r.x || pt.x > r.x + r.w || pt.y < r.y || pt.y > r.y + r.h;
}

/** 跳過鈕要避開的固定區塊（原點左下）：頂欄、頭像欄（最壞 6 位加箭頭）、底部按鈕列、底部提示條 */
export function slotSkipBlockedRects(w: number, h: number): Rect[] {
    const top = streetTopBarH(w, h);
    const rail = rosterRailLayout(ROSTER_RAIL_MAX + 1, { w, h, portrait: h > w });
    const toBl = (r: Rect): Rect => ({ x: r.x + w / 2, y: r.y + h / 2, w: r.w, h: r.h });
    const out: Rect[] = [{ x: 0, y: h - top - 4, w, h: top + 4 }];
    for (const r of [...rail.slots, rail.prev, rail.next]) if (r) out.push(toBl(r));
    out.push({ x: 0, y: 0, w, h: h * 0.03 + uiUnitH(w, h) * 0.11 + 4 });
    out.push({ x: w * 0.08, y: h * 0.2 - h * 0.0325, w: w * 0.84, h: h * 0.065 });
    return out;
}

/** 小劇場「跳過」鈕（畫面中心為原點；bh＝找人鈕高）：時段跳過鈕要避開它；上緣要低過右上的共用返回鈕 */
export function storySkipRect(w: number, h: number, bh: number): Rect {
    const bw = bh * 2.2;
    return { x: w / 2 - bw - bh * 0.3, y: h / 2 - bh * 3, w: bw, h: bh };
}
