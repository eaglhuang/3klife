// @spec-source → 戰法場景規格書.md (doc_spec_0039)；PROG-2-1429 依建檔紀錄補標出處
/**
 * WisdomMeter — 軍師智謀能量累積（WBS v7 SCN-10 純邏輯，PROG-2-0616）
 *
 * 每回合累積 INT × 0.5，滿 100 觸發一次後歸零。
 * 滿格觸發「全局增幅」（PROG-2-1574，暫定）：我方全軍鼓舞士氣 +20（沿用士氣系統，+20% 攻擊、3 回合不疊加）。
 * 戰場顯示：每回合在戰鬥紀錄列出「智謀 N/100」，觸發時另列一行（PROG-2-1577）。
 */
import type { Faction } from '../../core/config/Constants';
import type { LineTranslate } from '../../core/systems/LineTranslate';
import { castMorale, MoraleCarrier } from './Morale';

export const WISDOM_METER_MAX = 100;

/** 不傳翻譯器時輸出繁中原文（與原本的字串相同） */
const identityLine: LineTranslate = (_key, zh, ...args) => zh.replace(/\{(\d+)\}/g, (_m, i: string) => String(args[Number(i)] ?? ''));
export const WISDOM_METER_GAIN_RATIO = 0.5;
/** 智謀滿格時全軍士氣加成（暫定，PROG-2-1574） */
export const WISDOM_SURGE_MORALE = 20;

export interface WisdomMeterStep {
    meter: number;
    triggered: boolean;
}

export function advanceWisdomMeter(meter: number, intelligence: number): WisdomMeterStep {
    const gain = Math.max(0, intelligence) * WISDOM_METER_GAIN_RATIO;
    const next = meter + gain;
    if (next >= WISDOM_METER_MAX) {
        return { meter: 0, triggered: true };
    }
    return { meter: next, triggered: false };
}

/** 智謀全局增幅：該陣營存活部隊全體鼓舞；回傳受影響數量 */
export function applyWisdomSurge(units: Iterable<MoraleCarrier & { isDead(): boolean }>, faction: Faction): number {
    let count = 0;
    for (const unit of units) {
        if (unit.faction !== faction || unit.isDead()) continue;
        castMorale(unit, WISDOM_SURGE_MORALE);
        count += 1;
    }
    return count;
}

/** 回合紀錄用的智謀能量文字，例如「智謀 45/100」 */
export function wisdomMeterText(meter: number, tr: LineTranslate = identityLine): string {
    return tr('battle.strategist.wisdom_meter', '智謀 {0}/{1}', Math.floor(Math.max(0, Math.min(WISDOM_METER_MAX, meter))), WISDOM_METER_MAX);
}

/** 膠囊條右側的數值文字，例如「45/100」（名稱「智謀」走 i18n，不含在這裡） */
export function wisdomMeterValueText(meter: number): string {
    return `${Math.floor(Math.max(0, Math.min(WISDOM_METER_MAX, meter)))}/${WISDOM_METER_MAX}`;
}

/** 垂直能量條的填充比例 0~1（PROG-2-1851） */
export function wisdomFillRatio(meter: number): number {
    return Math.max(0, Math.min(WISDOM_METER_MAX, meter)) / WISDOM_METER_MAX;
}

/** 智謀觸發時的戰鬥紀錄文字 */
export const WISDOM_SURGE_LOG = `智謀滿格：我方全軍鼓舞，士氣 +${WISDOM_SURGE_MORALE}`;
