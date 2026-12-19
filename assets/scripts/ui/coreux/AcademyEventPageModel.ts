// @spec-source → 學府突發事件（設計 academy-ux v4 03）與期中考成績（v4 04）；派工 12/17 16:10 傳承組
/**
 * AcademyEventPageModel — 突發事件與期中考成績兩頁的純資料轉換（不依賴 cc）。
 *
 * 輸入用現有學府流程的 view model（AcademyEventViewModel、AcademyMidtermViewModel），輸出 coreux 版面要的 view。
 * 規則：不新增數值、不新增判定；達標門檻沿用 ACADEMY_GROWTH_RULES.midtermGoal。
 * 文字：效果字沿用 academyEventEffectText；五維名稱沿用 statLabelText；其餘版面字是固定中文（coreux 頁沒有走語系）。
 */
import { ACADEMY_GROWTH_RULES } from '../../core/systems/nurture/AcademyGrowthRules';
import { ACADEMY_STAT_KEYS, type AcademyStatKey } from '../../core/systems/nurture/AcademyTypes';
import { statLabelText, type AcademyFlowTextLookup } from '../core/AcademyFlowView';
import { academyEventEffectText, type AcademyEventViewModel } from '../core/AcademyEventView';
import type { AcademyEventChoice, AcademyEventView, AcademyMidtermStat, AcademyMidtermView } from './AcademyEventLayout';

const EVENT_MAX_CHOICES = 3;

export interface EventPageInput {
    vm: AcademyEventViewModel;
    /** 學子武將 id（頭像用）；沒有時傳空字串，頁面會畫剪影 */
    heroId: string;
}

export function eventPageView(input: EventPageInput, lookup: AcademyFlowTextLookup = (k) => k): AcademyEventView {
    const { vm, heroId } = input;
    const name = vm.childName ?? '';
    const choices: AcademyEventChoice[] = vm.event.options.slice(0, EVENT_MAX_CHOICES).map((o) => ({
        label: o.label,
        effect: academyEventEffectText(o, lookup),
        focus: false,
    }));
    return {
        turnLabel: `第 ${vm.turn} 回合`,
        title: vm.event.title,
        heroName: name,
        heroId,
        speaker: name,
        speakerId: heroId,
        line: vm.event.description,
        choices,
        hint: '點一下選項就決定',
    };
}

export interface MidtermPageInput {
    turn: number;
    stats: Readonly<Record<AcademyStatKey, number>>;
    heroName: string;
    heroId: string;
    /** 達標門檻；省略時用 ACADEMY_GROWTH_RULES.midtermGoal.fiveStatTotalAtLeast */
    threshold?: number;
}

export function midtermPageView(input: MidtermPageInput, lookup: AcademyFlowTextLookup = (k) => k): AcademyMidtermView {
    const threshold = input.threshold ?? ACADEMY_GROWTH_RULES.midtermGoal.fiveStatTotalAtLeast;
    const total = ACADEMY_STAT_KEYS.reduce((sum, key) => sum + input.stats[key], 0);
    const met = total >= threshold;
    const stats: AcademyMidtermStat[] = ACADEMY_STAT_KEYS.map((key) => {
        const value = input.stats[key];
        return { label: statLabelText(lookup, key), value, pct: Math.max(0, Math.min(100, value)) };
    });
    return {
        title: '學府期中考成績',
        verdict: met ? '期中過關' : '期中未過',
        heroName: input.heroName,
        heroId: input.heroId,
        stats,
        comment: `五維合計 ${total}，${met ? '達標' : '未達'}門檻 ${threshold}（第 ${input.turn} 回合）`,
        continueLabel: '繼續修業',
    };
}
