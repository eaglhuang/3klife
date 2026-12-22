// @spec-source → 武將生活系統；武將自主互動（吵架／和好／喝茶）
/**
 * StreetAutoInteractModel — 街上武將自動互動的觸發判定（純邏輯，不依賴 cc；rng 可注入，固定種子可重現）
 *
 * 職責：依好感、需求、距離、冷卻、每時段上限，決定「這一輪要不要讓某一對武將吵架／和好／喝茶」。
 * 不負責：畫面（頭上圖示、走路）與好感結算（Proto 呼叫 GameSession.applyFriendshipAction，數值與每季上限都在友誼行為表）。
 * 記憶（誰吵過、冷卻、時段計數）只存記憶體，不進存檔。數值全在 street-auto-interact.json（初版）。
 */
import autoJson from '../../../resources/data/street-auto-interact.json';

export type AutoInteractKind = 'quarrel' | 'reconcile' | 'tea';

export const AUTO_INTERACT_KINDS: readonly AutoInteractKind[] = ['reconcile', 'tea', 'quarrel'];

export interface AutoInteractConfig {
    schema: string;
    status: string;
    scanSec: number;
    pairCooldownSec: number;
    actorCooldownSec: number;
    perSlotCap: { total: number } & Record<AutoInteractKind, number>;
    adjacentPx: number;
    adjacentYPx: number;
    quarrel: { chance: number; friendshipMax: number; needBranchFriendshipMax: number; requireBothNeedLow: boolean; allowSameVenue: boolean; durationSec: number; symbolActivity: string };
    reconcile: { chance: number; minSlotGap: number; allowSameVenue: boolean; durationSec: number; symbolActivity: string };
    tea: { chance: number; friendshipMin: number; venue: string; maxDistPx: number; goTimeoutSec: number; durationSec: number; symbolActivity: string };
    /** 雙人台詞（provider 有提供時）：兩人碰面（相鄰或同店）時先問 provider 的機率 */
    duo: { chance: number; allowSameVenue: boolean };
    /** 互動種類 → 友誼行為表的 actionId；null＝只演出、不改好感 */
    friendshipActions: Record<AutoInteractKind, string | null>;
    /** 互動種類 → 台詞 key（台詞線接入點；中文後備不放在這層） */
    lineKeys: Record<AutoInteractKind, string>;
}

export const DEFAULT_AUTO_INTERACT: AutoInteractConfig = autoJson as unknown as AutoInteractConfig;

/** 台詞接入點：互動種類→台詞 key（沒設定回空字串）。台詞線只要提供 key 對應文字，或在 Proto 掛 line provider */
export function autoInteractLineKey(kind: AutoInteractKind, cfg: AutoInteractConfig = DEFAULT_AUTO_INTERACT): string {
    return cfg.lineKeys?.[kind] ?? '';
}

/** 互動種類→友誼行為 actionId；null＝不改好感 */
export function autoInteractFriendshipAction(kind: AutoInteractKind, cfg: AutoInteractConfig = DEFAULT_AUTO_INTERACT): string | null {
    return cfg.friendshipActions?.[kind] ?? null;
}

export interface AutoActorView {
    id: string;
    x: number;
    y: number;
    venue: string;
    /** true＝不可打斷：被玩家抓著、受玩家指派、正在聊天／在店裡／已在互動、頭上已有泡泡（心願／意外事件等） */
    busy: boolean;
    /** 任一項需求低於門檻 */
    needLow: boolean;
}

export interface AutoDecision {
    kind: AutoInteractKind;
    aId: string;
    bId: string;
}

export function autoPairKey(a: string, b: string): string {
    return a < b ? `${a}|${b}` : `${b}|${a}`;
}

/** 互動記憶（記憶體）：吵過的對、冷卻、每時段計數 */
export class AutoInteractBook {
    private readonly quarrels = new Map<string, number>();
    private readonly pairUntil = new Map<string, number>();
    private readonly actorUntil = new Map<string, number>();
    private slot = Number.NaN;
    private counts: Record<'total' | AutoInteractKind, number> = { total: 0, quarrel: 0, reconcile: 0, tea: 0 };

    private syncSlot(slotSeq: number): void {
        if (this.slot === slotSeq) return;
        this.slot = slotSeq;
        this.counts = { total: 0, quarrel: 0, reconcile: 0, tea: 0 };
    }

    /** 這個時段已發生幾次（全部或某種） */
    public countOf(slotSeq: number, kind?: AutoInteractKind): number {
        this.syncSlot(slotSeq);
        return kind ? this.counts[kind] : this.counts.total;
    }

