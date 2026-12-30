/**
 * 全球排行的賽季、讀榜與季末快照（PROG-2-11676，doc_spec_1611 SRV-03 第 3.2 節）。
 *
 * - 賽季設定放 KV `rank:season`（{ id, endsAt }），由營運設定；沒有設定＝排行尚未開放。
 * - 這裡只「讀」leaderboard；寫榜只在 PlayerAuthority（DO）裡（第 3.2 節第 5 點）。
 * - 季末快照寫 leaderboard_snapshot：依公開分數排名存前 N 名，已有快照就不重寫。
 *
 * Unity 對照：像排行榜服務的唯讀 Facade，寫入只走玩家自己的 ServerAuthority。
 */
import { sha256Hex } from '../../../assets/scripts/shared/battle/BattleInputLog';
import type { RankBoardEntry } from '../../../assets/scripts/shared/api/ServerProtocol';
import { RANK_BOARDS } from '../../../assets/scripts/core/systems/RankReplay';

export const RANK_SEASON_KV_KEY = 'rank:season';
export const RANK_BOARD_LIMIT_MAX = 100;
export const RANK_SNAPSHOT_SIZE = 100;

export interface RankSeason {
    id: string;
    endsAt: number;
}

export function parseRankSeason(raw: unknown): RankSeason | null {
    if (!raw || typeof raw !== 'object') return null;
    const r = raw as Record<string, unknown>;
    if (typeof r.id !== 'string' || !/^[\w.-]{1,64}$/.test(r.id)) return null;
    if (typeof r.endsAt !== 'number' || !Number.isFinite(r.endsAt)) return null;
    return { id: r.id, endsAt: r.endsAt };
}

export async function readRankSeason(kv: KVNamespace): Promise<RankSeason | null> {
    return parseRankSeason(await kv.get(RANK_SEASON_KV_KEY, { type: 'json' }));
}

export function isRankBoard(board: unknown): board is typeof RANK_BOARDS[number] {
    return typeof board === 'string' && (RANK_BOARDS as readonly string[]).includes(board);
}

/** 對外不回玩家 id 原文，只回雜湊前 12 碼 */
export function playerTagOf(playerId: string): string {
    return sha256Hex(`rank-tag:${playerId}`).slice(0, 12);
}

export async function readBoard(db: D1Database, seasonId: string, board: string, limit: number): Promise<RankBoardEntry[]> {
    const n = Math.max(1, Math.min(RANK_BOARD_LIMIT_MAX, Math.floor(limit) || 50));
    const rows = await db.prepare("SELECT player_id, score FROM leaderboard WHERE season_id = ? AND board = ? AND status = 'public' ORDER BY score DESC, updated_at ASC, player_id ASC LIMIT ?")
        .bind(seasonId, board, n).all<{ player_id: string; score: number }>();
    return rows.results.map((r, i) => ({ rank: i + 1, score: r.score, playerTag: playerTagOf(r.player_id) }));
}

export interface SnapshotReport {
    written: number;
    alreadyTaken: boolean;
}

/** 季末快照：同季同榜只寫一次（重跑不重複） */
export async function snapshotSeason(db: D1Database, seasonId: string, board: string, size: number = RANK_SNAPSHOT_SIZE, _now?: number): Promise<SnapshotReport> {
    const exists = await db.prepare('SELECT 1 AS x FROM leaderboard_snapshot WHERE season_id = ? AND board = ? LIMIT 1').bind(seasonId, board).first();
    if (exists) return { written: 0, alreadyTaken: true };
    const rows = await db.prepare("SELECT player_id, score FROM leaderboard WHERE season_id = ? AND board = ? AND status = 'public' ORDER BY score DESC, updated_at ASC, player_id ASC LIMIT ?")
        .bind(seasonId, board, size).all<{ player_id: string; score: number }>();
    if (rows.results.length === 0) return { written: 0, alreadyTaken: false };
    await db.batch(rows.results.map((r, i) => db.prepare('INSERT OR IGNORE INTO leaderboard_snapshot (season_id, board, rank, player_id, score) VALUES (?, ?, ?, ?, ?)')
        .bind(seasonId, board, i + 1, r.player_id, r.score)));
    return { written: rows.results.length, alreadyTaken: false };
}

/** 每日排程：賽季已結束就替每個榜存快照 */
export async function closeEndedSeason(kv: KVNamespace, db: D1Database, now: number): Promise<{ seasonId: string; boards: Record<string, SnapshotReport> } | null> {
    const season = await readRankSeason(kv);
    if (!season || now < season.endsAt) return null;
    const boards: Record<string, SnapshotReport> = {};
    for (const b of RANK_BOARDS) boards[b] = await snapshotSeason(db, season.id, b);
    return { seasonId: season.id, boards };
}
