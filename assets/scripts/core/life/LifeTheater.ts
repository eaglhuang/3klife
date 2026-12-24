/**
 * LifeTheater — 生活圈「小劇場 30 則」的資料載入與挑選（純 TS，不 import cc、不碰存檔、不動錢）。
 *
 * 1. normalizeLifeTheaterData：讀 life-theater-30.json，壞掉的一則略過，不丟例外。
 * 2. pickTheater：找出「同場景、主公在場、人數與關係相符」的一組武將，且這組的每一對
 *    今天都還沒演過（同一天同一對最多 1 則）。回傳 null 表示這次不演。
 * 3. markTheaterPlayed：把這一組的 pairKey 記進「今天演過」清單（呼叫端自己放記憶體，不寫存檔）。
 *
 * 好感：大升降 ±2、中升降 ±1、小升降只演不加；用既有生活圈自動連續劇動作（每對每季上限 2 次，不改上限）。
 * 演出步驟（TheaterPerformance）：集合 → 三拍 → 問主公 → 結局，總長固定壓在 15 秒內。
 * 只要有一句沒翻譯，整齣不上場（translatedTheaters）。
 * 台詞與說明文字不在這裡，只給 key；接上畫面播放見 LifeStoryHost／LifeStoryFlow。
 */
import { lifePairKey } from './LifeStorySave';
import { isPermanentGrudge, kinKindOf, readLifeProfile } from '../../shared/LifeProfileStore';
import type { KinContext, LifeProfileState } from '../../shared/LifeProfileStore';
import type { RelationSeedTable } from '../../shared/HeroRelationSeeds';
import type { LifeRelation } from '../../shared/LifeProfileCodec';

export type TheaterRelation = 'peer' | 'friend' | 'rival' | 'mentor' | 'family' | 'oath';
export type TheaterTier = '大升' | '中升' | '小升' | '大降' | '中降' | '小降';
export type TheaterEndingId = 'persuade' | 'watch' | 'fan';

export interface TheaterEnding {
    readonly id: TheaterEndingId;
    readonly textKey: string;
    readonly affinityTier: TheaterTier;
    readonly bestAnswer: boolean;
    /** 主公付錢只當劇情演出，不扣款 */
    readonly storyOnlyPayment: boolean;
}

export interface TheaterEntry {
    readonly id: string;
    readonly titleKey: string;
    readonly allusionKey: string;
    readonly sceneId: string;
    readonly triggerKey: string;
    readonly lordPresent: boolean;
    readonly relation: TheaterRelation;
    readonly headcount: { readonly min: number; readonly max: number };
    /** 仇人類：殺親之仇不可化解，所以這類只配非殺親的一對 */
    readonly nonKillKin: boolean;
    readonly beatKeys: readonly string[];
    readonly endings: readonly TheaterEnding[];
}

/** 好感 tier → 既有生活圈自動連續劇動作（delta、每季上限見 friendship-action-weights.json） */
export const THEATER_AFFINITY_ACTION: Readonly<Record<TheaterTier, string | null>> = {
    大升: 'life_auto_reconcile',
    中升: 'life_auto_greet',
    小升: null,
    大降: 'life_auto_quarrel',
    中降: 'life_auto_bicker',
    小降: null,
};

export function affinityActionForTier(tier: TheaterTier): string | null {
    return THEATER_AFFINITY_ACTION[tier];
}

const RELATIONS: readonly TheaterRelation[] = ['peer', 'friend', 'rival', 'mentor', 'family', 'oath'];
const TIERS: readonly TheaterTier[] = ['大升', '中升', '小升', '大降', '中降', '小降'];
const ENDING_IDS: readonly TheaterEndingId[] = ['persuade', 'watch', 'fan'];

type Obj = Record<string, unknown>;

function asObj(v: unknown): Obj | null {
    return v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : null;
}

function asStr(v: unknown): string | null {
    return typeof v === 'string' && v.length > 0 ? v : null;
}

