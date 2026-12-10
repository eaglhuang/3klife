// @spec-source → 學府培育事件台詞庫規格書（doc_spec_1602）第 8～9 節「事件對照與選句」
/**
 * AcademyLineSelector — 學府培育事件 → 台詞情境 → 取句（純邏輯，不依賴 cc）。
 *
 * 流程：事件（出遊、外出相遇、季事件、教官羈絆、彩圈、女神祈禱、期中、結業、療養、受傷、心情、疲勞、學府節點 9 類）
 *   → 對照表 academy-line-event-map.json 查出 contextKey
 *   → AcademyLineBank.pickByContext(情境, 學員性格) 取句
 *   → 缺句：同情境依固定順序退回其他性格；都沒有就回空字串（不丟錯）。
 *
 * 不重複：呼叫端把上一次回傳的 lineId 傳回來（opts.lastLineId），同鍵多句時會避開它。
 * 本檔不接畫面、不碰 FlowView／Controller；接線端自行決定何時呼叫。
 *
 * Unity 對照：一個 Dictionary<事件鍵, 情境鍵> 加上依序 fallback 的查表函式。
 */
import type { AcademyLineBank, AcademyLineLocale } from './AcademyLineBank';
import eventMapJson from '../../../resources/data/academy-lines/academy-line-event-map.json';

export type AcademySeason = 'spring' | 'summer' | 'autumn' | 'winter';
export type AcademyOutingPlace = 'river' | 'market' | 'temple' | 'hill' | 'teahouse' | 'garden';
/** 外出相遇的地點（四處，與 academy-outing-encounter.json 一致） */
export type AcademyEncounterPlace = 'market' | 'teahouse' | 'hill' | 'garden';
export type AcademyMentorBondStage = 'low' | 'mid' | 'high' | 'resonance';
export type AcademyRing = 'white' | 'cyan' | 'purple' | 'gold' | 'rainbow';
export type AcademyPrayerTier = 'best' | 'good' | 'normal' | 'bad' | 'worst';
export type AcademyGrade = 'S' | 'A' | 'B' | 'C';

/** 學府事件（判別欄位 kind）；出遊若帶 place 且對照表有該地點，優先用地點情境，否則用季節情境 */
export type AcademyLineEvent =
    | { kind: 'outing'; season: AcademySeason; place?: AcademyOutingPlace }
    | { kind: 'encounter'; place: AcademyEncounterPlace; bond: boolean }
    | { kind: 'recuperate_done' }
    | { kind: 'injured' }
    | { kind: 'mood'; state: 'low' | 'excellent' }
    | { kind: 'fatigue'; level: 'warn' | 'exhausted' }
    | { kind: 'season_event'; name: string }
    | { kind: 'mentor_bond'; stage: AcademyMentorBondStage }
    | { kind: 'ring'; ring: AcademyRing }
    | { kind: 'prayer'; tier: AcademyPrayerTier }
    | { kind: 'midterm'; met: boolean }
    | { kind: 'graduation'; grade: AcademyGrade }
    // 學府節點 9 類（#3809 已入庫，對照鍵見 academy-line-event-map.json 的無點號鍵）
    | { kind: 'enroll' }
    | { kind: 'training_success' }
    | { kind: 'training_fail' }
    | { kind: 'rest' }
    | { kind: 'summer_camp' }
    | { kind: 'coming_of_age' }
    | { kind: 'buy_skill' }
    | { kind: 'hall_upgrade' }
    | { kind: 'mentor_thanks' };

export interface AcademyLineEventMap {
    schemaVersion: number;
    personalities: string[];
    fallbackPersonality: string;
    entries: Record<string, string>;
}

export interface AcademyLineSelection {
    /** 取到的句子；沒有可用句時為空字串 */
    text: string;
    /** 事件對應的情境鍵；事件不在對照表內為 null */
    contextKey: string | null;
    /** 實際用來取句的性格（可能是退回後的性格） */
    personality: string;
    /** 句子編號（`<鍵>:<句序>`），下次呼叫時當 lastLineId 傳回 */
    lineId: string | null;
    /** same＝原性格；other＝同情境退回他性格；none＝沒有句子 */
    source: 'same' | 'other' | 'none';
}