    public quarrelSlotOf(a: string, b: string): number | undefined {
        return this.quarrels.get(autoPairKey(a, b));
    }

    public pairCooling(a: string, b: string, now: number): boolean {
        return (this.pairUntil.get(autoPairKey(a, b)) ?? -Infinity) > now;
    }

    public actorCooling(id: string, now: number): boolean {
        return (this.actorUntil.get(id) ?? -Infinity) > now;
    }

    /** 雙人台詞（provider 回傳）開始時登記：只記總數與冷卻，不留吵架記憶 */
    public recordDuo(aId: string, bId: string, now: number, slotSeq: number, cfg: AutoInteractConfig = DEFAULT_AUTO_INTERACT): void {
        this.syncSlot(slotSeq);
        this.counts.total += 1;
        this.pairUntil.set(autoPairKey(aId, bId), now + cfg.pairCooldownSec);
        this.actorUntil.set(aId, now + cfg.actorCooldownSec);
        this.actorUntil.set(bId, now + cfg.actorCooldownSec);
    }

    /** 互動開始時登記：計數、冷卻、吵架記憶（和好後清除） */
    public record(d: AutoDecision, now: number, slotSeq: number, cfg: AutoInteractConfig = DEFAULT_AUTO_INTERACT): void {
        this.syncSlot(slotSeq);
        this.counts.total += 1;
        this.counts[d.kind] += 1;
        const key = autoPairKey(d.aId, d.bId);
        this.pairUntil.set(key, now + cfg.pairCooldownSec);
        this.actorUntil.set(d.aId, now + cfg.actorCooldownSec);
        this.actorUntil.set(d.bId, now + cfg.actorCooldownSec);
        if (d.kind === 'quarrel') this.quarrels.set(key, slotSeq);
        else if (d.kind === 'reconcile') this.quarrels.delete(key);
    }
}

export interface AutoDecideInput {
    now: number;
    slotSeq: number;
    actors: readonly AutoActorView[];
    /** 兩人配對好感（預設 0、範圍 −100～100） */
    friendship: (a: string, b: string) => number;
    /** 茶館是否可去（街上有這間店） */
    teaVenueOpen: boolean;
}

function near(a: AutoActorView, b: AutoActorView, cfg: AutoInteractConfig, allowSameVenue: boolean): boolean {
    if (Math.abs(a.y - b.y) <= cfg.adjacentYPx && Math.abs(a.x - b.x) <= cfg.adjacentPx) return true;
    return allowSameVenue && a.venue === b.venue;
}

/** 雙人台詞的候選對：兩人都不忙、無冷卻、相鄰或同店、時段總數未滿；順序固定（呼叫端逐對抽機率後問 provider） */
export function duoCandidatePairs(input: AutoDecideInput, book: AutoInteractBook, cfg: AutoInteractConfig = DEFAULT_AUTO_INTERACT): Array<[AutoActorView, AutoActorView]> {
    const out: Array<[AutoActorView, AutoActorView]> = [];
    if (book.countOf(input.slotSeq) >= cfg.perSlotCap.total) return out;
    const list = input.actors;
    for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < list.length; j++) {
            const a = list[i];
            const b = list[j];
            if (a.busy || b.busy) continue;
            if (book.pairCooling(a.id, b.id, input.now) || book.actorCooling(a.id, input.now) || book.actorCooling(b.id, input.now)) continue;
            if (near(a, b, cfg, cfg.duo.allowSameVenue)) out.push([a, b]);
        }
    }
    return out;
}

/** 這一對可成立哪一種互動（不含機率）；多種成立時依 AUTO_INTERACT_KINDS 順序取第一個 */
export function eligibleKinds(a: AutoActorView, b: AutoActorView, input: AutoDecideInput, book: AutoInteractBook, cfg: AutoInteractConfig = DEFAULT_AUTO_INTERACT): AutoInteractKind[] {
    const out: AutoInteractKind[] = [];
    if (a.id === b.id || a.busy || b.busy) return out;
    if (book.pairCooling(a.id, b.id, input.now) || book.actorCooling(a.id, input.now) || book.actorCooling(b.id, input.now)) return out;
    const fr = input.friendship(a.id, b.id);
    for (const kind of AUTO_INTERACT_KINDS) {
        if (book.countOf(input.slotSeq, kind) >= cfg.perSlotCap[kind]) continue;
        if (kind === 'reconcile') {
            const q = book.quarrelSlotOf(a.id, b.id);
            if (q === undefined || input.slotSeq - q < cfg.reconcile.minSlotGap) continue;
            if (!near(a, b, cfg, cfg.reconcile.allowSameVenue)) continue;
            out.push(kind);
        } else if (kind === 'tea') {
            if (!input.teaVenueOpen || fr < cfg.tea.friendshipMin) continue;
            if (Math.abs(a.x - b.x) > cfg.tea.maxDistPx) continue;
            out.push(kind);
        } else {
            if (!near(a, b, cfg, cfg.quarrel.allowSameVenue)) continue;
            const lowFriend = fr <= cfg.quarrel.friendshipMax;
            const lowNeed = cfg.quarrel.requireBothNeedLow ? a.needLow && b.needLow : a.needLow || b.needLow;
            if (lowFriend || (lowNeed && fr <= cfg.quarrel.needBranchFriendshipMax)) out.push(kind);
        }
    }
    return out;
}

