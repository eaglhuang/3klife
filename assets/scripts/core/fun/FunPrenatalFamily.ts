// @spec-source → 待產期家庭小事件規格書（PROG-2-10327）；獎勵框架 doc_spec_1186；結緣系統 shard-d 待產倒數與胎教祈福
/**
 * FunPrenatalFamily — 待產期每季一次的家庭小劇場（純邏輯，不依賴 cc）。
 *
 * 規則：
 *  - 對象：待產中的母親；每名母親每季最多 1 件（待產 2 季，各排一件），同一次待產不重複題目。
 *  - 抽題：以存檔種子＋「母親 id＋季數」做穩定雜湊（funHash），同一季重載、重進不重抽。
 *  - 每題二選一、沒有失敗結果；獎勵一律宣告成獎勵套件（來源 fun05），經 reward.claim 入帳，
 *    grantKey = fun05.{motherId}.{seasonNo}，重送只入帳一次。
 *  - 資料檔壞掉直接丟錯（fail-fast），不靜默略過。
 */
import json from '../../../resources/data/fun-prenatal-family.json';
import { funHash, funPickWeighted } from './FunCommon';

export type PrenatalFamilyRequires = 'none' | 'orphan';
export type PrenatalFamilyTarget = 'mother' | 'orphan';

export interface PrenatalFamilyOption {
    id: 'A' | 'B';
    labelKey: string;
    resultKey: string;
    bundleId: string;
    /** 獎勵對象：母親（夫妻好感／小名權重）或孤兒弟妹（友誼） */
    target: PrenatalFamilyTarget;
}

export interface PrenatalFamilyEvent {
    id: string;
    requires: PrenatalFamilyRequires;
    weight: number;
    titleKey: string;
    descKey: string;
    options: [PrenatalFamilyOption, PrenatalFamilyOption];
}

export interface PrenatalFamilyConfig {
    schema: 'fun-prenatal-family.v1';
    grantKeyFmt: string;
    events: PrenatalFamilyEvent[];
}

function fail(message: string): never {
    throw new Error(`[fun-prenatal-family] ${message}`);
}

function text(value: unknown, field: string): string {
    if (typeof value !== 'string' || value === '') fail(`${field} 必須是非空字串`);
    return value;
}

/** 資料驗證：任何欄位不合格就丟錯（開機就看得到，不靜默略過） */
export function normalizePrenatalFamilyConfig(raw: unknown): PrenatalFamilyConfig {
    if (typeof raw !== 'object' || raw === null) fail('資料檔不是物件');
    const src = raw as Record<string, unknown>;
    if (src.schema !== 'fun-prenatal-family.v1') fail('schema 必須是 fun-prenatal-family.v1');
    const grantKeyFmt = text(src.grantKeyFmt, 'grantKeyFmt');
    if (!grantKeyFmt.includes('{motherId}') || !grantKeyFmt.includes('{seasonNo}')) fail('grantKeyFmt 必須含 {motherId} 與 {seasonNo}');
    if (!Array.isArray(src.events) || src.events.length === 0) fail('events 不可為空');
    const ids = new Set<string>();
    const events = (src.events as unknown[]).map((item, index): PrenatalFamilyEvent => {
        if (typeof item !== 'object' || item === null) fail(`events[${index}] 不是物件`);
        const e = item as Record<string, unknown>;
        const id = text(e.id, `events[${index}].id`);
        if (ids.has(id)) fail(`事件 id 重複：${id}`);
        ids.add(id);
        const requires: PrenatalFamilyRequires = e.requires === 'orphan' ? 'orphan' : e.requires === 'none' ? 'none' : fail(`${id}.requires 只能是 none／orphan`);
        const weight = typeof e.weight === 'number' && Number.isFinite(e.weight) && e.weight > 0 ? e.weight : fail(`${id}.weight 必須是正數`);
        if (!Array.isArray(e.options) || e.options.length !== 2) fail(`${id} 必須剛好兩個選項`);
        const opts = (e.options as unknown[]).map((o, i): PrenatalFamilyOption => {
            if (typeof o !== 'object' || o === null) fail(`${id}.options[${i}] 不是物件`);
            const r = o as Record<string, unknown>;
            const optId: 'A' | 'B' = i === 0 ? 'A' : 'B';
            if (r.id !== optId) fail(`${id}.options[${i}].id 必須是 ${optId}`);
            const target: PrenatalFamilyTarget = r.target === 'orphan' ? 'orphan' : r.target === 'mother' ? 'mother' : fail(`${id}.${optId}.target 只能是 mother／orphan`);
            if (target === 'orphan' && requires !== 'orphan') fail(`${id}.${optId} 以孤兒為對象，事件必須 requires=orphan`);
            return { id: optId, labelKey: text(r.labelKey, `${id}.${optId}.labelKey`), resultKey: text(r.resultKey, `${id}.${optId}.resultKey`), bundleId: text(r.bundleId, `${id}.${optId}.bundleId`), target };
        });
        return { id, requires, weight, titleKey: text(e.titleKey, `${id}.titleKey`), descKey: text(e.descKey, `${id}.descKey`), options: [opts[0], opts[1]] };
    });
    return { schema: 'fun-prenatal-family.v1', grantKeyFmt, events };
}

