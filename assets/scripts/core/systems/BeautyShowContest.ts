/**
 * BeautyShowContest — 美女大會（每年一季，各國女將比才藝）純邏輯，不依賴 cc。
 *
 * 規則（數值與項目都在 world-stage/beauty-show.json）：
 *   - 各國從名冊挑一位女將：只看 female，取生活技能等級總和最高者（同分取名冊先列者）。沒有女將的國家跳過。
 *   - 玩家可派一位我方女將參加；不參加就傳 undefined。少於兩位參賽者時整場略過（回 null）。
 *   - 每項分數 = 該技能等級 × 項目權重 + 隨機（0～randomSpread）。亂數只用「季＋種子」自備的 SeededRandom，同種子結果相同。
 *   - 總分排名後依名次給名望；玩家參加時，各參賽國對玩家的邦交依玩家名次增減。
 *   - 結緣只輸出旗標（bondOpportunity），不改傳承檔、不動玩家資源；玩家資源類效果只記在 effects，由互動端套用。
 *
 * Unity 對照：像一個 ScriptableObject 驅動的小比賽結算器，吃名冊與參數，吐出名次與效果。
 */
import { SeededRandom } from './SeededRandom';
import type { WorldEventEffect } from './RivalWorldEvents';
import beautyJson from '../../../resources/data/world-stage/beauty-show.json';
import beautyStringsJson from '../../../resources/data/world-stage/beauty-show-strings.json';

/** 參賽候選（由呼叫端從名冊組好；female 為 true 才可參賽） */
export interface BeautyCandidate {
    readonly generalId: string;
    readonly female: boolean;
    /** 生活技能等級，key 為 life-skills 的 skillId */
    readonly skills: Readonly<Record<string, number>>;
}

export interface BeautyItem {
    /** 項目 id（i18n／顯示用） */
    readonly id: string;
    /** 對應的生活技能 id */
    readonly skillId: string;
    readonly weight: number;
}

export interface BeautyShowData {
    readonly season: string;
    readonly headlineKey: string;
    readonly items: readonly BeautyItem[];
    readonly randomSpread: number;
    /** 名次 1、2、3… 的名望獎勵；超過長度的名次為 0 */
    readonly placeFame: readonly number[];
    /** 玩家名次對各參賽國邦交的增減：第 1 名 win、不超過 bondMaxRank 為 place、其餘 lose */
    readonly relationWithPlayer: { readonly win: number; readonly place: number; readonly lose: number };
    /** 玩家名次不超過此值時給結緣機會旗標 */
    readonly bondMaxRank: number;
}

export interface BeautyRivalEntry {
    readonly nationId: string;
    readonly candidates: readonly BeautyCandidate[];
}

export interface BeautyScore {
    readonly side: 'rival' | 'player';
    readonly nationId: string;
    readonly generalId: string;
    /** 項目 id → 分數 */
    readonly itemScores: Readonly<Record<string, number>>;
    /** 項目 id → 該項名次（從 1 起） */
    readonly itemRanks: Readonly<Record<string, number>>;
    readonly total: number;
    /** 總名次（從 1 起） */
    readonly rank: number;
}

export interface BeautyBondFlag {
    readonly playerGeneralId: string;
    readonly rivalNationId: string;
    readonly rivalGeneralId: string;
}

export interface BeautyShowInput {
    readonly season: number;
    /** 額外種子（預設 0）；同季同種子結果必定相同 */
    readonly seed?: number;
    readonly rivals: readonly BeautyRivalEntry[];
    readonly player?: BeautyCandidate;
    readonly data?: BeautyShowData;
}

export interface BeautyShowResult {
    readonly season: number;
    /** 總名次排序（第 1 名在前） */
    readonly ranking: readonly BeautyScore[];
    /** 演出主體：排名最前的他國參賽國 */
    readonly nationId: string;
    readonly playerEntered: boolean;
    /** 已算好的效果（勢力 id 為 NATION id；玩家效果 factionId 為 'player'） */
    readonly effects: readonly WorldEventEffect[];
    /** 結緣機會旗標（僅玩家進前 bondMaxRank 名時才有） */
    readonly bondOpportunity?: BeautyBondFlag;
}

const SEASON_NAMES = ['spring', 'summer', 'autumn', 'winter'] as const;
const PLAYER = 'player';

/** 美女大會文字（獨立字串檔，四語系）；查不到回 key 本身 */
export function beautyShowText(key: string, locale: string = 'zh-TW'): string {
    const table = beautyStringsJson as unknown as Readonly<Record<string, Readonly<Record<string, string>>>>;
    return table[locale]?.[key] ?? table['zh-TW']?.[key] ?? key;
}

export function loadBeautyShowData(raw: unknown = beautyJson): BeautyShowData {
    const r = raw as Partial<BeautyShowData & { relationWithPlayer: Partial<BeautyShowData['relationWithPlayer']> }>;
    const rel: Partial<BeautyShowData['relationWithPlayer']> = r.relationWithPlayer ?? {};
    return {
        season: r.season ?? 'autumn',
        headlineKey: r.headlineKey ?? 'world.beauty_show.annual.headline',
        items: (r.items ?? []).filter((i) => i.id && i.skillId && i.weight > 0),
        randomSpread: Math.max(0, Math.floor(r.randomSpread ?? 0)),
        placeFame: r.placeFame ?? [],
        relationWithPlayer: { win: rel.win ?? 0, place: rel.place ?? 0, lose: rel.lose ?? 0 },
        bondMaxRank: Math.max(1, Math.floor(r.bondMaxRank ?? 1)),
    };
}

