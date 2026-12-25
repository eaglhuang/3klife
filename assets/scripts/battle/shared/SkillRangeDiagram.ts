// @spec-source → 招式解說卡（2026-12-25 使用者定案）；戰法系統.md (doc_spec_0038)、奧義系統.md (doc_spec_0030)
/**
 * SkillRangeDiagram — 把一招的範圍資料畫成示意棋盤（純邏輯）。
 * 固定一組示範部隊，用跟實戰同一個 BattleSkillTargetSelector 選格子；文字效果奧義改讀 OUGI_RANGES。
 *
 * Unity 對照：Editor 裡用假資料預覽技能範圍的工具函式。
 */
import { Faction, GAME_CONFIG } from '../../core/config/Constants';
import type { TroopUnit } from '../../core/models/TroopUnit';
import type { ExplainText, RangeCell, RangeDiagram, RangeMove, RangeRole, RangeUnit } from '../../core/systems/SkillExplain';
import { BattleSkillTargetMode, SkillSourceType, type BattleSkillRequest } from '../../shared/SkillRuntimeContract';
import type { BattleSkillExecutionContext } from '../skills/BattleSkillResolver';
import type { BattleSkillEffectKind, BattleSkillProfile } from '../skills/BattleSkillProfiles';
import { BattleSkillTargetSelector } from '../skills/BattleSkillTargetSelector';
import { squareCells } from '../skills/SkillGridGeometry';
import { OUGI_RANGES, type OugiPick, type OugiRangeRole } from './OugiRanges';
import { pickSummonCell } from './SummonRule';

const LANES = GAME_CONFIG.GRID_LANES;
const DEPTHS = GAME_CONFIG.GRID_DEPTH;

export interface ExampleUnit extends RangeUnit { hpRatio: number; attack: number; buffed?: boolean }

/** 示範部隊：每一種選法在這個盤面上都有明確答案（最弱、最猛、最近各只有一支） */
export const EXAMPLE_UNITS: readonly ExampleUnit[] = [
    { id: 'me', side: 'ally', lane: 2, depth: 1, general: true, hpRatio: 1, attack: 100 },
    { id: 'a1', side: 'ally', lane: 0, depth: 1, hpRatio: 0.5, attack: 100 },
    { id: 'a2', side: 'ally', lane: 4, depth: 1, hpRatio: 0.9, attack: 100 },
    { id: 'f1', side: 'foe', lane: 2, depth: 2, hpRatio: 1, attack: 100 },
    { id: 'f2', side: 'foe', lane: 1, depth: 3, hpRatio: 0.9, attack: 110 },
    { id: 'f3', side: 'foe', lane: 2, depth: 4, hpRatio: 0.9, attack: 200 },
    { id: 'f4', side: 'foe', lane: 3, depth: 3, hpRatio: 0.4, attack: 120 },
    { id: 'f5', side: 'foe', lane: 0, depth: 5, hpRatio: 1, attack: 150, buffed: true },
    { id: 'boss', side: 'foe', lane: 4, depth: 6, general: true, hpRatio: 1, attack: 90 },
];

/** 歸隊的陣亡友軍畫在我方出兵排 */
export const FALLEN_UNITS: readonly RangeUnit[] = [0, 2, 4].map((lane) => ({ id: `fallen${lane}`, side: 'ally' as const, lane, depth: 0, fallen: true }));

const ME = EXAMPLE_UNITS[0];
const foes = EXAMPLE_UNITS.filter((u) => u.side === 'foe');
const allies = EXAMPLE_UNITS.filter((u) => u.side === 'ally');
const minions = foes.filter((u) => !u.general);
const least = <T>(list: readonly T[], score: (item: T) => number): T => [...list].sort((a, b) => score(a) - score(b))[0];
const near = (a: RangeUnit, b: RangeUnit): boolean => a.id !== b.id && Math.abs(a.lane - b.lane) <= 1 && Math.abs(a.depth - b.depth) <= 1;

