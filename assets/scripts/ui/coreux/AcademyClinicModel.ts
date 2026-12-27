/**
 * AcademyClinicModel — 學府扭傷「看診」頁的資料與選卡判定（純邏輯，不依賴 cc）。
 *
 * 只用引擎既有的兩個選項，不自創費用：
 * - 療養＝保健室歇息（AcademyInjury.restAtInfirmary）：本回合不訓練、立即痊癒，沒有花費。
 * - 不處理＝硬撐，什麼都不呼叫，傷勢照常倒數（數值來自 academy-injury.json）。
 * 引擎目前沒有「花錢看診」，所以兩張卡的花費都是 0；資源不足的情況不會發生。
 */
import { ACADEMY_INJURY_RULES, isInjured, readAcademyInjury } from '../../core/systems/nurture/AcademyInjury';
import type { AcademyInjuryState } from '../../core/systems/nurture/AcademyTypes';

export type AcademyClinicCardId = 'rest' | 'skip';

export interface AcademyClinicCard {
    readonly id: AcademyClinicCardId;
    /** 能不能選：療養跟著休息鈕的可用性；不處理永遠可選 */
    readonly enabled: boolean;
    /** 不能選的白話原因（只有療養會有） */
    readonly reason: string | null;
    /** 花費（引擎目前沒有花錢看診，固定 0） */
    readonly cost: 0;
    /** 幾回合後會好：療養 0（立即）；不處理＝剩餘回合 */
    readonly turnsToHeal: number;
    /** 這回合會不會失敗：療養不訓練（不算失敗）；不處理＝照常訓練，失敗率加成 */
    readonly failBonusPct: number;
    readonly skipsTraining: boolean;
}

export interface AcademyClinicModel {
    readonly turnsLeft: number;
    readonly failBonusPct: number;
    readonly growthMulPct: number;
    readonly growthStat: string;
    readonly cards: readonly AcademyClinicCard[];
}

/** 頁面狀態：目前選了哪一張（沒選＝null） */
export interface AcademyClinicExtra {
    readonly model: AcademyClinicModel;
    readonly pick: AcademyClinicCardId | null;
}

/**
 * 建立看診資料。沒有傷勢回 undefined（入口不會打開看診）。
 * restEnabled／restReason 來自休息鈕的真值（AcademySessionPageView.rest）。
 */
export function academyClinicModel(
    injury: AcademyInjuryState | undefined,
    restEnabled: boolean,
    restReason: string | null,
): AcademyClinicModel | undefined {
    const state = readAcademyInjury(injury);
    if (!isInjured(state)) return undefined;
    const rules = ACADEMY_INJURY_RULES.sprain;
    const rest: AcademyClinicCard = {
        id: 'rest', enabled: restEnabled, reason: restEnabled ? null : restReason, cost: 0,
        turnsToHeal: 0, failBonusPct: 0, skipsTraining: true,
    };
    const skip: AcademyClinicCard = {
        id: 'skip', enabled: true, reason: null, cost: 0,
        turnsToHeal: state.turnsLeft, failBonusPct: rules.failBonusPct, skipsTraining: false,
    };
    return {
        turnsLeft: state.turnsLeft, failBonusPct: rules.failBonusPct, growthMulPct: rules.growthMulPct,
        growthStat: rules.growthStat, cards: [rest, skip],
    };
}

/** 選卡：只有可選的卡才會改選擇；不能選或不存在回 null（原選擇不變）。 */
export function pickAcademyClinicCard(model: AcademyClinicModel, id: AcademyClinicCardId, current: AcademyClinicCardId | null): AcademyClinicCardId | null {
    const card = model.cards.find((c) => c.id === id);
    if (!card || !card.enabled) return current;
    return id;
}

/** 確定鈕是否亮：一定要先選了可選的卡 */
export function academyClinicCanConfirm(model: AcademyClinicModel, pick: AcademyClinicCardId | null): boolean {
    if (pick === null) return false;
    return model.cards.some((c) => c.id === pick && c.enabled);
}
