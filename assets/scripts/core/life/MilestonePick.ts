/**
 * MilestonePick — 大事紀「想見誰」挑人（1226-f，純邏輯）。
 *
 * 固定值 10 種與判斷方式照總PM 寄來的〈大事紀「想見誰」關係固定值〉（1226）。不讀存檔、不碰場景：
 * 關係資料由呼叫端用 MilestonePickSources 注入（各欄位對應 GameSession 與血緣圖的既有查詢口）。
 */
import { ADULT_ONLY_AGE, isAtLeast } from '../../shared/rules/AgeGate';
import { friendshipTierOf } from '../services/FriendshipService';
import { isGeneralDead } from '../systems/GeneralAging';
import { isCaptive } from '../systems/GeneralCaptivity';
import { isDynamicBonusActive } from '../systems/KinDynamicRelations';
import type { DynamicRelation } from '../systems/KinRelation';
import type { GeneralConfig } from '../models/GeneralUnit';

export const MILESTONE_WANTS = ['SELF', 'SPOUSE', 'CHILD', 'FAMILY', 'SWORN', 'FRIEND', 'COMRADE', 'COLLEAGUE', 'RIVAL', 'TOWNSFOLK'] as const;
export type MilestoneWant = typeof MILESTONE_WANTS[number];

export type MilestonePerson = Pick<GeneralConfig, 'id' | 'status' | 'captivity' | 'age'> & {
    readonly fatherId?: string | null;
    readonly motherId?: string | null;
    /** 他國武將填「現任」所屬國（rivals.officerRoster 的分組），不是範本原籍 */
    readonly nationId?: string | null;
    /** 史實表用範本 id；沒填就用 id */
    readonly templateId?: string | null;
};

export interface MilestonePickSources {
    /** 可能被挑到的人（己方名冊＋呼叫端知道的他國武將），含本人與否皆可 */
    readonly people: readonly MilestonePerson[];
    /** 己方名冊 */
    isOwnSide(id: string): boolean;
    /** session.pairAffinity */
    affinity(a: string, b: string): number;
    /** session.dynamicRelations.listFor */
    relationsOf(id: string): readonly DynamicRelation[];
    /** 家主 id 與 session.spouseIds()（只在本人是家主時用） */
    readonly lordId?: string | null;
    spouseIds(): readonly string[];
    /** swornBrothersOf(session.swornState(), id) */
    swornBrothers(id: string): readonly string[];
    /** nemesesOf(session.swornState(), id) */
    nemeses(id: string): readonly string[];
    /** 知己結親的另一半：lifeSpouseOf(session.lifeBonds, id)；沒有（含喪偶）回 null */
    lifeSpouseOf(id: string): string | null;
    /** 史實表：HistoricalPairTable.relationBetween(範本 a, 範本 b)?.type */
    historicalType(templateA: string, templateB: string): string | null;
    /** BloodlineGraph.commonAncestorDistance(a, b, 3) */
    ancestorDistance(a: string, b: string): number | null;
}

export interface MilestonePickResult {
    /** 實際採用的固定值；找不到人時為 SELF */
    want: MilestoneWant;
    /** SELF、TOWNSFOLK 一律 null（TOWNSFOLK 由場景放 NPC） */
    personId: string | null;
}

type Test = (me: MilestonePerson, x: MilestonePerson, src: MilestonePickSources) => boolean;

function dynamicHas(me: string, x: string, src: MilestonePickSources, type: DynamicRelation['type'], needActive = false): boolean {
    return src.relationsOf(me).some((r) => r.type === type
        && (r.uidA === x || r.uidB === x)
        && (!needActive || isDynamicBonusActive(r)));
}

/** 知己結親算配偶的年齡門檻（總PM 12/26）；沒有年齡視為不合格 */
export const LIFE_SPOUSE_ADULT_AGE = ADULT_ONLY_AGE;
const isAdult = (p: MilestonePerson): boolean => isAtLeast(p.age, LIFE_SPOUSE_ADULT_AGE);

// 未成年防線：配偶任一路徑都要兩人皆滿 18 歲（缺年齡不放行）
const isSpouse: Test = (me, x, src) => isAdult(me) && isAdult(x) && (dynamicHas(me.id, x.id, src, 'SPOUSE')
    || src.lifeSpouseOf(me.id) === x.id
    || (me.id === src.lordId && src.spouseIds().indexOf(x.id) >= 0)
    || (x.id === src.lordId && src.spouseIds().indexOf(me.id) >= 0));

const historical = (me: MilestonePerson, x: MilestonePerson, src: MilestonePickSources): string | null =>
    src.historicalType(me.templateId || me.id, x.templateId || x.id);

// 方向只看父母欄位：動態 PARENT_CHILD 分不出誰是父母，沒有欄位就不猜
const isChild: Test = (me, x) => x.fatherId === me.id || x.motherId === me.id;

const isFamily: Test = (me, x, src) => isSpouse(me, x, src) || isChild(me, x, src) || isChild(x, me, src)
    || (!!me.fatherId && me.fatherId === x.fatherId)
    || (!!me.motherId && me.motherId === x.motherId)
    || src.ancestorDistance(me.id, x.id) !== null;

const TESTS: Readonly<Record<Exclude<MilestoneWant, 'SELF' | 'TOWNSFOLK'>, Test>> = {
    SPOUSE: isSpouse,
    CHILD: isChild,
    FAMILY: isFamily,
    SWORN: (me, x, src) => src.swornBrothers(me.id).indexOf(x.id) >= 0
        || dynamicHas(me.id, x.id, src, 'DYNAMIC_SWORN')
        || historical(me, x, src) === 'SWORN',
    FRIEND: (me, x, src) => ['friend', 'sworn_close', 'golden_orchid'].indexOf(friendshipTierOf(src.affinity(me.id, x.id))) >= 0,
    COMRADE: (me, x, src) => dynamicHas(me.id, x.id, src, 'COMRADE', true),
    // 己方看名冊；他國看 nationId。不可用 faction（只分 player／enemy）
    COLLEAGUE: (me, x, src) => (src.isOwnSide(me.id)
        ? src.isOwnSide(x.id)
        : !src.isOwnSide(x.id) && !!me.nationId && me.nationId === x.nationId),
    RIVAL: (me, x, src) => src.nemeses(me.id).indexOf(x.id) >= 0 || historical(me, x, src) === 'RIVAL',
};

/** 挑一位想見的人：在世、非俘虜；多人取好感最高（同分取 id 小者，結果穩定）；沒人就退回 SELF */
export function pickMilestoneCompanion(want: MilestoneWant, me: MilestonePerson, src: MilestonePickSources): MilestonePickResult {
    if (want === 'SELF' || want === 'TOWNSFOLK') return { want, personId: null };
    const test = TESTS[want];
    let best: string | null = null;
    let bestScore = 0;
    for (const x of src.people) {
        if (x.id === me.id || isGeneralDead(x as GeneralConfig) || isCaptive(x) || !test(me, x, src)) continue;
        const score = src.affinity(me.id, x.id);
        if (best === null || score > bestScore || (score === bestScore && x.id < best)) {
            best = x.id;
            bestScore = score;
        }
    }
    return best === null ? { want: 'SELF', personId: null } : { want, personId: best };
}
