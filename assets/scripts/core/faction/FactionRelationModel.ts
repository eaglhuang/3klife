/**
 * FactionRelationModel — 勢力關係四軸模型（包 23 M2，P23-F01，PROG-2-10618）
 *
 * 純函式，不讀寫存檔、不發事件；呼叫端依回傳的 `changes` 自行 emit `faction.attitudeChanged`。
 * 軸清單來自 SharedBaseTypes.FACTION_ATTITUDE_AXES（K-06：M2 只用四軸，野心軸 M4 再加）。
 * 新增軸只需：1) 在 FACTION_ATTITUDE_AXES 追加；2) 在 FACTION_AXIS_RULES 補一筆規則。
 *
 * 所有數值為 provisional，待平衡卡定案後再調整。
 */
import {
    FACTION_ATTITUDE_AXES,
    type FactionAttitude,
    type FactionAttitudeAxis,
} from '../shared-base/SharedBaseTypes';

export interface FactionAxisRule {
    /** 下限（含） */
    readonly min: number;
    /** 上限（含） */
    readonly max: number;
    /** 中性基準值；衰減時朝此值收斂 */
    readonly baseline: number;
    /** 每季朝基準值收斂的比例（0～1） */
    readonly decayPerSeason: number;
    readonly provisional: true;
}

/** 四軸規則表（provisional）。好感為雙向 -100～100；其餘三軸為 0～100。 */
export const FACTION_AXIS_RULES: Readonly<Record<FactionAttitudeAxis, FactionAxisRule>> = {
    affinity: { min: -100, max: 100, baseline: 0, decayPerSeason: 0.05, provisional: true },
    hostility: { min: 0, max: 100, baseline: 0, decayPerSeason: 0.1, provisional: true },
    gratitude: { min: 0, max: 100, baseline: 0, decayPerSeason: 0.08, provisional: true },
    suspicion: { min: 0, max: 100, baseline: 0, decayPerSeason: 0.05, provisional: true },
};

/** 互動種類（M2 最小集合，可擴充）。 */
export type FactionInteractionKind = 'aid' | 'gift' | 'trade' | 'insult' | 'attack' | 'betrayal' | 'spy';

/** 每種互動對各軸的單次影響（provisional）。未列出的軸視為 0。 */
export const FACTION_INTERACTION_EFFECTS: Readonly<
    Record<FactionInteractionKind, Partial<Record<FactionAttitudeAxis, number>>>
> = {
    aid: { affinity: 8, gratitude: 10, suspicion: -2 },
    gift: { affinity: 5, gratitude: 4 },
    trade: { affinity: 3 },
    insult: { affinity: -6, hostility: 6 },
    attack: { affinity: -10, hostility: 15 },
    betrayal: { affinity: -12, hostility: 8, suspicion: 15 },
    spy: { suspicion: 10 },
};

export interface FactionInteraction {
    readonly kind: FactionInteractionKind;
    /** 發生的季序（單調遞增的整數） */
    readonly season: number;
}

export interface AttitudeChange {
    readonly axis: FactionAttitudeAxis;
    /** 實際生效的變化量（已套用上下限，可能小於請求值） */
    readonly delta: number;
}

export interface AttitudeUpdateResult {
    readonly attitude: FactionAttitude;
    readonly changes: readonly AttitudeChange[];
}

/** 中性態度：每軸為基準值。 */
export function createNeutralAttitude(): FactionAttitude {
    const out = {} as Record<FactionAttitudeAxis, number>;
    for (const axis of FACTION_ATTITUDE_AXES) {
        out[axis] = FACTION_AXIS_RULES[axis].baseline;
    }
    return out;
}

/** 將數值夾在該軸上下限之間。非有限數視為基準值。 */
export function clampAxis(axis: FactionAttitudeAxis, value: number): number {
    const rule = FACTION_AXIS_RULES[axis];
    if (!Number.isFinite(value)) {
        return rule.baseline;
    }
    return Math.min(rule.max, Math.max(rule.min, value));
}

/** 套用單軸增減（累積），回傳新態度與實際變化量。不修改輸入。 */
export function applyAttitudeDelta(
    attitude: FactionAttitude,
    axis: FactionAttitudeAxis,
    delta: number,
): AttitudeUpdateResult {
    const before = attitude[axis];
    const after = clampAxis(axis, before + (Number.isFinite(delta) ? delta : 0));
    const next = { ...attitude, [axis]: after } as FactionAttitude;
    const applied = after - before;
    return {
        attitude: next,
        changes: applied === 0 ? [] : [{ axis, delta: applied }],
    };
}

/**
 * 季衰減：每軸朝基準值收斂 (1 - decayPerSeason)^seasons 的剩餘比例。
 * 距離只會縮小不會越過基準值，且結果仍在上下限內。
 */
export function decayAttitude(attitude: FactionAttitude, seasons: number): FactionAttitude {
    const n = Number.isFinite(seasons) ? Math.max(0, Math.floor(seasons)) : 0;
    const out = {} as Record<FactionAttitudeAxis, number>;
    for (const axis of FACTION_ATTITUDE_AXES) {
        const rule = FACTION_AXIS_RULES[axis];
        const keep = Math.pow(1 - rule.decayPerSeason, n);
        const value = clampAxis(axis, attitude[axis]);
        out[axis] = clampAxis(axis, rule.baseline + (value - rule.baseline) * keep);
    }
    return out;
}

/** 套用單次互動的影響（依 FACTION_INTERACTION_EFFECTS 表）。 */
export function applyInteraction(
    attitude: FactionAttitude,
    kind: FactionInteractionKind,
): AttitudeUpdateResult {
    const effects = FACTION_INTERACTION_EFFECTS[kind];
    let current = attitude;
    const changes: AttitudeChange[] = [];
    for (const axis of FACTION_ATTITUDE_AXES) {
        const raw = effects[axis];
        if (raw === undefined || raw === 0) {
            continue;
        }
        const step = applyAttitudeDelta(current, axis, raw);
        current = step.attitude;
        changes.push(...step.changes);
    }
    return { attitude: current, changes };
}

/**
 * 依互動歷史重播態度：依季序由早到晚，先衰減經過的季數，再套用互動。
 * 最後衰減到 currentSeason。歷史不必預先排序；不修改輸入。
 * currentSeason 早於最後一筆互動時，不做最後衰減（視為 0 季）。
 */
export function replayFactionHistory(
    history: readonly FactionInteraction[],
    currentSeason: number,
    start: FactionAttitude = createNeutralAttitude(),
): FactionAttitude {
    const sorted = history.slice().sort((a, b) => a.season - b.season);
    let attitude: FactionAttitude = { ...start };
    let lastSeason: number | null = null;
    for (const entry of sorted) {
        if (lastSeason !== null) {
            attitude = decayAttitude(attitude, entry.season - lastSeason);
        }
        attitude = applyInteraction(attitude, entry.kind).attitude;
        lastSeason = entry.season;
    }
    if (lastSeason !== null) {
        attitude = decayAttitude(attitude, currentSeason - lastSeason);
    }
    return attitude;
}