function oneOf<T extends string>(v: unknown, list: readonly T[]): T | null {
    return typeof v === 'string' && list.indexOf(v as T) >= 0 ? (v as T) : null;
}

function readEnding(raw: unknown): TheaterEnding | null {
    const o = asObj(raw);
    if (!o) return null;
    const id = oneOf(o.id, ENDING_IDS);
    const textKey = asStr(o.textKey);
    const tier = oneOf(o.affinityTier, TIERS);
    if (id === null || textKey === null || tier === null) return null;
    return {
        id,
        textKey,
        affinityTier: tier,
        bestAnswer: o.bestAnswer === true,
        storyOnlyPayment: o.storyOnlyPayment === true,
    };
}

function readTheater(raw: unknown): TheaterEntry | null {
    const o = asObj(raw);
    if (!o) return null;
    const id = asStr(o.id);
    const titleKey = asStr(o.titleKey);
    const allusionKey = asStr(o.allusionKey);
    const sceneId = asStr(o.sceneId);
    const triggerKey = asStr(o.triggerKey);
    const relation = oneOf(o.relation, RELATIONS);
    const hc = asObj(o.headcount);
    if (!id || !titleKey || !allusionKey || !sceneId || !triggerKey || relation === null || !hc) return null;
    const min = hc.min;
    const max = hc.max;
    if (typeof min !== 'number' || typeof max !== 'number' || min < 2 || max < min || max > 3) return null;
    if (!Array.isArray(o.beatKeys) || o.beatKeys.length !== 3) return null;
    const beatKeys: string[] = [];
    for (let i = 0; i < 3; i++) {
        const k = asStr(o.beatKeys[i]);
        if (k === null) return null;
        beatKeys.push(k);
    }
    if (!Array.isArray(o.endings) || o.endings.length !== 3) return null;
    const endings: TheaterEnding[] = [];
    for (let i = 0; i < 3; i++) {
        const e = readEnding(o.endings[i]);
        if (e === null) return null;
        endings.push(e);
    }
    return {
        id,
        titleKey,
        allusionKey,
        sceneId,
        triggerKey,
        lordPresent: o.lordPresent !== false,
        relation,
        headcount: { min, max },
        nonKillKin: o.nonKillKin === true,
        beatKeys,
        endings,
    };
}

/** 讀 life-theater-30.json 解析後的物件；壞的一則略過，id 重複的只留第一則。 */
export function normalizeLifeTheaterData(raw: unknown): TheaterEntry[] {
    const o = asObj(raw);
    const list = o && Array.isArray(o.theaters) ? o.theaters : [];
    const out: TheaterEntry[] = [];
    const seen: string[] = [];
    for (let i = 0; i < list.length; i++) {
        const t = readTheater(list[i]);
        if (t === null || seen.indexOf(t.id) >= 0) continue;
        seen.push(t.id);
        out.push(t);
    }
    return out;
}

export interface TheaterPickInput {
    readonly sceneId: string;
    /** 目前在場、可演戲的武將 id（不含主公） */
    readonly presentIds: readonly string[];
    readonly lordPresent: boolean;
    /** 兩人關係；沒有就回 null */
    relationOf(a: string, b: string): TheaterRelation | null;
    /** 是否為殺親之仇 */
    killKinOf(a: string, b: string): boolean;
    /** 今天已演過的 pairKey（lifePairKey 格式） */
    readonly playedPairKeysToday: readonly string[];
    /** 可注入亂數；預設取第一個候選（可重現） */
    readonly rng?: () => number;
}

export interface TheaterPlay {
    readonly theater: TheaterEntry;
    readonly ids: readonly string[];
    readonly pairKeys: readonly string[];
}

function combinations(items: readonly string[], size: number): string[][] {
    const out: string[][] = [];
    const cur: string[] = [];
    const walk = (start: number): void => {
        if (cur.length === size) {
            out.push(cur.slice());
            return;
        }
        for (let i = start; i < items.length; i++) {
            cur.push(items[i]);
            walk(i + 1);
            cur.pop();
        }
    };
    walk(0);
    return out;
}

