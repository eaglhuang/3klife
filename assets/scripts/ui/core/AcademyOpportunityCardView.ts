/**
 * AcademyOpportunityCardView — 季初機遇「三選一」卡的檢視模型（純邏輯，不依賴 cc，不接畫面）。
 *
 * 輸入本季可選的機遇項目（最多取前 ACADEMY_OPPORTUNITY_CARD_MAX_CHOICES 項），輸出每張卡的：
 * - title：卡面主標（技能名／學識點數／屬性加點）
 * - preview：效果預覽一行（不花學識點、一次性加入等）
 * - warning：奧義欄已滿且效果為習得技能時的提醒一行；否則 null
 *
 * 玩家只能收下其中一項，其餘散去；收下後的實際結算由呼叫端（機遇習得／學識點帳本）負責，這裡不寫存檔。
 * 文案全走 i18n，前綴 ui.academy.oppview.*；查無的 key 由 academyTextOf 回退。
 */
import { ACADEMY_STAT_KEYS, type AcademyStatKey } from '../../core/systems/nurture/AcademyTypes';
import { academyTextOf, statLabelText, type AcademyFlowTextLookup } from './AcademyFlowView';

/** 季初機遇一次最多幾張卡（三選一） */
export const ACADEMY_OPPORTUNITY_CARD_MAX_CHOICES = 3;

const K = 'ui.academy.oppview.';

export type AcademyOpportunityCardEffect =
    /** 習得技能（奧義）；名稱查無時為 null，會以「一門奧義」代替，不外露內部 id */
    | { readonly kind: 'SKILL'; readonly skillName: string | null }
    /** 一次性加入學識點 */
    | { readonly kind: 'SKILL_POINTS'; readonly amount: number }
    /** 屬性一次性提升 */
    | { readonly kind: 'STAT'; readonly stat: AcademyStatKey; readonly delta: number };

export interface AcademyOpportunityCardOption {
    readonly id: string;
    readonly effect: AcademyOpportunityCardEffect;
}

export interface AcademyOpportunitySlotUsage {
    readonly used: number;
    readonly cap: number;
}

export interface AcademyOpportunityCardInput {
    readonly options: readonly AcademyOpportunityCardOption[];
    readonly lookup: AcademyFlowTextLookup;
    /** 奧義欄使用量；省略時不顯示滿格提醒 */
    readonly skillSlots?: AcademyOpportunitySlotUsage;
}

export interface AcademyOpportunityCardRow {
    readonly id: string;
    /** 卡序號，從 1 起算 */
    readonly index: number;
    readonly title: string;
    readonly preview: string;
    readonly warning: string | null;
}

export interface AcademyOpportunityCardModel {
    readonly title: string;
    readonly hint: string;
    readonly confirmText: string;
    readonly rows: readonly AcademyOpportunityCardRow[];
    /** 沒有任何可挑的機遇時為提示文字；有卡時為 null */
    readonly emptyText: string | null;
}

/** 由季初機遇選項組出三選一卡面。選項數超過上限時只取前幾項；數值壞掉直接丟錯（與其他學府檢視一致）。 */
export function buildAcademyOpportunityCard(input: AcademyOpportunityCardInput): AcademyOpportunityCardModel {
    const { lookup } = input;
    const t = (key: string, ...args: (string | number)[]): string => academyTextOf(lookup, K + key, ...args);
    const shown = input.options.slice(0, ACADEMY_OPPORTUNITY_CARD_MAX_CHOICES);

    const rows = shown.map((option, i): AcademyOpportunityCardRow => {
        const { effect } = option;
        assertEffect(effect);
        switch (effect.kind) {
            case 'SKILL':
                return {
                    id: option.id,
                    index: i + 1,
                    title: effect.skillName ?? t('skillUnknown'),
                    preview: t('effect.skill'),
                    warning: slotFullWarning(input, t),
                };
            case 'SKILL_POINTS':
                return {
                    id: option.id,
                    index: i + 1,
                    title: t('effect.skillPoints', effect.amount),
                    preview: t('effect.skillPointsNote'),
                    warning: null,
                };
            case 'STAT':
                return {
                    id: option.id,
                    index: i + 1,
                    title: t('effect.stat', statLabelText(lookup, effect.stat), effect.delta),
                    preview: t('effect.statNote'),
                    warning: null,
                };
        }
    });

    return {
        title: t('title'),
        hint: t('hint'),
        confirmText: t('confirm'),
        rows,
        emptyText: rows.length === 0 ? t('empty') : null,
    };
}

function slotFullWarning(input: AcademyOpportunityCardInput, t: (key: string, ...args: (string | number)[]) => string): string | null {
    const slots = input.skillSlots;
    if (!slots) return null;
    return slots.used >= slots.cap ? t('slotFull', slots.used, slots.cap) : null;
}

function assertEffect(effect: AcademyOpportunityCardEffect): void {
    if (effect.kind === 'SKILL_POINTS' && !isPositiveInt(effect.amount)) {
        throw new Error(`AcademyOpportunityCardView: 學識點必須是正整數，收到 ${effect.amount}`);
    }
    if (effect.kind === 'STAT') {
        if (!ACADEMY_STAT_KEYS.includes(effect.stat)) {
            throw new Error(`AcademyOpportunityCardView: 未知屬性 ${String(effect.stat)}`);
        }
        if (!isPositiveInt(effect.delta)) {
            throw new Error(`AcademyOpportunityCardView: 屬性增量必須是正整數，收到 ${effect.delta}`);
        }
    }
}

function isPositiveInt(value: number): boolean {
    return Number.isSafeInteger(value) && value > 0;
}
