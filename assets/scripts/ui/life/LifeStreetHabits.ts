/**
 * LifeStreetHabits — 大街武將的生活感（純邏輯，不依賴 cc）
 *
 * 同一時間只挑一個有空的人做一件事（其他人照常走動、聊天）：
 *  - shop：走到店門口 → 進店（暫時看不到）→ 出來帶著買到東西的小圖示
 *  - browse：走到攤前停下看
 *  - rest：原地坐下打哈欠
 */
import { setWalkTarget } from './LifeStreetModel';
import { ROWS, clearance } from './LifeStreetMotion';
import type { MotionField, MotionPerson } from './LifeStreetMotion';

export type HabitKind = 'shop' | 'browse' | 'rest';

export const HABIT_FIRST_SEC = 9;
export const HABIT_GAP_MIN_SEC = 8;
export const HABIT_GAP_MAX_SEC = 16;
export const HABIT_INSIDE_SEC = 2.5;
export const HABIT_BOUGHT_SEC = 6;
export const HABIT_BROWSE_SEC = 3;
export const HABIT_REST_SEC = 4;
/** 走到店門超過這麼久（被擋住）就放棄 */
const GO_MAX_SEC = 8;

export interface HabitState {
    nextIn: number;
    /** 三件事輪流做 */
    turn: number;
    active: { id: string; kind: HabitKind; phase: 'go' | 'do'; t: number } | null;
}

export type HabitEvent =
    | { kind: 'enter'; id: string }
    | { kind: 'exit'; id: string }
    | { kind: 'browse'; id: string }
    | { kind: 'rest'; id: string }
    | { kind: 'end'; id: string };

export function createHabitState(): HabitState {
    return { nextIn: HABIT_FIRST_SEC, turn: 0, active: null };
}

/** 中斷目前這件（被抓、打招呼、劇情、換時段）：回傳要收尾的 end 事件 */
export function cancelHabit(state: HabitState): HabitEvent[] {
    const a = state.active;
    if (!a) return [];
    state.active = null;
    return [{ kind: 'end', id: a.id }];
}

const ORDER: readonly HabitKind[] = ['shop', 'browse', 'rest'];

/** 看得到、和別人訂的位不擠的店門 */
function freeDoor(field: MotionField, self: MotionPerson, people: readonly MotionPerson[], y: number, rnd: () => number): number | null {
    const open = field.doors.filter((x) => x >= Math.max(field.x0, field.viewL) && x <= Math.min(field.x1, field.viewR)
        && people.every((o) => o.id === self.id || clearance(field, x, y,
            o.walker.phase === 'walk' && !o.stopped ? o.walker.tx : o.walker.x, o.walker.phase === 'walk' && !o.stopped ? o.walker.ty : o.walker.y) >= 0));
    return open.length ? open[Math.min(open.length - 1, Math.floor(rnd() * open.length))] : null;
}

/** people 的 held＝被別的演出佔住（不含本模組正在做的那位）；blocked＝小劇場或台詞中 */
export function tickHabit(
    state: HabitState, field: MotionField, people: readonly MotionPerson[], dt: number,
    o: { blocked: boolean; rnd: () => number },
): HabitEvent[] {
    const cur = state.active;
    if (!cur) {
        state.nextIn -= dt;
        if (state.nextIn > 0 || o.blocked) return [];
        state.nextIn = HABIT_GAP_MIN_SEC + (HABIT_GAP_MAX_SEC - HABIT_GAP_MIN_SEC) * o.rnd();
        // 原地停下做事的人，腳下要空著（和別人正要去的點也不擠）
        const free = people.filter((p) => !p.held && p.walker.phase === 'idle' && p.walker.x >= field.viewL && p.walker.x <= field.viewR
            && people.every((o) => o.id === p.id || clearance(field, p.walker.x, p.walker.y,
                o.walker.phase === 'walk' && !o.stopped ? o.walker.tx : o.walker.x, o.walker.phase === 'walk' && !o.stopped ? o.walker.ty : o.walker.y) >= -1));
        if (!free.length) { state.nextIn = 1; return []; }
        const p = free[Math.min(free.length - 1, Math.floor(o.rnd() * free.length))];
        const kind = ORDER[state.turn++ % ORDER.length];
        if (kind === 'rest') {
            state.active = { id: p.id, kind, phase: 'do', t: 0 };
            return [{ kind: 'rest', id: p.id }];
        }
        const y = field.y0 + (field.y1 - field.y0) * ROWS[kind === 'shop' ? 2 : 1];
        const x = freeDoor(field, p, people, y, o.rnd);
        if (x === null) { state.nextIn = 2; return []; }
        setWalkTarget(p.walker, x, y);
        state.active = { id: p.id, kind, phase: 'go', t: 0 };
        return [];
    }
    const p = people.find((x) => x.id === cur.id);
    if (!p || p.held || o.blocked) return cancelHabit(state);
    cur.t += dt;
    if (cur.phase === 'go') {
        if (cur.t > GO_MAX_SEC) return cancelHabit(state);
        if (p.walker.phase !== 'idle') return [];
        cur.phase = 'do';
        cur.t = 0;
        return [{ kind: cur.kind === 'shop' ? 'enter' : 'browse', id: p.id }];
    }
    const limit = cur.kind === 'shop' ? HABIT_INSIDE_SEC : cur.kind === 'browse' ? HABIT_BROWSE_SEC : HABIT_REST_SEC;
    if (cur.t < limit) return [];
    state.active = null;
    const end: HabitEvent = { kind: 'end', id: p.id };
    return cur.kind === 'shop' ? [{ kind: 'exit', id: p.id }, end] : [end];
}