function groupFits(theater: TheaterEntry, ids: readonly string[], input: TheaterPickInput, played: readonly string[]): string[] | null {
    const pairKeys: string[] = [];
    for (let i = 0; i < ids.length; i++) {
        for (let j = i + 1; j < ids.length; j++) {
            const a = ids[i];
            const b = ids[j];
            if (input.relationOf(a, b) !== theater.relation) return null;
            if (theater.nonKillKin && input.killKinOf(a, b)) return null;
            const key = lifePairKey(a, b);
            if (played.indexOf(key) >= 0) return null;
            pairKeys.push(key);
        }
    }
    return pairKeys;
}

export interface TheaterBondSource {
    readonly state: LifeProfileState;
    /** 血緣、結親、結義（現有家譜、盟約、史實底稿） */
    readonly kin: KinContext;
    /** 人生檔案的史實底稿 */
    readonly seeds: RelationSeedTable;
    /** 是否割袍斷義 */
    severed(a: string, b: string): boolean;
}

function relationsBothWays(src: TheaterBondSource, a: string, b: string): LifeRelation[] {
    const out: LifeRelation[] = [];
    for (const [x, y] of [[a, b], [b, a]]) {
        for (const r of (readLifeProfile(src.state, x)?.relations ?? []).concat(src.seeds.feelingsOf(x))) {
            if (r.target === y) out.push(r);
        }
    }
    return out;
}

/** 殺親之仇（含結義被殺）：任一方的人生檔案記著不化解的仇 */
export function theaterKillKin(src: TheaterBondSource, a: string, b: string): boolean {
    return relationsBothWays(src, a, b).some(isPermanentGrudge);
}

/** 紀錄裡的身分關係：親子（含手足、夫妻）、結義、師徒；查無資料、有深仇或割袍回 null（改看好感） */
export function theaterBondOf(src: TheaterBondSource, a: string, b: string): 'family' | 'oath' | 'mentor' | null {
    if (a === b || src.severed(a, b)) return null;
    const rels = relationsBothWays(src, a, b);
    if (rels.some(isPermanentGrudge)) return null;
    const kin = kinKindOf(src.kin, a, b);
    if (kin === 'sworn') return 'oath';
    if (kin !== null && kin !== 'clan') return 'family';
    if (rels.some((r) => r.kind === 'married')) return 'family';
    if (rels.some((r) => r.kind === 'sworn')) return 'oath';
    return rels.some((r) => r.kind === 'mentor') ? 'mentor' : null;
}

/** 挑一則今天能演的小劇場；沒有合適的回 null。 */
export function pickTheater(theaters: readonly TheaterEntry[], input: TheaterPickInput): TheaterPlay | null {
    const candidates: TheaterPlay[] = [];
    if (!input.lordPresent) return null;
    const present: string[] = [];
    for (let i = 0; i < input.presentIds.length; i++) {
        const id = input.presentIds[i];
        if (present.indexOf(id) < 0) present.push(id);
    }
    for (let t = 0; t < theaters.length; t++) {
        const theater = theaters[t];
        if (theater.sceneId !== input.sceneId || !theater.lordPresent) continue;
        for (let n = theater.headcount.min; n <= theater.headcount.max; n++) {
            const groups = combinations(present, n);
            for (let g = 0; g < groups.length; g++) {
                const pairKeys = groupFits(theater, groups[g], input, input.playedPairKeysToday);
                if (pairKeys !== null) candidates.push({ theater, ids: groups[g], pairKeys });
            }
        }
    }
    if (candidates.length === 0) return null;
    const r = input.rng ? input.rng() : 0;
    const idx = Math.min(candidates.length - 1, Math.max(0, Math.floor(r * candidates.length)));
    return candidates[idx];
}

