// @spec-source → docs/life-throw-events.md（生活圈抓取與丟擲相遇事件規格）；PROG-2-12250
/**
 * LifeThrowOutcome.ts — 丟擲結果層（純邏輯，不依賴 cc）
 *
 * 在 LifeThrow.resolveThrow 之上補三件事：
 *  1. buildThrowRelation：把好感、敵意、婚姻、親族等原始關係事實轉成 ThrowPairRelation。
 *  2. previewThrow：用帳本副本試算，不記帳（UI 提示、AI 試探用）。
 *  3. summarizeThrow：把 effects 攤成型別化結果；單挑只輸出邀約介面（ThrowDuelInvite），不在此模擬戰鬥。
 */
import {
    DEFAULT_THROW_CONFIG, LifeThrowLedger, resolveThrow,
} from './LifeThrow';
import type {
    ThrowConfig, ThrowEffect, ThrowInput, ThrowPairRelation, ThrowResult, ThrowSubject,
} from './LifeThrow';

// ───────────────────────── 關係事實 → 配對關係 ─────────────────────────

export interface ThrowRelationFacts {
    /** 好感（可為負） */
    friendship: number;
    /** 敵意 0～100；達 rivalHostility 視為宿敵 */
    hostility?: number;
    /** 兩人互為配偶 */
    spouse?: boolean;
    kin?: boolean;
    schoolmate?: boolean;
    sworn?: boolean;
    /** 明確標記的宿敵（劇情或戰場結下） */
    rival?: boolean;
}

/** 敵意門檻：達此值視為宿敵（暫定，provisional） */
export const RIVAL_HOSTILITY = 70;

/** 夫妻、親族、同門、義兄弟以標記為準；敵意高者視為宿敵並把好感壓到不高於敵意區門檻之下 */
export function buildThrowRelation(f: ThrowRelationFacts, cfg: ThrowConfig = DEFAULT_THROW_CONFIG): ThrowPairRelation {
    const hostile = !!f.rival || (f.hostility ?? 0) >= RIVAL_HOSTILITY;
    let friendship = f.friendship;
    if (hostile && !f.spouse && !f.kin && !f.sworn) friendship = Math.min(friendship, cfg.limits.hostileFriendship);
    return {
        friendship,
        isSpouse: !!f.spouse,
        isKin: !!f.kin,
        isSchoolmate: !!f.schoolmate,
        isSworn: !!f.sworn,
        isRival: hostile,
    };
}

// ───────────────────────── 試算（不記帳） ─────────────────────────

/** 以帳本副本抽選；原帳本與 rng 之外沒有任何副作用。傳入的 rng 會被消耗，要重現請另建同 seed 的 rng */
export function previewThrow(
    input: ThrowInput, ledger: LifeThrowLedger, rng: () => number, cfg: ThrowConfig = DEFAULT_THROW_CONFIG,
): ThrowResult {
    const copy = new LifeThrowLedger();
    copy.restore(ledger.snapshot());
    return resolveThrow(input, copy, rng, cfg);
}

// ───────────────────────── 效果結構化 ─────────────────────────

export interface ThrowDuelInvite {
    mode: 'friendly' | 'serious';
    needConfirm: boolean;
    atArena: boolean;
    /** 對手：丟到的人物 id；sceneRandom 表示由場景隨機挑，交給呼叫端 */
    challengerId: string;
    opponentId: string | null;
    opponent: 'target' | 'sceneRandom';
}

export interface ThrowMatchRequest {
    stage: 'meet' | 'blind' | 'refer';
    /** 相親請求只是申請，結緣資格仍走 BRD-01 檢驗 */
    aId: string;
    targetId: string | null;
}

export interface ThrowOutcome {
    ok: boolean;
    reason?: ThrowResult['reason'];
    lineKey?: string | null;
    zoneId?: string;
    eventId?: string;
    special: boolean;
    /** 事件台詞，依序冒泡 */
    lines: { who: 'A' | 'T' | 'N'; key: string }[];
    /** 好感變動（A 與 T 同值；target 為 null 時只剩 A 側 friendRand 等） */
    friendDelta: number;
    moodA: number;
    moodT: number;
    energyA: number;
    silver: number;
    skillXp: number;
    renown: number;
    heal: number;
    sworn: number;
    duel: ThrowDuelInvite | null;
    match: ThrowMatchRequest | null;
    /** 其餘效果（intel、buff、stay、trade、gag、friendRand、quest）原樣交給呼叫端 */
    others: ThrowEffect[];
    tags: string[];
}

function num(v: unknown): number { return typeof v === 'number' && isFinite(v) ? v : 0; }

/** 把一次丟擲結果攤成型別化結果；被擋或取消時回傳 ok=false 的空結果 */
export function summarizeThrow(result: ThrowResult, input: ThrowInput): ThrowOutcome {
    const out: ThrowOutcome = {
        ok: result.ok, reason: result.reason, lineKey: result.lineKey, zoneId: result.zoneId,
        eventId: result.event?.id, special: !!result.special, lines: [],
        friendDelta: 0, moodA: 0, moodT: 0, energyA: 0, silver: 0, skillXp: 0, renown: 0, heal: 0, sworn: 0,
        duel: null, match: null, others: [], tags: [],
    };
    if (!result.ok || !result.event) return out;
    out.lines = result.event.lines.map(l => ({ who: l.who, key: l.key }));
    out.tags = result.event.tags.slice();
    const targetId = input.drop.kind === 'person' ? input.drop.target.id : null;
    for (const fx of result.effects ?? []) {
        switch (fx.t) {
            case 'friend': out.friendDelta += num(fx.d); break;
            case 'mood': if (fx.who === 'T') out.moodT += num(fx.d); else out.moodA += num(fx.d); break;
            case 'energy': out.energyA += num(fx.d); break;
            case 'silver': out.silver += num(fx.d); break;
            case 'skillxp': out.skillXp += num(fx.d); break;
            case 'renown': out.renown += num(fx.d); break;
            case 'heal': out.heal += num(fx.d); break;
            case 'sworn': out.sworn += num(fx.d); break;
            case 'duel':
                if (!out.duel) {
                    const opp = fx.opponent === 'sceneRandom' ? 'sceneRandom' : 'target';
                    out.duel = {
                        mode: fx.mode === 'serious' ? 'serious' : 'friendly',
                        needConfirm: fx.needConfirm !== false,
                        atArena: !!fx.atArena,
                        challengerId: input.subject.id,
                        opponentId: opp === 'target' ? targetId : null,
                        opponent: opp,
                    };
                }
                break;
            case 'match':
                if (!out.match) {
                    const st = fx.stage === 'blind' || fx.stage === 'refer' ? fx.stage : 'meet';
                    out.match = { stage: st, aId: input.subject.id, targetId };
                }
                break;
            default: out.others.push(fx);
        }
    }
    return out;
}

/** 一步到位：抽選（記帳）＋結構化 */
export function resolveThrowOutcome(
    input: ThrowInput, ledger: LifeThrowLedger, rng: () => number, cfg: ThrowConfig = DEFAULT_THROW_CONFIG,
): ThrowOutcome {
    return summarizeThrow(resolveThrow(input, ledger, rng, cfg), input);
}

export type { ThrowSubject };
