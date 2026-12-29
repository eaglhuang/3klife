// @spec-source → 俘虜處理系統.md (doc_spec_0021) §F 勸降率；12/09 使用者裁決：已關押者可招降也可釋放（招降看忠誠與探望次數；釋放加對方勢力好感）；俘虜不越獄不被劫走，對方可派人攜銀贖人（收錢放人邦交加成比釋放少）
/**
 * ImprisonedPrisoner — 已關押俘虜的招降／釋放／贖金（純邏輯，不依賴 cc）
 *
 * 招降率沿用 PrisonerOfWar.persuadeRate（看說客與俘虜忠誠），再加上探望加成：
 *   探望加成 = min(探望次數, visitRateCap) × visitRatePerVisit（百分點）。
 * 招降失敗後探望次數歸零，之後要再探望才能再勸一次。
 * 釋放：加原勢力邦交 releaseRelationGain，邦交夾在 -100~100。
 * 贖金：對方勢力派人攜銀來贖，金額依武將身價（四維總和）計算，夾在 ransomMin~ransomMax；
 *   玩家收錢放人時加邦交 ransomRelationGain（比單純釋放少）；拒絕則俘虜繼續關押。
 *
 * 數值都在 assets/resources/data/prison-imprisoned-tuning.json（暫定）。
 *
 * Unity 對照：像一張小型數值表加幾個純函式，存檔與扣款由 GameSession 負責。
 */
import tuning from '../../../resources/data/prison-imprisoned-tuning.json';
import { makeRng } from '../life/LifeSeedRng';

export const IMPRISONED_VISIT_RATE_PER_VISIT: number = tuning.visitRatePerVisit;
export const IMPRISONED_VISIT_RATE_CAP: number = tuning.visitRateCap;
export const IMPRISONED_RELEASE_RELATION_GAIN: number = tuning.releaseRelationGain;
export const IMPRISONED_RANSOM_PER_STAT_POINT: number = tuning.ransomPerStatPoint;
export const IMPRISONED_RANSOM_MIN: number = tuning.ransomMin;
export const IMPRISONED_RANSOM_MAX: number = tuning.ransomMax;
export const IMPRISONED_RANSOM_RELATION_GAIN: number = tuning.ransomRelationGain;
export const IMPRISONED_PERSUADE_RELATION_PENALTY: number = tuning.persuadeRelationPenalty;

const RELATION_MIN = -100;
const RELATION_MAX = 100;

export interface ImprisonedPersuadeResult {
    ok: boolean;
    reason?: 'NO_SNAPSHOT' | 'PERSUADE_FAILED' | 'JOIN_FAILED' | 'NEEDS_VISIT' | 'ALREADY_JOINED';
    rate: number;
    roll: number;
    line: string;
    /** 招降成功時原勢力 id（取不到則無） */
    nationId?: string;
    /** 招降成功時原勢力邦交被扣的點數 */
    relationLoss?: number;
}

export interface ImprisonedReleaseResult {
    nationId: string | undefined;
    relationGain: number;
    line: string;
}

export interface ImprisonedRansomResult {
    ok: boolean;
    gold: number;
    nationId: string;
    relationGain: number;
    line: string;
}

/** 勸降失敗會把探望次數寫成 0；沒勸過的人沒有這個值，第一次不必先探望 */
export function needsVisitBeforePersuade(visits: number | undefined): boolean {
    return visits === 0;
}

/**
 * 招降擲點（0～100，精度 0.1）：由鍵（存檔種子＋俘虜＋季數）固定算出，不走存檔亂數。
 * 同季重勸、讀舊備份重勸、讀檔後先做別的事再勸，擲點都相同；換季才會換一個新擲點。
 * 機率仍是均勻分布，與舊的 Math.round(random()*1000)/10 同分布。
 */
export function imprisonedPersuadeRoll(key: string): number {
    return Math.round(makeRng(key)() * 1000) / 10;
}

