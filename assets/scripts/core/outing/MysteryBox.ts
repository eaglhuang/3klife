/**
 * MysteryBox — 出巡滿分盲盒（PROG-2-12585，純邏輯，不 import 'cc'）
 *
 * 規則（PM 審定 1220）：
 * - 盒種依任務難度：EASY/NORMAL 小錦囊盒、ELITE 名將盒、ADVANCED 珍寶盒、HELL 血統盒。
 * - 武將卡／傳承卡機率 1～3%；血統盒傳承卡 3%、其餘為血統資源。
 * - 固定種子：種子 = 任務 id + 存檔種子，讀檔結果不變；不新增存檔欄位。
 * - 具體卡片由接線處依既有轉蛋池決定，這裡只回報獎勵種類。
 */
import { hashSeed, seededRandom } from './OutingCardPool';

export type BoxKind = 'pouch' | 'general' | 'treasure' | 'bloodline';
export type BoxRewardType =
    | 'grain' | 'gold' | 'fame' | 'generalExp' | 'officerExp' | 'troops'
    | 'generalCard' | 'legacyCard' | 'bloodlineResource';

export interface BoxEntry { type: BoxRewardType; amount: number; weight: number }
export interface BoxDef { name: string; entries: BoxEntry[] }
export interface MysteryBoxTable {
    schema: string;
    /** 每日滿分盲盒上限（超過改給 overflowKind）；缺值視為不限 */
    dailyLimit?: number;
    overflowKind?: BoxKind;
    kindByDifficulty: Record<string, BoxKind>;
    kinds: Record<BoxKind, BoxDef>;
}
export interface BoxReward { kind: BoxKind; type: BoxRewardType; amount: number }
export interface BoxOdd { type: BoxRewardType; amount: number; percent: number }

export function parseMysteryBoxTable(raw: unknown): MysteryBoxTable {
    const t = raw as MysteryBoxTable;
    if (!t || t.schema !== 'mystery-box.v1' || !t.kinds || !t.kindByDifficulty) throw new Error('MysteryBox: 不是 mystery-box.v1');
    for (const k of Object.keys(t.kinds) as BoxKind[]) {
        const sum = t.kinds[k].entries.reduce((s, e) => s + e.weight, 0);
        if (sum <= 0) throw new Error(`MysteryBox: ${k} 權重總和為 0`);
    }
    return t;
}

/** 難度對應盒種；未知難度回 null（不發盒） */
export function boxKindFor(table: MysteryBoxTable, difficulty: string): BoxKind | null {
    return table.kindByDifficulty[difficulty] ?? null;
}

/** 開盒：同種子永遠同結果 */
export function rollBox(table: MysteryBoxTable, kind: BoxKind, seed: string): BoxReward {
    const def = table.kinds[kind];
    const total = def.entries.reduce((s, e) => s + e.weight, 0);
    let r = seededRandom(hashSeed(`${seed}#box#${kind}`))() * total;
    for (const e of def.entries) {
        if (r < e.weight) return { kind, type: e.type, amount: e.amount };
        r -= e.weight;
    }
    const last = def.entries[def.entries.length - 1];
    return { kind, type: last.type, amount: last.amount };
}

/** 「？」說明：各獎項機率（百分比，取到小數一位） */
export function boxOdds(table: MysteryBoxTable, kind: BoxKind): BoxOdd[] {
    const def = table.kinds[kind];
    const total = def.entries.reduce((s, e) => s + e.weight, 0);
    return def.entries.map(e => ({ type: e.type, amount: e.amount, percent: Math.round((e.weight / total) * 1000) / 10 }));
}

/** 只有出巡達滿分才可得盒；一般任務拿不到 */
export function boxEarned(isPerfect: boolean, kind: BoxKind | null): boolean {
    return isPerfect && kind !== null;
}

/** 每日限量：今天已開 openedToday 個；達上限後改給普通盒（overflowKind，預設小錦囊盒）。次數由呼叫端從既有紀錄傳入，不新增存檔欄位 */
export function boxKindForToday(table: MysteryBoxTable, difficulty: string, openedToday: number): BoxKind | null {
    const kind = boxKindFor(table, difficulty);
    if (kind === null) return null;
    const limit = table.dailyLimit;
    if (limit === undefined || openedToday < limit) return kind;
    return table.overflowKind ?? 'pouch';
}
