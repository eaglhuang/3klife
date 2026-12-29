/**
 * LifeStreetMotion — 大街上的人怎麼走、站哪、兩人怎麼聊（純邏輯，不依賴 cc）
 *
 *  - 一直有 2～3 人在走：走向店門口或街上任一段，停一下再走。
 *  - 停下的位置先「訂位」：和別人（含別人正要去的點）至少隔一個身寬，並前後排錯開。
 *  - 雙人聊天：走近 → 面對面 → 輪流三句 → 道別 → 走開，全程約 9～11 秒，每分鐘至少一次。
 * 走路本身仍由 LifeStreetModel.stepWalker 推進；這裡只決定目標。
 */
import { setWalkTarget } from './LifeStreetModel';
import type { StreetLayout, WalkerState } from './LifeStreetModel';
import { streetBodyWidth } from './LifeStreetFigure';
import { landscapeSpreadBounds } from './LifeStreetSpread';

export const WALKERS_MIN = 2;
export const WALKERS_MAX = 3;
/** 停下後最短、最長待多久（秒） */
const REST_MIN = 1.5;
const REST_MAX = 6;
/** 前排（靠鏡頭）、中排、後排（店門口）在走動帶內的比例 */
export const ROWS = [0.1, 0.45, 0.9] as const;
const MIN_TRIP_BODY = 1;

export const CHAT_FIRST_SEC = 6;
export const CHAT_GAP_MIN_SEC = 30;
export const CHAT_GAP_MAX_SEC = 42;
export const CHAT_RETRY_SEC = 3;
export const CHAT_LINES = 3;
export const CHAT_LINE_SEC = 2.2;
export const CHAT_BYE_SEC = 1.2;
/** 任何一段街上互動最長秒數；到了一定收尾（安全網） */
export const INTERACTION_MAX_SEC = 15;
const APPROACH_MIN_SEC = 1;
const APPROACH_MAX_SEC = 3.5;

export interface MotionPerson {
    readonly id: string;
    readonly walker: WalkerState;
    /** 被別的演出佔住（抓起、打招呼、小劇場、帶路、頭上有泡泡）：不派新目標，只當障礙物 */
    readonly held: boolean;
    /** 被演出停在原地（招呼、小劇場、打工）：walker 還掛著走路目標，但佔的是腳下 */
    readonly stopped?: boolean;
}

export interface MotionField {
    /** 站位中心可用的左右界 */
    x0: number;
    x1: number;
    /** 走動帶（腳的 y） */
    y0: number;
    y1: number;
    /** 某個腳位的身寬 */
    bodyW: (footY: number) => number;
    /** 腳位前後差到這麼多就不算擠（上下完全錯開）；沒給只看左右 */
    depth?: number;
    /** 店門口的 x */
    doors: readonly number[];
    /** 目前畫面看得到的左右界 */
    viewL: number;
    viewR: number;
    /** 小劇場的場子：路人讓出這一段（街座標的左右界） */
    keepOut?: { x0: number; x1: number } | null;
    /** 這兩人要彼此避開（吵架未和好） */
    avoid?: (a: string, b: string) => boolean;
}

function inKeepOut(field: MotionField, x: number): boolean {
    const k = field.keepOut;
    return !!k && x > k.x0 && x < k.x1;
}

/** 玩家大街（直式走整條寬街；橫式避開頭像欄與按鈕列）的走動場地 */
export function streetMotionField(layout: StreetLayout, viewW: number, viewH: number, panX: number, camK = 1): MotionField {
    const portrait = viewH > viewW;
    const g = layout.ground;
    const bodyW = (y: number): number => streetBodyWidth(viewH, portrait, y);
    const half = bodyW(g.y) / 2;
    const land = portrait ? null : landscapeSpreadBounds(camK > 1 ? g.w : viewW, viewH);
    return {
        x0: land ? land.xMin : g.x + half,
        x1: land ? land.xMax : g.x + g.w - half,
        y0: g.y,
        y1: g.y + g.h,
        bodyW,
        doors: layout.cells.map((c) => c.cell.x + c.cell.w / 2),
        viewL: (-viewW / 2 - panX) / camK,
        viewR: (viewW / 2 - panX) / camK,
    };
}

