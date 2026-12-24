/**
 * HeroRelationSeeds — 史實關係底稿的唯一 adapter（純 TS；資料只當資料讀）。
 * 來源：resources/data/hero-relationship-seeds-v1.json（企劃，格式還會改，只改這個檔）
 *       resources/data/historical-relations.json（既有夫妻、結義，衝突時以它為準）
 * 底稿不存進存檔。負面情緒一律是「宿怨」（不低於 −40、會淡）；前提事件在本存檔發生才升成深仇。
 */
import type { LifeCause, LifeRelation } from './LifeProfileCodec';

export interface FeudPrerequisite {
    /** 誰被殺 */
    victimId: string;
    /** 下手或主使的人（任一位） */
    killerIds: readonly string[];
    cause: LifeCause;
}

/** 前提事件名（企劃 preconditionEvent）→ 誰被殺、下手者（任一位）。新事件要在這裡登記才會升成深仇 */
export const PRECONDITION_EVENTS: Readonly<Record<string, Omit<FeudPrerequisite, 'cause'>>> = Object.freeze({
    EVT_KILL_MA_TENG: { victimId: 'ma-teng', killerIds: ['cao-cao'] },
    EVT_KILL_GUAN_YU: { victimId: 'guan-yu', killerIds: ['sun-quan', 'lu-meng'] },
    EVT_LU_BU_SLAYS_DONG: { victimId: 'dong-zhuo', killerIds: ['lu-bu'] },
});

/** 目前遊戲偵測不到的前提事件 → 保持宿怨。董卓被呂布單挑斬殺由敵將陣亡紀錄偵測（LifeProfileBattle） */
export const UNDETECTABLE_EVENTS: ReadonlySet<string> = new Set<string>();

/** 企劃 reasonCode → 深仇的 LifeCause（父被殺、義兄弟被殺、義父被殺屬永久類） */
const REASON_CAUSE: Readonly<Record<string, LifeCause>> = Object.freeze({
    FATHER_KILLED_FEUD: 'P',
    SWORN_BROTHER_KILLED: 'O',
    TURN_AGAINST_MASTER: 'P',
});

export interface FeudUpgrade {
    from: string;
    to: string;
    strength: number;
    cause: LifeCause;
}

export interface RelationSeedTable {
    parentsOf(id: string): string[];
    siblingsOf(id: string): string[];
    clanmatesOf(id: string): string[];
    spousesOf(id: string): string[];
    swornOf(id: string): string[];
    /** 師徒、恩、宿怨（血緣、夫妻、結義不在此，由上面幾個查） */
    feelingsOf(id: string): LifeRelation[];
    upgradesFor(victimId: string, killerId: string): FeudUpgrade[];
    /** 與既有史實檔衝突而不採用的種子 */
    conflicts: string[];
    /** baseIntensity 低於 −40 而夾到 −40 的宿怨種子 id */
    clampedFeuds: string[];
    /** 前提事件遊戲偵測不到、或未登記，因此保持宿怨的種子（格式：id:事件） */
    undetectedEvents: string[];
}

interface RawSeed {
    id?: string;
    fromId?: string;
    toId?: string;
    type?: string;
    baseIntensity?: number;
    triggeredIntensity?: number | null;
    preconditionEvent?: string | null;
    reasonCode?: string;
}

/** 半進位取整（determinism 檢查禁用 Math.round，見 tools_node/check-battle-determinism.js） */
const roundHalfUp = (v: number): number => Math.floor(v + 0.5);

const HISTORICAL_TYPE: Readonly<Record<string, string>> = { COUPLE: '結親', SWORN: '結義', RIVAL: '仇' };
const FEUD_FLOOR = -40;

