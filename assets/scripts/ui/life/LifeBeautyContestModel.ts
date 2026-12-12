/**
 * LifeBeautyContestModel — 生活圈「美女大會」名單與名次（純邏輯，不依賴 cc）
 *
 * 比賽本身由 core/systems/BeautyContest.ts 決定（startBeautyContest → finishBeautyContest）。
 * 這裡只負責：
 *  - 把玩家方報名（女將）組成比賽輸入；
 *  - 把比賽結果排成「全體名次表」（決賽 8 強 → 各階段淘汰者依該階段分數）；
 *  - 名次表每列帶好顯示用欄位，畫面端只負責排版與文字。
 *
 * 投票：規格與資料中目前沒有投票規則，本模型不提供投票。
 */
import {
    startBeautyContest, finishBeautyContest, STAT_KEYS,
} from '../../core/systems/BeautyContest';
import type {
    BeautyContestInput, BeautyContestResult, ContestPlayerEntry, ContestSide, ContestStats, StageRecord,
} from '../../core/systems/BeautyContest';
import { makeRng } from '../../core/life/LifeSeedRng';

/** 玩家一屆最多報名人數（與 beauty-contest-config.json 的 playerMaxEntries 一致，預設 3） */
export const CONTEST_PLAYER_MAX = 3;
/** 名次表畫面一次列出的上限（超過者只顯示總人數） */
export const CONTEST_BOARD_VISIBLE = 32;

export type ContestStageLabelKey = 'stage.prelim' | 'stage.semi' | 'stage.final';

export interface ContestBoardRow {
    /** 名次，從 1 起算 */
    readonly rank: number;
    readonly id: string;
    readonly name: string;
    readonly side: ContestSide;
    /** 最後一場的分數（決賽者為決賽分數，淘汰者為淘汰那一輪的分數） */
    readonly score: number;
    /** 最後一場所在階段（決賽者為 stage.final） */
    readonly stage: ContestStageLabelKey;
    /** 前 8 名有名望獎勵，其餘為 0 */
    readonly fame: number;
}

export interface ContestBoard {
    readonly season: number;
    readonly totalEntrants: number;
    readonly playerEntries: number;
    readonly rows: readonly ContestBoardRow[];
    /** 畫面可見的名次（rows 前 CONTEST_BOARD_VISIBLE 筆） */
    readonly visibleRows: readonly ContestBoardRow[];
    readonly hiddenCount: number;
    readonly podium: readonly string[];
}

const STAGE_KEY: Record<StageRecord['stage'], ContestStageLabelKey> = {
    prelim: 'stage.prelim',
    semi: 'stage.semi',
    final: 'stage.final',
};

/** 名望獎勵的前 8 名（取自結果 rewards；缺項視為 0） */
function fameOf(result: BeautyContestResult, id: string): number {
    return result.rewards.find((r) => r.entrantId === id)?.fame ?? 0;
}

/**
 * 由比賽結果排出全體名次。
 * 1～8 名：決賽排序；其後依淘汰輪次由晚到早、同輪依該輪分數高到低；
 * 任何沒有出現在賽程紀錄的參賽者，依報名順序排在最後（保證每人只出現一次）。
 */
export function buildContestBoard(input: BeautyContestInput, result: BeautyContestResult, entrantsInOrder: readonly { id: string; name: string; side: ContestSide }[]): ContestBoard {
    const info = new Map(entrantsInOrder.map((e) => [e.id, e] as const));
    const rows: ContestBoardRow[] = [];
    const placed = new Set<string>();
    const push = (id: string, score: number, stage: ContestStageLabelKey): void => {
        if (placed.has(id)) return;
        const e = info.get(id);
        if (!e) return;
        placed.add(id);
        rows.push({ rank: rows.length + 1, id, name: e.name, side: e.side, score, stage, fame: fameOf(result, id) });
    };

    for (const f of result.finalOrder) push(f.id, f.score, 'stage.final');

    // 淘汰者：由最後一輪往前找，每輪內依分數高到低
    const records = result.stageRecords.filter((r) => r.stage !== 'final').slice().reverse();
    for (const rec of records) {
        const advanced = new Set(rec.advanced);
        const out = rec.scores
            .filter((s) => !advanced.has(s.id) && !placed.has(s.id))
            .slice()
            .sort((a, b) => (b.score - a.score) || (a.id < b.id ? -1 : 1));
        for (const s of out) push(s.id, s.score, STAGE_KEY[rec.stage]);
    }
    for (const e of entrantsInOrder) push(e.id, 0, 'stage.prelim');

    const visibleRows = rows.slice(0, CONTEST_BOARD_VISIBLE);
    return {
        season: input.season,
        totalEntrants: rows.length,
        playerEntries: input.players.length,
        rows,
        visibleRows,
        hiddenCount: Math.max(0, rows.length - visibleRows.length),
        podium: result.podium.slice(),
    };
}

/** 跑一屆比賽（玩家小動作一律先當作「不理會」，畫面目前不開放應對）並排出名次表。 */
export function runContestBoard(input: BeautyContestInput): ContestBoard {
    const state = startBeautyContest(input);
    const result = finishBeautyContest(state);
    const entrants = state.entrants.map((e) => ({ id: e.id, name: e.name, side: e.side }));
    return buildContestBoard(input, result, entrants);
}

/** 報名用的能力值（暫定）：目前角色資料沒有才藝欄位，依角色 id 產生固定數值，同 id 必同值。 */
export function placeholderContestStats(generalId: string): ContestStats {
    const rng = makeRng(`beauty-panel-stats:${generalId}`);
    const out = {} as Record<(typeof STAT_KEYS)[number], number>;
    for (const k of STAT_KEYS) out[k] = Math.round(45 + rng() * 40);
    return out;
}

/**
 * 玩家報名名單：取前 CONTEST_PLAYER_MAX 位女將（isFemale 由呼叫端判斷），依傳入順序（不重排）。
 * 非女將與重複 id 會被略過。
 */
export function buildPlayerEntries(
    roster: readonly { id: string; name: string; gender?: string }[],
    isFemale: (g: { gender?: string }) => boolean,
    statsOf: (id: string) => ContestStats = placeholderContestStats,
): ContestPlayerEntry[] {
    const seen = new Set<string>();
    const out: ContestPlayerEntry[] = [];
    for (const g of roster) {
        if (!isFemale(g) || seen.has(g.id)) continue;
        seen.add(g.id);
        out.push({ id: g.id, name: g.name, stats: statsOf(g.id) });
        if (out.length >= CONTEST_PLAYER_MAX) break;
    }
    return out;
}