/** 直拿大頭的走動場：身寬改用大頭；不設 depth，所以兩排之間不論前後錯開多少都算擠，身寬要扣（不然會疊到另一排的頭上） */
export function portraitHeadField(base: MotionField, headW: number): MotionField {
    const out: MotionField = { ...base, bodyW: () => headW };
    delete out.depth;
    return out;
}

export interface ChatState {
    aId: string;
    bId: string;
    phase: 'approach' | 'talk' | 'bye';
    t: number;
    /** 走近需要的秒數 */
    approachSec: number;
    turn: number;
    /** 這段聊天開始到現在的秒數 */
    age?: number;
}

export interface MotionState {
    idle: Record<string, number>;
    rest: Record<string, number>;
    chat: ChatState | null;
    chatIn: number;
}

export type ChatEvent =
    | { kind: 'meet'; aId: string; bId: string }
    | { kind: 'line'; speakerId: string; listenerId: string; turn: number }
    | { kind: 'bye'; aId: string; bId: string }
    | { kind: 'end'; aId: string; bId: string; aborted: boolean };

export function createMotionState(): MotionState {
    return { idle: Object.create(null), rest: Object.create(null), chat: null, chatIn: CHAT_FIRST_SEC };
}

/** 這個人佔的位置：走路中看目的地，站著看腳下 */
function claimOf(p: MotionPerson): { x: number; y: number } {
    return p.walker.phase === 'walk' && !p.stopped ? { x: p.walker.tx, y: p.walker.ty } : { x: p.walker.x, y: p.walker.y };
}

/** 兩點之間扣掉一個身寬後的餘裕；負數＝太擠 */
export function clearance(field: MotionField, ax: number, ay: number, bx: number, by: number): number {
    if (field.depth !== undefined && Math.abs(ay - by) >= field.depth) return Math.abs(ax - bx);
    return Math.abs(ax - bx) - (field.bodyW(ay) + field.bodyW(by)) / 2;
}

function rowY(field: MotionField, row: number): number {
    return field.y0 + (field.y1 - field.y0) * ROWS[row];
}

/** 要在這裡停下的人和停著的人太擠：左右挪到最近的空位（沒有空位就不動） */
export function settleStopped(field: MotionField, self: { x: number; y: number }, others: readonly { x: number; y: number }[]): boolean {
    const free = (x: number): boolean => others.every((o) => clearance(field, x, self.y, o.x, o.y) >= -1);
    if (free(self.x)) return false;
    let best: number | null = null;
    for (const o of others) {
        const need = (field.bodyW(self.y) + field.bodyW(o.y)) / 2;
        for (const x of [o.x - need, o.x + need]) {
            if (x < field.x0 || x > field.x1 || !free(x)) continue;
            if (best === null || Math.abs(x - self.x) < Math.abs(best - self.x)) best = x;
        }
    }
    if (best === null) return false;
    self.x = best;
    return true;
}

/** 挑一個和別人都隔得開的目的地；擠到沒有空位就回最寬的那個 */
export function pickStrollTarget(field: MotionField, self: MotionPerson, others: readonly MotionPerson[], rnd: () => number): { x: number; y: number } {
    const claims = others.filter((o) => o.id !== self.id).map(claimOf);
    const w = self.walker;
    const minTrip = field.bodyW(w.y) * MIN_TRIP_BODY;
    const xs: number[] = [];
    for (let i = 0; i <= 24; i++) xs.push(field.x0 + ((field.x1 - field.x0) * i) / 24);
    for (const d of field.doors) if (d >= field.x0 && d <= field.x1) xs.push(d);
    let best = { x: w.x, y: w.y };
    let bestScore = -Infinity;
    for (const x of xs) {
        for (let r = 0; r < ROWS.length; r++) {
            const y = rowY(field, r);
            let gap = field.x1 - field.x0;
            let near = Infinity;
            let nearY = y;
            for (const c of claims) {
                gap = Math.min(gap, clearance(field, x, y, c.x, c.y));
                if (Math.abs(c.x - x) < near) { near = Math.abs(c.x - x); nearY = c.y; }
            }
            // 太擠的重扣；夠寬之後再寬也只加一點（保留隨機性）。和最近鄰居不同排加分
            const spread = gap < 0 ? gap * 10 : Math.min(gap, field.bodyW(y) * 1.5);
            const stagger = Math.abs(nearY - y) > (field.y1 - field.y0) * 0.25 ? field.bodyW(y) * 0.4 : 0;
            const short = Math.hypot(x - w.x, y - w.y) < minTrip ? -field.bodyW(y) * 2 : 0;
            let score = spread + stagger + short + rnd() * field.bodyW(y) * 1.2;
            if (inKeepOut(field, x)) score -= field.x1 - field.x0 + 1e5;
            if (field.avoid) {
                for (const o of others) {
                    if (o.id === self.id || !field.avoid(self.id, o.id)) continue;
                    const c = claimOf(o);
                    score -= Math.max(0, field.bodyW(y) * 1.5 - clearance(field, x, y, c.x, c.y)) * 8;
                }
            }
            if (score > bestScore) { bestScore = score; best = { x, y }; }
        }
    }
    return best;
}