export const PRENATAL_FAMILY_CONFIG: PrenatalFamilyConfig = normalizePrenatalFamilyConfig(json);

/** 事件 id 前綴：同一條「成長事件」管道裡用來和孩子成長事件區分 */
export const PRENATAL_FAMILY_ID_PREFIX = 'PF_';

export function isPrenatalFamilyEventId(eventId: string): boolean {
    return eventId.startsWith(PRENATAL_FAMILY_ID_PREFIX);
}

export function findPrenatalFamilyEvent(cfg: PrenatalFamilyConfig, eventId: string): PrenatalFamilyEvent | null {
    return cfg.events.find((e) => e.id === eventId) ?? null;
}

export function prenatalFamilyGrantKey(cfg: Pick<PrenatalFamilyConfig, 'grantKeyFmt'>, motherId: string, seasonNo: number): string {
    return cfg.grantKeyFmt.split('{motherId}').join(motherId).split('{seasonNo}').join(String(seasonNo));
}

// ── 存檔狀態（放在 FunState.prenatalFamily）──────────────────────────────

export interface PrenatalFamilyEntry {
    /** 這件事排入的季數 */
    seasonNo: number;
    eventId: string;
    /** 孤兒弟妹 id（友誼對象；沒有就空字串） */
    friendId: string;
    status: 'pending' | 'done';
    /** 這次待產已用過的題目 */
    used: string[];
}

export type PrenatalFamilyState = Record<string, PrenatalFamilyEntry>;

export interface PrenatalFamilyMother {
    id: string;
    remainingSeasons: number;
}

export interface PrenatalFamilyQueueInput {
    mothers: readonly PrenatalFamilyMother[];
    /** 孤兒弟妹候選 id（無父無母的家族幼童；空＝沒有） */
    orphanIds: readonly string[];
    seasonNo: number;
    /** 存檔種子（magistrateUid） */
    seed: string;
}

export interface PrenatalFamilyQueueResult {
    state: PrenatalFamilyState;
    /** 本次新排入的母親 id */
    added: string[];
}

/** 抽一題：資格不符者剔除、同次待產用過的先避開；種子＋母親＋季數固定 → 結果固定 */
export function pickPrenatalFamilyEvent(
    cfg: PrenatalFamilyConfig, seed: string, motherId: string, seasonNo: number, used: readonly string[], hasOrphan: boolean,
): PrenatalFamilyEvent | null {
    const eligible = cfg.events.filter((e) => e.requires !== 'orphan' || hasOrphan);
    return funPickWeighted(eligible, seed, `pf|${motherId}|${seasonNo}`, used);
}

/**
 * 排本季的家庭小劇場：待產中的母親若本季還沒排過，就抽一題進待決。
 * 上一季沒選的直接作廢（沒有任何懲罰）；產後（不再待產）的紀錄清掉。同季重複呼叫不改變結果（冪等）。
 */