export interface AcademyLineSelectOptions {
    locale?: AcademyLineLocale;
    /** 上一次回傳的 lineId；同鍵多句時避開它 */
    lastLineId?: string | null;
    /** 覆寫對照表（測試或改版用）；預設用 academy-line-event-map.json */
    map?: AcademyLineEventMap;
}

export const ACADEMY_LINE_EVENT_MAP = eventMapJson as unknown as AcademyLineEventMap;

/** 事件 → 對照表鍵（事件類別.值）；不認得的事件回 null */
export function academyEventMapKey(event: AcademyLineEvent, map: AcademyLineEventMap = ACADEMY_LINE_EVENT_MAP): string | null {
    const entries = map.entries;
    switch (event.kind) {
        case 'outing': {
            if (event.place) {
                const placeKey = `outing.place.${event.place}`;
                if (entries[placeKey]) return placeKey;
            }
            return `outing.season.${event.season}`;
        }
        case 'encounter': return `encounter.${event.place}.${event.bond ? 'bond' : 'met'}`;
        case 'recuperate_done': return 'recuperate.done';
        case 'injured': return 'injured';
        case 'mood': return `mood.${event.state}`;
        case 'fatigue': return `fatigue.${event.level}`;
        case 'season_event': return `season_event.${event.name}`;
        case 'mentor_bond': return `mentor_bond.${event.stage}`;
        case 'ring': return `ring.${event.ring}`;
        case 'prayer': return `prayer.${event.tier}`;
        case 'midterm': return `midterm.${event.met ? 'met' : 'miss'}`;
        case 'graduation': return `graduation.${event.grade}`;
        case 'enroll': return 'enroll';
        case 'training_success': return 'training.success';
        case 'training_fail': return 'training.fail';
        case 'rest': return 'rest';
        case 'summer_camp': return 'summer_camp';
        case 'coming_of_age': return 'coming_of_age';
        case 'buy_skill': return 'buy_skill';
        case 'hall_upgrade': return 'hall_upgrade';
        case 'mentor_thanks': return 'mentor_thanks';
        default: return null;
    }
}

/** 事件 → 情境鍵；對照表沒有就回 null */
export function academyEventContextKey(event: AcademyLineEvent, map: AcademyLineEventMap = ACADEMY_LINE_EVENT_MAP): string | null {
    const mapKey = academyEventMapKey(event, map);
    if (!mapKey) return null;
    return map.entries[mapKey] ?? null;
}

/** 性格不在封閉集合內時退回對照表的預設性格 */
function sanitizePersonality(personality: string, map: AcademyLineEventMap): string {
    return map.personalities.includes(personality) ? personality : map.fallbackPersonality;
}

/**
 * 把學府事件取成一句台詞。
 * 1. 事件 → 情境（對照表）；不在表內回空字串（source=none）。
 * 2. 先用學員性格取句；沒有就依對照表性格順序退回其他性格（source=other）。
 * 3. 全部都沒有回空字串（source=none）。
 */
export function selectAcademyLine(
    bank: Pick<AcademyLineBank, 'pickByContext'>,
    event: AcademyLineEvent,
    personality: string,
    opts: AcademyLineSelectOptions = {},
): AcademyLineSelection {
    const map = opts.map ?? ACADEMY_LINE_EVENT_MAP;
    const locale = opts.locale ?? 'zh-TW';
    const lastLineId = opts.lastLineId ?? null;
    const base = sanitizePersonality(personality, map);
    const contextKey = academyEventContextKey(event, map);
    if (!contextKey) return { text: '', contextKey: null, personality: base, lineId: null, source: 'none' };

    const order = [base, ...map.personalities.filter((p) => p !== base)];
    for (let index = 0; index < order.length; index++) {
        const candidate = order[index];
        const pick = bank.pickByContext(contextKey, candidate, locale, lastLineId);
        if (pick && pick.text.length > 0) {
            return {
                text: pick.text,
                contextKey,
                personality: candidate,
                lineId: pick.lineId,
                source: index === 0 ? 'same' : 'other',
            };
        }
    }
    return { text: '', contextKey, personality: base, lineId: null, source: 'none' };
}
