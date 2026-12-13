// @spec-source → 戰法系統.md (doc_spec_0038)；戰場長按戰法說明補四項資訊（消耗、冷卻、命中範圍形狀、目標陣營）
/**
 * TacticTooltipInfo — 戰場長按戰法時的補充說明（純邏輯，不依賴 cc）。
 *
 * - 全部從戰法庫（CanonicalTacticDefinition）與呼叫端傳入的數值組出，這裡不寫死任何數字。
 * - 缺資料就不產生該項，不補假資料。
 * - 回傳 i18n key 與參數，由呼叫端翻譯，四語都走語系檔。
 *
 * Unity 對照：像 ViewModel，把 Model 組成一組顯示列，View 只負責排版。
 */
import type { CanonicalTacticDefinition } from '../../shared/SkillRuntimeContract';

export type TacticShape = 'single' | 'line' | 'fan' | 'grid9' | 'all';
export type TacticSide = 'ally' | 'enemy';

export interface TacticTooltipInput {
    def: Pick<CanonicalTacticDefinition, 'targetMode' | 'activeSlot' | 'activeCooldown'>;
    /** 施放消耗（計謀點／精力）；呼叫端從資料算好傳入，沒有就不顯示 */
    cost?: number | null;
    /** 資料沒寫 activeCooldown 時的預設冷卻回合（battle-support-row.json） */
    defaultCooldownTurns?: number | null;
}

export interface TacticTooltipRow {
    labelKey: string;
    valueKey: string;
    /** valueKey 的參數（例如冷卻回合數） */
    args: readonly (string | number)[];
}

const SHAPE_BY_TARGET_MODE: Readonly<Record<string, TacticShape>> = {
    self: 'single',
    'ally-single': 'single',
    'enemy-single': 'single',
    tile: 'single',
    line: 'line',
    fan: 'fan',
    'around-self': 'grid9',
    'adjacent-tiles': 'grid9',
    area: 'grid9',
    'ally-all': 'all',
    'enemy-all': 'all',
};

const SIDE_BY_TARGET_MODE: Readonly<Record<string, TacticSide>> = {
    self: 'ally',
    'ally-single': 'ally',
    'ally-all': 'ally',
    'enemy-single': 'enemy',
    'enemy-all': 'enemy',
};

export function tacticShapeOf(targetMode: string | null | undefined): TacticShape | null {
    return (targetMode && SHAPE_BY_TARGET_MODE[targetMode]) || null;
}

/** 目標陣營：只有資料明確指向我方／敵方的模式才回傳；直線、扇形等不一定，回 null 不亂猜 */
export function tacticSideOf(targetMode: string | null | undefined): TacticSide | null {
    return (targetMode && SIDE_BY_TARGET_MODE[targetMode]) || null;
}

function finiteNumber(value: number | null | undefined): value is number {
    return typeof value === 'number' && Number.isFinite(value);
}

/** 依戰法資料組出四項補充說明列；沒資料的項目略過 */
export function buildTacticTooltipRows(input: TacticTooltipInput): TacticTooltipRow[] {
    const rows: TacticTooltipRow[] = [];
    const { def } = input;
    if (finiteNumber(input.cost)) {
        rows.push({ labelKey: 'ui.battle.tactic_tip.cost', valueKey: 'ui.battle.tactic_tip.cost_value', args: [input.cost] });
    }
    const cooldown = finiteNumber(def.activeCooldown)
        ? def.activeCooldown
        : (def.activeSlot === true && finiteNumber(input.defaultCooldownTurns) ? input.defaultCooldownTurns : null);
    if (cooldown !== null) {
        rows.push({ labelKey: 'ui.battle.tactic_tip.cooldown', valueKey: 'ui.battle.tactic_tip.cooldown_value', args: [cooldown] });
    }
    const shape = tacticShapeOf(def.targetMode);
    if (shape) {
        rows.push({ labelKey: 'ui.battle.tactic_tip.shape', valueKey: `ui.battle.tactic_tip.shape_${shape}`, args: [] });
    }
    const side = tacticSideOf(def.targetMode);
    if (side) {
        rows.push({ labelKey: 'ui.battle.tactic_tip.side', valueKey: `ui.battle.tactic_tip.side_${side}`, args: [] });
    }
    return rows;
}

/** 把列翻成多行文字，每行「名稱：值」；translate 由呼叫端提供（i18n.t） */
export function formatTacticTooltip(rows: readonly TacticTooltipRow[], translate: (key: string, ...args: (string | number)[]) => string): string {
    return rows.map((row) => `${translate(row.labelKey)}：${translate(row.valueKey, ...row.args)}`).join('\n');
}
