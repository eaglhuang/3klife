/**
 * CommandRatingSource — 「綜合統兵評價」的唯一資料來源（純邏輯，不依賴 cc）。
 * 畫面只認 rateCommand 與它的型別；之後換成「統軍加成」純函式時只換這一檔（級距門檻在 data/command-grade.provisional.json）。
 *
 * 現在的資料來源是 BattlePowerRating（不改公式）。原因清單的作法：把一項因素換成中性值重算，
 * 分數有變才列出，正負看分數往哪邊變；公式沒有的因素（例如精力）自然不會出現。
 */
import table from '../../../resources/data/command-grade.provisional.json';
import troops from '../../../resources/data/troops.json';
import { GeneralUnit, type GeneralConfig } from '../models/GeneralUnit';
import { agePhaseOf } from '../models/GeneralGrowth';
import type { TallyAffinityProfile } from '../../shared/TallyCardContract';
import { troopGradeOf, type AptitudeProfile } from './BattleAptitude';
import { buildRatingEnv } from './BattleModifiers';
import {
    calculateBattlePowerRating, PHYSICAL_TROOP_TYPES,
    type RatingEnv, type RatingGeneral, type RatingSupport, type RatingTally, type RatingTroop, type TallyQuality,
} from './BattlePowerRating';
import { battleView } from './StatLayers';
import { resolveTallyDeployMod, toTallyCommander } from './TallyDeployAffinity';
import { calculateTroopCommandMultiplier, type TroopCommandConfig, type TroopCommandInput } from './TroopCommandBonus';
import { troopCommandInputOfGeneral } from '../../battle/shared/TroopCommandInputs';

export const COMMAND_GRADES = ['UR', 'SSS', 'SS', 'S', 'A', 'B', 'C', 'D', 'E', 'F'] as const;
export type CommandGrade = typeof COMMAND_GRADES[number];

export const COMMAND_TROOPS = ['cavalry', 'infantry', 'shield', 'archer', 'pikeman', 'navy', 'engineer'] as const;
export type CommandTroop = typeof COMMAND_TROOPS[number];

export type CommandReasonKey =
    | 'aptitude_top' | 'aptitude_good' | 'aptitude_poor'
    | 'str_high' | 'str_low' | 'int_high' | 'int_low' | 'lea_high' | 'lea_low'
    | 'age_peak' | 'age_young' | 'age_old'
    | 'tally' | 'tally_resonance' | 'tally_fit' | 'tally_unfit'
    | 'troop_command' | 'strategist' | 'terrain_good' | 'terrain_bad' | 'weather_good' | 'weather_bad' | 'reincarnation';

export interface CommandReason { key: CommandReasonKey; sign: 1 | -1 }
export interface CommandRating { grade: CommandGrade; reasons: CommandReason[] }

export interface CommandTally {
    quality: TallyQuality;
    star: number;
    /** 持有卡的 templateId；等於主將 templateId 就是共鳴 */
    templateId?: string;
    affinity?: TallyAffinityProfile;
}

export interface CommandContext {
    tally?: CommandTally | null;
    strategist?: { int: number; pol: number } | null;
    terrain?: string | null;
    weather?: string | null;
    /** 統軍加成的權重表；沒給就不算（等同加成 0） */
    troopCommand?: TroopCommandConfig | null;
    /** 開戰用的武將設定（session.getBattleConfig，帶大廳組好的 troopInput）；沒給就用傳入的武將 */
    battleConfig?: GeneralConfig | null;
}

/** 公式用的兵種代號（槍兵在公式裡叫 PIKE） */
const formulaType = (troop: CommandTroop): string => (troop === 'pikeman' ? 'PIKE' : troop.toUpperCase());

/** 這個兵種的主要能力：體能系看武力，其他看智力 */
export const commandPrimaryStat = (troop: CommandTroop): 'str' | 'int' => (PHYSICAL_TROOP_TYPES.has(formulaType(troop)) ? 'str' : 'int');

const MAX_REASONS_PER_SIGN = 3;

interface Parts {
    general: RatingGeneral;
    troop: RatingTroop;
    tally: RatingTally | null;
    support: RatingSupport;
    env: RatingEnv;
}

const power = (p: Parts): number => calculateBattlePowerRating(p.general, p.troop, p.tally, p.support, p.env);

function partsOf(source: GeneralConfig, troop: CommandTroop, ctx: CommandContext): Parts {
    const g = battleView(source);
    const stat = (key: 'str' | 'int' | 'lea' | 'luk' | 'cha' | 'pol'): number => g[key] ?? g.stats?.[key] ?? 0;
    const profile = g as unknown as AptitudeProfile;
    const base = (troops as Record<string, { attack: number; defense: number; moveRange: number; attackRange: number }>)[troop];
    const t = ctx.tally ?? null;
    return {
        general: {
            str: stat('str'), int: stat('int'), lea: stat('lea'), luk: stat('luk'), cha: stat('cha'), pol: stat('pol'),
            agePhase: typeof g.age === 'number' ? agePhaseOf(g.age) : 'Prime',
            troopAptitude: troopGradeOf(profile, troop),
            reincarnation: g.rebirthCount ?? 0,
        },
        troop: { baseType: formulaType(troop), attack: base.attack, defense: base.defense, move: base.moveRange, range: base.attackRange, isSpecial: !!t },
        tally: t && {
            quality: t.quality,
            star: t.star,
            resonance: !!t.templateId && t.templateId === source.templateId,
            affinityMod: resolveTallyDeployMod(t.affinity, toTallyCommander(source.id, source.gender), ctx.terrain),
        },
        support: { spiritCardPower: null, strategist: ctx.strategist ?? null, deputy: null, baseFoodCap: 0 },
        env: buildRatingEnv(profile, ctx.terrain, ctx.weather),
    };
}

