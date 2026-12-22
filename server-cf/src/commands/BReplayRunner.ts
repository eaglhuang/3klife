/**
 * BReplayRunner — 有狀態重演器（SRV-14 第 6.1、9.2 節；PROG-2-12614）。純函式，不碰儲存。
 *
 * - 重演器宣告會讀、會寫的分片（SlicePattern，例：'nurture'、'roster:*'）。
 * - 只執行「寫的分片全部是 owned」的命令；寫到 mirror 分片的只記錄（第 3.2 節）。
 * - 讀未宣告的分片丟 E713：該筆只記錄並告警，不寫回（程式 bug，不處罰玩家）。
 * - CPU 分段只在命令邊界切；超出預算時，這一筆與之後寫 owned 分片的命令標 pending，留給 alarm。
 * - 中途其他例外：整段不寫回（aborted），由呼叫端在同一個交易裡丟棄。
 * - 積壓超過上限：E716，暫停重演，owned 分片降 mirror，等下一次檢查點重建。
 *
 * 呼叫端（PlayerAuthority）在同一個 transactionSync 裡把 writes 寫回 b_state、推進 bstate_replay_seq。
 *
 * Unity 對照：像伺服器上的「重播器」，拿玩家的操作紀錄在伺服器那份存檔上重跑一次，只准碰事先申報的欄位。
 */
import { commandResultHash } from '../../../assets/scripts/shared/api/CommandResultHash';
import type { CommandRecord } from '../../../assets/scripts/shared/api/ServerProtocol';
import type { ServerConfigBundle } from '../../../assets/scripts/shared/api/ServerConfigBundle';

/** 分片樣式：完整鍵，或以 ':*' 結尾的前綴（例：'roster:*'） */
export type SlicePattern = string;

export function sliceMatches(pattern: SlicePattern, key: string): boolean {
    return pattern.endsWith(':*') ? key.startsWith(pattern.slice(0, -1)) : pattern === key;
}

export interface SliceReader {
    /** 讀分片目前的內容（含這一批前面命令寫的）；沒宣告的分片丟 E713 */
    get(key: string): unknown;
}

export interface BReplayContext {
    slices: SliceReader;
    /** 伺服器夾制後的時間（第 8 章第 3 條） */
    now: number;
    seed?: string | number;
    config(configVer: string): ServerConfigBundle | null;
}

export interface BReplayStep {
    /** 拿去算 commandResultHash，與客戶端的 localResultHash 比對 */
    output: unknown;
    /** 這一筆改過的分片（鍵＝分片鍵，值＝新內容） */
    sliceWrites: Record<string, unknown>;
    walletDeltas?: Record<string, number>;
}

export interface BReplayer {
    /** 每筆 CPU 估算（SRV-08 第 6.5 節；未實測先用 1.0） */
    cpuMs: number;
    reads: readonly SlicePattern[];
    writes: readonly SlicePattern[];
    apply(ctx: BReplayContext, record: CommandRecord): BReplayStep;
}

export interface BSliceState {
    body: unknown;
    ownership: 'owned' | 'mirror';
    bytes: number;
}

export interface BReplayItem {
    record: CommandRecord;
    seed?: string | number;
}

export interface BReplayVerdict {
    seq: number;
    name: string;
    match: boolean;
    localHash: string;
    serverHash: string;
}

export interface BReplayRun {
    verdicts: BReplayVerdict[];
    /** 預算用完、留給 alarm 的序號（只含寫 owned 分片的命令） */
    pending: number[];
    /** 這一段改過的 owned 分片最終內容 */
    writes: Record<string, unknown>;
    /** 這一段最後一筆在伺服器套用的序號；沒有就 null */
    lastSeq: number | null;
    anomalies: Array<{ code: string; detail: Record<string, unknown> }>;
    /** 中途例外：整段不寫回 */
    aborted: boolean;
    /** 積壓超過上限時要降為 mirror 的分片 */
    demote: string[];
}

export interface BReplayOptions {
    /** server.replayCpuBudgetMs（免費版 6） */
    budgetMs: number;
    now: number;
    registry: Readonly<Record<string, BReplayer>>;
    /** server.bSliceParseMsPerKb（初值 0.02）：每個分片每批只算一次載入成本 */
    parseMsPerKb?: number;
    /** 這一段之前已經積壓的 pending 筆數 */
    pendingBefore?: number;
    /** server.replayBacklogMax（初值 500） */
    backlogMax?: number;
    config?: (configVer: string) => ServerConfigBundle | null;
}

class UndeclaredReadError extends Error {
    constructor(readonly slice: string) { super(`讀了未宣告的分片 ${slice}`); }
}

const clone = <T>(v: T): T => (v === undefined ? v : JSON.parse(JSON.stringify(v)) as T);