/** 這一季是不是美女大會季（季序 % 4 對應季名） */
export function isBeautyShowSeason(season: number, data: BeautyShowData = loadBeautyShowData()): boolean {
    return SEASON_NAMES[season % SEASON_NAMES.length] === data.season;
}

const skillSum = (c: BeautyCandidate): number => Object.values(c.skills).reduce((a, b) => a + (Number.isFinite(b) ? b : 0), 0);

/** 從名冊挑一位女將：生活技能等級總和最高者；沒有女將回 undefined */
export function pickBeautyEntrant(candidates: readonly BeautyCandidate[]): BeautyCandidate | undefined {
    let best: BeautyCandidate | undefined;
    for (const c of candidates) {
        if (!c.female) continue;
        if (!best || skillSum(c) > skillSum(best)) best = c;
    }
    return best;
}

function rankOf(index: number): number {
    return index + 1;
}

/** 名次獎勵（超過表長為 0） */
const fameAt = (rank: number, data: BeautyShowData): number => Math.max(0, data.placeFame[rank - 1] ?? 0);

/** 排名並組出各國效果與結緣旗標；至少兩位參賽者才辦賽，否則回 null */
export function drawBeautyShow(input: BeautyShowInput): BeautyShowResult | null {
    const data = input.data ?? loadBeautyShowData();
    const rng = new SeededRandom(((input.season + 1) * 2654435761 + (input.seed ?? 0) * 40503 + 7919) >>> 0);

    const entries: { side: 'rival' | 'player'; nationId: string; candidate: BeautyCandidate }[] = [];
    for (const rival of input.rivals) {
        const pick = pickBeautyEntrant(rival.candidates);
        if (pick) entries.push({ side: 'rival', nationId: rival.nationId, candidate: pick });
    }
    const playerPick = input.player && input.player.female ? input.player : undefined;
    if (playerPick) entries.push({ side: 'player', nationId: PLAYER, candidate: playerPick });
    if (entries.length < 2 || !entries.some((e) => e.side === 'rival')) return null;

    // 每項分數：等級 × 權重 + 隨機（依參賽順序、項目順序抽，保證同種子同結果）
    const scores = entries.map((e) => {
        const itemScores: Record<string, number> = {};
        let total = 0;
        for (const item of data.items) {
            const level = e.candidate.skills[item.skillId] ?? 0;
            const roll = Math.floor(rng.next() * (data.randomSpread + 1));
            const s = level * item.weight + roll;
            itemScores[item.id] = s;
            total += s;
        }
        return { ...e, itemScores, total };
    });

    const itemRanks: Record<string, number>[] = scores.map(() => ({}));
    for (const item of data.items) {
        const order = scores.map((_, i) => i).sort((a, b) => scores[b].itemScores[item.id] - scores[a].itemScores[item.id] || a - b);
        order.forEach((idx, pos) => { itemRanks[idx][item.id] = rankOf(pos); });
    }
    const order = scores.map((_, i) => i).sort((a, b) => scores[b].total - scores[a].total || a - b);
    const ranking: BeautyScore[] = order.map((idx, pos) => ({
        side: scores[idx].side,
        nationId: scores[idx].nationId,
        generalId: scores[idx].candidate.generalId,
        itemScores: scores[idx].itemScores,
        itemRanks: itemRanks[idx],
        total: scores[idx].total,
        rank: rankOf(pos),
    }));

    const effects: WorldEventEffect[] = [];
    const playerScore = ranking.find((r) => r.side === 'player');
    for (const r of ranking) {
        const fame = fameAt(r.rank, data);
        if (r.side === 'rival') {
            if (fame > 0) effects.push({ factionId: r.nationId, stat: 'fame', delta: fame });
        } else if (fame > 0) {
            effects.push({ factionId: PLAYER, stat: 'fame', delta: fame });
        }
    }
    if (playerScore) {
        const rel = data.relationWithPlayer;
        const delta = playerScore.rank === 1 ? rel.win : playerScore.rank <= data.bondMaxRank ? rel.place : rel.lose;
        if (delta !== 0) {
            for (const r of ranking) if (r.side === 'rival') effects.push({ factionId: r.nationId, stat: 'relation', delta });
        }
    }

    const topRival = ranking.find((r) => r.side === 'rival')!;
    const bondOpportunity: BeautyBondFlag | undefined = playerScore && playerScore.rank <= data.bondMaxRank
        ? { playerGeneralId: playerScore.generalId, rivalNationId: topRival.nationId, rivalGeneralId: topRival.generalId }
        : undefined;

    return {
        season: input.season,
        ranking,
        nationId: topRival.nationId,
        playerEntered: !!playerScore,
        effects,
        ...(bondOpportunity ? { bondOpportunity } : {}),
    };
}
