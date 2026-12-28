/**
 * LifeGrabDrop.ts — 抓起武將丟過去（純邏輯，無 Cocos 依賴）
 *
 *  - 判定：輸入來源武將、落點上的目標、喜好、關係、冷卻、占用，輸出結果種類；
 *  - 操作狀態機：點一下說話、長按抓起、移動超過門檻算拖、8 秒沒動作或手指離開取消；
 *  - 數值來自 assets/resources/data/life-grab-drop.json，由呼叫端傳入，這裡不讀檔；
 *  - 送禮、學技能、比武只留接口（kind 保留字），第一版不產生這些結果。
 */

export type GrabTargetKind = 'general' | 'venue' | 'item' | 'entrance';
export type GeneralRelation = 'friend' | 'neutral' | 'rival';
export type Preference = 'like' | 'neutral' | 'dislike';

export interface GrabDropConfig {
    longPressSec: number;
    dragSlopDesign: number;
    dropRadius: number;
    pairCooldownSec: number;
    idleCancelSec: number;
}

import { GENERAL_WORK } from '../../core/life/work/GeneralShift';

/** 未成年拖不進去的店（與打工表同一份清單：life-general-work.json 的 adultOnlyScenes，含客棧） */
export const ADULT_ONLY_VENUES: readonly string[] = GENERAL_WORK.adultOnlyScenes;

/** 賭坊裡的台詞不給未成年（含年齡不明）講 */
export function gambleLineBarred(sceneId: string, minor: boolean): boolean {
    return minor && sceneId === 'mkt_gamble';
}

/** 排班排進賭坊、酒館的未成年（或年齡不明）改去 fallback（市井閒逛改道） */
export function scheduledSceneFor<T extends string | undefined>(sceneId: T, minor: boolean, fallback: string): T | string {
    return minor && (sceneId === 'mkt_gamble' || sceneId === 'mkt_tavern') ? fallback : sceneId;
}

export interface GrabSource {
    id: string;
    /** 來源武將是否占用中（上課、外出、已在對話） */
    busy: boolean;
    /** 對各場所的喜好（缺的視為中性） */
    venuePref: Readonly<Record<string, Preference>>;
    /** 對各物品類別的喜好（缺的視為中性） */
    itemPref: Readonly<Record<string, Preference>>;
    /** 未滿 18 或年齡不明 */
    minor?: boolean;
}

export interface GrabCandidate {
    kind: GrabTargetKind;
    id: string;
    /** 落點到目標的距離（設計單位） */
    dist: number;
    /** 武將目標：占用中就不可互動 */
    busy?: boolean;
    /** 武將目標：與來源的關係（缺省為中性） */
    relation?: GeneralRelation;
    /** 場所目標：場內目前的武將（沒有為 null） */
    occupantId?: string | null;
    /** 物品目標：類別（wine、book、weapon、herb…） */
    itemCategory?: string;
}

export type GrabOutcome =
    | { kind: 'none'; reason: 'no_target' | 'source_busy' | 'cooldown' }
    | { kind: 'talk'; targetId: string; relation: GeneralRelation }
    | { kind: 'venue_refuse'; venueId: string }
    | { kind: 'venue_enter'; venueId: string }
    | { kind: 'venue_meet'; venueId: string; occupantId: string }
    | { kind: 'item_look'; itemId: string; itemCategory: string }
    | { kind: 'entrance_pass'; entranceId: string }
    | { kind: 'busy_target'; targetId: string };

/** 落點找對象：半徑內取最近；同距離依 id 字典序（穩定可測） */
export function pickGrabTarget(candidates: readonly GrabCandidate[], radius: number): GrabCandidate | null {
    let best: GrabCandidate | null = null;
    for (const c of candidates) {
        if (c.dist > radius) continue;
        if (!best || c.dist < best.dist || (c.dist === best.dist && c.id < best.id)) best = c;
    }
    return best;
}

/** 同一對互動的冷卻鍵（順序無關） */
export function pairKey(a: string, b: string): string {
    return a < b ? `${a}|${b}` : `${b}|${a}`;
}

/**
 * 判定結果（純函式）。
 * cooldownLeft：此來源與目標這一對剩餘冷卻秒數（武將目標用；其他目標傳 0）。
 */
export function classifyGrabDrop(
    source: GrabSource,
    candidates: readonly GrabCandidate[],
    cfg: GrabDropConfig,
    cooldownLeftOf: (targetId: string) => number = () => 0,
): GrabOutcome {
    if (source.busy) return { kind: 'none', reason: 'source_busy' };
    const target = pickGrabTarget(candidates, cfg.dropRadius);
    if (!target) return { kind: 'none', reason: 'no_target' };

    if (target.kind === 'general') {
        if (target.busy) return { kind: 'busy_target', targetId: target.id };
        if (cooldownLeftOf(target.id) > 0) return { kind: 'none', reason: 'cooldown' };
        return { kind: 'talk', targetId: target.id, relation: target.relation ?? 'neutral' };
    }

    if (target.kind === 'venue') {
        // 未成年不能被拖進酒館
        const pref = source.minor && ADULT_ONLY_VENUES.includes(target.id) ? 'dislike' : source.venuePref[target.id] ?? 'neutral';
        if (pref === 'dislike') return { kind: 'venue_refuse', venueId: target.id };
        if (target.occupantId) return { kind: 'venue_meet', venueId: target.id, occupantId: target.occupantId };
        return { kind: 'venue_enter', venueId: target.id };
    }

    if (target.kind === 'item') {
        const category = target.itemCategory ?? '';
        return { kind: 'item_look', itemId: target.id, itemCategory: category };
    }

    return { kind: 'entrance_pass', entranceId: target.id };
}