/** 探望加成（百分點）；次數為負或非數字視為 0，超過上限不再加 */
export function visitRateBonusOf(visits: number | undefined): number {
    const n = typeof visits === 'number' && Number.isFinite(visits) && visits > 0 ? Math.floor(visits) : 0;
    return Math.min(n, IMPRISONED_VISIT_RATE_CAP) * IMPRISONED_VISIT_RATE_PER_VISIT;
}

function clampRelation(relation: number): number {
    return Math.max(RELATION_MIN, Math.min(RELATION_MAX, relation));
}

/** 單純釋放後原勢力的新邦交（夾在 -100~100） */
export function relationAfterRelease(relation: number): number {
    return clampRelation(relation + IMPRISONED_RELEASE_RELATION_GAIN);
}

/** 收錢放人後原勢力的新邦交（夾在 -100~100）；比單純釋放少 */
export function relationAfterRansom(relation: number): number {
    return clampRelation(relation + IMPRISONED_RANSOM_RELATION_GAIN);
}

/** 招降成功後原勢力的新邦交（夾在 -100~100）；小扣，不比釋放或贖金重 */
export function relationAfterPersuade(relation: number): number {
    return clampRelation(relation - IMPRISONED_PERSUADE_RELATION_PENALTY);
}

/** 贖金：依武將身價（cha＋luk＋int＋pol 四維總和）計算，夾在上下限，取整數；缺的屬性當 0 */
export function ransomPriceOf(stats: { cha?: number; luk?: number; int?: number; pol?: number }): number {
    const total = [stats.cha, stats.luk, stats.int, stats.pol]
        .reduce<number>((sum, v) => sum + (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0), 0);
    const raw = Math.round(total * IMPRISONED_RANSOM_PER_STAT_POINT);
    return Math.max(IMPRISONED_RANSOM_MIN, Math.min(IMPRISONED_RANSOM_MAX, raw));
}

/** 人已在名冊（舊存檔重複）時的白話 */
export function imprisonedAlreadyJoinedLine(name: string): string {
    return `${name}：人已在麾下，牢籍就此註銷。`;
}

/** 招降成功白話 */
export function imprisonedPersuadeLine(name: string): string {
    return `${name}：牢獄中想通了，願追隨主公效死！`;
}

/** 招降失敗白話（探望次數歸零） */
export function imprisonedPersuadeFailLine(name: string): string {
    return `${name}：寧死不降，別再白費口舌了！`;
}

/** 探望一次的白話 */
export function imprisonedVisitLine(name: string): string {
    return `主公前往牢中探望 ${name}，${name} 神色稍緩。`;
}

/** 翻譯注入：key＋繁中後備＋參數（同 RumorOutcome 模式）；沒給就用繁中後備 */
export type ImprisonedTr = (key: string, zhTW: string, ...args: (string | number)[]) => string;

const fallbackTr: ImprisonedTr = (_key, zhTW, ...args) =>
    zhTW.replace(/\{(\d+)\}/g, (_, i: string) => String(args[Number(i)] ?? ''));

/** 釋放白話；nationName 取不到時只說放人。tr 未給則為繁中原文 */
export function imprisonedReleaseLine(name: string, nationName: string | undefined, tr: ImprisonedTr = fallbackTr): string {
    return nationName
        ? tr('prison.releaseLine.withNation', '主公義釋 {0}，{1} 聞訊，對主公多了幾分好感。', name, nationName)
        : tr('prison.releaseLine.plain', '主公義釋 {0}，此恩必報！', name);
}

/** 贖金收下後的白話 */
export function imprisonedRansomLine(name: string, nationName: string | undefined, gold: number): string {
    return nationName
        ? `${nationName} 派人攜銀 ${gold} 兩來贖 ${name}，主公收下銀兩，放了人。`
        : `有人攜銀 ${gold} 兩來贖 ${name}，主公收下銀兩，放了人。`;
}

/** 贖金拒絕後的白話：俘虜繼續關押 */
export function imprisonedRansomRefusedLine(name: string, nationName: string | undefined): string {
    return nationName
        ? `${nationName} 的贖金使者空手而回，${name} 仍留在牢中。`
        : `來贖人的使者空手而回，${name} 仍留在牢中。`;
}