function pickUnits(pick: OugiPick): readonly RangeUnit[] {
    const strongest = least(minions, (u) => -u.attack);
    switch (pick) {
        case 'self': return [ME];
        case 'allies': return allies;
        case 'weakest-ally': return [least(allies, (u) => u.hpRatio)];
        case 'fallen-allies': return FALLEN_UNITS;
        case 'all-foes': return foes;
        case 'minions': return minions;
        case 'weakest-foe': return [least(foes, (u) => u.hpRatio)];
        case 'strongest-minion': return [strongest];
        case 'strongest-two': return [...foes].sort((a, b) => b.attack - a.attack).slice(0, 2);
        case 'front-foes': return [...foes].sort((a, b) => a.depth - b.depth || a.lane - b.lane).slice(0, 3);
        case 'nearest-foe': return [least(foes, (u) => Math.abs(u.lane - ME.lane) + Math.abs(u.depth - ME.depth))];
        case 'most-buffed-foe': return foes.filter((u) => u.buffed);
        case 'foes-around-self': return foes.filter((u) => near(u, ME));
        case 'foes-around-strongest': return foes.filter((u) => near(u, strongest));
        case 'foe-general': return foes.filter((u) => u.general);
        case 'foe-line': return foes.filter((u) => u.lane === ME.lane);
        // 以最近的敵軍那一排起算，左右各一路；示範盤面上連鎖剛好也燒到同一批
        case 'foe-fan': case 'foe-chain': return foes.filter((u) => Math.abs(u.lane - ME.lane) <= 1 && u.depth <= 4);
        case 'foe-fan-short': return foes.filter((u) => Math.abs(u.lane - ME.lane) <= 1 && u.depth <= 3);
        case 'rear-foes': { const last = Math.max(...foes.map((u) => u.depth)); return foes.filter((u) => u.depth === last); }
        default: return [];
    }
}

/** 一個角色選到的部隊與格子；foe-gate、whole-board 只有格子沒有部隊 */
export function ougiRoleTargets(role: OugiRangeRole): { units: readonly RangeUnit[]; cells: ReadonlyArray<{ lane: number; depth: number }> } {
    if (role.pick === 'foe-gate') return { units: [], cells: Array.from({ length: LANES }, (_, lane) => ({ lane, depth: DEPTHS - 1 })) };
    if (role.pick === 'whole-board') return { units: [], cells: boardCells() };
    const units = pickUnits(role.pick);
    return { units, cells: units };
}

function boardCells(): Array<{ lane: number; depth: number }> {
    return Array.from({ length: LANES * DEPTHS }, (_, i) => ({ lane: i % LANES, depth: Math.floor(i / LANES) }));
}

/** 選取器只讀位置、陣營與死活，用輕量假部隊就夠 */
const fakes = EXAMPLE_UNITS.map((u) => ({
    id: u.id, lane: u.lane, depth: u.depth, attackRange: 1,
    faction: u.side === 'ally' ? Faction.Player : Faction.Enemy, isDead: () => false,
}) as unknown as TroopUnit);
const exampleContext = {
    getUnit: (id: string) => fakes.find((u) => u.id === id) ?? null,
    getFactionUnits: (faction: Faction) => fakes.filter((u) => u.faction === faction),
    getOpposingUnits: (faction: Faction) => fakes.filter((u) => u.faction !== faction),
    getBoardCells: boardCells,
} as unknown as BattleSkillExecutionContext;

const HIT_LABELS: Readonly<Partial<Record<BattleSkillEffectKind, ExplainText>>> = {
    heal: { key: 'battle.explain.mark.heal', zh: '回復兵力' },
    control: { key: 'battle.explain.mark.held', zh: '定住' },
    'control-override': { key: 'battle.explain.mark.held', zh: '定住' },
    root: { key: 'battle.explain.mark.held', zh: '定住' },
    push: { key: 'battle.explain.mark.pushed', zh: '逼退' },
    slow: { key: 'battle.explain.mark.slow', zh: '變慢' },
    revive: { key: 'battle.explain.mark.rally', zh: '歸隊' },
    summon: { key: 'battle.explain.mark.summon', zh: '召來部隊' },
    morale: { key: 'battle.explain.mark.morale', zh: '士氣變化' },
    link: { key: 'battle.explain.mark.linked', zh: '互相牽連' },
    'tile-buff': { key: 'battle.explain.mark.zone', zh: '陣地' },
};
const DEFAULT_HIT: ExplainText = { key: 'battle.explain.mark.hit', zh: '命中' };

function profileCells(profile: BattleSkillProfile): Array<{ lane: number; depth: number }> {
    // 這幾類以施放者為中心，範圍規則與各自的 resolver 相同
    switch (profile.effectKind) {
        case 'push': return squareCells(ME.lane, ME.depth, profile.pushRadius ?? 1, LANES, DEPTHS);
        case 'root': case 'tile-buff': return squareCells(ME.lane, ME.depth, 1, LANES, DEPTHS);
        case 'revive': return FALLEN_UNITS.map((u) => ({ lane: u.lane, depth: u.depth }));
        case 'summon': return summonCells(profile);
        default:
    }
    const mode = profile.targetMode;
    if (mode === BattleSkillTargetMode.Self) return [{ lane: ME.lane, depth: ME.depth }];
    if (mode === BattleSkillTargetMode.AroundSelf) return squareCells(ME.lane, ME.depth, profile.areaRadius ?? 1, LANES, DEPTHS);
    const request = {
        sourceType: SkillSourceType.SeedTactic, ownerUid: Faction.Player, battleSkillId: profile.battleSkillId, targetMode: mode,
        targetUnitUid: mode === BattleSkillTargetMode.AllySingle ? 'a1' : 'f1',
        targetTileId: '2,4',
    } as unknown as BattleSkillRequest;
    return new BattleSkillTargetSelector().selectPreviewCells(request, profile, exampleContext);
}

