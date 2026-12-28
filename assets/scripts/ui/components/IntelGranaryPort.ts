/**
 * IntelGranaryPort — 情報＋糧倉畫面的薄埠（v66）。
 *
 * 面板只透過這裡取數字與做交易，不另存一份國庫銀、國庫糧。
 * 埠的型別仍定義在 IntelGranaryPanel.ts（面板與埠同檔，避免改面板）；這裡只負責把 GameSession 接上去。
 * 匯率：gold-grain-rate.provisional.json 的 normalGrainPerGold 取 bankExchangeRateOf（暫定，待 PM 裁決）。
 */
import type { NationState } from '../../core/systems/RivalNations';
import type { WorldStageSave } from '../../core/systems/WorldStageTypes';
import type { IntelMemo } from '../../core/systems/IntelService';
import { bankExchangeRateOf, type BankExchangeDirection, type BankExchangeResult, type GranaryQuotaKind } from '../../core/economy/BankExchangeModel';
import rateJson from '../../../resources/data/gold-grain-rate.provisional.json';
import type { IntelGranaryPort } from './IntelGranaryPanel';

/** GameSession 的最小形狀：只列這個埠用到的欄位與方法 */
export interface IntelGranarySession {
    readonly silverLedger: { silverBalance(): number; spendSilver(amount: number): boolean };
    readonly military: { readonly food: number; readonly foodCap: number };
    readonly treasuryGold: number | null;
    readonly rivals: { readonly nations: readonly NationState[] };
    readonly seasonsElapsed: number;
    readonly worldStageSave: WorldStageSave;
    readonly intelMemo: Map<string, IntelMemo>;
    granaryQuotaLeft(kind: GranaryQuotaKind): number;
    exchangeTreasuryGoldFood(direction: BankExchangeDirection, amount: number, grainPerGold: number): BankExchangeResult;
    save(): Promise<unknown>;
}

export interface IntelGranaryViewInput {
    readonly nationId: () => string | null;
    readonly header: () => { city: string | null; faction: string | null; distance: string | null };
    readonly names: () => Readonly<Record<string, string>>;
    readonly tr: (key: string, zhTW: string) => string;
    readonly locale: () => string;
}

const RATE_RANGE = (rateJson as { normalGrainPerGold: { min: number; max: number } }).normalGrainPerGold;

/** 1 金可換幾糧（整數，暫定） */
export function intelGranaryRate(): number {
    return bankExchangeRateOf(RATE_RANGE);
}

/** 把 GameSession 接成情報＋糧倉埠；每次取值都即時讀，不快取數字 */
export function createIntelGranaryPort(session: IntelGranarySession, view: IntelGranaryViewInput): IntelGranaryPort {
    return {
        intel: {
            tr: view.tr,
            bought: session.intelMemo,
            silver: async () => session.silverLedger.silverBalance(),
            pay: async (amount: number) => session.silverLedger.spendSilver(amount),
            save: () => session.worldStageSave,
            nextSeason: () => session.seasonsElapsed,
            locale: view.locale,
        },
        nations: () => session.rivals.nations,
        names: view.names,
        nationId: view.nationId,
        header: view.header,
        save: () => { void session.save().catch(() => undefined); },
        granary: {
            gold: () => session.treasuryGold ?? 0,
            food: () => session.military.food,
            foodCap: () => session.military.foodCap,
            grainPerGold: intelGranaryRate,
            quotaLeft: (direction: BankExchangeDirection) => session.granaryQuotaLeft(direction === 'goldToFood' ? 'bought' : 'sold'),
            exchange: (direction: BankExchangeDirection, amount: number) => session.exchangeTreasuryGoldFood(direction, amount, intelGranaryRate()),
        },
    };
}
