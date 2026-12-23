/**
 * LifeDailyActsRunner — 把 LifeDailyActs 接到大街（純邏輯，不依賴 cc）
 *
 * 每 DAILY_ACT_TICK_SEC 秒排一次；只派沒被佔住的人。
 * 站位沿用 LifeStreetMotion 的挑點（隔一身寬）；走路人數不超過 WALKERS_MAX。
 */
import type { LifeSlot } from '../../core/life/types';
import { dailyActOf, dailyActRemainSec, planDailyActs, type DailyActAssignment, type DailyActAffinityFn } from './LifeDailyActs';
import { meetingSpots, pickStrollTarget, WALKERS_MAX, type MotionField, type MotionPerson, type MotionState } from './LifeStreetMotion';
import { setWalkTarget } from './LifeStreetModel';

export const DAILY_ACT_TICK_SEC = 1.5;

export interface DailyActStepInput {
    field: MotionField;
    people: readonly MotionPerson[];
    motion: MotionState;
    /** 劇情演出、聊天頁、抓起期間：全部收掉、不指派 */
    blocked: boolean;
    /** 正在做生活感小動作的人 */
    habitId?: string;
    slot: LifeSlot;
    affinity: DailyActAffinityFn;
    rng: () => number;
}

export interface DailyActGreet {
    id: string;
    partnerId: string;
    sec: number;
}

export class LifeDailyActsRunner {
    private list: DailyActAssignment[] = [];
    private now = 0;
    private acc = 0;

    public clear(): void {
        this.list = [];
        this.acc = 0;
    }

    /** 目前持物圖示；過期回 null */
    public iconOf(id: string): string | null {
        return dailyActOf(this.list, id, this.now)?.holdIcon ?? null;
    }

    public actOf(id: string): DailyActAssignment | null {
        return dailyActOf(this.list, id, this.now);
    }

    /** 回傳這次新開始的招手（呼叫端播點頭動作） */
    public step(dt: number, input: DailyActStepInput): DailyActGreet[] {
        this.now += dt;
        if (input.blocked) { this.clear(); return []; }
        const chat = input.motion.chat;
        const free: Record<string, MotionPerson> = Object.create(null);
        for (const p of input.people) {
            if (p.held || p.id === input.habitId || (chat && (p.id === chat.aId || p.id === chat.bId))) continue;
            free[p.id] = p;
        }
        // 被佔住的人立刻收掉；兩人動作少一方就一起收
        this.list = this.list.filter((a) => !!free[a.personId]
            && (a.act === 'greet' || a.partnerId === null || !!free[a.partnerId]));
        this.acc += dt;
        if (this.acc < DAILY_ACT_TICK_SEC) return [];
        this.acc = 0;
        const prev = this.list;
        this.list = planDailyActs({
            people: input.people.filter((p) => !!free[p.id]).map((p) => ({ id: p.id })),
            prev, now: this.now, slot: input.slot, affinity: input.affinity, rng: input.rng,
        });
        const greets: DailyActGreet[] = [];
        const done: Record<string, boolean> = Object.create(null);
        for (const a of this.list) {
            if (a.startedAt !== this.now || done[a.personId]) continue;
            const p = free[a.personId];
            if (a.act === 'greet') {
                const other = input.people.find((x) => x.id === a.partnerId);
                if (p.walker.phase === 'walk') setWalkTarget(p.walker, p.walker.x, p.walker.y);
                if (other) p.walker.dir = other.walker.x < p.walker.x ? -1 : 1;
                this.stay(input.motion, a);
                greets.push({ id: a.personId, partnerId: a.partnerId!, sec: a.durationSec });
                continue;
            }
            const q = a.partnerId === null ? null : free[a.partnerId];
            const movers = q ? [p, q] : [p];
            for (const m of movers) done[m.id] = true;
            // 走路的人已滿：原地拿著圖示就好
            const walking = input.people.filter((x) => x.walker.phase === 'walk').length;
            const added = movers.filter((m) => m.walker.phase !== 'walk').length;
            if (walking + added > WALKERS_MAX) continue;
            const others = input.people.filter((x) => movers.indexOf(x) < 0);
            const t = pickStrollTarget(input.field, p, others, input.rng);
            if (q) {
                const taken = others.map((o) => (o.walker.phase === 'walk' && !o.stopped
                    ? { x: o.walker.tx, y: o.walker.ty } : { x: o.walker.x, y: o.walker.y }));
                const at = { ...p.walker, x: t.x, y: t.y };
                const spots = meetingSpots(input.field, at, at, taken);
                if (!spots) continue;
                const leftFirst = p.walker.x <= q.walker.x;
                setWalkTarget(p.walker, leftFirst ? spots.ax : spots.bx, spots.y);
                setWalkTarget(q.walker, leftFirst ? spots.bx : spots.ax, spots.y);
            } else {
                setWalkTarget(p.walker, t.x, t.y);
            }
            for (const m of movers) {
                const act = dailyActOf(this.list, m.id, this.now);
                if (act) this.stay(input.motion, act);
            }
        }
        return greets;
    }

    /** 到了以後待到動作結束再走（走路人數不足時 planStrolls 仍會派走） */
    private stay(motion: MotionState, a: DailyActAssignment): void {
        motion.idle[a.personId] = 0;
        motion.rest[a.personId] = dailyActRemainSec(a, this.now);
    }
}