function send(state: MotionState, field: MotionField, p: MotionPerson, people: readonly MotionPerson[], rnd: () => number): void {
    const t = pickStrollTarget(field, p, people, rnd);
    setWalkTarget(p.walker, t.x, t.y);
    state.idle[p.id] = 0;
    state.rest[p.id] = REST_MIN + (REST_MAX - REST_MIN) * rnd();
}

/** 派走：維持 2～3 人在走；站得太擠的立刻讓開 */
export function planStrolls(state: MotionState, field: MotionField, people: readonly MotionPerson[], dt: number, rnd: () => number): void {
    const chat = state.chat;
    const free = people.filter((p) => !p.held && !(chat && (p.id === chat.aId || p.id === chat.bId)));
    for (const p of free) state.idle[p.id] = p.walker.phase === 'idle' ? (state.idle[p.id] ?? 0) + dt : 0;
    // 站著卻和別人（或別人訂的位）擠在一起：讓開
    for (const p of free) {
        if (p.walker.phase !== 'idle') continue;
        const crowded = people.some((o) => {
            if (o.id === p.id) return false;
            const c = claimOf(o);
            // 兩個都站著時只讓其中一個走
            if (o.walker.phase === 'idle' && !o.held && o.id < p.id && !(chat && (o.id === chat.aId || o.id === chat.bId))) return false;
            return clearance(field, p.walker.x, p.walker.y, c.x, c.y) < -1;
        });
        if (crowded) send(state, field, p, people, rnd);
    }
    // 小劇場開演：站在或正走向場子裡的路人讓開（場子外還有空位才派，免得每幀重派）
    const k = field.keepOut;
    if (k && (field.x0 < k.x0 || field.x1 > k.x1)) {
        for (const p of free) if (inKeepOut(field, claimOf(p).x)) send(state, field, p, people, rnd);
    }
    // 吵架未和好的兩人靠近：各自走開
    if (field.avoid) {
        for (const p of free) {
            if (p.walker.phase !== 'idle') continue;
            const near = people.some((o) => o.id !== p.id && field.avoid!(p.id, o.id)
                && clearance(field, p.walker.x, p.walker.y, o.walker.x, o.walker.y) < field.bodyW(p.walker.y) * 0.5);
            if (near) send(state, field, p, people, rnd);
        }
    }
    const walking = (): number => people.filter((p) => p.walker.phase === 'walk').length;
    const waiting = free.filter((p) => p.walker.phase === 'idle')
        .sort((a, b) => (state.idle[b.id] - (state.rest[b.id] ?? 0)) - (state.idle[a.id] - (state.rest[a.id] ?? 0)));
    for (const p of waiting) {
        const n = walking();
        if (n >= WALKERS_MAX) break;
        if (n >= WALKERS_MIN && state.idle[p.id] < (state.rest[p.id] ?? REST_MIN)) break;
        send(state, field, p, people, rnd);
    }
}

