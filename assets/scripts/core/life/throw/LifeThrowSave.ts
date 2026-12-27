// @spec-source → 丟擲事件與單挑-提案-1227.md ②；總PM 裁定：選填欄位 lifeThrow，SAVE_VERSION 維持 1.3.0（PROG-2-12564 段一）
/**
 * LifeThrowSave — 丟擲與單挑的選填存檔欄位 lifeThrow（純邏輯，不依賴 cc）
 *
 * 整包一個物件，空包不寫；舊檔缺欄位＝空包；壞資料逐項丟棄（照 EconomySaveGuard 寫法），不因此讀檔失敗。
 * 只存「當天」與「當季」紀錄：跨日清當天計數，過季清季計數與單挑次數。
 *   - ledger：丟擲帳本（ThrowLedgerState 形狀，LifeThrowLedger 讀寫用）
 *   - duelSeason／duelByGeneral：單挑每位武將每季次數（上限 life-duel.json perGeneralQuarterCap）
 *   - lightInjury：輕傷休養（武將 id → 可再上場的季序號，≤ 該季即痊癒）
 * 序列化上限 LIFE_THROW_SAVE_MAX_BYTES（4KB）；超量時先截冷卻紀錄（eventLast），再截季上限紀錄（eventSeason）。
 */
import { emptyLedger, LifeThrowLedger, type ThrowLedgerState } from './LifeThrow';
import { DEFAULT_DUEL_CONFIG } from '../duel/DuelSim';

export const LIFE_THROW_SAVE_MAX_BYTES = 4096;
/** 同一季最多追蹤幾位武將的單挑次數；超過的新武將本季不能再被單挑（見 DuelInvite.recordDuel） */
export const LIFE_THROW_DUEL_TRACK_MAX = 48;
/** 同時追蹤輕傷的武將上限；輕傷只休 1 季，季末即過期，16 位已遠超實際需要 */
export const LIFE_THROW_INJURY_TRACK_MAX = 16;

export interface LifeThrowSave {
    ledger: ThrowLedgerState;
    duelSeason: number;
    duelByGeneral: Record<string, number>;
    lightInjury: Record<string, number>;
}

export interface LifeThrowGuardOptions {
    /** 警告輸出，預設 console.warn；測試可注入 */
    warn?: (message: string) => void;
}

const defaultWarn = (message: string): void => console.warn(message);
const MAX_KEY_LEN = 64;