export function queuePrenatalFamily(cfg: PrenatalFamilyConfig, state: Readonly<PrenatalFamilyState>, input: PrenatalFamilyQueueInput): PrenatalFamilyQueueResult {
    const next: PrenatalFamilyState = {};
    const added: string[] = [];
    for (const mother of input.mothers) {
        if (mother.remainingSeasons <= 0) continue;
        const prior = state[mother.id];
        if (prior && prior.seasonNo === input.seasonNo) { next[mother.id] = prior; continue; }
        const used = prior ? prior.used : [];
        const pick = pickPrenatalFamilyEvent(cfg, input.seed, mother.id, input.seasonNo, used, input.orphanIds.length > 0);
        if (!pick) { if (prior) next[mother.id] = prior; continue; }
        const friendId = pick.requires === 'orphan' && input.orphanIds.length > 0
            ? input.orphanIds[funHash(`${input.seed}|pf-friend|${mother.id}|${input.seasonNo}`) % input.orphanIds.length]
            : '';
        next[mother.id] = { seasonNo: input.seasonNo, eventId: pick.id, friendId, status: 'pending', used: [...used.filter((id) => id !== pick.id), pick.id] };
        added.push(mother.id);
    }
    return { state: next, added };
}

export type PrenatalFamilyResolveFailure = 'not-pending' | 'unknown-event' | 'unknown-option';

export interface PrenatalFamilyClaim {
    event: PrenatalFamilyEvent;
    option: PrenatalFamilyOption;
    bundleId: string;
    grantKey: string;
    /** reward.claim 的 source.ref：母親或孤兒弟妹 */
    sourceRef: string;
}

/** 驗證待決選擇並算出要送去 reward.claim 的內容（不改狀態；入帳成功後才 commit） */
export function preparePrenatalFamilyClaim(
    cfg: PrenatalFamilyConfig, state: Readonly<PrenatalFamilyState>, motherId: string, eventId: string, optionId: string,
): { ok: true; claim: PrenatalFamilyClaim } | { ok: false; reason: PrenatalFamilyResolveFailure } {
    const event = findPrenatalFamilyEvent(cfg, eventId);
    if (!event) return { ok: false, reason: 'unknown-event' };
    const entry = state[motherId];
    if (!entry || entry.status !== 'pending' || entry.eventId !== eventId) return { ok: false, reason: 'not-pending' };
    const option = event.options.find((o) => o.id === optionId);
    if (!option) return { ok: false, reason: 'unknown-option' };
    const sourceRef = option.target === 'orphan' ? entry.friendId : motherId;
    if (sourceRef === '') return { ok: false, reason: 'not-pending' };
    return { ok: true, claim: { event, option, bundleId: option.bundleId, grantKey: prenatalFamilyGrantKey(cfg, motherId, entry.seasonNo), sourceRef } };
}

export function commitPrenatalFamilyResolve(state: Readonly<PrenatalFamilyState>, motherId: string): PrenatalFamilyState {
    const entry = state[motherId];
    if (!entry) return { ...state };
    return { ...state, [motherId]: { ...entry, status: 'done' } };
}

export interface PrenatalFamilyPendingView {
    childId: string;
    eventId: string;
    year: number;
    titleKey: string;
    descKey: string;
    options: Array<{ id: 'A' | 'B'; labelKey: string }>;
}

/** 待決清單（給成長事件彈窗）：文字只給 i18n key；childId 欄位放母親 id */
export function pendingPrenatalFamilyViews(cfg: PrenatalFamilyConfig, state: Readonly<PrenatalFamilyState>, year: number): PrenatalFamilyPendingView[] {
    const out: PrenatalFamilyPendingView[] = [];
    for (const [motherId, entry] of Object.entries(state)) {
        if (entry.status !== 'pending') continue;
        const event = findPrenatalFamilyEvent(cfg, entry.eventId);
        if (!event) continue;
        out.push({ childId: motherId, eventId: event.id, year, titleKey: event.titleKey, descKey: event.descKey, options: event.options.map((o) => ({ id: o.id, labelKey: o.labelKey })) });
    }
    return out;
}
