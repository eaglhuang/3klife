// @spec-source → 奧義系統.md (doc_spec_0030)；PROG-2 奧義「文字即效果」(2026-12-24 使用者定案)
/**
 * OugiState — 個人奧義文字效果的戰中狀態（只活在這一場戰鬥，不寫存檔）。
 * 所有回合數在「一整輪結束」（我方＋敵方）時倒數。
 * Unity 對照：像掛在戰場 Manager 上的一組執行期 Dictionary，BattleState.reset 時清掉。
 */
import { APTITUDE_MODIFIERS, type ResolvedAptitude } from '../../core/systems/BattleAptitude';
import { Faction, TerrainType } from '../../core/config/Constants';

export interface OugiMark { faction: Faction; bonus: number; turnsLeft: number; }
/** 主將替全軍分擔傷害：分擔比例；主將生命低於 floorPct 就不再分擔 */
export interface OugiGuardian { ratio: number; floorPct: number; turnsLeft: number; /** 還沒還給敵軍的擋傷量 */ absorbed: number; }
export interface OugiStealth { unitId: string | null; turnsLeft: number; }
export interface OugiShock { faction: Faction; unitId: string; pct: number; turnsLeft: number; }

/** 附加效果的後續一次：每輪結束跑 run，跑滿 turnsLeft 次移除；delay＝先空過幾個輪末 */
export interface OugiFollowUp { turnsLeft: number; delay: number; run: () => void; }

export class OugiState {
    /** 自動重複的附加效果（依登記順序執行） */
    public readonly followUps: OugiFollowUp[] = [];
    /** 限制增援：被限制的陣營 → 剩餘回合（每回合最多增援一隊） */
    public readonly reinforceLimit = new Map<Faction, number>();
    /** 弱點標記：被標記單位 id */
    public readonly marks = new Map<string, OugiMark>();
    public readonly stealth = new Map<Faction, OugiStealth>();
    /** 魅惑：單位 id → 剩餘回合 */
    public readonly charmed = new Map<string, number>();
    public charmMissChance = 0.25;
    /** 閃避提升：單位 id → 剩餘回合 */
    public readonly dodge = new Map<string, number>();
    public dodgeBonus = 0.3;
    /** 無雙狀態（免控＋震盪）：單位 id */
    public readonly shocks = new Map<string, OugiShock>();
    /** 水域／平原加成翻倍：陣營 → 剩餘回合 */
    public readonly riverPlainBoost = new Map<Faction, number>();
    /** 無效化敵方群體技能次數 */
    public readonly nullify = new Map<Faction, number>();
    /** 吸收遠程攻擊：陣營 → 剩餘回合 */
    public readonly absorbRanged = new Map<Faction, number>();
    /** 敵方意圖揭示：陣營 → 剩餘回合 */
    public readonly revealIntent = new Map<Faction, number>();
    /** 沉默：陣營 → 剩餘回合；主將與副將放不出奧義和戰法 */
    public readonly silenced = new Map<Faction, number>();
    /** 不吃火傷：陣營 → 剩餘回合 */
    public readonly fireproof = new Map<Faction, number>();
    /** 替全軍分擔傷害的主將（常山之誓） */
    public readonly guardians = new Map<Faction, OugiGuardian>();
    /** 全場水域：原地形備份 */
    public water: { turnsLeft: number; original: Map<string, TerrainType> } | null = null;

    public isStealthedUnit(unitId: string): boolean {
        for (const s of this.stealth.values()) if (s.unitId === unitId) return true;
        return false;
    }

    public isControlImmune(unitId: string): boolean {
        return this.shocks.has(unitId);
    }

    public clear(): void {
        this.followUps.length = 0;
        this.reinforceLimit.clear();
        this.marks.clear();
        this.stealth.clear();
        this.charmed.clear();
        this.dodge.clear();
        this.shocks.clear();
        this.riverPlainBoost.clear();
        this.nullify.clear();
        this.absorbRanged.clear();
        this.revealIntent.clear();
        this.silenced.clear();
        this.fireproof.clear();
        this.guardians.clear();
        this.water = null;
    }
}

/** 回合倒數共用：值減 1，歸零移除 */
export function countDown<K>(map: Map<K, number>): void {
    for (const [key, turns] of Array.from(map)) {
        if (turns <= 1) map.delete(key);
        else map.set(key, turns - 1);
    }
}

/** 地形適性的正加成翻倍（攻、防、移動）；負面適性不動 */
export function doubleTerrainBonus(aptitude: ResolvedAptitude): ResolvedAptitude {
    const t = APTITUDE_MODIFIERS[aptitude.terrain];
    return {
        ...aptitude,
        attackMultiplier: t.atk > 0 ? aptitude.attackMultiplier * (1 + 2 * t.atk) / (1 + t.atk) : aptitude.attackMultiplier,
        defenseMultiplier: t.def > 0 ? aptitude.defenseMultiplier * (1 + 2 * t.def) / (1 + t.def) : aptitude.defenseMultiplier,
        moveDelta: aptitude.moveDelta + Math.max(0, t.move),
    };
}