/** 回傳新的「今天演過」清單（不改原陣列）。 */
export function markTheaterPlayed(playedPairKeysToday: readonly string[], play: TheaterPlay): string[] {
    const out = playedPairKeysToday.slice();
    for (let i = 0; i < play.pairKeys.length; i++) {
        if (out.indexOf(play.pairKeys[i]) < 0) out.push(play.pairKeys[i]);
    }
    return out;
}

/** 一齣戲會用到的全部文字 key（標題、典故、起因、三拍、三結局） */
export function theaterTextKeys(t: TheaterEntry): string[] {
    return [t.titleKey, t.allusionKey, t.triggerKey].concat(t.beatKeys, t.endings.map((e) => e.textKey));
}

/** 每一句都有翻譯的劇目 */
export function translatedTheaters(list: readonly TheaterEntry[], has: (key: string) => boolean): TheaterEntry[] {
    return list.filter((t) => theaterTextKeys(t).every(has));
}

/** 沒有身分關係資料時的退路：只看好感 */
export function theaterRelationFromAffinity(affinity: number): TheaterRelation {
    return affinity >= 30 ? 'friend' : affinity <= -20 ? 'rival' : 'peer';
}

export const THEATER_TIMING = { gatherSec: 1.4, beatSec: 1.8, askMaxSec: 4.5, endSec: 2.2, tailSec: 0.8 } as const;

export type TheaterCue =
    | { readonly type: 'beat'; readonly index: number }
    | { readonly type: 'ask' }
    | { readonly type: 'ending'; readonly ending: TheaterEnding }
    | { readonly type: 'commit'; readonly ending: TheaterEnding }
    | { readonly type: 'done' };

/** 一齣戲的步驟。問主公沒回答就當「看戲」；skip 一定收得了場，commit 只出一次 */
export class TheaterPerformance {
    public phase: 'gather' | 'beat' | 'ask' | 'end' | 'tail' | 'done' = 'gather';
    private left: number = THEATER_TIMING.gatherSec;
    private beat = 0;
    private picked: TheaterEndingId = 'watch';
    private committed = false;

    public constructor(public readonly theater: TheaterEntry) {}

    public get ending(): TheaterEnding {
        const list = this.theater.endings;
        for (let i = 0; i < list.length; i++) if (list[i].id === this.picked) return list[i];
        return list[0];
    }

    /** 主公選了（只在問的時候有效） */
    public choose(id: TheaterEndingId): TheaterCue[] {
        if (this.phase !== 'ask') return [];
        this.picked = id;
        this.phase = 'end';
        this.left = THEATER_TIMING.endSec;
        return [{ type: 'ending', ending: this.ending }];
    }

    public tick(dt: number): TheaterCue[] {
        if (this.phase === 'done') return [];
        this.left -= typeof dt === 'number' && dt > 0 ? Math.min(dt, 1) : 0;
        if (this.left > 0) return [];
        if (this.phase === 'gather' || (this.phase === 'beat' && this.beat < this.theater.beatKeys.length - 1)) {
            this.beat = this.phase === 'gather' ? 0 : this.beat + 1;
            this.phase = 'beat';
            this.left = THEATER_TIMING.beatSec;
            return [{ type: 'beat', index: this.beat }];
        }
        if (this.phase === 'beat') {
            this.phase = 'ask';
            this.left = THEATER_TIMING.askMaxSec;
            return [{ type: 'ask' }];
        }
        if (this.phase === 'ask') return this.choose('watch');
        if (this.phase === 'end') {
            this.committed = true;
            this.phase = 'tail';
            this.left = THEATER_TIMING.tailSec;
            return [{ type: 'commit', ending: this.ending }];
        }
        this.phase = 'done';
        return [{ type: 'done' }];
    }

    public skip(): TheaterCue[] {
        if (this.phase === 'done') return [];
        const cues: TheaterCue[] = this.committed ? [] : [{ type: 'commit', ending: this.ending }];
        this.committed = true;
        this.phase = 'done';
        cues.push({ type: 'done' });
        return cues;
    }
}