export function adaptRelationSeeds(seedsRaw: unknown, historicalRaw: unknown): RelationSeedTable {
    const parents = new Map<string, string[]>();
    const siblings = new Map<string, string[]>();
    const clan = new Map<string, string[]>();
    const spouses = new Map<string, string[]>();
    const sworn = new Map<string, string[]>();
    const feelings = new Map<string, LifeRelation[]>();
    const upgrades: Array<FeudUpgrade & { pre: FeudPrerequisite }> = [];
    const conflicts: string[] = [];
    const clampedFeuds: string[] = [];
    const undetectedEvents: string[] = [];
    const add = (m: Map<string, string[]>, a: string, b: string): void => {
        const list = m.get(a) ?? [];
        if (!list.includes(b)) m.set(a, list.concat(b));
    };
    const both = (m: Map<string, string[]>, a: string, b: string): void => { add(m, a, b); add(m, b, a); };
    const feel = (from: string, rel: LifeRelation): void => {
        const list = feelings.get(from) ?? [];
        if (!list.some((r) => r.target === rel.target)) feelings.set(from, list.concat(rel));
    };

    const existing = new Map<string, string>();
    for (const r of ((historicalRaw ?? {}) as { relations?: Array<{ templateA: string; templateB: string; type: string }> }).relations ?? []) {
        existing.set([r.templateA, r.templateB].sort().join('|'), HISTORICAL_TYPE[r.type] ?? r.type);
        if (r.type === 'COUPLE') both(spouses, r.templateA, r.templateB);
        else if (r.type === 'SWORN') both(sworn, r.templateA, r.templateB);
        else if (r.type === 'RIVAL') {
            for (const [a, b] of [[r.templateA, r.templateB], [r.templateB, r.templateA]]) feel(a, { target: b, kind: 'grudge', strength: -30, cause: 'H', season: 0 });
        }
    }

    for (const s of ((seedsRaw ?? {}) as { seeds?: RawSeed[] }).seeds ?? []) {
        const { fromId: from, toId: to } = s;
        if (!from || !to || from === to) continue;
        const known = existing.get([from, to].sort().join('|'));
        if (known && known !== s.type) { conflicts.push(`${s.id}: ${from}→${to} 種子為${s.type}，既有檔為${known}`); continue; }
        const strength = Math.max(-100, Math.min(100, roundHalfUp(s.baseIntensity ?? 0)));
        if (s.type === '血緣') {
            const reason = s.reasonCode ?? '';
            // 父子、父女：第一次出現那一列的 fromId 是長輩
            if (reason.startsWith('FATHER')) { if (!(parents.get(from) ?? []).includes(to)) add(parents, to, from); }
            else both(reason.startsWith('CLAN') ? clan : siblings, from, to);
        } else if (s.type === '結親') both(spouses, from, to);
        else if (s.type === '結義') both(sworn, from, to);
        else if (s.type === '師徒') feel(from, { target: to, kind: 'mentor', strength, cause: 'N', season: 0 });
        else if (s.type === '恩') feel(from, { target: to, kind: 'gratitude', strength, cause: 'N', season: 0 });
        else if (s.type === '仇') {
            if (strength < FEUD_FLOOR) clampedFeuds.push(s.id ?? `${from}→${to}`);
            feel(from, { target: to, kind: 'grudge', strength: Math.max(FEUD_FLOOR, strength), cause: 'H', season: 0 });
            const event = s.preconditionEvent ?? null;
            if (!event) continue;
            const pre = PRECONDITION_EVENTS[event];
            const cause = REASON_CAUSE[s.reasonCode ?? ''];
            if (!pre || !cause || UNDETECTABLE_EVENTS.has(event)) { undetectedEvents.push(`${s.id}:${event}`); continue; }
            const triggered = Math.max(-100, Math.min(0, roundHalfUp(s.triggeredIntensity ?? -90)));
            upgrades.push({ from, to, strength: triggered, cause, pre: { ...pre, cause } });
        }
    }
    const list = (m: Map<string, string[]>) => (id: string): string[] => (m.get(id) ?? []).slice();
    return {
        parentsOf: list(parents),
        siblingsOf: list(siblings),
        clanmatesOf: list(clan),
        spousesOf: list(spouses),
        swornOf: list(sworn),
        feelingsOf: (id) => (feelings.get(id) ?? []).map((r) => ({ ...r })),
        upgradesFor: (victimId, killerId) => upgrades
            .filter((u) => u.pre.victimId === victimId && u.pre.killerIds.includes(killerId))
            .map((u) => ({ from: u.from, to: u.to, strength: u.strength, cause: u.cause })),
        conflicts,
        clampedFeuds,
        undetectedEvents,
    };
}
