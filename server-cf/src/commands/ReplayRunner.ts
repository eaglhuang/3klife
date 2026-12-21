/**
 * ReplayRunner：/api/v1/commands 的伺服器重演（純函式，不碰儲存）。PROG-2-11669 M3
 *
 * 規格 SRV-01（doc_spec_1609）第 4.1 節：
 * - 選樣：必重演清單＋每筆依 `sampleRate` 抽樣；重演不一致後該玩家 24 小時全量重演。
 * - 只比對第一筆截斷或拒絕「之前」的命令（第 4.3 節：之後的前提已變，不逐筆比對）。
 * - ruleVer／configVer 超出保留範圍（E707／E703）的命令不重演，只套上限。
 * - CPU 分段：依每種命令的 CPU 估算值累加，超過 `cpuBudgetMs` 就停，剩下的交給 DO alarm。
 *
 * 重演器只登錄「只看命令參數與種子就能算出產出」的命令。需要讀玩家 B 級存檔才能算的命令
 * （培育、任務結算、技能升級…）要等伺服器持有 B 級存檔後才能登錄；沒登錄的命令只記錄、不重演。
 *
 * Unity 對照：像伺服器上的「抽查員」，隨機拆幾箱貨照單重做一次，和寄件人附的摘要比對。
 */
import { commandResultHash } from '../../../assets/scripts/shared/api/CommandResultHash';
import { API_ERRORS } from '../../../assets/scripts/shared/api/ApiErrors';
import type { CommandRecord } from '../../../assets/scripts/shared/api/ServerProtocol';
import { claimedOutputOf, type JudgedRow } from './BatchJudge';
import type { ServerConfigBundle } from '../../../assets/scripts/shared/api/ServerConfigBundle';
import { REWARD_ROLL_REPLAYER } from './RewardReplay';
import { FOOD_TO_GRAIN_REPLAYER, RIVAL_TRADE_REPLAYER } from './RivalTradeReplay';

export interface ReplayPolicy {
    /** 每筆被抽中的機率（`server.replaySampleRate`，初值 0.02＝每 50 筆 1 筆） */
    sampleRate: number;
    /** 一次請求或一次 alarm 內的重演 CPU 預算（`server.replayCpuBudgetMs`，初值 6 毫秒） */
    cpuBudgetMs: number;
    /** 必重演的命令（會進全球榜或會換成 A 級物品的命令；清單由企劃標記） */
    mustReplay: readonly string[];
    /** 重演不一致後全量重演多久 */
    fullReplayMs: number;
}

export const DEFAULT_REPLAY_POLICY: Readonly<ReplayPolicy> = Object.freeze({
    sampleRate: 0.02,
    cpuBudgetMs: 6,
    // 抽獎每筆都重演：保底由伺服器從頭累計，不能漏（使用者 2026-12-20 選「伺服器自己算保底」，PROG-2-12525）
    // 通商每筆都重演：每季同國次數要從頭累計（PROG-2-12551）
    mustReplay: Object.freeze(['reward.roll', 'rival.trade', 'food.toGrain']) as readonly string[],
    fullReplayMs: 24 * 3_600_000,
});

/**
 * 有狀態重演的共用環境（PROG-2-12525）：依 configVer 取配表包、伺服器自己累計的保底計數。
 * 重演器可以讀寫 pity（照序號一筆一筆走），跑完由 PlayerAuthority 存回。
 */
export interface ReplayContext {
    config(configVer: string): ServerConfigBundle | null;
    pity: Record<string, number>;
    /** 每季同國通商次數（key＝國別:季序；PROG-2-12551），跑完由 PlayerAuthority 存回 */
    tradeCounts?: Record<string, number>;
}

export interface Replayer {
    /** 每筆 CPU 估算（毫秒；SRV-08 第 6.5 節的實測值） */
    cpuMs: number;
    /** 依命令參數與種子算出產出；格式錯誤或重演不了丟例外 */
    replay(record: CommandRecord, seed: string | number | undefined, ctx: ReplayContext): unknown;
}

/** 沒有配表、沒有保底狀態的環境（只跑無狀態重演器時用） */
export function emptyReplayContext(): ReplayContext {
    return { config: () => null, pity: {} };
}

/** 目前能在伺服器純函式重演的命令 */
export const REPLAYERS: Readonly<Record<string, Replayer>> = Object.freeze({
    'wallet.earn': { cpuMs: 0.05, replay: (record: CommandRecord) => claimedOutputOf(record) },
    'reward.roll': REWARD_ROLL_REPLAYER,
    'rival.trade': RIVAL_TRADE_REPLAYER,
    'food.toGrain': FOOD_TO_GRAIN_REPLAYER,
});

/** 不重演的原因碼：規則或配表版本超出保留範圍 */
const NO_REPLAY_REASONS: readonly string[] = [API_ERRORS.RULE_VERSION_UNSUPPORTED.code, API_ERRORS.CONFIG_VERSION_EXPIRED.code];

export interface SelectOptions {
    policy: ReplayPolicy;
    /** 玩家在全量重演期間 */
    full: boolean;
    random: () => number;
    registry?: Readonly<Record<string, Replayer>>;
}

export function selectForReplay(rows: readonly JudgedRow[], opts: SelectOptions): JudgedRow[] {
    const registry = opts.registry ?? REPLAYERS;
    const out: JudgedRow[] = [];
    for (const row of rows) {
        if (row.status !== 'logged') break; // 第一筆截斷或拒絕之後不逐筆比對（第 4.3 節）
        if (!registry[row.record.name]) continue;
        const must = opts.policy.mustReplay.includes(row.record.name);
        // 沒附摘要的命令只有必重演的才選（有狀態的重演不能漏一筆；沒摘要會記不一致）
        if (!row.record.localResultHash && !must) continue;
        if (row.reason && NO_REPLAY_REASONS.includes(row.reason)) continue;
        const hit = opts.full || must || opts.random() < opts.policy.sampleRate;
        if (hit) out.push(row);
    }
    return out;
}

export interface ReplayItem {
    record: CommandRecord;
    seed?: string | number;
}

export interface ReplayVerdict {
    seq: number;
    name: string;
    match: boolean;
    localHash: string;
    serverHash: string;
}

export interface ReplayRun {
    verdicts: ReplayVerdict[];
    /** 預算用完、留給 alarm 的序號 */
    pending: number[];
}

export function runReplays(
    items: readonly ReplayItem[],
    budgetMs: number,
    registry: Readonly<Record<string, Replayer>> = REPLAYERS,
    ctx: ReplayContext = emptyReplayContext(),
): ReplayRun {
    const out: ReplayRun = { verdicts: [], pending: [] };
    let spent = 0;
    for (const item of items) {
        const r = registry[item.record.name];
        if (!r) continue;
        if (out.pending.length > 0 || spent + r.cpuMs > budgetMs + 1e-9) {
            out.pending.push(item.record.seq);
            continue;
        }
        spent += r.cpuMs;
        let serverHash: string;
        try {
            serverHash = commandResultHash(item.record.name, r.replay(item.record, item.seed, ctx));
        } catch {
            serverHash = 'invalid';
        }
        const localHash = item.record.localResultHash ?? '';
        out.verdicts.push({ seq: item.record.seq, name: item.record.name, match: serverHash === localHash, localHash, serverHash });
    }
    return out;
}