/** 挑畫面上看得到的兩個有空的人：有給 scoreOf 就依交情與個性挑（太遠扣分），沒給挑最近的 */
function pickPair(
    field: MotionField, people: readonly MotionPerson[], scoreOf?: (a: string, b: string) => number,
): [MotionPerson, MotionPerson] | null {
    const list = people.filter((p) => !p.held && p.walker.x >= field.viewL && p.walker.x <= field.viewR)
        .sort((a, b) => a.walker.x - b.walker.x);
    let best: [MotionPerson, MotionPerson] | null = null;
    if (scoreOf) {
        let top = -Infinity;
        const span = Math.max(1, field.viewR - field.viewL);
        for (let i = 0; i < list.length; i++) {
            for (let j = i + 1; j < list.length; j++) {
                if (field.avoid?.(list[i].id, list[j].id)) continue;
                const score = scoreOf(list[i].id, list[j].id) - ((list[j].walker.x - list[i].walker.x) / span) * 2;
                if (score > top) { top = score; best = [list[i], list[j]]; }
            }
        }
        return best;
    }
    for (let i = 0; i + 1 < list.length; i++) {
        if (field.avoid?.(list[i].id, list[i + 1].id)) continue;
        if (!best || list[i + 1].walker.x - list[i].walker.x < best[1].walker.x - best[0].walker.x) best = [list[i], list[i + 1]];
    }
    return best;
}

/** 兩人面對面的站位（a 在左、b 在右），整組夾在畫面與街內 */
export function meetingSpots(
    field: MotionField, a: WalkerState, b: WalkerState, taken: readonly { x: number; y: number }[] = [],
): { ax: number; bx: number; y: number } | null {
    const y = rowY(field, 1);
    const gap = field.bodyW(y) * 1.05;
    const lo = Math.max(field.x0, field.viewL + field.bodyW(y) / 2) + gap / 2;
    const hi = Math.min(field.x1, field.viewR - field.bodyW(y) / 2) - gap / 2;
    let mid = Math.max(lo, Math.min(hi, (a.x + b.x) / 2));
    // 有人停著（或正要去停）的地方不約：找最近、兩個站位都空著的中點
    const free = (m: number): boolean => taken.every((o) => [m - gap / 2, m + gap / 2].every((x) => clearance(field, x, y, o.x, o.y) >= -1));
    if (!free(mid)) {
        const want = mid;
        let best: number | null = null;
        for (let i = 0; i <= 48; i++) {
            const m = lo + ((hi - lo) * i) / 48;
            if (free(m) && (best === null || Math.abs(m - want) < Math.abs(best - want))) best = m;
        }
        if (best === null) return null;
        mid = best;
    }
    return { ax: mid - gap / 2, bx: mid + gap / 2, y };
}

/**
 * 推進聊天。blocked＝現在有別的演出（小劇場、劇情台詞），聊天讓路。
 * speeds 回傳走近時每人要用的走速（讓走近不超過 3.5 秒）。
 */
