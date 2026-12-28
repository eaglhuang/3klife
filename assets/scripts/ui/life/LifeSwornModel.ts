// @spec-source → 傳世名酒宴飲結義與割袍斷義狀態機規格書 doc_spec_0743 §3；規則以 core/systems/SwornPact.ts（GameSession 結義堂同一套）為準
/**
 * LifeSwornModel — 生活圈「結拜」按鈕的條件說明與盟約名單（純邏輯，不依賴 cc，tests 直接跑）。
 *
 * 不另寫一套規則：能不能結拜直接問 SwornPact.checkPactFormation（人數、重複、已在其他盟約、割袍斷義、兩兩好感門檻），
 * 這裡只把結果翻成「按鈕灰不灰＋灰的理由文字」。結拜對象 = 主將（leadGeneralId）與被點的武將，2 人盟約。
 */
import { activePactOf, checkPactFormation, type SwornState } from '../../core/systems/SwornPact';
import type { OathConfig } from '../../core/systems/OathConfig';
import { isPersonalityClash, type SwornPersonalityClashTable } from '../../core/systems/SwornPersonalityClash';

export type SwornTranslate = (key: string, ...args: string[]) => string;

export interface SwornEntryContext {
    readonly leadId: string | null;
    readonly targetId: string;
    readonly state: SwornState;
    readonly config: OathConfig;
    readonly pairAffinity: (a: string, b: string) => number;
    readonly nameOf: (id: string) => string;
    /** 性格相剋：兩者都給才檢查；缺省則不檢查性格 */
    readonly personalityClash?: SwornPersonalityClashTable;
    readonly personalityOf?: (id: string) => string | null;
}

export interface SwornEntryState {
    readonly enabled: boolean;
    /** 灰色時的說明；可按時為空字串 */
    readonly hint: string;
}

/** 結拜按鈕狀態：可按或灰色說明 */
export function swornEntryState(ctx: SwornEntryContext, t: SwornTranslate): SwornEntryState {
    const { leadId, targetId } = ctx;
    if (!leadId) return { enabled: false, hint: t('life.sworn.hint.no_lead') };
    if (leadId === targetId) return { enabled: false, hint: t('life.sworn.hint.self') };
    const pact = activePactOf(ctx.state, leadId);
    if (pact && pact.swornBrotherIds.includes(targetId)) return { enabled: false, hint: t('life.sworn.hint.already', ctx.nameOf(targetId)) };
    const table = ctx.personalityClash;
    const personalityOf = ctx.personalityOf ?? (() => null);
    const clash = table ? (a: string, b: string) => isPersonalityClash(table, personalityOf(a), personalityOf(b)) : undefined;
    const check = checkPactFormation(ctx.state, [leadId, targetId], ctx.pairAffinity, ctx.config, clash);
    if (check.ok) return { enabled: true, hint: '' };
    switch (check.reason) {
        case 'personality-clash': return {
            enabled: false,
            hint: t('life.sworn.hint.personality', t(`life.sworn.trait.${personalityOf(leadId)}`), t(`life.sworn.trait.${personalityOf(targetId)}`)),
        };
        case 'already-in-pact': return { enabled: false, hint: t('life.sworn.hint.in_pact', ctx.nameOf(check.a ?? leadId)) };
        case 'severed-pair': return { enabled: false, hint: t('life.sworn.hint.severed', ctx.nameOf(targetId)) };
        case 'affinity-too-low': return {
            enabled: false,
            hint: t('life.sworn.hint.affinity', String(ctx.config.affinityThreshold), String(ctx.pairAffinity(leadId, targetId))),
        };
        default: return { enabled: false, hint: t('life.sworn.hint.generic') };
    }
}

/** 焚香儀式三行（逐行顯示） */
export const SWORN_RITE_LINE_KEYS: readonly string[] = ['life.sworn.rite.1', 'life.sworn.rite.2', 'life.sworn.rite.3'];

export function swornRiteLines(a: string, b: string, t: SwornTranslate): string[] {
    return SWORN_RITE_LINE_KEYS.map((k) => t(k, a, b));
}

/** 生效中的盟約名單（每盟約一列：甲、乙結義）；割袍瓦解的不列 */
export function swornRosterRows(state: SwornState, nameOf: (id: string) => string, t: SwornTranslate): string[] {
    return state.pacts
        .filter((p) => p.isPactActive)
        .map((p) => t('life.sworn.roster.row', p.swornBrotherIds.map(nameOf).join('、')));
}

/** 大街結拜入口總開關（預設關） */
export let SWORN_STREET_ENABLED = false;
export function setSwornStreetEnabled(on: boolean): void { SWORN_STREET_ENABLED = on; }

/** 要不要顯示入口：開關開著，且主將與對方都已滿 18 歲（年齡不明不放行） */
export function swornEntryVisible(leadId: string | null, targetId: string, isAdult: (id: string) => boolean): boolean {
    return SWORN_STREET_ENABLED && !!leadId && leadId !== targetId && isAdult(leadId) && isAdult(targetId);
}