/** 樣式對應到現有的分片鍵；完整鍵即使不存在也算一個目標 */
function targetsOf(patterns: readonly SlicePattern[], keys: readonly string[]): string[] {
    const out = new Set<string>();
    for (const p of patterns) {
        if (p.endsWith(':*')) { for (const k of keys) if (sliceMatches(p, k)) out.add(k); }
        else out.add(p);
    }
    return [...out];
}

export function runBReplays(items: readonly BReplayItem[], state: ReadonlyMap<string, BSliceState>, opts: BReplayOptions): BReplayRun {
    const parseMsPerKb = opts.parseMsPerKb ?? 0.02;
    const backlogMax = opts.backlogMax ?? 500;
    const keys = [...state.keys()];
    const work = new Map<string, unknown>();
    const loaded = new Set<string>();
    const out: BReplayRun = { verdicts: [], pending: [], writes: {}, lastSeq: null, anomalies: [], aborted: false, demote: [] };
    let spent = 0;

    const owned = (key: string): boolean => state.get(key)?.ownership === 'owned';
    const bodyOf = (key: string): unknown => (work.has(key) ? work.get(key) : clone(state.get(key)?.body));

    for (const item of items) {
        const r = opts.registry[item.record.name];
        if (!r) continue;
        const writeTargets = targetsOf(r.writes, keys);
        // 寫到任何 mirror（或伺服器沒有的）分片 → 只記錄，不在伺服器執行
        if (writeTargets.length === 0 || !writeTargets.every(owned)) continue;
        const touched = targetsOf([...r.reads, ...r.writes], keys).filter((k) => !loaded.has(k));
        const parse = touched.reduce((sum, k) => sum + ((state.get(k)?.bytes ?? 0) / 1024) * parseMsPerKb, 0);
        if (out.pending.length > 0 || spent + r.cpuMs + parse > opts.budgetMs + 1e-9) {
            out.pending.push(item.record.seq);
            continue;
        }
        spent += r.cpuMs + parse;
        for (const k of touched) loaded.add(k);
        const ctx: BReplayContext = {
            now: opts.now,
            ...(item.seed !== undefined ? { seed: item.seed } : {}),
            config: opts.config ?? (() => null),
            slices: {
                get: (key: string) => {
                    if (!r.reads.some((p) => sliceMatches(p, key)) && !r.writes.some((p) => sliceMatches(p, key))) throw new UndeclaredReadError(key);
                    return clone(bodyOf(key));
                },
            },
        };
        let step: BReplayStep;
        try {
            step = r.apply(ctx, item.record);
            const undeclaredWrite = Object.keys(step.sliceWrites).find((k) => !r.writes.some((p) => sliceMatches(p, k)) || !owned(k));
            if (undeclaredWrite) throw new UndeclaredReadError(undeclaredWrite);
        } catch (e) {
            if (e instanceof UndeclaredReadError) {
                out.anomalies.push({ code: 'E713', detail: { seq: item.record.seq, name: item.record.name, slice: e.slice } });
                continue;
            }
            // 第 9.2 節第 3 條：中途例外整段不寫
            return { ...out, writes: {}, lastSeq: null, aborted: true, anomalies: [...out.anomalies, { code: 'E700', detail: { seq: item.record.seq, name: item.record.name, error: e instanceof Error ? e.message : String(e) } }] };
        }
        for (const [k, v] of Object.entries(step.sliceWrites)) work.set(k, clone(v));
        const serverHash = commandResultHash(item.record.name, step.output);
        const localHash = item.record.localResultHash ?? '';
        out.verdicts.push({ seq: item.record.seq, name: item.record.name, match: serverHash === localHash, localHash, serverHash });
        out.lastSeq = item.record.seq;
    }

    if ((opts.pendingBefore ?? 0) + out.pending.length > backlogMax) {
        // 第 9.2 節第 5 條：暫停該玩家的重演、只記錄，owned 分片降 mirror 等檢查點重建
        return {
            verdicts: [], pending: [], writes: {}, lastSeq: null, aborted: false,
            demote: keys.filter(owned),
            anomalies: [...out.anomalies, { code: 'E716', detail: { pending: (opts.pendingBefore ?? 0) + out.pending.length, max: backlogMax } }],
        };
    }
    for (const [k, v] of work) out.writes[k] = v;
    return out;
}

/**
 * 伺服器已登錄的有狀態重演器（分片鍵宣告讀寫）。第一版還沒有：學府培育命令化（第 13 節第 4 項）
 * 與批次 1 必定重演（第 5 項）完成後才登錄，同時把對應分片在 B_SLICE_OWNERSHIP 升為 owned。
 */
export const B_REPLAYERS: Readonly<Record<string, BReplayer>> = Object.freeze({});