const CHANCE_OF = (cfg: AutoInteractConfig, kind: AutoInteractKind): number => cfg[kind].chance;

/**
 * 一輪判定：依武將順序掃每一對，第一個過機率的成立。一輪最多一件；超過每時段總上限就不判。
 * 每個「合格的互動」抽一次 rng；合格的互動順序固定，所以同一個種子結果可重現。
 */
export function decideAutoInteract(input: AutoDecideInput, book: AutoInteractBook, rng: () => number, cfg: AutoInteractConfig = DEFAULT_AUTO_INTERACT): AutoDecision | null {
    if (book.countOf(input.slotSeq) >= cfg.perSlotCap.total) return null;
    const list = input.actors;
    for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < list.length; j++) {
            const kinds = eligibleKinds(list[i], list[j], input, book, cfg);
            for (const kind of kinds) {
                if (rng() < CHANCE_OF(cfg, kind)) return { kind, aId: list[i].id, bId: list[j].id };
            }
        }
    }
    return null;
}

// ───────────────────────────── 進行中的互動（狀態機） ─────────────────────────────

/** 雙人台詞提供者（另一條線 LifeDuoLines 接入）：兩人要互動時先問；有回傳就由兩人依序說兩句，沒有就走圖示演出 */
export interface DuoLineQuery {
    aId: string;
    bId: string;
    venueId: string;
    /** 兩人是否都有低需求 */
    needLow: boolean;
    friendship: number;
    rng: () => number;
}

export interface DuoLinePick {
    id: string;
    aId: string;
    bId: string;
    /** 兩人各說的台詞 key（由呼叫端翻成文字） */
    aKey: string;
    bKey: string;
    positive: boolean;
}

export type DuoLineProvider = (q: DuoLineQuery) => DuoLinePick | null;

/** 台詞接入點（單句）：互動種類＋兩人 id → 文字；回 null＝不說話，只演出圖示 */
export type AutoLineProvider = (kind: AutoInteractKind, aId: string, bId: string) => string | null;

export type AutoRunKind = AutoInteractKind | 'duo';
export type AutoRunPhase = 'go' | 'act';
export type AutoRunEvent = 'none' | 'begin-act' | 'finish' | 'abort';

export interface AutoRun {
    kind: AutoRunKind;
    aId: string;
    bId: string;
    phase: AutoRunPhase;
    /** act 階段剩餘秒數；go 階段不倒數 */
    left: number;
    /** go 階段剩餘逾時秒數 */
    goLeft: number;
    /** 雙人台詞：兩句 key（kind='duo' 才有） */
    lineKeys?: [string, string];
}

export function startAutoRun(d: AutoDecision, cfg: AutoInteractConfig = DEFAULT_AUTO_INTERACT): AutoRun {
    const tea = d.kind === 'tea';
    return {
        kind: d.kind, aId: d.aId, bId: d.bId, phase: tea ? 'go' : 'act',
        left: cfg[d.kind].durationSec, goLeft: tea ? cfg.tea.goTimeoutSec : 0,
    };
}

export function startDuoRun(p: DuoLinePick, lineSec: number): AutoRun {
    return { kind: 'duo', aId: p.aId, bId: p.bId, phase: 'act', left: lineSec * 2, goLeft: 0, lineKeys: [p.aKey, p.bKey] };
}

/** 推進一步：喝茶 go 階段等兩人都到茶館再 begin-act，逾時 abort；act 階段倒數完 finish */
export function tickAutoRun(run: AutoRun, dt: number, bothArrived: boolean): AutoRunEvent {
    if (run.phase === 'go') {
        if (bothArrived) { run.phase = 'act'; return 'begin-act'; }
        run.goLeft -= dt;
        return run.goLeft <= 0 ? 'abort' : 'none';
    }
    run.left -= dt;
    return run.left <= 0 ? 'finish' : 'none';
}