/**
 * 統軍輸入：和戰場完全同一條路（開戰設定 → GeneralUnit → troopCommandInputOfGeneral）。
 * 哪些來源要帶、官階怎麼換算都在戰場端那一處，這裡不另算。
 */
export function commandTroopInputOf(config: GeneralConfig): TroopCommandInput {
    return troopCommandInputOfGeneral(new GeneralUnit(config));
}

/** 統軍加成乘數；係數全 0 時恰為 1，分數逐位元不變 */
export function commandMultiplier(source: GeneralConfig, ctx: CommandContext): number {
    if (!ctx.troopCommand) return 1;
    return calculateTroopCommandMultiplier(commandTroopInputOf(ctx.battleConfig ?? source), ctx.troopCommand).multiplier;
}

/** 分數（只供分級與分布檢查，畫面不顯示） */
export function commandScore(source: GeneralConfig, troop: CommandTroop, ctx: CommandContext = {}): number {
    return power(partsOf(source, troop, ctx)) * commandMultiplier(source, ctx);
}

export function commandGradeOf(score: number): CommandGrade {
    const thresholds = table.minScore as Record<string, number>;
    return COMMAND_GRADES.find((grade) => score >= (thresholds[grade] ?? 0)) ?? 'F';
}

export function rateCommand(source: GeneralConfig, troop: CommandTroop, ctx: CommandContext = {}): CommandRating {
    const parts = partsOf(source, troop, ctx);
    const total = power(parts);
    const found: Array<{ key: CommandReasonKey; delta: number }> = [];
    const weigh = (key: CommandReasonKey, neutral: Partial<Parts>): void => {
        const delta = total - power({ ...parts, ...neutral });
        if (delta !== 0) found.push({ key, delta });
    };
    const { general, tally, env } = parts;

    const aptitude = general.troopAptitude;
    if (aptitude !== 'B') weigh(aptitude === 'S' ? 'aptitude_top' : aptitude === 'A' ? 'aptitude_good' : 'aptitude_poor', { general: { ...general, troopAptitude: 'B' } });

    for (const key of [commandPrimaryStat(troop), 'lea'] as const) {
        const side = general[key] >= table.statHigh ? 'high' : general[key] <= table.statLow ? 'low' : null;
        if (side) weigh(`${key}_${side}`, { general: { ...general, [key]: table.statNeutral } });
    }

    if (general.agePhase !== 'Prime') {
        const key = general.agePhase === 'Peak' ? 'age_peak' : general.agePhase === 'Child' || general.agePhase === 'Youth' ? 'age_young' : 'age_old';
        weigh(key, { general: { ...general, agePhase: 'Prime' } });
    }

    if (tally) {
        const plain: RatingTally = { ...tally, resonance: false, affinityMod: 1 };
        const delta = power({ ...parts, tally: plain }) - power({ ...parts, tally: null, troop: { ...parts.troop, isSpecial: false } });
        if (delta !== 0) found.push({ key: 'tally', delta });
        if (tally.resonance) weigh('tally_resonance', { tally: { ...tally, resonance: false } });
        if (tally.affinityMod !== 1) weigh(tally.affinityMod > 1 ? 'tally_fit' : 'tally_unfit', { tally: { ...tally, affinityMod: 1 } });
    }

    if (parts.support.strategist) weigh('strategist', { support: { ...parts.support, strategist: null } });
    if (env.terrainAtkDefSum !== 0) weigh(env.terrainAtkDefSum > 0 ? 'terrain_good' : 'terrain_bad', { env: { ...env, terrainAtkDefSum: 0 } });
    if (env.weatherAtkDefSum !== 0) weigh(env.weatherAtkDefSum > 0 ? 'weather_good' : 'weather_bad', { env: { ...env, weatherAtkDefSum: 0 } });
    if (general.reincarnation > 0) weigh('reincarnation', { general: { ...general, reincarnation: 0 } });

    // 加成真的大於 0 才列；係數全 0 的來源不會出現
    const multiplier = commandMultiplier(source, ctx);
    if (multiplier > 1) found.push({ key: 'troop_command', delta: total * (multiplier - 1) });

    found.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
    const side = (sign: 1 | -1): CommandReason[] => found
        .filter((f) => Math.sign(f.delta) === sign)
        .slice(0, MAX_REASONS_PER_SIGN)
        .map((f) => ({ key: f.key, sign }));
    return { grade: commandGradeOf(total * multiplier), reasons: [...side(1), ...side(-1)] };
}
