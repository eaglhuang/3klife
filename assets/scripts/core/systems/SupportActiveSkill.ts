// @spec-source → docs/battle-ui-spec-shards/battle-ui-general-actions.md (doc_other_4248) §8.1；PROG-2-10495
/**
 * 戰場底排主動技冷卻狀態機（純邏輯，不依賴 cc）。
 *
 * - 狀態：ready（可用）／activated（本回合剛發動）／cooling（冷卻中，之後回合遞減）。
 * - 冷卻單位為戰場回合：每個新回合開始 remaining -1，歸零即就緒（規格 §8.1.3）。
 * - 進度由戰場回合數驅動（syncTurn 以回合差換算，重複呼叫同一回合不會重複扣）；UI 層不可直接改冷卻。
 * - 主動技來源：戰法槽中戰法庫標了 activeSlot 的招；沒標就沒有主動技，不硬編碼補預設技能（§8.1.2）。
 */
import type { SupportCooldown, SupportRole } from './BattleSupportRow';

export type SupportActiveState = 'ready' | 'activated' | 'cooling';

/** 戰法庫中與主動技有關的欄位（其餘欄位不關心） */
export interface ActiveTacticDef {
    id: string;
    displayName?: string;
    battleSkillId?: string | null;
    /** 是否為底排主動技（預設 false） */
    activeSlot?: boolean;
    /** 冷卻回合；暫定值，PM 後續設計；沒填用全域預設 */
    activeCooldown?: number;
    /** v1 只支援 self／ally-all 這類不需點格的招（auto），其餘不進底排 */
    targetMode?: string;
}

export interface SupportActiveSkillDef {
    tacticId: string;
    battleSkillId: string;
    name: string;
    activeCooldown: number;
}

/** v1 不需要玩家點目標（規格 §8.1.4：先只做 self／auto）的目標模式 */
const AUTO_TARGET_MODES: readonly string[] = ['self', 'ally-all'];

export function isAutoActiveTargetMode(mode: string | undefined): boolean {
    return !!mode && AUTO_TARGET_MODES.includes(mode);
}

/**
 * 從武將戰法槽找出主動技：依槽順序取第一個「戰法庫標 activeSlot、有 battleSkillId、目標模式為 self／auto」的招。
 * excludeTacticId（通常是主戰法）略過，避免同一招同時出現在計謀盤與底排（規格 §8.1.5）。
 */
export function resolveSupportActiveSkill(
    tacticSlots: ReadonlyArray<{ tacticId?: string | null }> | null | undefined,
    library: ReadonlyMap<string, ActiveTacticDef>,
    defaultCooldownTurns: number,
    excludeTacticId: string | null = null,
): SupportActiveSkillDef | null {
    for (const slot of tacticSlots ?? []) {
        const id = slot?.tacticId;
        if (!id || id === excludeTacticId) continue;
        const def = library.get(id);
        if (!def || def.activeSlot !== true || !def.battleSkillId) continue;
        if (!isAutoActiveTargetMode(def.targetMode)) continue;
        const own = def.activeCooldown;
        const turns = typeof own === 'number' && Number.isFinite(own) && own >= 1 ? Math.floor(own) : Math.max(1, Math.floor(defaultCooldownTurns));
        return { tacticId: id, battleSkillId: def.battleSkillId, name: def.displayName ?? id, activeCooldown: turns };
    }
    return null;
}

interface Entry {
    total: number;
    remaining: number;
    /** 發動時的戰場回合；沒發動過為 null */
    activatedTurn: number | null;
}

/** 各槽主動技冷卻表；冷卻的唯一來源 */
export class SupportCooldownTracker {
    private readonly entries = new Map<SupportRole, Entry>();
    private turn = 0;

    /** 登記某槽的主動技（total 為冷卻回合）；重複登記相同 total 不重置冷卻 */
    public register(role: SupportRole, total: number): void {
        const t = Math.max(1, Math.floor(total));
        const cur = this.entries.get(role);
        if (cur && cur.total === t) return;
        this.entries.set(role, { total: t, remaining: 0, activatedTurn: null });
    }

    public unregister(role: SupportRole): void {
        this.entries.delete(role);
    }

    public has(role: SupportRole): boolean {
        return this.entries.has(role);
    }

    /** 同步戰場回合：回合每前進 1，所有冷卻中的 remaining -1（不低於 0）；回合不增不扣 */
    public syncTurn(turn: number): void {
        if (!Number.isFinite(turn)) return;
        const delta = Math.floor(turn) - this.turn;
        this.turn = Math.floor(turn);
        if (delta <= 0) return;
        for (const e of this.entries.values()) e.remaining = Math.max(0, e.remaining - delta);
    }

    public stateOf(role: SupportRole): SupportActiveState | null {
        const e = this.entries.get(role);
        if (!e) return null;
        if (e.remaining <= 0) return 'ready';
        return e.activatedTurn === this.turn && e.remaining === e.total ? 'activated' : 'cooling';
    }

    public isReady(role: SupportRole): boolean {
        return this.stateOf(role) === 'ready';
    }

    /** 發動：只有就緒才成功，成功後進入冷卻（remaining = total）；冷卻中呼叫回 false，不改任何狀態 */
    public activate(role: SupportRole): boolean {
        const e = this.entries.get(role);
        if (!e || e.remaining > 0) return false;
        e.remaining = e.total;
        e.activatedTurn = this.turn;
        return true;
    }

    /** 施放失敗（沒有目標等）時退回：不扣冷卻（規格 §8.1.4） */
    public refund(role: SupportRole): void {
        const e = this.entries.get(role);
        if (!e) return;
        e.remaining = 0;
        e.activatedTurn = null;
    }

    /** 給底排檢視用的冷卻資料；沒有主動技回 null */
    public cooldownOf(role: SupportRole): SupportCooldown | null {
        const e = this.entries.get(role);
        return e ? { remaining: e.remaining, total: e.total } : null;
    }

    public reset(): void {
        this.entries.clear();
        this.turn = 0;
    }
}