export function tickChat(
    state: MotionState, field: MotionField, people: readonly MotionPerson[], dt: number,
    o: {
        blocked: boolean; walkSpeed: number; rnd: () => number;
        scoreOf?: (a: string, b: string) => number;
        /** 兩人正在演小互動：聊天停在原地等它演完 */
        hold?: boolean;
    },
): { events: ChatEvent[]; speeds: Record<string, number> } {
    const events: ChatEvent[] = [];
    const speeds: Record<string, number> = Object.create(null);
    const chat = state.chat;
    if (!chat) {
        state.chatIn -= dt;
        if (state.chatIn > 0 || o.blocked) return { events, speeds };
        const pair = pickPair(field, people, o.scoreOf);
        if (!pair) { state.chatIn = CHAT_RETRY_SEC; return { events, speeds }; }
        const [a, b] = pair;
        const m = meetingSpots(field, a.walker, b.walker, people.filter((p) => p.held).map(claimOf));
        if (!m) { state.chatIn = CHAT_RETRY_SEC; return { events, speeds }; }
        const far = Math.max(Math.hypot(m.ax - a.walker.x, m.y - a.walker.y), Math.hypot(m.bx - b.walker.x, m.y - b.walker.y));
        const approachSec = Math.max(APPROACH_MIN_SEC, Math.min(APPROACH_MAX_SEC, far / o.walkSpeed));
        setWalkTarget(a.walker, m.ax, m.y);
        setWalkTarget(b.walker, m.bx, m.y);
        state.chat = { aId: a.id, bId: b.id, phase: 'approach', t: 0, approachSec, turn: 0 };
        speeds[a.id] = Math.max(o.walkSpeed, Math.hypot(m.ax - a.walker.x, m.y - a.walker.y) / approachSec);
        speeds[b.id] = Math.max(o.walkSpeed, Math.hypot(m.bx - b.walker.x, m.y - b.walker.y) / approachSec);
        return { events, speeds };
    }
    const a = people.find((p) => p.id === chat.aId);
    const b = people.find((p) => p.id === chat.bId);
    const end = (aborted: boolean): void => {
        events.push({ kind: 'end', aId: chat.aId, bId: chat.bId, aborted });
        state.chat = null;
        state.chatIn = aborted ? CHAT_RETRY_SEC : CHAT_GAP_MIN_SEC + (CHAT_GAP_MAX_SEC - CHAT_GAP_MIN_SEC) * o.rnd();
        for (const p of [a, b]) if (p && !p.held) { state.idle[p.id] = 0; state.rest[p.id] = 0; }
    };
    if (!a || !b || a.held || b.held || o.blocked) { end(true); return { events, speeds }; }
    if (o.hold && chat.phase === 'talk') return { events, speeds };
    chat.t += dt;
    chat.age = (chat.age ?? 0) + dt;
    if (chat.age >= INTERACTION_MAX_SEC) {
        send(state, field, a, people, o.rnd);
        send(state, field, b, people, o.rnd);
        end(true);
        return { events, speeds };
    }
    if (chat.phase === 'approach') {
        for (const p of [a, b]) {
            const left = Math.hypot(p.walker.tx - p.walker.x, p.walker.ty - p.walker.y);
            speeds[p.id] = Math.max(o.walkSpeed, left / Math.max(0.2, chat.approachSec - chat.t));
        }
        if (chat.t >= APPROACH_MIN_SEC && a.walker.phase === 'idle' && b.walker.phase === 'idle') {
            chat.phase = 'talk';
            chat.t = 0;
            a.walker.dir = 1;
            b.walker.dir = -1;
            events.push({ kind: 'meet', aId: a.id, bId: b.id });
            events.push({ kind: 'line', speakerId: a.id, listenerId: b.id, turn: 0 });
        }
    } else if (chat.phase === 'talk') {
        if (chat.t >= CHAT_LINE_SEC) {
            chat.t = 0;
            chat.turn++;
            if (chat.turn >= CHAT_LINES) {
                chat.phase = 'bye';
                events.push({ kind: 'bye', aId: a.id, bId: b.id });
            } else {
                const [s, l] = chat.turn % 2 === 0 ? [a, b] : [b, a];
                events.push({ kind: 'line', speakerId: s.id, listenerId: l.id, turn: chat.turn });
            }
        }
    } else if (chat.t >= CHAT_BYE_SEC) {
        // 道別後兩人各自走開
        send(state, field, a, people, o.rnd);
        send(state, field, b, people, o.rnd);
        end(false);
    }
    return { events, speeds };
}

/** 鏡頭內至少要看得到幾個人 */
export const MIN_IN_VIEW = 4;

/** 鏡頭內（算要去的位置）不到 4 人：回傳離鏡頭最近、沒被佔住的人該走到畫面裡的哪裡 */
export function fillViewTargets(field: MotionField, people: readonly MotionPerson[], rnd: () => number): { id: string; x: number; y: number }[] {
    const inView = (x: number): boolean => x >= field.viewL && x <= field.viewR;
    let need = Math.min(MIN_IN_VIEW, people.length) - people.filter((p) => inView(claimOf(p).x)).length;
    const out: { id: string; x: number; y: number }[] = [];
    if (need <= 0) return out;
    const half = field.bodyW(field.y0) / 2;
    const clipped: MotionField = { ...field, x0: Math.max(field.x0, field.viewL + half), x1: Math.min(field.x1, field.viewR - half) };
    if (clipped.x1 <= clipped.x0) return out;
    const mid = (field.viewL + field.viewR) / 2;
    const outsiders = people.filter((p) => !p.held && !inView(claimOf(p).x))
        .sort((a, b) => Math.abs(a.walker.x - mid) - Math.abs(b.walker.x - mid));
    const working = people.slice();
    for (let i = 0; i < outsiders.length && need > 0; i++, need--) {
        const p = outsiders[i];
        const t = pickStrollTarget(clipped, p, working, rnd);
        working[working.indexOf(p)] = { ...p, walker: { ...p.walker, x: t.x, y: t.y, phase: 'idle' } };
        out.push({ id: p.id, x: t.x, y: t.y });
    }
    return out;
}
