/**
 * OutingInflight — 出巡進行中快照（純邏輯，不 import 'cc'）
 *
 * 目的：玩家在出巡中途強制關遊戲時，已得的數值獎勵不白跑。
 * 規則（總PM 12/24 裁定）：強制關遊戲＝自動撤退，已得獎勵保留七成。
 * - 每過一段就存一次（只存 wins／stages／rewardMult，不存卡與選項）。
 * - 下次進大廳時「取出並清掉」：取出即清，同一份快照只結算一次。
 * - 寫回走既有 retreat 路徑（retreatDelta ×0.7、不給盲盒）；靈玉沿用 daily-jade 的 grantKey，同日重送不重發。
 * - 存在 sys.localStorage；不新增遊戲存檔欄位。
 */

export const OUTING_INFLIGHT_KEY = 'outing-inflight-1224';

export interface OutingInflight {
    v: 1;
    /** 出巡當時的季（寫回每季上限用） */
    season: number;
    /** 這趟的 run.seed（追蹤用） */
    runId: string;
    /** 已走過的段數與成功段數 */
    stages: number;
    wins: number;
    rewardMult: number;
    /** 路上事件民心（撤退前完整量；舊快照沒有就當 0） */
    eventMorale?: number;
}

/** 與 sys.localStorage 同形的最小介面（方便純邏輯測試） */
export interface InflightStore {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
    removeItem(key: string): void;
}

/** 存進行中快照；寫入失敗只吞掉（不擋出巡） */
export function saveInflight(store: InflightStore, snap: Omit<OutingInflight, 'v'>): void {
    try {
        const v: OutingInflight = { v: 1, ...snap };
        store.setItem(OUTING_INFLIGHT_KEY, JSON.stringify(v));
    } catch {
        // 儲存失敗就放棄快照；大廳不會結算
    }
}

function isInflight(x: unknown): x is OutingInflight {
    if (!x || typeof x !== 'object') return false;
    const o = x as Record<string, unknown>;
    return o.v === 1
        && Number.isInteger(o.season)
        && typeof o.runId === 'string'
        && Number.isInteger(o.stages) && (o.stages as number) > 0
        && Number.isInteger(o.wins) && (o.wins as number) >= 0 && (o.wins as number) <= (o.stages as number)
        && typeof o.rewardMult === 'number' && o.rewardMult > 0
        && (o.eventMorale === undefined || (Number.isInteger(o.eventMorale) && (o.eventMorale as number) >= 0));
}

/** 取出快照並清掉（不論內容是否有效都清）；沒有或壞掉回 null。同一份快照第二次呼叫必回 null */
export function takeInflight(store: InflightStore): OutingInflight | null {
    let raw: string | null = null;
    try { raw = store.getItem(OUTING_INFLIGHT_KEY); } catch { return null; }
    try { store.removeItem(OUTING_INFLIGHT_KEY); } catch { /* 清不掉就算了，下次仍只會結算一次 */ }
    if (raw === null) return null;
    try {
        const parsed: unknown = JSON.parse(raw);
        return isInflight(parsed) ? parsed : null;
    } catch {
        return null;
    }
}

/** 只讀不清：結算成功後才呼叫 clearInflight，避免發放前失敗而丟獎勵 */
export function peekInflight(store: InflightStore): OutingInflight | null {
    let raw: string | null = null;
    try { raw = store.getItem(OUTING_INFLIGHT_KEY); } catch { return null; }
    if (raw === null) return null;
    try {
        const parsed: unknown = JSON.parse(raw);
        return isInflight(parsed) ? parsed : null;
    } catch {
        return null;
    }
}

/**
 * 強制關閉的自動撤退結算參數（總PM 定案：一律不扣民心，走 voluntary 同一套）。
 * 打輸已當場結算的不經過這裡。
 */
export function forcedCloseSettle(snap: Pick<OutingInflight, 'wins' | 'stages' | 'rewardMult' | 'eventMorale'>): {
    wins: number; stages: number; rewardMult: number; perfect: boolean; retreated: true; voluntary: true; eventMorale: number;
} {
    return { wins: snap.wins, stages: snap.stages, rewardMult: snap.rewardMult, perfect: false, retreated: true, voluntary: true, eventMorale: snap.eventMorale ?? 0 };
}

/** 正常結束或撤退後呼叫：出巡已結算，不該再被大廳當成強制關閉 */
export function clearInflight(store: InflightStore): void {
    try { store.removeItem(OUTING_INFLIGHT_KEY); } catch { /* 忽略 */ }
}
