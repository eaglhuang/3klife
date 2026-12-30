/**
 * AcademyOpportunityView — 季初機遇結果的彈窗與紀事顯示資料（純邏輯，不依賴 cc，不接畫面）。
 *
 * 輸入 triggerSeasonOpportunity 的結果，輸出：
 * - popup：彈窗要顯示的標題、內文、確認鈕文字（學到戰法／戰法格已滿／未觸發 三種）
 * - journal：紀事一行（與 AcademyOpportunityTrigger 的紀事鍵一一對應）
 *
 * 文案全走 i18n，前綴 ui.academy.opportunity.*；查無的 key 由 academyTextOf 回退到 zh-TW 內建字典或原 key。
 * 不寫存檔、不寫紀事、不開彈窗：呼叫端把 popup 交給彈窗，把 journal.text 寫進學府紀事。
 */
import { ACADEMY_TACTIC_SLOTS } from '../../core/systems/nurture/AcademyTypes';
import {
    ACADEMY_OPPORTUNITY_JOURNAL,
    type AcademyOpportunityTriggerResult,
} from '../../core/systems/nurture/AcademyOpportunityTrigger';
import { academyTextOf, type AcademyFlowTextLookup } from './AcademyFlowView';

const K = 'ui.academy.opportunity.';

/** 彈窗種類：GRANTED 學到戰法；SLOT_FULL 戰法格已滿；NOT_TRIGGERED 本季未觸發（已用過或沒候選） */
export type AcademyOpportunityPopupKind = 'GRANTED' | 'SLOT_FULL' | 'NOT_TRIGGERED';

export interface AcademyOpportunityPopupModel {
    readonly kind: AcademyOpportunityPopupKind;
    readonly title: string;
    readonly body: string;
    readonly confirmText: string;
}

export interface AcademyOpportunityJournalLine {
    /** 紀事鍵（來自 ACADEMY_OPPORTUNITY_JOURNAL，呼叫端寫入用） */
    readonly key: string;
    /** 紀事一行白話文字 */
    readonly text: string;
}

export interface AcademyOpportunityViewModel {
    readonly popup: AcademyOpportunityPopupModel;
    readonly journal: AcademyOpportunityJournalLine;
}

export interface AcademyOpportunityViewInput {
    readonly result: AcademyOpportunityTriggerResult;
    readonly lookup: AcademyFlowTextLookup;
    /** 戰法 id → 顯示名（tactic-library）；查無回 undefined，會以「一門戰法」代替，不外露內部 id */
    readonly tacticName?: (id: string) => string | undefined;
    /** 戰法格上限；省略時使用 ACADEMY_TACTIC_SLOTS */
    readonly slotCap?: number;
}

function nameOf(input: AcademyOpportunityViewInput, id: string | null): string {
    const shown = id === null ? undefined : input.tacticName?.(id);
    return shown ?? academyTextOf(input.lookup, K + 'tactic_unknown');
}

/** 由季初機遇結果組出彈窗與紀事一行。 */
export function buildAcademyOpportunityView(input: AcademyOpportunityViewInput): AcademyOpportunityViewModel {
    const { result, lookup } = input;
    const t = (key: string, ...args: (string | number)[]): string => academyTextOf(lookup, K + key, ...args);
    const cap = input.slotCap ?? ACADEMY_TACTIC_SLOTS;

    switch (result.outcome) {
        case 'GRANTED': {
            const name = nameOf(input, result.tacticId);
            return {
                popup: {
                    kind: 'GRANTED',
                    title: t('title'),
                    body: t('granted.body', name),
                    confirmText: t('confirm'),
                },
                journal: {
                    key: ACADEMY_OPPORTUNITY_JOURNAL.GRANTED,
                    text: t('journal.granted', name),
                },
            };
        }
        case 'SLOT_FULL':
            return {
                popup: {
                    kind: 'SLOT_FULL',
                    title: t('title'),
                    body: t('slotFull.body', result.learnedTactics.length, cap),
                    confirmText: t('confirm'),
                },
                journal: {
                    key: ACADEMY_OPPORTUNITY_JOURNAL.SLOT_FULL,
                    text: t('journal.slotFull'),
                },
            };
        case 'SEASON_LIMIT_REACHED':
            return {
                popup: {
                    kind: 'NOT_TRIGGERED',
                    title: t('title'),
                    body: t('seasonLimit.body'),
                    confirmText: t('confirm'),
                },
                journal: {
                    key: ACADEMY_OPPORTUNITY_JOURNAL.SEASON_LIMIT,
                    text: t('journal.seasonLimit'),
                },
            };
        case 'NO_CANDIDATE':
        default:
            return {
                popup: {
                    kind: 'NOT_TRIGGERED',
                    title: t('title'),
                    body: t('noCandidate.body'),
                    confirmText: t('confirm'),
                },
                journal: {
                    key: ACADEMY_OPPORTUNITY_JOURNAL.NO_CANDIDATE,
                    text: t('journal.noCandidate'),
                },
            };
    }
}