function isPlainObject(v: unknown): v is Record<string, unknown> {
    return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** 非負整數；其他一律 0 */
function nonNegInt(v: unknown): number {
    return typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
}

export function emptyLifeThrowSave(): LifeThrowSave {
    return { ledger: emptyLedger(0, 0), duelSeason: 0, duelByGeneral: {}, lightInjury: {} };
}

/** 計數表：只留鍵為合理字串且值為正整數的項目 */
function guardCountMap(raw: unknown, what: string, warn: (m: string) => void): Record<string, number> {
    const out: Record<string, number> = {};
    if (!isPlainObject(raw)) return out;
    for (const [key, value] of Object.entries(raw)) {
        const n = nonNegInt(value);
        if (!key || key.length > MAX_KEY_LEN || n === 0) {
            warn(`[LifeThrowSave] 丟棄無效的${what}項目：${key}`);
            continue;
        }
        out[key] = n;
    }
    return out;
}

/** 讀回丟擲帳本：缺 day／season 或非物件 → 空帳本（day=0、season=0） */
function guardLedger(raw: unknown, warn: (m: string) => void): ThrowLedgerState {
    if (!isPlainObject(raw) || typeof raw.day !== 'number' || typeof raw.season !== 'number'
        || !Number.isFinite(raw.day) || !Number.isFinite(raw.season)) {
        return emptyLedger(0, 0);
    }
    const day = nonNegInt(raw.day);
    const season = nonNegInt(raw.season);
    const eventLast: Record<string, number> = {};
    if (isPlainObject(raw.eventLast)) {
        for (const [key, value] of Object.entries(raw.eventLast)) {
            if (!key || key.length > MAX_KEY_LEN || typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
                warn(`[LifeThrowSave] 丟棄無效的冷卻紀錄：${key}`);
                continue;
            }
            eventLast[key] = Math.floor(value);
        }
    }
    return {
        day,
        season,
        throwsToday: nonNegInt(raw.throwsToday),
        subject: guardCountMap(raw.subject, '單人計數', warn),
        pair: guardCountMap(raw.pair, '配對計數', warn),
        zone: guardCountMap(raw.zone, '落點計數', warn),
        eventDay: guardCountMap(raw.eventDay, '事件日計數', warn),
        eventSeason: guardCountMap(raw.eventSeason, '事件季計數', warn),
        eventLast,
        romanceDay: nonNegInt(raw.romanceDay),
        duelDay: nonNegInt(raw.duelDay),
        matchSeason: nonNegInt(raw.matchSeason),
    };
}

/** 輕傷表只留 healSeason 最大的前 N 筆 */
function capInjuryMap(m: Record<string, number>): Record<string, number> {
    const keys = Object.keys(m);
    if (keys.length <= LIFE_THROW_INJURY_TRACK_MAX) return m;
    const keep = keys.slice().sort((x, y) => m[y] - m[x]).slice(0, LIFE_THROW_INJURY_TRACK_MAX);
    const out: Record<string, number> = {};
    for (const k of keys) if (keep.indexOf(k) >= 0) out[k] = m[k];
    return out;
}

const hasOwn = (o: object, k: string): boolean => Object.prototype.hasOwnProperty.call(o, k);

/** 武將是否仍在輕傷休養（healSeason > season 才未痊癒） */
export function isLightInjured(save: LifeThrowSave, generalId: string, season: number): boolean {
    return hasOwn(save.lightInjury, generalId) && save.lightInjury[generalId] > season;
}

/**
 * 認真單挑輸了記一筆輕傷：休 restQuarters 季（預設 1，life-duel.json injury.light.restQuarters）。
 * 先丟掉已過期的紀錄；表滿（16 筆）且此武將不在表內：丟掉恢復最早的一筆再記。回傳新物件。
 */
export function recordLightInjury(save: LifeThrowSave, generalId: string, season: number, restQuarters: number = DEFAULT_DUEL_CONFIG.injury.light.restQuarters): LifeThrowSave {
    const live: Record<string, number> = {};
    for (const k of Object.keys(save.lightInjury)) if (save.lightInjury[k] > season) live[k] = save.lightInjury[k];
    if (!hasOwn(live, generalId) && Object.keys(live).length >= LIFE_THROW_INJURY_TRACK_MAX) {
        const oldest = Object.keys(live).sort((x, y) => live[x] - live[y])[0];
        delete live[oldest];
    }
    live[generalId] = season + restQuarters;
    return { ...save, lightInjury: live };
}

/** 診所治療：立即痊癒（移除該武將輕傷紀錄） */
export function clinicCure(save: LifeThrowSave, generalId: string): LifeThrowSave {
    if (!hasOwn(save.lightInjury, generalId)) return save;
    const next = { ...save.lightInjury };
    delete next[generalId];
    return { ...save, lightInjury: next };
}

/** 屬性倍率：輕傷中為 life-duel.json injury.light.statMul（0.9），否則 1（武力、智力共用） */
export function injuredStatMul(save: LifeThrowSave, generalId: string, season: number): number {
    return isLightInjured(save, generalId, season) ? DEFAULT_DUEL_CONFIG.injury.light.statMul : 1;
}

/** 讀檔守衛：任何壞值都退成空值，不丟例外 */
export function guardLifeThrowSave(raw: unknown, opts: LifeThrowGuardOptions = {}): LifeThrowSave {
    if (!isPlainObject(raw)) return emptyLifeThrowSave();
    const warn = opts.warn ?? defaultWarn;
    return {
        ledger: guardLedger(raw.ledger, warn),
        duelSeason: nonNegInt(raw.duelSeason),
        duelByGeneral: guardCountMap(raw.duelByGeneral, '單挑次數', warn),
        lightInjury: capInjuryMap(guardCountMap(raw.lightInjury, '輕傷休養', warn)),
    };
}

/** 帳本與季次數都是空的（只剩 day／season 座標）→ 不寫入存檔 */
export function isEmptyLifeThrowSave(s: LifeThrowSave): boolean {
    const l = s.ledger;
    return l.throwsToday === 0 && l.romanceDay === 0 && l.duelDay === 0 && l.matchSeason === 0
        && Object.keys(l.subject).length === 0 && Object.keys(l.pair).length === 0 && Object.keys(l.zone).length === 0
        && Object.keys(l.eventDay).length === 0 && Object.keys(l.eventSeason).length === 0 && Object.keys(l.eventLast).length === 0
        && Object.keys(s.duelByGeneral).length === 0 && Object.keys(s.lightInjury).length === 0;
}

/**
 * 存檔前整理：只留當季紀錄（過季清掉）與尚未痊癒的輕傷；day 不給時沿用帳本上次換日的日序（換日仍由 resolveThrow 負責）。
 * 帳本的換季規則與 LifeThrowLedger.roll 相同。
 */
export function lifeThrowSaveOf(save: LifeThrowSave, season: number, day: number = save.ledger.day): LifeThrowSave {
    const ledger = new LifeThrowLedger();
    ledger.restore(save.ledger);
    ledger.roll(day, season);
    const duelCurrent = save.duelSeason === season;
    const out: LifeThrowSave = {
        ledger: ledger.snapshot(),
        duelSeason: season,
        duelByGeneral: duelCurrent ? { ...save.duelByGeneral } : {},
        lightInjury: {},
    };
    for (const [id, healSeason] of Object.entries(save.lightInjury)) {
        if (healSeason > season) out.lightInjury[id] = healSeason;
    }
    out.lightInjury = capInjuryMap(out.lightInjury);
    return fitLifeThrowSave(out);
}

/** 超過 4KB 時先截冷卻（eventLast，值小的先截），再截季次數（eventSeason）；一般情況不會觸發 */
export function fitLifeThrowSave(save: LifeThrowSave): LifeThrowSave {
    const size = (s: LifeThrowSave): number => JSON.stringify(s).length;
    if (size(save) <= LIFE_THROW_SAVE_MAX_BYTES) return save;
    const out: LifeThrowSave = { ...save, ledger: { ...save.ledger, eventLast: { ...save.ledger.eventLast }, eventSeason: { ...save.ledger.eventSeason } } };
    const byOldest = Object.keys(out.ledger.eventLast).sort((a, b) => out.ledger.eventLast[a] - out.ledger.eventLast[b]);
    for (const id of byOldest) {
        if (size(out) <= LIFE_THROW_SAVE_MAX_BYTES) break;
        delete out.ledger.eventLast[id];
    }
    for (const id of Object.keys(out.ledger.eventSeason)) {
        if (size(out) <= LIFE_THROW_SAVE_MAX_BYTES) break;
        delete out.ledger.eventSeason[id];
    }
    return out;
}
