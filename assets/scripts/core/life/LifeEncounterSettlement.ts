// @spec-source → 生活圈地點偶遇（PROG-2-10822）；資料見 resources/data/life-encounter-events.json；行情種子見 shared/economy/MarketPriceFluctuation.ts
/**
 * LifeEncounterSettlement — 地點偶遇結果套用、存檔欄位讀回、行情種子（純邏輯，不 import cc）
 *
 * 好感走既有 FriendshipService.add；銀兩由呼叫端接 wallet.* 命令（共通 API），這裡不直接碰帳本。
 * 銀兩不夠扣時整件不生效（同家族銀兩的規則），由呼叫端決定如何告知玩家。
 * 同一地點同季只能遇一次：次數由 LifeEncounterModel 的 usedBySeason 擋住，存檔欄位是它的序列化結果。
 */
import {
    emptyEncounterState, type EncounterOutcome, type EncounterState, type PendingEncounter,
} from '../../shared/life/LifeEncounterModel';
import encounterJson from '../../../resources/data/life-encounter-events.json';
import type { EncounterData } from '../../shared/life/LifeEncounterModel';

export const LIFE_ENCOUNTER_DATA = encounterJson as unknown as EncounterData;

/** 好感變動寫入友誼服務時的原因字串 */
export const ENCOUNTER_FRIENDSHIP_REASON = 'life-encounter';

export interface EncounterSettleSink {
    addFriendship(generalId: string, delta: number, reason: string): void;
    silverBalance(): Promise<number>;
    payOutSilver(amount: number): Promise<boolean>;
    payInSilver(amount: number): Promise<void>;
}

/** 銀兩部分的錢包埠：由呼叫端接 wallet.balance／wallet.spend／wallet.earn 命令 */
export type EncounterSilverPort = Omit<EncounterSettleSink, 'addFriendship'>;

export type EncounterSettleResult =
    | { readonly ok: true; readonly friendship: number; readonly silver: number }
    | { readonly ok: false; readonly reason: 'silver-low' };

/** 套用一次偶遇的效果：銀兩不夠扣時整件不生效；成功回傳實際套用的好感與銀兩變化。 */
export async function settleEncounterOutcome(outcome: EncounterOutcome, sink: EncounterSettleSink): Promise<EncounterSettleResult> {
    const friendship = outcome.effect.friendship ?? 0;
    const silver = outcome.effect.silver ?? 0;
    if (silver < 0 && (await sink.silverBalance()) < -silver) return { ok: false, reason: 'silver-low' };
    if (silver < 0 && !(await sink.payOutSilver(-silver))) return { ok: false, reason: 'silver-low' };
    if (silver > 0) await sink.payInSilver(silver);
    if (friendship !== 0) sink.addFriendship(outcome.generalId, friendship, ENCOUNTER_FRIENDSHIP_REASON);
    return { ok: true, friendship, silver };
}

/** 讀檔：格式不對或缺欄位就回空狀態（舊檔沒有這個欄位時走這裡）。 */
export function normalizeEncounterState(raw: unknown): EncounterState {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return emptyEncounterState();
    const r = raw as Partial<EncounterState>;
    const seasonIndex = typeof r.seasonIndex === 'number' && Number.isInteger(r.seasonIndex) && r.seasonIndex >= 0 ? r.seasonIndex : 0;
    const usedBySeason: Record<string, number> = {};
    if (r.usedBySeason && typeof r.usedBySeason === 'object') {
        for (const [sceneId, count] of Object.entries(r.usedBySeason)) {
            if (typeof count === 'number' && Number.isInteger(count) && count > 0) usedBySeason[sceneId] = count;
        }
    }
    const p = r.pending as Partial<PendingEncounter> | null | undefined;
    const pending: PendingEncounter | null = p && typeof p.sceneId === 'string' && typeof p.generalId === 'string'
        ? { sceneId: p.sceneId, generalId: p.generalId }
        : null;
    return { seasonIndex, usedBySeason, pending };
}

/** 空狀態不寫進存檔（保持舊存檔格式不變）。 */
export function isEmptyEncounterState(state: EncounterState): boolean {
    return state.seasonIndex === 0 && Object.keys(state.usedBySeason).length === 0 && state.pending === null;
}

/**
 * 市場行情種子：存檔層穩定欄位（擁有者 id，新檔產生、舊檔讀檔補上）加年份。
 * 同一存檔同一年同季固定；不同存檔的行情不會一樣。
 */
export function lifeMarketSeedOf(ownerId: string, year: number): string {
    return `${ownerId}|${year}`;
}