/** 操作狀態機 */
export type GrabPhase = 'idle' | 'pressing' | 'grabbed' | 'dragging';

export interface GrabGesture {
    phase: GrabPhase;
    /** 按下後經過的秒數（長按判定） */
    pressSec: number;
    /** 抓起後沒有動作的秒數（取消判定） */
    idleSec: number;
    /** 按下後移動的距離（拖曳判定） */
    moved: number;
}

export type GrabGestureEvent =
    | { type: 'press' }
    | { type: 'move'; dist: number }
    | { type: 'release' }
    | { type: 'tap_destination' }
    | { type: 'leave_screen' }
    | { type: 'tick'; dt: number };

export type GrabGestureAction = 'none' | 'talk_tap' | 'grab' | 'drop_drag' | 'drop_tap' | 'cancel';

export const GRAB_IDLE: GrabGesture = { phase: 'idle', pressSec: 0, idleSec: 0, moved: 0 };

/**
 * 操作狀態機（純函式）。回傳新狀態與要做的動作：
 *  - 按下後放開、還沒抓起 → talk_tap（點一下說話）
 *  - 按住超過 longPressSec → grab（抓起）
 *  - 抓起後移動超過 dragSlopDesign → dragging，放手 → drop_drag
 *  - 抓起後點目的地 → drop_tap
 *  - 手指離開或 idle 超時 → cancel
 */
export function stepGrabGesture(
    state: GrabGesture,
    ev: GrabGestureEvent,
    cfg: GrabDropConfig,
): { state: GrabGesture; action: GrabGestureAction } {
    const keep = (patch: Partial<GrabGesture>): GrabGesture => ({ ...state, ...patch });
    switch (ev.type) {
        case 'press':
            if (state.phase !== 'idle') return { state, action: 'none' };
            return { state: { phase: 'pressing', pressSec: 0, idleSec: 0, moved: 0 }, action: 'none' };
        case 'tick': {
            if (state.phase === 'pressing') {
                const pressSec = state.pressSec + ev.dt;
                if (pressSec >= cfg.longPressSec) return { state: { ...state, phase: 'grabbed', pressSec, idleSec: 0 }, action: 'grab' };
                return { state: keep({ pressSec }), action: 'none' };
            }
            if (state.phase === 'grabbed' || state.phase === 'dragging') {
                const idleSec = state.idleSec + ev.dt;
                if (idleSec >= cfg.idleCancelSec) return { state: GRAB_IDLE, action: 'cancel' };
                return { state: keep({ idleSec }), action: 'none' };
            }
            return { state, action: 'none' };
        }
        case 'move': {
            if (state.phase === 'pressing') {
                return { state: keep({ moved: Math.max(state.moved, ev.dist) }), action: 'none' };
            }
            if (state.phase === 'grabbed' || state.phase === 'dragging') {
                if (state.phase === 'grabbed' && ev.dist > cfg.dragSlopDesign) return { state: keep({ phase: 'dragging', idleSec: 0, moved: ev.dist }), action: 'none' };
                return { state: keep({ idleSec: 0, moved: Math.max(state.moved, ev.dist) }), action: 'none' };
            }
            return { state, action: 'none' };
        }
        case 'release': {
            if (state.phase === 'pressing') return { state: GRAB_IDLE, action: state.moved > cfg.dragSlopDesign ? 'none' : 'talk_tap' };
            if (state.phase === 'dragging') return { state: GRAB_IDLE, action: 'drop_drag' };
            return { state, action: 'none' };
        }
        case 'tap_destination':
            if (state.phase === 'grabbed' || state.phase === 'dragging') return { state: GRAB_IDLE, action: 'drop_tap' };
            return { state, action: 'none' };
        case 'leave_screen':
            if (state.phase === 'idle') return { state, action: 'none' };
            return { state: GRAB_IDLE, action: 'cancel' };
    }
}

// ───── 台詞選取（中台產的 grabdrop 檔；純函式）─────

/** 每人一檔：{ generalId, lines: { <情境>: [句子…] } } */
export interface GrabLineFile {
    generalId?: string;
    lines?: Readonly<Record<string, readonly string[]>>;
}

/** 場所 id（mkt_tavern）→ 台詞鍵用的短名（tavern）；沒有就取最後一段 */
export function venueLineKey(venueId: string): string {
    return venueId.startsWith('mkt_') ? venueId.slice(4) : venueId;
}

/** 判定結果 → 台詞情境（沒有對應回傳 null，呼叫端用備援） */
export function grabLineSituation(o: GrabOutcome, relationOfTalk?: GeneralRelation): string | null {
    switch (o.kind) {
        case 'talk':
            return relationOfTalk === 'friend' ? 'talk_friend' : relationOfTalk === 'rival' ? 'talk_rival' : 'talk_neutral';
        case 'venue_refuse': return `place_dislike.${venueLineKey(o.venueId)}`;
        case 'venue_enter': return `place_like.${venueLineKey(o.venueId)}`;
        case 'venue_meet': return 'talk_neutral';
        case 'item_look': return o.itemCategory ? `item_${o.itemCategory}` : null;
        case 'entrance_pass': return 'gate_pass';
        case 'none': return o.reason === 'no_target' ? 'dropped_nothing' : null;
        default: return null;
    }
}

/** 從檔案挑一句（seq 輪替，避免連續同一句）；找不到回傳 null */
export function pickGrabLine(file: GrabLineFile | null | undefined, situation: string, seq: number): string | null {
    const list = file?.lines?.[situation];
    if (!list || list.length === 0) return null;
    const n = Math.abs(Math.floor(seq));
    return list[n % list.length];
}