function summonCells(profile: BattleSkillProfile): Array<{ lane: number; depth: number }> {
    const free = (lane: number, depth: number): boolean => !EXAMPLE_UNITS.some((u) => u.lane === lane && u.depth === depth);
    const picked: Array<{ lane: number; depth: number }> = [];
    for (let i = 0; i < (profile.summon?.count ?? 1); i += 1) {
        const cell = pickSummonCell(Faction.Player, ME.lane, ME.depth, { lanes: LANES, depths: DEPTHS }, free, picked);
        if (!cell) break;
        picked.push(cell);
    }
    return picked;
}

function paint(layers: ReadonlyArray<[RangeRole, ReadonlyArray<{ lane: number; depth: number }>]>): RangeCell[] {
    const found = new Map<string, RangeCell>();
    for (const [role, cells] of layers) {
        for (const c of cells) {
            const key = `${c.lane},${c.depth}`;
            if (!found.has(key)) found.set(key, { lane: c.lane, depth: c.depth, role });
        }
    }
    return Array.from(found.values());
}

function pushMoves(units: readonly RangeUnit[], cells: number, role: RangeRole): RangeMove[] {
    return units.filter((u) => u.depth < DEPTHS - 1)
        .map((u) => ({ lane: u.lane, from: u.depth, to: Math.min(DEPTHS - 1, u.depth + cells), role }));
}

const plain = (u: RangeUnit): RangeUnit => ({ id: u.id, side: u.side, lane: u.lane, depth: u.depth, general: u.general, fallen: u.fallen });

/** 文字效果奧義讀宣告，其餘從 profile 推；兩邊都沒有就回 null，卡片不畫棋盤 */
export function skillRangeDiagram(profile: BattleSkillProfile | null | undefined, ultimateId?: string | null): RangeDiagram | null {
    const board = { lanes: LANES, depths: DEPTHS };
    const range = ultimateId ? OUGI_RANGES[ultimateId] : undefined;
    if (range) {
        const hit = ougiRoleTargets(range.hit);
        const affect = range.affect ? ougiRoleTargets(range.affect) : { units: [], cells: [] };
        const hitIds = new Set(hit.units.map((u) => u.id));
        const rest = affect.units.filter((u) => !hitIds.has(u.id));
        const selfHit = range.hit.pick === 'self';
        const fallen = range.hit.pick === 'fallen-allies' || range.affect?.pick === 'fallen-allies';
        return {
            ...board,
            units: [...EXAMPLE_UNITS, ...(fallen ? FALLEN_UNITS : [])].map(plain),
            cells: paint([['hit', selfHit ? hit.cells : []], ['caster', [ME]], ['hit', hit.cells], ['affect', affect.cells]]),
            moves: [
                ...(range.hit.push ? pushMoves(hit.units, range.hit.push, 'hit') : []),
                ...(range.affect?.push ? pushMoves(rest, range.affect.push, 'affect') : []),
            ],
            legend: { hit: range.hit.label, affect: range.affect?.label ?? null },
        };
    }
    if (!profile) return null;
    const cells = profileCells(profile);
    const onlySelf = cells.length === 1 && cells[0].lane === ME.lane && cells[0].depth === ME.depth;
    const inside = new Set(cells.map((c) => `${c.lane},${c.depth}`));
    const pushed = profile.effectKind === 'push' ? foes.filter((u) => inside.has(`${u.lane},${u.depth}`)) : [];
    return {
        ...board,
        units: [...EXAMPLE_UNITS, ...(profile.effectKind === 'revive' ? FALLEN_UNITS : [])].map(plain),
        cells: paint([['hit', onlySelf ? cells : []], ['caster', [ME]], ['hit', cells]]),
        moves: pushMoves(pushed, profile.pushSteps ?? 1, 'hit'),
        legend: { hit: (profile.effectKind && HIT_LABELS[profile.effectKind]) || DEFAULT_HIT, affect: null },
    };
}
